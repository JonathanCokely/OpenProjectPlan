import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n/locales";
import type { PlanSection } from "@/lib/sections";
import type { Database } from "../db";
import { contentTranslations, documents, milestones, policyItems, projects, revisions, tasks } from "../db/schema";
import { getMachineTranslator } from "../translation";
import { TranslationCutOffError, type MachineTranslator, type TranslationItem, type TranslationRequest } from "../translation/types";
import { audit } from "./audit";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { requirePermission } from "./permissions";
import { loadProject, setTranslationHook, type Project } from "./projects";

// The translation cache. Whenever a project's text changes (plan saved, proposal merged,
// details or roadmap edited), an AI agent translates what changed into the site's other
// languages, after the response is sent. Pages show the cached translation for every
// piece whose source hasn't changed since, and the original for anything still waiting.

export type TranslationRow = typeof contentTranslations.$inferSelect;
type Items = TranslationRow["items"];

/** Translate in pieces of about this many characters, so each request finishes quickly. */
const CHUNK_CHARS = 18_000;
const CHUNK_ITEMS = 60;
/** A job that started this long ago and never finished is considered dead and can be retried. */
const STALE_JOB_MS = 10 * 60 * 1000;
/** Don't queue the same project twice within this window. */
const REQUEUE_AFTER_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 5;
/** Rounds of "translate what's new, then check again" in one run. */
const MAX_PASSES = 3;

export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("base64url").slice(0, 16);
}

/** Everything on a project page that people wrote, as items with stable keys. */
export async function collectSource(db: Database, project: Pick<Project, "id" | "title" | "summary" | "contactPrompt">): Promise<TranslationItem[]> {
  const items: TranslationItem[] = [];
  const add = (key: string, text: string | null | undefined, format: TranslationItem["format"] = "plain") => {
    if (text && text.trim()) items.push({ key, text, format });
  };
  add("title", project.title);
  add("summary", project.summary);
  add("contactPrompt", project.contactPrompt);

  const [head] = await db
    .select({ sections: revisions.sections })
    .from(documents)
    .innerJoin(revisions, eq(revisions.id, documents.headRevisionId))
    .where(and(eq(documents.projectId, project.id), eq(documents.kind, "plan")))
    .limit(1);
  for (const section of (head?.sections ?? []) as PlanSection[]) {
    add(`section:${section.id}:title`, section.title);
    add(`section:${section.id}:body`, section.body, "markdown");
  }

  const [milestoneRows, taskRows, policyRows] = await Promise.all([
    db.select().from(milestones).where(eq(milestones.projectId, project.id)).orderBy(asc(milestones.position)),
    db.select().from(tasks).where(eq(tasks.projectId, project.id)).orderBy(asc(tasks.position)),
    db.select().from(policyItems).where(eq(policyItems.projectId, project.id)),
  ]);
  for (const m of milestoneRows) {
    add(`milestone:${m.id}:title`, m.title);
    add(`milestone:${m.id}:description`, m.description);
  }
  for (const t of taskRows) add(`task:${t.id}:title`, t.title);
  for (const p of policyRows) {
    add(`policy:${p.id}:title`, p.title);
    add(`policy:${p.id}:jurisdiction`, p.jurisdiction);
    add(`policy:${p.id}:impact`, p.impact);
  }
  return items;
}

/** Items that need translating: new or changed since the cached translation. */
export function pendingItems(source: TranslationItem[], cached: Items): TranslationItem[] {
  return source.filter((item) => cached[item.key]?.hash !== hashText(item.text));
}

async function loadRow(db: Database, projectId: string, locale: Locale) {
  const [row] = await db
    .select()
    .from(contentTranslations)
    .where(and(eq(contentTranslations.projectId, projectId), eq(contentTranslations.locale, locale)))
    .limit(1);
  return row ?? null;
}

const targetLocales = (project: Pick<Project, "language">): Locale[] =>
  LOCALES.filter((locale) => locale !== (isLocale(project.language) ? project.language : "en"));

/**
 * Marks a project's translations as needing work and, when the request can run work
 * after its response, starts the agent. Cheap when nothing changed.
 */
export async function queueTranslations(ctx: Ctx, projectId: string, options: { force?: boolean } = {}): Promise<void> {
  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project || !project.autoTranslate) return;
  const source = await collectSource(ctx.db, project);
  const translator = ctx.translator === undefined ? getMachineTranslator() : ctx.translator;

  for (const locale of targetLocales(project)) {
    const row = await loadRow(ctx.db, project.id, locale);
    const sameSource = row?.sourceLocale === project.language;
    const cached = sameSource ? (row?.items ?? {}) : {};
    const todo = pendingItems(source, cached);
    const extra = Object.keys(cached).some((key) => !source.some((item) => item.key === key));
    if (!options.force && row && sameSource && todo.length === 0) {
      if (row.status !== "ready" || extra) {
        await ctx.db
          .update(contentTranslations)
          .set({ status: "ready", items: pruned(cached, source), error: null, completedAt: new Date() })
          .where(eq(contentTranslations.id, row.id));
      }
      continue;
    }
    const recentlyQueued = row && row.status === "pending" && Date.now() - row.requestedAt.getTime() < REQUEUE_AFTER_MS;
    if (row) {
      await ctx.db
        .update(contentTranslations)
        .set({
          status: "pending",
          sourceLocale: project.language,
          items: sameSource ? cached : {},
          error: null,
          ...(recentlyQueued && !options.force ? {} : { requestedAt: new Date(), attempts: 0 }),
        })
        .where(eq(contentTranslations.id, row.id));
    } else {
      await ctx.db
        .insert(contentTranslations)
        .values({ projectId: project.id, locale, sourceLocale: project.language, status: "pending" })
        .onConflictDoNothing();
    }
    if (translator && ctx.schedule && (!recentlyQueued || options.force)) {
      const db = ctx.db;
      ctx.schedule(() => runTranslation(db, project.id, locale, translator).then(() => undefined));
    }
  }
}

function pruned(items: Items, source: TranslationItem[]): Items {
  const keys = new Set(source.map((item) => item.key));
  return Object.fromEntries(Object.entries(items).filter(([key]) => keys.has(key)));
}

function chunk(items: TranslationItem[]): TranslationItem[][] {
  const chunks: TranslationItem[][] = [];
  let current: TranslationItem[] = [];
  let size = 0;
  for (const item of items) {
    if (current.length > 0 && (size + item.text.length > CHUNK_CHARS || current.length >= CHUNK_ITEMS)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += item.text.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** Translates a piece; when the answer is cut off, tries again in two halves. */
async function translateInHalves(translator: MachineTranslator, request: TranslationRequest): Promise<Record<string, string>> {
  try {
    return await translator.translate(request);
  } catch (error) {
    if (!(error instanceof TranslationCutOffError) || request.items.length < 2) throw error;
    const middle = Math.ceil(request.items.length / 2);
    const first = await translateInHalves(translator, { ...request, items: request.items.slice(0, middle) });
    const second = await translateInHalves(translator, { ...request, items: request.items.slice(middle) });
    return { ...first, ...second };
  }
}

/**
 * Translates whatever is missing for one project and language. Claims the row first,
 * so two workers never translate the same project at once, and saves after every
 * piece, so a timeout loses little. Returns the final status.
 */
export async function runTranslation(db: Database, projectId: string, locale: Locale, translator: MachineTranslator) {
  const staleBefore = new Date(Date.now() - STALE_JOB_MS);
  const [claimed] = await db
    .update(contentTranslations)
    .set({ startedAt: new Date(), attempts: sql`${contentTranslations.attempts} + 1` })
    .where(
      and(
        eq(contentTranslations.projectId, projectId),
        eq(contentTranslations.locale, locale),
        or(isNull(contentTranslations.startedAt), lt(contentTranslations.startedAt, staleBefore)),
      ),
    )
    .returning();
  if (!claimed) return "busy" as const;

  try {
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project || !project.autoTranslate) {
      await db.update(contentTranslations).set({ startedAt: null }).where(eq(contentTranslations.id, claimed.id));
      return "skipped" as const;
    }
    const from: Locale = isLocale(project.language) ? project.language : "en";
    let source = await collectSource(db, project);
    let items: Items = claimed.sourceLocale === project.language ? pruned(claimed.items ?? {}, source) : {};
    const context = `Project: ${project.title}${project.neighborhood ? ` (${project.neighborhood})` : ""}`;

    // People may keep editing while the agent works (a second save a few seconds after
    // the first doesn't start another run), so look again for new text after each pass.
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const todo = pendingItems(source, items);
      if (todo.length === 0) break;
      for (const piece of chunk(todo)) {
        const translated = await translateInHalves(translator, { from, to: locale, items: piece, context });
        for (const item of piece) {
          const text = translated[item.key];
          if (typeof text === "string") items = { ...items, [item.key]: { hash: hashText(item.text), text } };
        }
        await db.update(contentTranslations).set({ items, sourceLocale: project.language }).where(eq(contentTranslations.id, claimed.id));
      }
      const [latest] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!latest || latest.language !== project.language) break;
      source = await collectSource(db, latest);
      items = pruned(items, source);
    }

    const complete = pendingItems(source, items).length === 0;
    await db
      .update(contentTranslations)
      .set({
        items,
        sourceLocale: project.language,
        status: complete ? "ready" : "failed",
        error: complete ? null : "Some parts weren't translated. They'll be retried.",
        model: translator.model,
        startedAt: null,
        completedAt: new Date(),
      })
      .where(eq(contentTranslations.id, claimed.id));
    return complete ? ("ready" as const) : ("failed" as const);
  } catch (error) {
    await db
      .update(contentTranslations)
      .set({
        status: "failed",
        error: (error instanceof Error ? error.message : String(error)).slice(0, 500),
        startedAt: null,
        completedAt: new Date(),
      })
      .where(eq(contentTranslations.id, claimed.id));
    console.error("[translation]", projectId, locale, error);
    return "failed" as const;
  }
}

/**
 * Works through translations that are waiting or failed (with backoff). Called by the
 * daily cron job and by site admins; the website normally translates right after a change.
 */
export async function runPendingTranslations(db: Database, translator: MachineTranslator, options: { limit?: number } = {}) {
  const rows = await db
    .select({ projectId: contentTranslations.projectId, locale: contentTranslations.locale, status: contentTranslations.status, attempts: contentTranslations.attempts })
    .from(contentTranslations)
    .where(or(eq(contentTranslations.status, "pending"), and(eq(contentTranslations.status, "failed"), lt(contentTranslations.attempts, MAX_ATTEMPTS))))
    .orderBy(asc(contentTranslations.requestedAt))
    .limit(options.limit ?? 20);
  const results: Array<{ projectId: string; locale: string; result: string }> = [];
  for (const row of rows) {
    if (!isLocale(row.locale)) continue;
    results.push({ projectId: row.projectId, locale: row.locale, result: await runTranslation(db, row.projectId, row.locale, translator) });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export type Localizer = {
  /** True when the reader's language differs from the plan's (a translation applies). */
  active: boolean;
  sourceLocale: Locale;
  locale: Locale;
  status: "ready" | "partial" | "pending" | "failed" | "off" | "unavailable";
  translatedAt: Date | null;
  model: string | null;
  /** How many pieces are still showing in the original language. */
  missing: number;
  /** The translation of a piece if it's current, otherwise the original. */
  text(key: string, original: string): string;
  /** True when `text()` returned a translation for this piece. */
  isTranslated(key: string, original: string): boolean;
};

const identity = (project: Pick<Project, "language">, locale: Locale, status: Localizer["status"] = "ready"): Localizer => ({
  active: false,
  sourceLocale: isLocale(project.language) ? project.language : "en",
  locale,
  status,
  translatedAt: null,
  model: null,
  missing: 0,
  text: (_key, original) => original,
  isTranslated: () => false,
});

/**
 * How to show a project's text in `locale`. When a translation is missing or behind,
 * queues the agent (at most every couple of minutes) so the next visit has it.
 */
export async function getLocalizer(ctx: Ctx, project: Project, locale: Locale, options: { original?: boolean } = {}): Promise<Localizer> {
  const sourceLocale: Locale = isLocale(project.language) ? project.language : "en";
  if (locale === sourceLocale) return identity(project, locale);
  if (options.original) return { ...identity(project, locale), active: true, status: "off" };
  if (!project.autoTranslate) return { ...identity(project, locale), active: true, status: "off" };

  const row = await loadRow(ctx.db, project.id, locale);
  const items: Items = row && row.sourceLocale === project.language ? row.items : {};
  const source = await collectSource(ctx.db, project);
  const missing = pendingItems(source, items).length;
  const translator = ctx.translator === undefined ? getMachineTranslator() : ctx.translator;

  if (missing > 0 && translator && (!row || row.status !== "pending" || Date.now() - row.requestedAt.getTime() > REQUEUE_AFTER_MS)) {
    await queueTranslations(ctx, project.id);
  }

  const current = (key: string, original: string) => {
    const cached = items[key];
    return cached && cached.hash === hashText(original) ? cached.text : null;
  };
  return {
    active: true,
    sourceLocale,
    locale,
    status: !translator && missing > 0 ? "unavailable" : missing === 0 ? "ready" : Object.keys(items).length > 0 ? "partial" : row?.status === "failed" ? "failed" : "pending",
    translatedAt: row?.completedAt ?? null,
    model: row?.model ?? null,
    missing,
    text: (key, original) => current(key, original) ?? original,
    isTranslated: (key, original) => current(key, original) !== null,
  };
}

/**
 * Translated titles and summaries for a list of projects (cards on the home page,
 * dashboard, and organization pages). Only current translations are returned.
 */
export async function getListTranslations(
  db: Database,
  rows: Array<{ id: string; title: string; summary: string; language: string }>,
  locale: Locale,
): Promise<Map<string, { title?: string; summary?: string }>> {
  const needed = rows.filter((row) => row.language !== locale);
  const result = new Map<string, { title?: string; summary?: string }>();
  if (needed.length === 0) return result;
  const cached = await db
    .select({ projectId: contentTranslations.projectId, items: contentTranslations.items, sourceLocale: contentTranslations.sourceLocale })
    .from(contentTranslations)
    .where(and(eq(contentTranslations.locale, locale), inArray(contentTranslations.projectId, needed.map((row) => row.id))));
  for (const row of needed) {
    const entry = cached.find((c) => c.projectId === row.id && c.sourceLocale === row.language);
    if (!entry) continue;
    const pick = (key: string, original: string) => {
      const item = entry.items[key];
      return item && original && item.hash === hashText(original) ? item.text : undefined;
    };
    result.set(row.id, { title: pick("title", row.title), summary: pick("summary", row.summary) });
  }
  return result;
}

/** Status for the project settings page. */
export async function getTranslationStatus(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, loaded.access);
  const source = await collectSource(ctx.db, loaded.project);
  const translator = ctx.translator === undefined ? getMachineTranslator() : ctx.translator;
  const languages = [];
  for (const locale of targetLocales(loaded.project)) {
    const row = await loadRow(ctx.db, loaded.project.id, locale);
    const items = row && row.sourceLocale === loaded.project.language ? row.items : {};
    languages.push({
      locale,
      status: row?.status ?? null,
      missing: pendingItems(source, items).length,
      total: source.length,
      translatedAt: row?.completedAt ?? null,
      model: row?.model ?? null,
      error: row?.error ?? null,
      running: Boolean(row?.startedAt && Date.now() - row.startedAt.getTime() < STALE_JOB_MS),
    });
  }
  return { ...loaded, configured: Boolean(translator), languages };
}

/** "Translate now" on the settings page. */
export async function requestTranslation(ctx: Ctx, slug: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  if (!project.autoTranslate) throw new DomainError("invalid", "Automatic translation is off for this project.");
  const translator = ctx.translator === undefined ? getMachineTranslator() : ctx.translator;
  if (!translator) throw new DomainError("unavailable", "Translation isn't set up on this site yet (ANTHROPIC_API_KEY).");
  await queueTranslations(ctx, project.id, { force: true });
  await audit(ctx, { action: "project.translation_requested", projectId: project.id, projectTitle: project.title, organizationId: project.organizationId });
}

// Every change to a project's text (projects.ts, plan.ts, proposals.ts, roadmap.ts) calls this.
setTranslationHook((ctx, projectId) => queueTranslations(ctx, projectId));
