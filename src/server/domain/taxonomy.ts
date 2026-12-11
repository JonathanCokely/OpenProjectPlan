import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  CATEGORY_ICON_NAMES,
  DETAIL_FIELD_TYPES,
  STAGE_TONES,
  TERM_KINDS,
  type CategoryIconName,
  type DetailFieldType,
  type StageTone,
  type TermKind,
  type TermStatus,
} from "@/lib/constants";
import type { Locale } from "@/lib/i18n/locales";
import type { Database } from "../db";
import { organizationMembers, projects, taxonomyTerms } from "../db/schema";
import { audit } from "./audit";
import type { Actor, Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requireActor, requirePersonOnWeb } from "./permissions";

export type Term = typeof taxonomyTerms.$inferSelect;

/** A term ready to show: label in the reader's language, plus what the UI needs to draw it. */
export type TermView = {
  id: string;
  kind: TermKind;
  key: string;
  label: string;
  status: TermStatus;
  organizationId: string | null;
  builtIn: boolean;
  tone: StageTone;
  icon: CategoryIconName;
  fieldType: DetailFieldType;
  options: string[];
  description: string;
};

export type Taxonomy = {
  categories: TermView[];
  stages: TermView[];
  neighborhoods: TermView[];
  details: TermView[];
  /** Every known term (including ones waiting for approval), for showing a project's own values. */
  byKey: Map<string, TermView>;
};

const NEW_TERM_MAX = 60;

/** "Community Garden!" → "community-garden". Keys are stable even if the label is renamed later. */
export function termKey(label: string): string {
  const key = label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return key || "term";
}

export function normalizeLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim().slice(0, NEW_TERM_MAX);
}

const lookupKey = (kind: TermKind, key: string) => `${kind}:${key}`;

export function toTermView(term: Term, locale: Locale = "en"): TermView {
  return {
    id: term.id,
    kind: term.kind,
    key: term.key,
    label: term.labels?.[locale] || term.label,
    status: term.status,
    organizationId: term.organizationId,
    builtIn: term.builtIn,
    tone: (STAGE_TONES as readonly string[]).includes(term.tone ?? "") ? (term.tone as StageTone) : "neutral",
    icon: (CATEGORY_ICON_NAMES as readonly string[]).includes(term.icon ?? "") ? (term.icon as CategoryIconName) : "shapes",
    fieldType: (DETAIL_FIELD_TYPES as readonly string[]).includes(term.fieldType ?? "") ? (term.fieldType as DetailFieldType) : "text",
    options: term.options ?? [],
    description: term.description,
  };
}

/**
 * Terms that apply to a project or a form: everyone's terms plus, for an organization's
 * projects, the organization's own. Rejected terms are left out.
 */
export async function loadTerms(db: Database, organizationIds: Array<string | null | undefined> = []): Promise<Term[]> {
  const orgIds = organizationIds.filter((id): id is string => Boolean(id));
  const scope = orgIds.length ? or(isNull(taxonomyTerms.organizationId), inArray(taxonomyTerms.organizationId, orgIds)) : isNull(taxonomyTerms.organizationId);
  return db
    .select()
    .from(taxonomyTerms)
    .where(and(scope, sql`${taxonomyTerms.status} <> 'rejected'`))
    .orderBy(asc(taxonomyTerms.position), asc(taxonomyTerms.label));
}

/**
 * Lists for forms and filters. Only approved terms are offered to everyone; `keep`
 * adds the values a project already has (which may still be waiting for approval).
 */
export function buildTaxonomy(
  terms: Term[],
  options: { locale?: Locale; keep?: { category?: string | null; stage?: string | null; neighborhood?: string | null; details?: string[] } } = {},
): Taxonomy {
  const locale = options.locale ?? "en";
  const byKey = new Map<string, TermView>();
  // Organization terms win over everyone's term with the same key.
  for (const term of [...terms].sort((a, b) => Number(Boolean(a.organizationId)) - Number(Boolean(b.organizationId)))) {
    byKey.set(lookupKey(term.kind, term.kind === "neighborhood" ? term.label.toLowerCase() : term.key), toTermView(term, locale));
  }
  const keep = options.keep ?? {};
  const listed = (kind: TermKind, kept: Array<string | null | undefined>) => {
    const keepSet = new Set(kept.filter(Boolean).map((value) => (kind === "neighborhood" ? value!.toLowerCase() : value!)));
    const seen = new Set<string>();
    return [...byKey.entries()]
      .filter(([key, view]) => key.startsWith(`${kind}:`) && (view.status === "approved" || keepSet.has(key.slice(kind.length + 1))))
      .map(([, view]) => view)
      .filter((view) => !seen.has(view.key) && seen.add(view.key));
  };
  return {
    categories: listed("category", [keep.category]),
    stages: listed("stage", [keep.stage]),
    neighborhoods: listed("neighborhood", [keep.neighborhood]),
    details: listed("detail", keep.details ?? []),
    byKey,
  };
}

/** A term for a project's value, or a stand-in when it's unknown (so pages never break). */
export function resolveTerm(taxonomy: Pick<Taxonomy, "byKey">, kind: TermKind, value: string): TermView {
  const found = taxonomy.byKey.get(lookupKey(kind, kind === "neighborhood" ? value.toLowerCase() : value));
  if (found) return found;
  return {
    id: "",
    kind,
    key: value,
    label: value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
    status: "approved",
    organizationId: null,
    builtIn: false,
    tone: "neutral",
    icon: "shapes",
    fieldType: "text",
    options: [],
    description: "",
  };
}

type KeepValues = NonNullable<NonNullable<Parameters<typeof buildTaxonomy>[1]>["keep"]>;

/** A term as the project form needs it (plain data, safe to send to the browser). */
export type FormTermData = {
  key: string;
  label: string;
  status: TermStatus;
  organizationId: string | null;
  fieldType: DetailFieldType;
  options: string[];
};

/**
 * Lists for the create and edit forms. Unlike buildTaxonomy, terms from several organizations
 * are kept apart, so the form can show the right lists for whichever owner is chosen.
 */
export async function getFormTaxonomy(
  db: Database,
  options: { organizationIds?: Array<string | null | undefined>; locale?: Locale; keep?: KeepValues } = {},
): Promise<Record<"categories" | "stages" | "neighborhoods" | "details", FormTermData[]>> {
  const terms = await loadTerms(db, options.organizationIds ?? []);
  const keep = options.keep ?? {};
  const kept = (term: Term) => {
    if (term.kind === "category") return term.key === keep.category;
    if (term.kind === "stage") return term.key === keep.stage;
    if (term.kind === "neighborhood") return Boolean(keep.neighborhood) && term.label.toLowerCase() === keep.neighborhood!.trim().toLowerCase();
    return (keep.details ?? []).includes(term.key);
  };
  const pick = (kind: TermKind) =>
    terms
      .filter((term) => term.kind === kind && (term.status === "approved" || kept(term)))
      .map((term): FormTermData => {
        const view = toTermView(term, options.locale);
        return {
          key: view.key,
          label: view.label,
          status: view.status,
          organizationId: view.organizationId,
          fieldType: view.fieldType,
          options: view.options,
        };
      });
  return { categories: pick("category"), stages: pick("stage"), neighborhoods: pick("neighborhood"), details: pick("detail") };
}

export async function getTaxonomy(db: Database, options: { organizationId?: string | null; locale?: Locale; keep?: KeepValues } = {}) {
  return buildTaxonomy(await loadTerms(db, [options.organizationId]), { locale: options.locale, keep: options.keep });
}

// ---------------------------------------------------------------------------
// Adding terms while creating or editing a project
// ---------------------------------------------------------------------------

async function isOrgAdmin(db: Database, userId: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ role: organizationMembers.role })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.userId, userId)))
    .limit(1);
  return row?.role === "owner" || row?.role === "admin";
}

/** Site admins approve everyone's terms; an organization's admins approve its own. */
export async function canReviewTerms(db: Database, actor: Actor | null, organizationId: string | null): Promise<boolean> {
  if (!actor || actor.isGuest || actor.via !== "web") return false;
  if (!organizationId) return Boolean(actor.isSiteAdmin);
  return Boolean(actor.isSiteAdmin) || (await isOrgAdmin(db, actor.userId, organizationId));
}

/**
 * Finds the term with this label, or adds it. New terms wait for approval unless the
 * person adding them is allowed to approve them; either way the project can use it now.
 */
export async function ensureTerm(
  ctx: Ctx,
  kind: TermKind,
  rawLabel: string,
  options: { organizationId?: string | null; fieldType?: DetailFieldType } = {},
): Promise<Term> {
  const actor = requireActor(ctx.actor);
  const label = normalizeLabel(rawLabel);
  if (label.length < 2) throw new DomainError("invalid", "New names need at least 2 characters.");
  const organizationId = options.organizationId ?? null;
  const key = termKey(label);
  const scope = organizationId ? eq(taxonomyTerms.organizationId, organizationId) : isNull(taxonomyTerms.organizationId);

  // Reuse an existing term in this scope or everyone's (matching key or label).
  const existing = await ctx.db
    .select()
    .from(taxonomyTerms)
    .where(
      and(
        eq(taxonomyTerms.kind, kind),
        or(scope, isNull(taxonomyTerms.organizationId)),
        or(eq(taxonomyTerms.key, key), sql`lower(${taxonomyTerms.label}) = lower(${label})`),
      ),
    );
  const usable = existing.find((term) => term.status !== "rejected");
  if (usable) return usable;
  if (existing.length > 0) {
    throw new DomainError("invalid", "“{label}” was declined by an admin. Choose one from the list.", undefined, { label });
  }

  const approved = await canReviewTerms(ctx.db, actor, organizationId);
  const [created] = await ctx.db
    .insert(taxonomyTerms)
    .values({
      kind,
      key,
      label,
      organizationId,
      status: approved ? "approved" : "pending",
      tone: kind === "stage" ? "neutral" : null,
      icon: kind === "category" ? "shapes" : null,
      fieldType: kind === "detail" ? (options.fieldType ?? "text") : null,
      position: 500,
      createdById: actor.userId,
      reviewedById: approved ? actor.userId : null,
      reviewedAt: approved ? new Date() : null,
    })
    .onConflictDoNothing()
    .returning();
  if (!created) {
    // Someone added the same term a moment ago.
    const [raced] = await ctx.db
      .select()
      .from(taxonomyTerms)
      .where(and(eq(taxonomyTerms.kind, kind), scope, eq(taxonomyTerms.key, key)))
      .limit(1);
    if (!raced) throw new DomainError("conflict", "Couldn't add that. Please try again.");
    return raced;
  }
  await audit(ctx, {
    action: "term.created",
    organizationId,
    targetType: "term",
    targetId: created.id,
    metadata: { kind, label, status: created.status },
  });
  return created;
}

/** Checks a project's category or stage against the terms it may use. */
export function requireTermKey(terms: Term[], kind: "category" | "stage", key: string, organizationId: string | null): Term {
  const term = terms.find(
    (t) => t.kind === kind && t.key === key && t.status !== "rejected" && (t.organizationId === null || t.organizationId === organizationId),
  );
  if (!term) {
    throw new DomainError("invalid", kind === "category" ? "Choose a category from the list." : "Choose a stage from the list.");
  }
  return term;
}

const detailValueSchemas: Record<DetailFieldType, z.ZodType<string>> = {
  text: z.string().trim().max(200, "Keep details under 200 characters."),
  number: z
    .string()
    .trim()
    .regex(/^-?\d{1,12}(\.\d{1,4})?$/, "Use a number, like 4500 or 12.5."),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  url: z
    .string()
    .trim()
    .url("Use a full link, starting with https://")
    .max(500)
    .refine((value) => /^https?:\/\//i.test(value), "Use a full link, starting with https://"),
  select: z.string().trim().max(120),
};

/**
 * Validates detail values against their fields. Empty values are dropped, unknown
 * fields are refused, and choice fields only accept their choices.
 */
export function validateDetails(terms: Term[], details: Record<string, string>, organizationId: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(details)) {
    const value = (raw ?? "").trim();
    if (!value) continue;
    const field = terms.find(
      (t) => t.kind === "detail" && t.key === key && t.status !== "rejected" && (t.organizationId === null || t.organizationId === organizationId),
    );
    if (!field) throw new DomainError("invalid", "That detail field isn't available for this project.");
    const view = toTermView(field);
    const parsed = parseInput(detailValueSchemas[view.fieldType], value);
    if (view.fieldType === "select" && view.options.length > 0 && !view.options.includes(parsed)) {
      throw new DomainError("invalid", "Choose one of the options for “{label}”.", undefined, { label: field.label });
    }
    result[key] = parsed;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Reviewing and managing terms (site admins; organization admins for their own)
// ---------------------------------------------------------------------------

export const termEditInput = z.object({
  label: z.string().trim().min(2, "Use at least 2 characters").max(NEW_TERM_MAX).optional(),
  labelEs: z.string().trim().max(NEW_TERM_MAX).optional(),
  labelEn: z.string().trim().max(NEW_TERM_MAX).optional(),
  description: z.string().trim().max(500).optional(),
  tone: z.enum(STAGE_TONES).optional(),
  icon: z.enum(CATEGORY_ICON_NAMES).optional(),
  fieldType: z.enum(DETAIL_FIELD_TYPES).optional(),
  /** One choice per line. */
  options: z.string().max(4000).optional(),
  position: z.coerce.number().int().min(0).max(10_000).optional(),
});

export const newTermInput = termEditInput.extend({
  kind: z.enum(TERM_KINDS),
  label: z.string().trim().min(2, "Use at least 2 characters").max(NEW_TERM_MAX),
});

async function loadTermForReview(ctx: Ctx, termId: string): Promise<{ term: Term; actor: Actor }> {
  const actor = requirePersonOnWeb(ctx.actor);
  const [term] = await ctx.db.select().from(taxonomyTerms).where(eq(taxonomyTerms.id, termId)).limit(1);
  if (!term) throw new DomainError("not_found", "That term no longer exists.");
  if (!(await canReviewTerms(ctx.db, actor, term.organizationId))) {
    throw new DomainError("forbidden", "Only site admins (or this organization's admins) can change these lists.");
  }
  return { term, actor };
}

function parseOptions(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  return [...new Set(raw.split(/\r?\n/).map((line) => normalizeLabel(line)).filter(Boolean))].slice(0, 100);
}

function editValues(input: z.output<typeof termEditInput>, current?: Term) {
  const labels = { ...(current?.labels ?? {}) };
  if (input.labelEs !== undefined) {
    if (input.labelEs) labels.es = input.labelEs;
    else delete labels.es;
  }
  if (input.labelEn !== undefined) {
    if (input.labelEn) labels.en = input.labelEn;
    else delete labels.en;
  }
  return {
    ...(input.label !== undefined && { label: normalizeLabel(input.label) }),
    labels,
    ...(input.description !== undefined && { description: input.description }),
    ...(input.tone !== undefined && { tone: input.tone }),
    ...(input.icon !== undefined && { icon: input.icon }),
    ...(input.fieldType !== undefined && { fieldType: input.fieldType }),
    ...(input.options !== undefined && { options: parseOptions(input.options) }),
    ...(input.position !== undefined && { position: input.position }),
  };
}

/** Adds an approved term directly (admins). */
export async function createTerm(ctx: Ctx, rawInput: Record<string, unknown>, organizationId: string | null = null): Promise<Term> {
  const actor = requirePersonOnWeb(ctx.actor);
  if (!(await canReviewTerms(ctx.db, actor, organizationId))) {
    throw new DomainError("forbidden", "Only site admins (or this organization's admins) can change these lists.");
  }
  const input = parseInput(newTermInput, rawInput);
  const label = normalizeLabel(input.label);
  const [created] = await ctx.db
    .insert(taxonomyTerms)
    .values({
      kind: input.kind,
      key: termKey(label),
      label,
      organizationId,
      status: "approved",
      tone: input.kind === "stage" ? (input.tone ?? "neutral") : null,
      icon: input.kind === "category" ? (input.icon ?? "shapes") : null,
      fieldType: input.kind === "detail" ? (input.fieldType ?? "text") : null,
      ...editValues({ ...input, label: undefined }),
      createdById: actor.userId,
      reviewedById: actor.userId,
      reviewedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  if (!created) throw new DomainError("conflict", "There's already one with that name. Edit it instead.");
  await audit(ctx, { action: "term.created", organizationId, targetType: "term", targetId: created.id, metadata: { kind: input.kind, label, status: "approved" } });
  return created;
}

export async function updateTerm(ctx: Ctx, termId: string, rawInput: Record<string, unknown>): Promise<Term> {
  const { term } = await loadTermForReview(ctx, termId);
  const input = parseInput(termEditInput, rawInput);
  const values = editValues(input, term);
  const [updated] = await ctx.db.update(taxonomyTerms).set(values).where(eq(taxonomyTerms.id, term.id)).returning();
  // Neighborhoods are stored on projects by name, so a rename carries over.
  if (term.kind === "neighborhood" && values.label && values.label !== term.label) {
    await ctx.db
      .update(projects)
      .set({ neighborhood: values.label })
      .where(
        and(
          sql`lower(${projects.neighborhood}) = lower(${term.label})`,
          term.organizationId ? eq(projects.organizationId, term.organizationId) : undefined,
        ),
      );
  }
  await audit(ctx, {
    action: "term.updated",
    organizationId: term.organizationId,
    targetType: "term",
    targetId: term.id,
    metadata: { kind: term.kind, label: updated.label, previousLabel: term.label },
  });
  return updated;
}

/** Approve (it joins everyone's lists) or decline (it leaves the lists; projects keep their value). */
export async function reviewTerm(ctx: Ctx, termId: string, decision: "approve" | "decline", rawEdits: Record<string, unknown> = {}): Promise<Term> {
  const { term, actor } = await loadTermForReview(ctx, termId);
  const edits = editValues(parseInput(termEditInput, rawEdits), term);
  const [updated] = await ctx.db
    .update(taxonomyTerms)
    .set({ ...edits, status: decision === "approve" ? "approved" : "rejected", reviewedById: actor.userId, reviewedAt: new Date() })
    .where(eq(taxonomyTerms.id, term.id))
    .returning();
  await audit(ctx, {
    action: decision === "approve" ? "term.approved" : "term.declined",
    organizationId: term.organizationId,
    targetType: "term",
    targetId: term.id,
    metadata: { kind: term.kind, label: updated.label },
  });
  return updated;
}

/**
 * Folds one term into another: every project using `fromId` moves to `intoId`, and
 * `fromId` is declined. For duplicates like "Lykins neighborhood" and "Lykins".
 */
export async function mergeTerm(ctx: Ctx, fromId: string, intoId: string): Promise<{ moved: number }> {
  const { term: from, actor } = await loadTermForReview(ctx, fromId);
  const { term: into } = await loadTermForReview(ctx, intoId);
  if (from.id === into.id) throw new DomainError("invalid", "Choose a different term to merge into.");
  if (from.kind !== into.kind) throw new DomainError("invalid", "Terms can only merge into the same kind of term.");
  if (into.status === "rejected") throw new DomainError("invalid", "Merge into a term that's still on the list.");

  const moved = await ctx.db.transaction(async (tx) => {
    let rows: Array<{ id: string }> = [];
    const scope: SQL | undefined = from.organizationId ? eq(projects.organizationId, from.organizationId) : undefined;
    if (from.kind === "category") {
      rows = await tx.update(projects).set({ category: into.key }).where(and(eq(projects.category, from.key), scope)).returning({ id: projects.id });
    } else if (from.kind === "stage") {
      rows = await tx.update(projects).set({ stage: into.key }).where(and(eq(projects.stage, from.key), scope)).returning({ id: projects.id });
    } else if (from.kind === "neighborhood") {
      rows = await tx
        .update(projects)
        .set({ neighborhood: into.label })
        .where(and(sql`lower(${projects.neighborhood}) = lower(${from.label})`, scope))
        .returning({ id: projects.id });
    } else {
      // Detail values move to the other field unless the project already has a value there.
      rows = await tx
        .update(projects)
        .set({
          details: sql`(${projects.details} - ${from.key}) || case when ${projects.details} ? ${into.key} then '{}'::jsonb else jsonb_build_object(${into.key}::text, ${projects.details} -> ${from.key}) end`,
        })
        .where(and(sql`${projects.details} ? ${from.key}`, scope))
        .returning({ id: projects.id });
    }
    await tx
      .update(taxonomyTerms)
      .set({ status: "rejected", reviewedById: actor.userId, reviewedAt: new Date() })
      .where(eq(taxonomyTerms.id, from.id));
    return rows.length;
  });
  await audit(ctx, {
    action: "term.merged",
    organizationId: from.organizationId,
    targetType: "term",
    targetId: from.id,
    metadata: { kind: from.kind, from: from.label, into: into.label, projects: moved },
  });
  return { moved };
}

/** Terms for an admin screen, with how many projects use each. */
export async function listTermsForAdmin(ctx: Ctx, options: { organizationId?: string | null; status?: TermStatus } = {}) {
  const actor = requirePersonOnWeb(ctx.actor);
  const organizationId = options.organizationId ?? null;
  if (!(await canReviewTerms(ctx.db, actor, organizationId))) {
    throw new DomainError("forbidden", "Only site admins (or this organization's admins) can change these lists.");
  }
  const rows = await ctx.db
    .select()
    .from(taxonomyTerms)
    .where(
      and(
        organizationId ? eq(taxonomyTerms.organizationId, organizationId) : isNull(taxonomyTerms.organizationId),
        options.status ? eq(taxonomyTerms.status, options.status) : undefined,
      ),
    )
    .orderBy(asc(taxonomyTerms.kind), asc(taxonomyTerms.position), asc(taxonomyTerms.label));

  const usage = await ctx.db
    .select({
      category: projects.category,
      stage: projects.stage,
      neighborhood: sql<string | null>`lower(${projects.neighborhood})`,
      detailKeys: sql<string[]>`coalesce((select array_agg(k) from jsonb_object_keys(${projects.details}) as k), '{}')`,
    })
    .from(projects)
    .where(organizationId ? eq(projects.organizationId, organizationId) : undefined);
  const count = (term: Term) =>
    usage.filter((p) =>
      term.kind === "category"
        ? p.category === term.key
        : term.kind === "stage"
          ? p.stage === term.key
          : term.kind === "neighborhood"
            ? p.neighborhood === term.label.toLowerCase()
            : (p.detailKeys ?? []).includes(term.key),
    ).length;
  return rows.map((term) => ({ ...term, projectCount: count(term) }));
}
