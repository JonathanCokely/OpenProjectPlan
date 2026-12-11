import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  contentTranslations,
  organizationMembers,
  organizations,
  projectContacts,
  projectMembers,
  projects,
  taxonomyTerms,
  user,
} from "../db/schema";
import { getMachineTranslator } from "../translation";
import { listAuditEvents } from "./audit";
import type { Ctx } from "./context";
import { requireSiteAdmin } from "./permissions";
import { runPendingTranslations } from "./translations";

// The site admin console: the lists everyone picks from, organizations, people,
// activity across the site, and the translation queue. Admins are listed in
// SITE_ADMIN_EMAILS; nothing here is reachable through AI agents.

export async function getAdminOverview(ctx: Ctx) {
  requireSiteAdmin(ctx.actor);
  const one = async <T,>(query: Promise<Array<{ total: T }>>) => (await query)[0]?.total ?? 0;
  const [people, guests, projectCount, publicProjects, orgCount, pendingTerms, contacts, translationRows] = await Promise.all([
    one(ctx.db.select({ total: count() }).from(user).where(sql`coalesce(${user.isAnonymous}, false) = false`)),
    one(ctx.db.select({ total: count() }).from(user).where(eq(user.isAnonymous, true))),
    one(ctx.db.select({ total: count() }).from(projects)),
    one(ctx.db.select({ total: count() }).from(projects).where(eq(projects.visibility, "public"))),
    one(ctx.db.select({ total: count() }).from(organizations)),
    one(ctx.db.select({ total: count() }).from(taxonomyTerms).where(and(eq(taxonomyTerms.status, "pending"), sql`${taxonomyTerms.organizationId} is null`))),
    one(ctx.db.select({ total: count() }).from(projectContacts)),
    ctx.db.select({ status: contentTranslations.status, total: count() }).from(contentTranslations).groupBy(contentTranslations.status),
  ]);
  const agentBlocked = await one(ctx.db.select({ total: count() }).from(projects).where(eq(projects.agentAccess, "none")));
  return {
    people,
    guests,
    projects: projectCount,
    publicProjects,
    organizations: orgCount,
    pendingTerms,
    contactsShared: contacts,
    agentBlockedProjects: agentBlocked,
    translations: Object.fromEntries(translationRows.map((row) => [row.status, row.total])) as Partial<Record<"pending" | "ready" | "failed", number>>,
    translationConfigured: Boolean(ctx.translator === undefined ? getMachineTranslator() : ctx.translator),
  };
}

/** People, newest first, with how many projects and organizations each belongs to. */
export async function listPeople(ctx: Ctx, options: { query?: string; limit?: number } = {}) {
  requireSiteAdmin(ctx.actor);
  const query = options.query?.trim();
  const like = query ? `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return ctx.db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      projects: sql<number>`(select count(*) from ${projectMembers} where ${projectMembers.userId} = ${user.id})`.mapWith(Number),
      organizations: sql<number>`(select count(*) from ${organizationMembers} where ${organizationMembers.userId} = ${user.id})`.mapWith(Number),
    })
    .from(user)
    .where(and(sql`coalesce(${user.isAnonymous}, false) = false`, like ? or(ilike(user.name, like), ilike(user.email, like)) : undefined))
    .orderBy(desc(user.createdAt))
    .limit(Math.min(options.limit ?? 200, 1000));
}

/** Translation jobs, for spotting failures. */
export async function listTranslationJobs(ctx: Ctx) {
  requireSiteAdmin(ctx.actor);
  return ctx.db
    .select({
      projectSlug: projects.slug,
      projectTitle: projects.title,
      locale: contentTranslations.locale,
      sourceLocale: contentTranslations.sourceLocale,
      status: contentTranslations.status,
      attempts: contentTranslations.attempts,
      error: contentTranslations.error,
      model: contentTranslations.model,
      requestedAt: contentTranslations.requestedAt,
      completedAt: contentTranslations.completedAt,
    })
    .from(contentTranslations)
    .innerJoin(projects, eq(projects.id, contentTranslations.projectId))
    .orderBy(desc(contentTranslations.requestedAt))
    .limit(200);
}

/** "Run the queue now": translates waiting and failed jobs. */
export async function runTranslationQueue(ctx: Ctx, limit = 5) {
  requireSiteAdmin(ctx.actor);
  const translator = ctx.translator === undefined ? getMachineTranslator() : ctx.translator;
  if (!translator) return [];
  return runPendingTranslations(ctx.db, translator, { limit });
}

/** The newest events across the whole site. */
export async function listSiteActivity(ctx: Ctx, limit = 200) {
  requireSiteAdmin(ctx.actor);
  return listAuditEvents(ctx.db, { all: true }, { limit: Math.min(limit, 2000) });
}
