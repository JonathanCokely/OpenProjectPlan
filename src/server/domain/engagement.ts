import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../db";
import { comments, pledges, proposals, user, votes } from "../db/schema";
import { PLEDGE_INTERESTS, readContactDetails, saveContactDetails } from "./contacts";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requireActor, requirePermission } from "./permissions";
import { loadProject, touchProject } from "./projects";
import { commentInput, pledgeInput } from "./schemas";

// Upvotes, comments, and pledges: open to everyone who can see the project,
// including guests with an anonymous session.

export async function toggleVote(ctx: Ctx, slug: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("engage", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const removed = await ctx.db
    .delete(votes)
    .where(and(eq(votes.projectId, project.id), eq(votes.userId, actor.userId)))
    .returning({ userId: votes.userId });
  if (removed.length === 0) {
    await ctx.db.insert(votes).values({ projectId: project.id, userId: actor.userId }).onConflictDoNothing();
  }
  const [{ total }] = await ctx.db.select({ total: count() }).from(votes).where(eq(votes.projectId, project.id));
  return { voted: removed.length === 0, votes: total };
}

export type CommentView = Awaited<ReturnType<typeof listComments>>[number];

/** Project-level discussion when `proposalId` is null, or the discussion on one proposal. */
export async function listComments(db: Database, projectId: string, proposalId: string | null) {
  return db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      origin: comments.origin,
      agentClient: comments.agentClient,
      authorId: comments.authorId,
      authorName: user.name,
      authorIsGuest: user.isAnonymous,
    })
    .from(comments)
    .innerJoin(user, eq(user.id, comments.authorId))
    .where(
      and(
        eq(comments.projectId, projectId),
        eq(comments.hidden, false),
        proposalId ? eq(comments.proposalId, proposalId) : isNull(comments.proposalId),
      ),
    )
    .orderBy(asc(comments.createdAt))
    .limit(500);
}

export async function addComment(ctx: Ctx, slug: string, rawInput: { body: string; proposalNumber?: number }) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("engage", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const input = parseInput(commentInput, rawInput);

  let proposalId: string | null = null;
  if (input.proposalNumber !== undefined) {
    const [proposal] = await ctx.db
      .select({ id: proposals.id })
      .from(proposals)
      .where(and(eq(proposals.projectId, project.id), eq(proposals.number, input.proposalNumber)))
      .limit(1);
    if (!proposal) throw new DomainError("not_found", `Proposal #${input.proposalNumber} not found.`);
    proposalId = proposal.id;
  }

  const [comment] = await ctx.db
    .insert(comments)
    .values({
      projectId: project.id,
      proposalId,
      authorId: actor.userId,
      body: input.body,
      origin: actor.via === "mcp" ? "agent" : "human",
      agentClient: actor.via === "mcp" ? (actor.clientName ?? actor.clientId ?? "AI agent") : null,
    })
    .returning();
  await touchProject(ctx.db, project.id);
  return comment;
}

/** Owners and maintainers can hide comments (spam, abuse). Hidden comments stay in the database. */
export async function setCommentHidden(ctx: Ctx, slug: string, commentId: string, hidden: boolean) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const [updated] = await ctx.db
    .update(comments)
    .set({ hidden })
    .where(and(eq(comments.id, commentId), eq(comments.projectId, project.id)))
    .returning();
  if (!updated) throw new DomainError("not_found", "Comment not found.");
  return updated;
}

/**
 * A non-binding pledge. Nothing is charged; it records intent so organizers can follow up.
 * Visitors without an account can add their name, email, or phone number
 * (`contactName`, `contactEmail`, `contactPhone`); those go to the organizers' Contacts
 * inbox, never on the public page.
 */
export async function createPledge(ctx: Ctx, slug: string, rawInput: Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("engage", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  if (actor.via === "mcp") throw new DomainError("forbidden", "Pledges are made by people, not agents.");
  const input = parseInput(pledgeInput, rawInput);
  const contact = readContactDetails(rawInput);
  if (contact) await saveContactDetails(ctx, project, access, contact, [PLEDGE_INTERESTS[input.kind]]);
  const [pledge] = await ctx.db
    .insert(pledges)
    .values({
      projectId: project.id,
      userId: actor.userId,
      kind: input.kind,
      amountCents: input.kind === "money" && input.amount !== undefined ? Math.round(input.amount * 100) : null,
      hours: input.kind === "volunteer_hours" ? (input.hours ?? null) : null,
      note: input.note,
      displayName: input.displayName ?? (actor.isGuest ? null : actor.name),
      isPublic: input.isPublic,
    })
    .returning();
  await touchProject(ctx.db, project.id);
  return pledge;
}

export async function getSupportSummary(db: Database, projectId: string, userId: string | null) {
  const [totals] = await db
    .select({
      votes: sql<number>`(select count(*) from ${votes} where ${votes.projectId} = ${projectId})`.mapWith(Number),
      pledgedCents: sql<number>`coalesce(sum(case when ${pledges.kind} = 'money' then ${pledges.amountCents} end), 0)`.mapWith(Number),
      pledgeCount: count(pledges.id),
      volunteerHours: sql<number>`coalesce(sum(${pledges.hours}), 0)`.mapWith(Number),
      supporters: sql<number>`count(distinct ${pledges.userId})`.mapWith(Number),
    })
    .from(pledges)
    .where(eq(pledges.projectId, projectId));
  let hasVoted = false;
  if (userId) {
    const [vote] = await db
      .select({ userId: votes.userId })
      .from(votes)
      .where(and(eq(votes.projectId, projectId), eq(votes.userId, userId)))
      .limit(1);
    hasVoted = Boolean(vote);
  }
  const recentPledges = await db
    .select({
      id: pledges.id,
      kind: pledges.kind,
      amountCents: pledges.amountCents,
      hours: pledges.hours,
      note: pledges.note,
      displayName: pledges.displayName,
      createdAt: pledges.createdAt,
    })
    .from(pledges)
    .where(and(eq(pledges.projectId, projectId), eq(pledges.isPublic, true)))
    .orderBy(desc(pledges.createdAt))
    .limit(12);
  return { ...totals, hasVoted, recentPledges };
}

/** A project's discussion, or one proposal's, newest last. Hidden comments are left out. */
export async function listProjectDiscussion(ctx: Ctx, slug: string, options: { proposalNumber?: number; limit?: number } = {}) {
  const loaded = await loadProject(ctx, slug);
  let proposalId: string | null = null;
  if (options.proposalNumber !== undefined) {
    const [proposal] = await ctx.db
      .select({ id: proposals.id })
      .from(proposals)
      .where(and(eq(proposals.projectId, loaded.project.id), eq(proposals.number, options.proposalNumber)))
      .limit(1);
    if (!proposal) throw new DomainError("not_found", `Proposal #${options.proposalNumber} not found.`);
    proposalId = proposal.id;
  }
  const all = await listComments(ctx.db, loaded.project.id, proposalId);
  const limit = Math.max(1, Math.min(options.limit ?? 50, 200));
  return { ...loaded, comments: all.slice(-limit), total: all.length };
}
