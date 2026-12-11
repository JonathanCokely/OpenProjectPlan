import { and, desc, eq, sql } from "drizzle-orm";
import {
  diffSections,
  hasChanges,
  hasConflictMarkers,
  mergeSections,
  normalizeSections,
  samePlan,
  type PlanSection,
} from "@/lib/sections";
import type { Database } from "../db";
import { documents, proposals, revisions, user } from "../db/schema";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requireActor, requirePermission } from "./permissions";
import { audit } from "./audit";
import { loadProject, requestTranslationHook, touchProject } from "./projects";
import { saveRevisionInput } from "./schemas";

export type Revision = typeof revisions.$inferSelect;
export type PlanDocument = typeof documents.$inferSelect;

export async function getPlanDocument(db: Database, projectId: string): Promise<PlanDocument> {
  const [document] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.projectId, projectId), eq(documents.kind, "plan")))
    .limit(1);
  if (!document) throw new DomainError("not_found", "This project has no plan yet.");
  return document;
}

export async function getRevisionById(db: Database, id: string): Promise<Revision> {
  const [revision] = await db.select().from(revisions).where(eq(revisions.id, id)).limit(1);
  if (!revision) throw new DomainError("not_found", "Revision not found.");
  return revision;
}

export async function getHeadRevision(db: Database, document: PlanDocument): Promise<Revision> {
  if (!document.headRevisionId) throw new DomainError("not_found", "This plan has no revisions yet.");
  return getRevisionById(db, document.headRevisionId);
}

/**
 * Appends a revision and moves the document head. Call inside a transaction,
 * after locking the document row.
 */
export async function appendRevision(
  db: Database,
  document: PlanDocument,
  values: { sections: PlanSection[]; message: string; authorId: string; proposalId?: string },
): Promise<Revision> {
  const [counter] = await db
    .update(documents)
    .set({ revisionSeq: sql`${documents.revisionSeq} + 1` })
    .where(eq(documents.id, document.id))
    .returning({ seq: documents.revisionSeq });
  const [revision] = await db
    .insert(revisions)
    .values({
      documentId: document.id,
      number: counter.seq,
      parentId: document.headRevisionId,
      authorId: values.authorId,
      message: values.message,
      sections: values.sections,
      proposalId: values.proposalId ?? null,
    })
    .returning();
  await db.update(documents).set({ headRevisionId: revision.id }).where(eq(documents.id, document.id));
  return revision;
}

/** The plan at its current revision, or at an older one when `revisionNumber` is given. */
export async function getPlan(ctx: Ctx, slug: string, revisionNumber?: number) {
  const loaded = await loadProject(ctx, slug);
  const document = await getPlanDocument(ctx.db, loaded.project.id);
  const head = await getHeadRevision(ctx.db, document);
  let revision = head;
  if (revisionNumber !== undefined && revisionNumber !== head.number) {
    const [found] = await ctx.db
      .select()
      .from(revisions)
      .where(and(eq(revisions.documentId, document.id), eq(revisions.number, revisionNumber)))
      .limit(1);
    if (!found) throw new DomainError("not_found", `Revision ${revisionNumber} not found.`);
    revision = found;
  }
  return { ...loaded, document, revision, head, isHead: revision.id === head.id };
}

export async function listRevisions(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  const document = await getPlanDocument(ctx.db, loaded.project.id);
  const rows = await ctx.db
    .select({
      id: revisions.id,
      number: revisions.number,
      message: revisions.message,
      createdAt: revisions.createdAt,
      authorName: user.name,
      authorIsGuest: user.isAnonymous,
      proposalNumber: proposals.number,
      proposalOrigin: proposals.origin,
    })
    .from(revisions)
    .innerJoin(user, eq(user.id, revisions.authorId))
    .leftJoin(proposals, eq(proposals.id, revisions.proposalId))
    .where(eq(revisions.documentId, document.id))
    .orderBy(desc(revisions.number));
  return { ...loaded, document, revisions: rows };
}

/** One revision with the section changes it introduced compared with its parent. */
export async function getRevisionChanges(ctx: Ctx, slug: string, revisionNumber: number) {
  const plan = await getPlan(ctx, slug, revisionNumber);
  const parent = plan.revision.parentId ? await getRevisionById(ctx.db, plan.revision.parentId) : null;
  const changes = diffSections(parent?.sections ?? [], plan.revision.sections);
  const [author] = await ctx.db
    .select({ name: user.name, isGuest: user.isAnonymous })
    .from(user)
    .where(eq(user.id, plan.revision.authorId))
    .limit(1);
  return { ...plan, parent, changes, author };
}

/**
 * A direct edit by an owner or maintainer. If someone else saved in the
 * meantime, the two edits are merged section by section; overlapping edits
 * to the same section are a conflict the editor must resolve.
 */
export async function saveRevision(
  ctx: Ctx,
  slug: string,
  rawInput: { sections: Array<Partial<PlanSection>>; message?: string; baseRevisionId: string },
): Promise<Revision> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("editPlan", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const input = parseInput(saveRevisionInput, rawInput);
  const edited = normalizeSections(input.sections);
  if (hasConflictMarkers(edited)) {
    throw new DomainError("invalid", "Resolve the conflict markers before saving.");
  }

  const revision = await ctx.db.transaction(async (tx) => {
    const [document] = await tx
      .select()
      .from(documents)
      .where(and(eq(documents.projectId, project.id), eq(documents.kind, "plan")))
      .for("update");
    if (!document) throw new DomainError("not_found", "This project has no plan yet.");
    const head = await getHeadRevision(tx, document);

    let sections = edited;
    if (input.baseRevisionId !== head.id) {
      const base = await getRevisionById(tx, input.baseRevisionId);
      if (base.documentId !== document.id) throw new DomainError("invalid", "That revision belongs to another plan.");
      const merged = mergeSections(base.sections, head.sections, edited);
      if (merged.conflicts.length > 0) {
        throw new DomainError(
          "conflict",
          "Someone else edited the same sections while you were working. Reload the plan and reapply your changes.",
          { sections: merged.conflicts.map((c) => c.id) },
        );
      }
      sections = merged.sections;
    }

    if (samePlan(sections, head.sections) || !hasChanges(diffSections(head.sections, sections))) {
      throw new DomainError("invalid", "There are no changes to save.");
    }
    return appendRevision(tx, document, {
      sections,
      message: input.message || "Updated the plan",
      authorId: actor.userId,
    });
  });
  await touchProject(ctx.db, project.id);
  await audit(ctx, {
    action: "plan.saved",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "revision",
    targetId: revision.id,
    metadata: { version: revision.number, message: revision.message },
  });
  await requestTranslationHook(ctx, project.id);
  return revision;
}
