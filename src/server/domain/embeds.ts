import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { StageTone } from "@/lib/constants";
import type { Locale } from "@/lib/i18n/locales";
import type { Database } from "../db";
import { embedStats } from "../db/schema";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { getProjectOverview } from "./overview";
import { requirePermission } from "./permissions";
import { loadProject } from "./projects";
import { getLocalizer } from "./translations";

// Embedding a project on other websites: who may embed it, the data the embedded card
// shows, and how often it's seen. Only public projects can be embedded, and only what
// anyone could read on the project page is shown. The card itself is rendered by
// src/server/embed/render.ts and served by src/app/embed/p/[slug]/route.ts.

export type EmbedData = {
  /** The project's id, for counting views (never shown). */
  id: string;
  slug: string;
  title: string;
  summary: string;
  /** True when the title or summary shown is an AI translation. */
  translated: boolean;
  language: string;
  stage: { key: string; label: string; tone: StageTone };
  category: { key: string; label: string };
  neighborhood: string | null;
  city: string | null;
  organization: { name: string; slug: string } | null;
  ownerName: string;
  support: { supporters: number; pledgedCents: number; fundingGoalCents: number | null; volunteerHours: number; openProposals: number };
  roadmap: { tasksDone: number; tasksTotal: number; nextMilestone: { title: string; targetDate: string | null } | null };
  /** The cover image's preview (at most 1600 pixels on its longest side), when there is one. */
  image: { path: string; alt: string; width: number | null; height: number | null } | null;
  contactEnabled: boolean;
  embedDomains: string[];
  updatedAt: Date;
};

/**
 * What an embedded card shows. Public projects only, as anyone (and no AI agent the
 * owners turned away) would see them. Throws `not_found` for anything else, and
 * `forbidden` when the owners turned embedding off.
 */
export async function getEmbedData(ctx: Ctx, slug: string, locale: Locale): Promise<EmbedData> {
  const view: Ctx = { ...ctx, actor: null };
  const overview = await getProjectOverview(view, slug, { locale });
  const { project } = overview;
  if (project.visibility !== "public") throw new DomainError("not_found", "Project not found.");
  if (!project.embedEnabled) throw new DomainError("forbidden", "This project's owners turned off embedding.");
  const localizer = await getLocalizer(view, project, locale);
  const title = localizer.text("title", project.title);
  const summary = localizer.text("summary", project.summary);
  const next = overview.roadmap.milestones.find((milestone) => milestone.tasks.some((task) => task.status !== "done")) ?? null;
  const cover = overview.files.images[0] ?? null;
  return {
    id: project.id,
    slug: project.slug,
    title,
    summary,
    translated: localizer.isTranslated("title", project.title) || localizer.isTranslated("summary", project.summary),
    language: project.language,
    stage: { key: overview.terms.stage.key, label: overview.terms.stage.label, tone: overview.terms.stage.tone },
    category: { key: overview.terms.category.key, label: overview.terms.category.label },
    neighborhood: overview.terms.neighborhood?.label ?? null,
    city: project.city,
    organization: overview.organization,
    ownerName: overview.ownerName,
    support: {
      supporters: overview.support.votes,
      pledgedCents: overview.support.pledgedCents,
      fundingGoalCents: project.fundingGoalCents,
      volunteerHours: overview.support.volunteerHours,
      openProposals: overview.proposals.open,
    },
    roadmap: {
      tasksDone: overview.roadmap.tasksDone,
      tasksTotal: overview.roadmap.tasksTotal,
      nextMilestone: next ? { title: localizer.text(`milestone:${next.id}:title`, next.title), targetDate: next.targetDate } : null,
    },
    image: cover ? { path: cover.previewUrl ?? cover.thumbnailUrl ?? cover.url, alt: cover.description || cover.title, ...previewSize(cover.width, cover.height) } : null,
    contactEnabled: project.contactEnabled,
    embedDomains: project.embedDomains ?? [],
    updatedAt: project.updatedAt,
  };
}

/** Image previews fit inside 1600×1600 (see src/server/files/process.ts). */
function previewSize(width: number | null, height: number | null) {
  if (!width || !height) return { width: null, height: null };
  const scale = Math.min(1, 1600 / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** The embedding site's host from a Referer header ("" when missing or unusable). */
export function hostFromReferrer(referrer: string | null | undefined, ownHost?: string): string {
  if (!referrer) return "";
  try {
    const { host } = new URL(referrer);
    if (ownHost && host === ownHost) return "";
    return host.toLowerCase().slice(0, 200);
  } catch {
    return "";
  }
}

const today = () => new Date().toISOString().slice(0, 10);

/** Counts one view or click-through of a project's embedded card on a site. Never throws. */
export async function recordEmbedEvent(db: Database, projectId: string, host: string, kind: "view" | "click"): Promise<void> {
  try {
    await db
      .insert(embedStats)
      .values({ projectId, day: today(), host, views: kind === "view" ? 1 : 0, clicks: kind === "click" ? 1 : 0 })
      .onConflictDoUpdate({
        target: [embedStats.projectId, embedStats.day, embedStats.host],
        set: kind === "view" ? { views: sql`${embedStats.views} + 1` } : { clicks: sql`${embedStats.clicks} + 1` },
      });
  } catch (error) {
    console.error("[embed] couldn't count a", kind, error);
  }
}

/** For the click-through link: the project if its card may be shown, else null. */
export async function findEmbeddableProject(ctx: Ctx, slug: string) {
  try {
    const { project } = await loadProject({ ...ctx, actor: null }, slug);
    return project.visibility === "public" && project.embedEnabled ? project : null;
  } catch {
    return null;
  }
}

/** Views and click-throughs of the embedded card over the last `days` days, by site. */
export async function getEmbedStats(ctx: Ctx, slug: string, options: { days?: number } = {}) {
  const loaded = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, loaded.access);
  const days = Math.min(Math.max(options.days ?? 30, 1), 365);
  const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = await ctx.db
    .select({
      host: embedStats.host,
      views: sql<number>`sum(${embedStats.views})`.mapWith(Number),
      clicks: sql<number>`sum(${embedStats.clicks})`.mapWith(Number),
      lastSeen: sql<string>`max(${embedStats.day})`,
    })
    .from(embedStats)
    .where(and(eq(embedStats.projectId, loaded.project.id), gte(embedStats.day, since)))
    .groupBy(embedStats.host)
    .orderBy(desc(sql`sum(${embedStats.views})`));
  return {
    ...loaded,
    days,
    sites: rows,
    totals: { views: rows.reduce((n, row) => n + row.views, 0), clicks: rows.reduce((n, row) => n + row.clicks, 0) },
  };
}
