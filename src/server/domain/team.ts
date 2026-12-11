import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { MEMBER_ROLES } from "@/lib/constants";
import { organizationMembers, organizations, projectFiles, projectMembers, projects, user } from "../db/schema";
import { getStorage } from "../storage";
import { audit, listAuditEvents } from "./audit";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { orgRoleFor } from "./organizations";
import { requirePermission, requirePersonOnWeb } from "./permissions";
import { loadProject } from "./projects";

// A project's team: owner, maintainers, and contributors (people who can see a
// private project). Teams grow through invitation links (organizations.ts).

export async function listProjectMembers(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, loaded.access);
  const members = await ctx.db
    .select({ userId: user.id, name: user.name, email: user.email, role: projectMembers.role, joinedAt: projectMembers.createdAt })
    .from(projectMembers)
    .innerJoin(user, eq(user.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, loaded.project.id))
    .orderBy(asc(projectMembers.createdAt));
  return { ...loaded, members };
}

export async function changeProjectMemberRole(ctx: Ctx, slug: string, userId: string, rawRole: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("administer", ctx.actor, access);
  const role = parseInput(z.enum(MEMBER_ROLES), rawRole);
  if (role === "owner") throw new DomainError("invalid", "To change the owner, transfer the project instead.");
  const [current] = await ctx.db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
  if (!current) throw new DomainError("not_found", "That person isn't on the team.");
  if (current.role === "owner") throw new DomainError("invalid", "To change the owner, transfer the project instead.");
  await ctx.db.update(projectMembers).set({ role }).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
  await audit(ctx, {
    action: "member.role_changed",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "user",
    targetId: userId,
    metadata: { from: current.role, to: role },
  });
}

/** Owners and organization admins remove people; anyone but the owner can leave. */
export async function removeProjectMember(ctx: Ctx, slug: string, userId: string) {
  const actor = requirePersonOnWeb(ctx.actor);
  const { project, access } = await loadProject(ctx, slug);
  if (actor.userId !== userId) requirePermission("administer", ctx.actor, access);
  const [current] = await ctx.db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
  if (!current) throw new DomainError("not_found", "That person isn't on the team.");
  if (current.role === "owner") throw new DomainError("invalid", "The owner can't leave. Transfer the project first.");
  await ctx.db.delete(projectMembers).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
  await audit(ctx, {
    action: "member.removed",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "user",
    targetId: userId,
    metadata: { role: current.role, left: actor.userId === userId },
  });
}

export const transferInput = z.union([
  z.object({ toUserId: z.string().min(1) }),
  z.object({ toOrganizationId: z.string().min(1) }),
  z.object({ removeOrganization: z.literal(true) }),
]);

/**
 * Hands a project to a teammate (they become owner; the old owner stays a maintainer),
 * moves it into an organization the actor manages, or takes it out of its organization.
 */
export async function transferProject(ctx: Ctx, slug: string, rawInput: unknown) {
  const actor = requirePersonOnWeb(ctx.actor);
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("administer", ctx.actor, access);
  const input = parseInput(transferInput, rawInput);
  const base = { projectId: project.id, projectTitle: project.title };

  if ("toUserId" in input) {
    if (input.toUserId === project.ownerId) throw new DomainError("invalid", "They already own this project.");
    const [member] = await ctx.db
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, input.toUserId)));
    if (!member) throw new DomainError("invalid", "Add them to the team first, then transfer the project.");
    await ctx.db.transaction(async (tx) => {
      await tx
        .update(projectMembers)
        .set({ role: "maintainer" })
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, project.ownerId)));
      await tx.update(projectMembers).set({ role: "owner" }).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, input.toUserId)));
      await tx.update(projects).set({ ownerId: input.toUserId }).where(eq(projects.id, project.id));
    });
    await audit(ctx, { action: "project.transferred", ...base, organizationId: project.organizationId, targetType: "user", targetId: input.toUserId, metadata: { to: "person" } });
    return;
  }

  if ("toOrganizationId" in input) {
    const role = await orgRoleFor(ctx.db, input.toOrganizationId, actor.userId);
    const [org] = await ctx.db.select().from(organizations).where(eq(organizations.id, input.toOrganizationId));
    if (!org) throw new DomainError("not_found", "Organization not found.");
    const allowed = role === "owner" || role === "admin" || (role === "member" && org.membersCanCreateProjects);
    if (!allowed) throw new DomainError("forbidden", "You can only move projects into organizations where you can start projects.");
    await ctx.db.update(projects).set({ organizationId: org.id }).where(eq(projects.id, project.id));
    await audit(ctx, { action: "project.transferred", ...base, organizationId: org.id, metadata: { to: "organization", from: project.organizationId } });
    return;
  }

  if (!project.organizationId) throw new DomainError("invalid", "This project isn't part of an organization.");
  await ctx.db.update(projects).set({ organizationId: null }).where(eq(projects.id, project.id));
  await audit(ctx, { action: "project.transferred", ...base, organizationId: project.organizationId, metadata: { to: "owner", from: project.organizationId } });
}

/** Deletes a project and its files for good. The audit log keeps a record that it existed. */
export async function deleteProject(ctx: Ctx, slug: string, confirmTitle: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("administer", ctx.actor, access);
  if (confirmTitle.trim() !== project.title.trim()) throw new DomainError("invalid", "Type the project's name exactly to delete it.");
  const files = await ctx.db
    .select({ storageKey: projectFiles.storageKey, thumbnailKey: projectFiles.thumbnailKey, previewKey: projectFiles.previewKey })
    .from(projectFiles)
    .where(eq(projectFiles.projectId, project.id));
  await audit(ctx, {
    action: "project.deleted",
    projectId: null,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "project",
    targetId: project.id,
    metadata: { slug: project.slug, files: files.length },
  });
  await ctx.db.delete(projects).where(eq(projects.id, project.id));
  const storage = ctx.storage === undefined ? getStorage() : ctx.storage;
  if (storage) {
    for (const file of files) {
      for (const key of [file.storageKey, file.thumbnailKey, file.previewKey]) {
        if (key) await storage.delete(key).catch(() => {});
      }
    }
  }
}

/** Organizations the actor could move this project into. */
export async function transferTargets(ctx: Ctx) {
  const actor = requirePersonOnWeb(ctx.actor);
  const rows = await ctx.db
    .select({ id: organizations.id, name: organizations.name, role: organizationMembers.role, membersCanCreateProjects: organizations.membersCanCreateProjects })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .where(eq(organizationMembers.userId, actor.userId))
    .orderBy(asc(organizations.name));
  return rows.filter((row) => row.role !== "member" || row.membersCanCreateProjects);
}

/** The project's activity log, newest first (maintainers, owners, and the organization's admins). */
export async function getProjectActivity(ctx: Ctx, slug: string, options: { limit?: number; before?: Date } = {}) {
  const loaded = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, loaded.access);
  const events = await listAuditEvents(ctx.db, { projectId: loaded.project.id }, { limit: options.limit ?? 200, before: options.before });
  return { ...loaded, events };
}
