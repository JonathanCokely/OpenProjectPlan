import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { ProposalStatus } from "@/lib/constants";
import {
  applySectionPatches,
  diffSections,
  hasChanges,
  hasConflictMarkers,
  mergeSections,
  normalizeSections,
  samePlan,
  type PlanSection,
  type SectionPatch,
} from "@/lib/sections";
import { documents, projects, proposals, user } from "../db/schema";
import type { Ctx } from "./context";
import { listComments } from "./engagement";
import { DomainError, parseInput } from "./errors";
import { permissionsFor, requireActor, requirePermission } from "./permissions";
import { appendRevision, getHeadRevision, getPlanDocument, getRevisionById } from "./plan";
import { audit } from "./audit";
import { loadProject, maintainedProjectIds, requestTranslationHook, touchProject } from "./projects";
import { createProposalInput, reviewNoteInput, type CreateProposalInput } from "./schemas";

export type Proposal = typeof proposals.$inferSelect;

const reviewer = alias(user, "reviewer");

const proposalColumns = {
  id: proposals.id,
  number: proposals.number,
  title: proposals.title,
  description: proposals.description,
  status: proposals.status,
  origin: proposals.origin,
  agentClient: proposals.agentClient,
  createdAt: proposals.createdAt,
  closedAt: proposals.closedAt,
  modifiedOnMerge: proposals.modifiedOnMerge,
  authorId: proposals.authorId,
  authorName: user.name,
};

/** File a proposed amendment. Anyone signed in can propose; agents always land here. */
export async function createProposal(ctx: Ctx, slug: string, rawInput: CreateProposalInput): Promise<Proposal> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("propose", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const input = parseInput(createProposalInput, rawInput);

  const document = await getPlanDocument(ctx.db, project.id);
  const head = await getHeadRevision(ctx.db, document);
  const base = input.baseRevisionId ? await getRevisionById(ctx.db, input.baseRevisionId) : head;
  if (base.documentId !== document.id) throw new DomainError("invalid", "That revision belongs to another plan.");

  let proposed: PlanSection[];
  try {
    proposed = input.patches
      ? applySectionPatches(base.sections, input.patches as SectionPatch[])
      : normalizeSections(input.sections!);
  } catch (error) {
    throw new DomainError("invalid", error instanceof Error ? error.message : "Could not apply those edits.");
  }
  if (hasConflictMarkers(proposed)) throw new DomainError("invalid", "Remove the conflict markers first.");
  if (samePlan(proposed, base.sections) || !hasChanges(diffSections(base.sections, proposed))) {
    throw new DomainError("invalid", "This proposal doesn't change anything in the plan.");
  }

  const proposal = await ctx.db.transaction(async (tx) => {
    // Atomic increment, so concurrent proposals get distinct numbers.
    const [counter] = await tx
      .update(projects)
      .set({ proposalSeq: sql`${projects.proposalSeq} + 1` })
      .where(eq(projects.id, project.id))
      .returning({ seq: projects.proposalSeq });
    const number = counter.seq;
    const [created] = await tx
      .insert(proposals)
      .values({
        projectId: project.id,
        documentId: document.id,
        number,
        title: input.title,
        description: input.description,
        authorId: actor.userId,
        origin: actor.via === "mcp" ? "agent" : "human",
        agentClient: actor.via === "mcp" ? (actor.clientName ?? actor.clientId ?? "AI agent") : null,
        baseRevisionId: base.id,
        sections: proposed,
      })
      .returning();
    return created;
  });
  await touchProject(ctx.db, project.id);
  return proposal;
}

export async function listProposals(ctx: Ctx, slug: string, status?: ProposalStatus) {
  const loaded = await loadProject(ctx, slug);
  const conditions = [eq(proposals.projectId, loaded.project.id)];
  if (status) conditions.push(eq(proposals.status, status));
  const rows = await ctx.db
    .select(proposalColumns)
    .from(proposals)
    .innerJoin(user, eq(user.id, proposals.authorId))
    .where(and(...conditions))
    .orderBy(desc(proposals.number));
  return { ...loaded, proposals: rows, permissions: permissionsFor(ctx.actor, loaded.access) };
}

/** Proposals the actor wrote, and open proposals waiting for their review. */
export async function listProposalsForActor(ctx: Ctx) {
  const actor = requireActor(ctx.actor);
  const columns = { ...proposalColumns, projectSlug: projects.slug, projectTitle: projects.title };
  const authored = await ctx.db
    .select(columns)
    .from(proposals)
    .innerJoin(user, eq(user.id, proposals.authorId))
    .innerJoin(projects, eq(projects.id, proposals.projectId))
    .where(eq(proposals.authorId, actor.userId))
    .orderBy(desc(proposals.createdAt))
    .limit(50);
  const toReview = await ctx.db
    .select(columns)
    .from(proposals)
    .innerJoin(user, eq(user.id, proposals.authorId))
    .innerJoin(projects, eq(projects.id, proposals.projectId))
    .where(and(eq(proposals.status, "open"), sql`${proposals.projectId} in ${maintainedProjectIds(actor.userId)}`))
    .orderBy(desc(proposals.createdAt))
    .limit(50);
  return { authored, toReview };
}

async function findProposal(ctx: Ctx, projectId: string, number: number): Promise<Proposal> {
  const [proposal] = await ctx.db
    .select()
    .from(proposals)
    .where(and(eq(proposals.projectId, projectId), eq(proposals.number, number)))
    .limit(1);
  if (!proposal) throw new DomainError("not_found", "Proposal #{number} not found.", undefined, { number });
  return proposal;
}

/** Everything the review page needs: the diff, a merge preview against today's plan, and the discussion. */
export async function getProposal(ctx: Ctx, slug: string, number: number) {
  const loaded = await loadProject(ctx, slug);
  const [row] = await ctx.db
    .select({ proposal: proposals, authorName: user.name, reviewerName: reviewer.name })
    .from(proposals)
    .innerJoin(user, eq(user.id, proposals.authorId))
    .leftJoin(reviewer, eq(reviewer.id, proposals.reviewerId))
    .where(and(eq(proposals.projectId, loaded.project.id), eq(proposals.number, number)))
    .limit(1);
  if (!row) throw new DomainError("not_found", "Proposal #{number} not found.", undefined, { number });
  const { proposal } = row;

  const [document] = await ctx.db.select().from(documents).where(eq(documents.id, proposal.documentId));
  const base = await getRevisionById(ctx.db, proposal.baseRevisionId);
  const head = await getHeadRevision(ctx.db, document);
  const changes = diffSections(base.sections, proposal.sections);
  const merge = mergeSections(base.sections, head.sections, proposal.sections);
  const comments = await listComments(ctx.db, loaded.project.id, proposal.id);
  const permissions = permissionsFor(ctx.actor, loaded.access);

  return {
    ...loaded,
    proposal,
    authorName: row.authorName,
    reviewerName: row.reviewerName,
    base,
    head,
    changes,
    merge,
    planMovedOn: base.id !== head.id,
    comments,
    permissions: {
      ...permissions,
      canWithdraw: proposal.status === "open" && ctx.actor?.userId === proposal.authorId && !ctx.actor.isGuest,
    },
  };
}

/**
 * Approve a proposal. Without `sections` the proposal merges as written (and
 * must not conflict with today's plan). With `sections`, the reviewer is
 * approving with modifications: their edited version becomes the new plan.
 */
export async function mergeProposal(
  ctx: Ctx,
  slug: string,
  number: number,
  options: { sections?: Array<Partial<PlanSection>>; note?: string } = {},
) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("review", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const note = parseInput(reviewNoteInput, options.note);

  const result = await ctx.db.transaction(async (tx) => {
    const [proposal] = await tx
      .select()
      .from(proposals)
      .where(and(eq(proposals.projectId, project.id), eq(proposals.number, number)))
      .for("update");
    if (!proposal) throw new DomainError("not_found", "Proposal #{number} not found.", undefined, { number });
    if (proposal.status !== "open") throw new DomainError("conflict", "Proposal #{number} was already closed.", undefined, { number });

    const [document] = await tx.select().from(documents).where(eq(documents.id, proposal.documentId)).for("update");
    const head = await getHeadRevision(tx, document);
    const base = await getRevisionById(tx, proposal.baseRevisionId);
    const merged = mergeSections(base.sections, head.sections, proposal.sections);

    let sections: PlanSection[];
    let modified = false;
    if (options.sections) {
      sections = normalizeSections(options.sections);
      if (hasConflictMarkers(sections)) {
        throw new DomainError("invalid", "Resolve the conflict markers before merging.");
      }
      modified = !samePlan(sections, merged.sections);
    } else {
      if (merged.conflicts.length > 0) {
        throw new DomainError(
          "conflict",
          "This proposal overlaps with changes made since it was written. Use “Edit and merge” to resolve them.",
          { sections: merged.conflicts.map((c) => c.id) },
        );
      }
      sections = merged.sections;
    }

    const revision = samePlan(sections, head.sections)
      ? head
      : await appendRevision(tx, document, {
          sections,
          message: `Merged proposal #${proposal.number}: ${proposal.title}${modified ? " (edited by reviewer)" : ""}`,
          authorId: proposal.authorId,
          proposalId: proposal.id,
        });

    const [updated] = await tx
      .update(proposals)
      .set({
        status: "merged",
        reviewerId: actor.userId,
        reviewNote: note ?? null,
        mergedRevisionId: revision.id,
        modifiedOnMerge: modified,
        closedAt: new Date(),
      })
      .where(eq(proposals.id, proposal.id))
      .returning();
    return { proposal: updated, revision };
  });
  await touchProject(ctx.db, project.id);
  await audit(ctx, {
    action: "proposal.merged",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "proposal",
    targetId: result.proposal.id,
    metadata: { number, title: result.proposal.title, modified: result.proposal.modifiedOnMerge, origin: result.proposal.origin },
  });
  await requestTranslationHook(ctx, project.id);
  return result;
}

export async function rejectProposal(ctx: Ctx, slug: string, number: number, options: { note?: string } = {}) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("review", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const note = parseInput(reviewNoteInput, options.note);
  const proposal = await findProposal(ctx, project.id, number);
  if (proposal.status !== "open") throw new DomainError("conflict", "Proposal #{number} was already closed.", undefined, { number });
  const [updated] = await ctx.db
    .update(proposals)
    .set({ status: "rejected", reviewerId: actor.userId, reviewNote: note ?? null, closedAt: new Date() })
    .where(and(eq(proposals.id, proposal.id), eq(proposals.status, "open")))
    .returning();
  if (!updated) throw new DomainError("conflict", "Someone reviewed this proposal first.");
  await audit(ctx, {
    action: "proposal.declined",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "proposal",
    targetId: updated.id,
    metadata: { number, title: updated.title, origin: updated.origin },
  });
  return updated;
}

export async function withdrawProposal(ctx: Ctx, slug: string, number: number) {
  const { project } = await loadProject(ctx, slug);
  const actor = requireActor(ctx.actor);
  const proposal = await findProposal(ctx, project.id, number);
  if (proposal.authorId !== actor.userId) throw new DomainError("forbidden", "Only the author can withdraw a proposal.");
  if (proposal.status !== "open") throw new DomainError("conflict", "Proposal #{number} was already closed.", undefined, { number });
  const [updated] = await ctx.db
    .update(proposals)
    .set({ status: "withdrawn", closedAt: new Date() })
    .where(and(eq(proposals.id, proposal.id), eq(proposals.status, "open")))
    .returning();
  return updated;
}
