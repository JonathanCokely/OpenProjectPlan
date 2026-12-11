import { asc, eq } from "drizzle-orm";
import type { PlanSection } from "@/lib/sections";
import type { Database } from "../db";
import {
  auditEvents,
  comments,
  documents,
  invitations,
  milestones,
  organizationMembers,
  pledges,
  policyItems,
  projectContacts,
  projectFiles,
  projectMembers,
  projects,
  proposals,
  revisions,
  tasks,
  user,
  votes,
} from "../db/schema";
import { env } from "../env";
import { audit } from "./audit";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { requirePermission, requirePersonOnWeb } from "./permissions";
import { loadOrganization } from "./organizations";
import { loadProject } from "./projects";

// Full exports for records retention, audits, and moving to other tools. JSON, so
// nothing is lost; file contents stay in storage and are listed with their links.

export const EXPORT_FORMAT_VERSION = 1;

async function exportProjectData(db: Database, projectId: string, options: { includeContacts: boolean }) {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  const [document] = await db.select().from(documents).where(eq(documents.projectId, projectId));
  const revisionRows = document
    ? await db
        .select({ number: revisions.number, message: revisions.message, author: user.name, createdAt: revisions.createdAt, sections: revisions.sections, proposalId: revisions.proposalId })
        .from(revisions)
        .innerJoin(user, eq(user.id, revisions.authorId))
        .where(eq(revisions.documentId, document.id))
        .orderBy(asc(revisions.number))
    : [];
  const [proposalRows, commentRows, pledgeRows, milestoneRows, taskRows, policyRows, fileRows, memberRows, voteRows, contactRows, auditRows] = await Promise.all([
    db
      .select({
        number: proposals.number,
        title: proposals.title,
        description: proposals.description,
        status: proposals.status,
        author: user.name,
        madeByAi: proposals.origin,
        agentClient: proposals.agentClient,
        reviewNote: proposals.reviewNote,
        createdAt: proposals.createdAt,
        closedAt: proposals.closedAt,
        sections: proposals.sections,
      })
      .from(proposals)
      .innerJoin(user, eq(user.id, proposals.authorId))
      .where(eq(proposals.projectId, projectId))
      .orderBy(asc(proposals.number)),
    db
      .select({ body: comments.body, author: user.name, authorIsGuest: user.isAnonymous, origin: comments.origin, hidden: comments.hidden, createdAt: comments.createdAt, proposalId: comments.proposalId })
      .from(comments)
      .innerJoin(user, eq(user.id, comments.authorId))
      .where(eq(comments.projectId, projectId))
      .orderBy(asc(comments.createdAt)),
    db.select().from(pledges).where(eq(pledges.projectId, projectId)).orderBy(asc(pledges.createdAt)),
    db.select().from(milestones).where(eq(milestones.projectId, projectId)).orderBy(asc(milestones.position)),
    db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(asc(tasks.position)),
    db.select().from(policyItems).where(eq(policyItems.projectId, projectId)),
    db
      .select({
        id: projectFiles.id,
        title: projectFiles.title,
        filename: projectFiles.filename,
        category: projectFiles.category,
        access: projectFiles.access,
        status: projectFiles.status,
        contentType: projectFiles.contentType,
        sizeBytes: projectFiles.sizeBytes,
        sha256: projectFiles.sha256,
        createdAt: projectFiles.createdAt,
      })
      .from(projectFiles)
      .where(eq(projectFiles.projectId, projectId)),
    db
      .select({ name: user.name, email: user.email, role: projectMembers.role, since: projectMembers.createdAt })
      .from(projectMembers)
      .innerJoin(user, eq(user.id, projectMembers.userId))
      .where(eq(projectMembers.projectId, projectId)),
    db.select({ createdAt: votes.createdAt }).from(votes).where(eq(votes.projectId, projectId)),
    options.includeContacts ? db.select().from(projectContacts).where(eq(projectContacts.projectId, projectId)) : Promise.resolve([]),
    db.select().from(auditEvents).where(eq(auditEvents.projectId, projectId)).orderBy(asc(auditEvents.createdAt)),
  ]);

  return {
    project: {
      ...project,
      url: `${env.appUrl}/p/${project.slug}`,
    },
    plan: {
      current: revisionRows.at(-1)?.sections ?? ([] as PlanSection[]),
      versions: revisionRows,
    },
    proposals: proposalRows.map((p) => ({ ...p, madeByAi: p.madeByAi === "agent" })),
    discussion: commentRows.map((c) => ({ ...c, author: c.authorIsGuest ? "Guest" : c.author, authorIsGuest: undefined })),
    pledges: pledgeRows.map((p) => ({
      kind: p.kind,
      amountUsd: p.amountCents === null ? null : p.amountCents / 100,
      hours: p.hours,
      note: p.note,
      name: p.isPublic ? p.displayName : null,
      public: p.isPublic,
      createdAt: p.createdAt,
      note_: "A promise, not a payment. Nothing was charged.",
    })),
    supporters: voteRows.length,
    roadmap: { milestones: milestoneRows, tasks: taskRows },
    policy: policyRows,
    files: fileRows.map((f) => ({ ...f, link: `${env.appUrl}/files/${f.id}` })),
    team: memberRows,
    ...(options.includeContacts ? { contacts: contactRows.map((c) => ({ ...c, sourceHash: undefined })) } : {}),
    activity: auditRows,
  };
}

/** One project, everything in it (owners and the owning organization's admins). Logged. */
export async function exportProject(ctx: Ctx, slug: string, options: { includeContacts?: boolean } = {}) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("administer", ctx.actor, access);
  const data = await exportProjectData(ctx.db, project.id, { includeContacts: Boolean(options.includeContacts) });
  await audit(ctx, {
    action: "project.exported",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    metadata: { includeContacts: Boolean(options.includeContacts) },
  });
  return {
    filename: `${project.slug}-export-${new Date().toISOString().slice(0, 10)}.json`,
    data: { format: "openprojectplan.project", version: EXPORT_FORMAT_VERSION, exportedAt: new Date().toISOString(), ...data },
  };
}

/** Every project an organization owns, with its members and activity (organization admins). Logged. */
export async function exportOrganization(ctx: Ctx, slug: string, options: { includeContacts?: boolean } = {}) {
  const actor = requirePersonOnWeb(ctx.actor);
  const { organization, role } = await loadOrganization(ctx, slug);
  if (role !== "owner" && role !== "admin" && !actor.isSiteAdmin) throw new DomainError("forbidden", "Only the organization's admins can do that.");
  const projectRows = await ctx.db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, organization.id));
  const members = await ctx.db
    .select({ name: user.name, email: user.email, role: organizationMembers.role, since: organizationMembers.createdAt })
    .from(organizationMembers)
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .where(eq(organizationMembers.organizationId, organization.id));
  const openInvitations = await ctx.db
    .select({ role: invitations.role, email: invitations.email, expiresAt: invitations.expiresAt, acceptedAt: invitations.acceptedAt, revokedAt: invitations.revokedAt })
    .from(invitations)
    .where(eq(invitations.organizationId, organization.id));
  const activity = await ctx.db.select().from(auditEvents).where(eq(auditEvents.organizationId, organization.id)).orderBy(asc(auditEvents.createdAt));
  const exported = [];
  for (const row of projectRows) exported.push(await exportProjectData(ctx.db, row.id, { includeContacts: Boolean(options.includeContacts) }));
  await audit(ctx, { action: "organization.exported", organizationId: organization.id, metadata: { projects: projectRows.length, includeContacts: Boolean(options.includeContacts) } });
  return {
    filename: `${organization.slug}-export-${new Date().toISOString().slice(0, 10)}.json`,
    data: {
      format: "openprojectplan.organization",
      version: EXPORT_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      organization: { ...organization, url: `${env.appUrl}/o/${organization.slug}` },
      members,
      invitations: openInvitations,
      activity,
      projects: exported,
    },
  };
}
