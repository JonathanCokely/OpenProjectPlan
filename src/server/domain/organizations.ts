import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  AGENT_ACCESS_LEVELS,
  MEMBER_ROLES,
  ORG_KINDS,
  ORG_ROLES,
  PROJECT_VISIBILITIES,
  type MemberRole,
  type OrgRole,
} from "@/lib/constants";
import type { Database } from "../db";
import { invitations, organizationMembers, organizations, projectMembers, projects, user } from "../db/schema";
import { audit, listAuditEvents } from "./audit";
import type { Actor, Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requireActor, requirePermission, requirePersonOnWeb } from "./permissions";
import { listProjects, loadProject, slugify } from "./projects";

export type Organization = typeof organizations.$inferSelect;
export type Invitation = typeof invitations.$inferSelect;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const checkbox = z.preprocess((value) => value === true || value === "on" || value === "true" || value === "1", z.boolean());

const orgFieldShapes = {
  name: z.string().trim().min(3, "Use at least 3 characters").max(120),
  kind: z.enum(ORG_KINDS),
  description: z.string().trim().max(2_000),
  website: z
    .string()
    .trim()
    .url("Use a full link, starting with https://")
    .max(300)
    .refine((value) => /^https?:\/\//i.test(value), "Use a full link, starting with https://")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  contactEmail: z
    .string()
    .trim()
    .email("Enter an email address like name@example.org")
    .max(200)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  neighborhood: optionalText(120),
  defaultVisibility: z.enum(PROJECT_VISIBILITIES),
  defaultAgentAccess: z.enum(AGENT_ACCESS_LEVELS),
  membersCanCreateProjects: checkbox,
};

export const createOrganizationInput = z.object({
  ...orgFieldShapes,
  kind: orgFieldShapes.kind.default("other"),
  description: orgFieldShapes.description.default(""),
  defaultVisibility: orgFieldShapes.defaultVisibility.default("public"),
  defaultAgentAccess: orgFieldShapes.defaultAgentAccess.default("contribute"),
  membersCanCreateProjects: checkbox.default(true),
});
export const updateOrganizationInput = z.object(orgFieldShapes).partial();

const isAdminRole = (role: OrgRole | null | undefined) => role === "owner" || role === "admin";

async function uniqueOrgSlug(db: Database, base: string): Promise<string> {
  for (let attempt = 1; attempt < 1000; attempt++) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    const [taken] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function orgRoleFor(db: Database, organizationId: string, userId: string | undefined): Promise<OrgRole | null> {
  if (!userId) return null;
  const [row] = await db
    .select({ role: organizationMembers.role })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

/** An organization by its address, with the actor's role in it. Organizations are public. */
export async function loadOrganization(ctx: Ctx, slug: string) {
  const [organization] = await ctx.db.select().from(organizations).where(eq(organizations.slug, slug)).limit(1);
  if (!organization) throw new DomainError("not_found", "Organization not found.");
  const role = ctx.actor && !ctx.actor.isGuest ? await orgRoleFor(ctx.db, organization.id, ctx.actor.userId) : null;
  const onWeb = ctx.actor?.via === "web" && !ctx.actor.isGuest;
  // Site admins can step in for any organization (for example when its owners are gone).
  const siteAdmin = onWeb && Boolean(ctx.actor?.isSiteAdmin);
  return {
    organization,
    role,
    permissions: {
      isMember: role !== null,
      canManage: onWeb && (isAdminRole(role) || siteAdmin),
      isOwner: onWeb && (role === "owner" || siteAdmin),
      canStartProjects: role !== null && ctx.actor?.via === "web" && (isAdminRole(role) || organization.membersCanCreateProjects),
    },
  };
}

async function requireOrgAdmin(ctx: Ctx, slug: string, ownerOnly = false) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage organizations on the website.");
  const loaded = await loadOrganization(ctx, slug);
  const allowed = ownerOnly ? loaded.role === "owner" : isAdminRole(loaded.role);
  if (!allowed && !actor.isSiteAdmin) {
    throw new DomainError("forbidden", ownerOnly ? "Only the organization's owners can do that." : "Only the organization's admins can do that.");
  }
  return { ...loaded, actor };
}

export async function createOrganization(ctx: Ctx, rawInput: Record<string, unknown>): Promise<Organization> {
  const actor = requirePersonOnWeb(ctx.actor, "Organizations are created on the website.");
  const input = parseInput(createOrganizationInput, rawInput);
  const slug = await uniqueOrgSlug(ctx.db, slugify(input.name));
  const organization = await ctx.db.transaction(async (tx) => {
    const [created] = await tx
      .insert(organizations)
      .values({
        slug,
        name: input.name,
        kind: input.kind,
        description: input.description,
        website: input.website ?? null,
        contactEmail: input.contactEmail ?? null,
        neighborhood: input.neighborhood ?? null,
        defaultVisibility: input.defaultVisibility,
        defaultAgentAccess: input.defaultAgentAccess,
        membersCanCreateProjects: input.membersCanCreateProjects,
        createdById: actor.userId,
      })
      .returning();
    await tx.insert(organizationMembers).values({ organizationId: created.id, userId: actor.userId, role: "owner" });
    return created;
  });
  await audit(ctx, { action: "organization.created", organizationId: organization.id, metadata: { name: organization.name } });
  return organization;
}

export async function updateOrganization(ctx: Ctx, slug: string, rawInput: Record<string, unknown>): Promise<Organization> {
  const { organization } = await requireOrgAdmin(ctx, slug);
  const input = parseInput(updateOrganizationInput, rawInput);
  const [updated] = await ctx.db
    .update(organizations)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      ...(input.kind !== undefined && { kind: input.kind }),
      ...(input.description !== undefined && { description: input.description }),
      ...("website" in input && { website: input.website ?? null }),
      ...("contactEmail" in input && { contactEmail: input.contactEmail ?? null }),
      ...("neighborhood" in input && { neighborhood: input.neighborhood ?? null }),
      ...(input.defaultVisibility !== undefined && { defaultVisibility: input.defaultVisibility }),
      ...(input.defaultAgentAccess !== undefined && { defaultAgentAccess: input.defaultAgentAccess }),
      ...(input.membersCanCreateProjects !== undefined && { membersCanCreateProjects: input.membersCanCreateProjects }),
    })
    .where(eq(organizations.id, organization.id))
    .returning();
  const fields = Object.keys(input).filter((key) => JSON.stringify((updated as Record<string, unknown>)[key]) !== JSON.stringify((organization as Record<string, unknown>)[key]));
  if (fields.length) await audit(ctx, { action: "organization.updated", organizationId: organization.id, metadata: { fields } });
  return updated;
}

/** Owners only. The organization's projects stay, owned by the people who started them. */
export async function deleteOrganization(ctx: Ctx, slug: string, confirmName: string) {
  const { organization } = await requireOrgAdmin(ctx, slug, true);
  if (confirmName.trim() !== organization.name) throw new DomainError("invalid", "Type the organization's name exactly to delete it.");
  await audit(ctx, { action: "organization.deleted", metadata: { name: organization.name, slug: organization.slug } });
  await ctx.db.delete(organizations).where(eq(organizations.id, organization.id));
}

/** The public directory of organizations, with how many public projects each runs. */
export async function listOrganizations(ctx: Ctx) {
  return ctx.db
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      kind: organizations.kind,
      description: organizations.description,
      neighborhood: organizations.neighborhood,
      members: sql<number>`(select count(*) from ${organizationMembers} where ${organizationMembers.organizationId} = ${organizations.id})`.mapWith(Number),
      publicProjects: sql<number>`(select count(*) from ${projects} where ${projects.organizationId} = ${organizations.id} and ${projects.visibility} = 'public')`.mapWith(
        Number,
      ),
    })
    .from(organizations)
    .orderBy(asc(organizations.name))
    .limit(500);
}

export async function listMyOrganizations(ctx: Ctx) {
  const actor = requireActor(ctx.actor);
  return ctx.db
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      kind: organizations.kind,
      role: organizationMembers.role,
      membersCanCreateProjects: organizations.membersCanCreateProjects,
      defaultVisibility: organizations.defaultVisibility,
      defaultAgentAccess: organizations.defaultAgentAccess,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .where(eq(organizationMembers.userId, actor.userId))
    .orderBy(asc(organizations.name));
}

/** The organization's page: details and the projects the actor may see (members see private ones too). */
export async function getOrganizationPage(ctx: Ctx, slug: string) {
  const loaded = await loadOrganization(ctx, slug);
  const { organization, role } = loaded;
  const projectList = await listProjects(ctx, { organizationId: organization.id, includePrivate: role !== null, limit: 100 });
  const [{ total: members }] = await ctx.db
    .select({ total: count() })
    .from(organizationMembers)
    .where(eq(organizationMembers.organizationId, organization.id));
  return { ...loaded, projects: projectList, memberCount: members };
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export async function listOrganizationMembers(ctx: Ctx, slug: string) {
  const loaded = await loadOrganization(ctx, slug);
  if (!loaded.role && !ctx.actor?.isSiteAdmin) throw new DomainError("forbidden", "Only members can see who belongs to this organization.");
  const members = await ctx.db
    .select({ userId: user.id, name: user.name, email: user.email, role: organizationMembers.role, joinedAt: organizationMembers.createdAt })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .where(eq(organizationMembers.organizationId, loaded.organization.id))
    .orderBy(asc(user.name));
  // Email addresses are for admins, who manage access; members see names and roles.
  return { ...loaded, members: members.map((member) => (loaded.permissions.canManage ? member : { ...member, email: null })) };
}

async function ownerCount(db: Database, organizationId: string) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.role, "owner")));
  return total;
}

export async function changeOrganizationMemberRole(ctx: Ctx, slug: string, userId: string, rawRole: string) {
  const { organization, role: actorRole, actor } = await requireOrgAdmin(ctx, slug);
  const role = parseInput(z.enum(ORG_ROLES), rawRole);
  const current = await orgRoleFor(ctx.db, organization.id, userId);
  if (!current) throw new DomainError("not_found", "That person isn't a member.");
  if ((role === "owner" || current === "owner") && actorRole !== "owner" && !actor.isSiteAdmin) {
    throw new DomainError("forbidden", "Only owners can add or change owners.");
  }
  if (current === "owner" && role !== "owner" && (await ownerCount(ctx.db, organization.id)) <= 1) {
    throw new DomainError("invalid", "An organization needs at least one owner. Make someone else an owner first.");
  }
  await ctx.db
    .update(organizationMembers)
    .set({ role })
    .where(and(eq(organizationMembers.organizationId, organization.id), eq(organizationMembers.userId, userId)));
  await audit(ctx, { action: "org_member.role_changed", organizationId: organization.id, targetType: "user", targetId: userId, metadata: { from: current, to: role } });
}

/** Admins remove members; anyone can leave. The last owner can't leave. */
export async function removeOrganizationMember(ctx: Ctx, slug: string, userId: string) {
  const actor = requirePersonOnWeb(ctx.actor);
  const { organization, role: actorRole } = await loadOrganization(ctx, slug);
  const leaving = actor.userId === userId;
  if (!leaving && !isAdminRole(actorRole) && !actor.isSiteAdmin) throw new DomainError("forbidden", "Only the organization's admins can do that.");
  const current = await orgRoleFor(ctx.db, organization.id, userId);
  if (!current) throw new DomainError("not_found", "That person isn't a member.");
  if (current === "owner" && !leaving && actorRole !== "owner" && !actor.isSiteAdmin) throw new DomainError("forbidden", "Only owners can remove an owner.");
  if (current === "owner" && (await ownerCount(ctx.db, organization.id)) <= 1) {
    throw new DomainError("invalid", "An organization needs at least one owner. Make someone else an owner first.");
  }
  await ctx.db
    .delete(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organization.id), eq(organizationMembers.userId, userId)));
  await audit(ctx, { action: "org_member.removed", organizationId: organization.id, targetType: "user", targetId: userId, metadata: { role: current, left: leaving } });
}

// ---------------------------------------------------------------------------
// Invitation links (organizations and project teams)
// ---------------------------------------------------------------------------

const INVITATION_DAYS = 14;

export const invitationInput = z.object({
  role: z.string().trim().min(1),
  email: z
    .string()
    .trim()
    .email("Enter an email address like name@example.org")
    .max(200)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  note: z.string().trim().max(500).default(""),
  days: z.coerce.number().int().min(1).max(60).default(INVITATION_DAYS),
});

export type InvitationTarget = { organizationSlug: string } | { projectSlug: string };

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function resolveTarget(ctx: Ctx, target: InvitationTarget) {
  if ("organizationSlug" in target) {
    const { organization } = await requireOrgAdmin(ctx, target.organizationSlug);
    return { organizationId: organization.id, projectId: null, name: organization.name, auditBase: { organizationId: organization.id } };
  }
  const { project, access } = await loadProject(ctx, target.projectSlug);
  requirePermission("administer", ctx.actor, access);
  return {
    organizationId: null,
    projectId: project.id,
    name: project.title,
    auditBase: { projectId: project.id, projectTitle: project.title, organizationId: project.organizationId },
  };
}

/** Makes an invitation link. The token is returned once; only its hash is kept. */
export async function createInvitation(ctx: Ctx, target: InvitationTarget, rawInput: Record<string, unknown>) {
  const actor = requirePersonOnWeb(ctx.actor);
  const input = parseInput(invitationInput, rawInput);
  const resolved = await resolveTarget(ctx, target);
  const roles: readonly string[] = resolved.organizationId ? ORG_ROLES : MEMBER_ROLES.filter((r) => r !== "owner");
  if (!roles.includes(input.role)) throw new DomainError("invalid", "Choose a role from the list.");
  if (resolved.organizationId && input.role === "owner" && (await orgRoleFor(ctx.db, resolved.organizationId, actor.userId)) !== "owner") {
    throw new DomainError("forbidden", "Only owners can add or change owners.");
  }
  const token = randomBytes(24).toString("base64url");
  const [invitation] = await ctx.db
    .insert(invitations)
    .values({
      organizationId: resolved.organizationId,
      projectId: resolved.projectId,
      role: input.role,
      tokenHash: hashToken(token),
      email: input.email?.toLowerCase() ?? null,
      note: input.note,
      createdById: actor.userId,
      expiresAt: new Date(Date.now() + input.days * 24 * 60 * 60 * 1000),
    })
    .returning();
  await audit(ctx, {
    action: "invitation.created",
    ...resolved.auditBase,
    targetType: "invitation",
    targetId: invitation.id,
    metadata: { role: input.role, email: invitation.email, expiresAt: invitation.expiresAt.toISOString() },
  });
  return { invitation, token, path: `/invite/${token}` };
}

/** Open invitations for an organization or project (admins). */
export async function listInvitations(ctx: Ctx, target: InvitationTarget) {
  const resolved = await resolveTarget(ctx, target);
  return ctx.db
    .select({
      id: invitations.id,
      role: invitations.role,
      email: invitations.email,
      note: invitations.note,
      expiresAt: invitations.expiresAt,
      createdAt: invitations.createdAt,
      createdByName: user.name,
    })
    .from(invitations)
    .innerJoin(user, eq(user.id, invitations.createdById))
    .where(
      and(
        resolved.organizationId ? eq(invitations.organizationId, resolved.organizationId) : eq(invitations.projectId, resolved.projectId!),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invitations.createdAt));
}

export async function revokeInvitation(ctx: Ctx, target: InvitationTarget, invitationId: string) {
  const resolved = await resolveTarget(ctx, target);
  const [revoked] = await ctx.db
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(invitations.id, invitationId),
        resolved.organizationId ? eq(invitations.organizationId, resolved.organizationId) : eq(invitations.projectId, resolved.projectId!),
        isNull(invitations.acceptedAt),
      ),
    )
    .returning();
  if (!revoked) throw new DomainError("not_found", "That invitation was already used or removed.");
  await audit(ctx, { action: "invitation.revoked", ...resolved.auditBase, targetType: "invitation", targetId: invitationId });
}

type InvitationState = "valid" | "expired" | "used" | "revoked";

/** What an invitation link offers, for the page that accepts it. */
export async function getInvitation(ctx: Ctx, token: string) {
  const [row] = await ctx.db
    .select({
      invitation: invitations,
      inviterName: user.name,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      projectTitle: projects.title,
      projectSlug: projects.slug,
    })
    .from(invitations)
    .innerJoin(user, eq(user.id, invitations.createdById))
    .leftJoin(organizations, eq(organizations.id, invitations.organizationId))
    .leftJoin(projects, eq(projects.id, invitations.projectId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) throw new DomainError("not_found", "This invitation link isn't valid. Ask for a new one.");
  const { invitation } = row;
  const state: InvitationState = invitation.revokedAt
    ? "revoked"
    : invitation.acceptedAt
      ? "used"
      : invitation.expiresAt.getTime() < Date.now()
        ? "expired"
        : "valid";
  return {
    kind: invitation.organizationId ? ("organization" as const) : ("project" as const),
    role: invitation.role,
    email: invitation.email,
    note: invitation.note,
    expiresAt: invitation.expiresAt,
    inviterName: row.inviterName,
    name: row.organizationName ?? row.projectTitle ?? "",
    href: row.organizationSlug ? `/o/${row.organizationSlug}` : `/p/${row.projectSlug}`,
    state,
  };
}

const MEMBER_RANK: Record<MemberRole, number> = { contributor: 1, maintainer: 2, owner: 3 };
const ORG_RANK: Record<OrgRole, number> = { member: 1, admin: 2, owner: 3 };

/** Joins the organization or project team. Someone who already has a higher role keeps it. */
export async function acceptInvitation(ctx: Ctx, token: string, email: string | null) {
  const actor = requirePersonOnWeb(ctx.actor, "Accept invitations on the website, signed in to your account.");
  return ctx.db.transaction(async (tx) => {
    const [invitation] = await tx.select().from(invitations).where(eq(invitations.tokenHash, hashToken(token))).for("update");
    if (!invitation || invitation.revokedAt) throw new DomainError("not_found", "This invitation link isn't valid. Ask for a new one.");
    if (invitation.acceptedAt) throw new DomainError("conflict", "This invitation was already used. Ask for a new one.");
    if (invitation.expiresAt.getTime() < Date.now()) throw new DomainError("invalid", "This invitation has expired. Ask for a new one.");
    if (invitation.email && invitation.email !== email?.trim().toLowerCase()) {
      throw new DomainError("forbidden", "This invitation is for {email}. Sign in with that address to accept it.", undefined, {
        email: invitation.email,
      });
    }

    let href: string;
    if (invitation.organizationId) {
      const role = invitation.role as OrgRole;
      const [existing] = await tx
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(and(eq(organizationMembers.organizationId, invitation.organizationId), eq(organizationMembers.userId, actor.userId)));
      if (!existing) await tx.insert(organizationMembers).values({ organizationId: invitation.organizationId, userId: actor.userId, role });
      else if (ORG_RANK[role] > ORG_RANK[existing.role]) {
        await tx
          .update(organizationMembers)
          .set({ role })
          .where(and(eq(organizationMembers.organizationId, invitation.organizationId), eq(organizationMembers.userId, actor.userId)));
      }
      const [org] = await tx.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.id, invitation.organizationId));
      href = `/o/${org.slug}`;
    } else {
      const role = invitation.role as MemberRole;
      const projectId = invitation.projectId!;
      const [existing] = await tx
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, actor.userId)));
      if (!existing) await tx.insert(projectMembers).values({ projectId, userId: actor.userId, role });
      else if (MEMBER_RANK[role] > MEMBER_RANK[existing.role]) {
        await tx.update(projectMembers).set({ role }).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, actor.userId)));
      }
      const [project] = await tx.select({ slug: projects.slug }).from(projects).where(eq(projects.id, projectId));
      href = `/p/${project.slug}`;
    }
    await tx.update(invitations).set({ acceptedAt: new Date(), acceptedById: actor.userId }).where(eq(invitations.id, invitation.id));
    return { invitation, href };
  }).then(async (result) => {
    const { invitation } = result;
    if (invitation.organizationId) {
      await audit(ctx, { action: "org_member.added", organizationId: invitation.organizationId, targetType: "user", targetId: actor.userId, metadata: { role: invitation.role, via: "invitation" } });
    } else {
      await audit(ctx, { action: "member.added", projectId: invitation.projectId, targetType: "user", targetId: actor.userId, metadata: { role: invitation.role, via: "invitation" } });
    }
    return { href: result.href };
  });
}

export function isOrgAdminActor(actor: Actor | null, role: OrgRole | null) {
  return Boolean(actor && actor.via === "web" && isAdminRole(role));
}

/** The organization's activity log, including its projects' (admins only). */
export async function getOrganizationActivity(ctx: Ctx, slug: string, options: { limit?: number; before?: Date } = {}) {
  const loaded = await requireOrgAdmin(ctx, slug);
  const events = await listAuditEvents(
    ctx.db,
    { organizationId: loaded.organization.id, includeProjects: true },
    { limit: options.limit ?? 200, before: options.before },
  );
  return { ...loaded, events };
}
