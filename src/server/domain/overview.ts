import { and, count, eq } from "drizzle-orm";
import type { Locale } from "@/lib/i18n/locales";
import { organizations, proposals, user } from "../db/schema";
import { countNewContacts } from "./contacts";
import type { Ctx } from "./context";
import { getSupportSummary, listComments } from "./engagement";
import { getFilesSummary } from "./files";
import { permissionsFor } from "./permissions";
import { getHeadRevision, getPlanDocument } from "./plan";
import { loadProject } from "./projects";
import { getRoadmap, listPolicyItems } from "./roadmap";
import { getTaxonomy, resolveTerm } from "./taxonomy";

/**
 * Everything the one-page public overview shows: the plan, support, roadmap,
 * policy tracker, files, discussion, and codified details. Also what the MCP
 * `get_project` tool returns.
 */
export async function getProjectOverview(ctx: Ctx, slug: string, options: { locale?: Locale } = {}) {
  const loaded = await loadProject(ctx, slug);
  const { project } = loaded;
  const document = await getPlanDocument(ctx.db, project.id);
  const plan = await getHeadRevision(ctx.db, document);
  const permissions = permissionsFor(ctx.actor, loaded.access);

  const [owner] = await ctx.db.select({ name: user.name }).from(user).where(eq(user.id, project.ownerId)).limit(1);
  const [organization] = project.organizationId
    ? await ctx.db
        .select({ slug: organizations.slug, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, project.organizationId))
        .limit(1)
    : [];
  const proposalCounts = await ctx.db
    .select({ status: proposals.status, total: count() })
    .from(proposals)
    .where(eq(proposals.projectId, project.id))
    .groupBy(proposals.status);
  const countFor = (status: string) => proposalCounts.find((row) => row.status === status)?.total ?? 0;

  const [support, roadmap, policy, discussion, files, taxonomy, newContacts] = await Promise.all([
    getSupportSummary(ctx.db, project.id, ctx.actor?.userId ?? null),
    getRoadmap(ctx.db, project.id),
    listPolicyItems(ctx.db, project.id),
    listComments(ctx.db, project.id, null),
    getFilesSummary(ctx, loaded),
    getTaxonomy(ctx.db, { organizationId: project.organizationId, locale: options.locale }),
    permissions.canViewContacts ? countNewContacts(ctx, project.id) : Promise.resolve(0),
  ]);

  const [openProposals] = await ctx.db
    .select({ total: count() })
    .from(proposals)
    .where(and(eq(proposals.projectId, project.id), eq(proposals.status, "open")));

  // Detail values with their field labels, in the order fields are listed.
  const details = Object.entries(project.details ?? {})
    .map(([key, value]) => ({ key, value, field: resolveTerm(taxonomy, "detail", key) }))
    .sort((a, b) => a.field.label.localeCompare(b.field.label));

  return {
    ...loaded,
    ownerName: owner?.name ?? "Unknown",
    organization: organization ?? null,
    permissions,
    terms: {
      stage: resolveTerm(taxonomy, "stage", project.stage),
      category: resolveTerm(taxonomy, "category", project.category),
      neighborhood: project.neighborhood ? resolveTerm(taxonomy, "neighborhood", project.neighborhood) : null,
    },
    details,
    plan: { revisionId: plan.id, revisionNumber: plan.number, updatedAt: plan.createdAt, sections: plan.sections },
    support,
    roadmap,
    policy,
    discussion,
    files,
    newContacts,
    proposals: { open: openProposals.total, merged: countFor("merged"), total: proposalCounts.reduce((n, r) => n + r.total, 0) },
  };
}

export type ProjectOverview = Awaited<ReturnType<typeof getProjectOverview>>;
