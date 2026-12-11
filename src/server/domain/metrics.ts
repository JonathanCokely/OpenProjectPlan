import { and, count, eq, gte, inArray, isNotNull, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { POLICY_STATUSES, PROPOSAL_STATUSES } from "@/lib/constants";
import { FILE_CATEGORIES, type FileCategory } from "@/lib/files";
import { percent } from "@/lib/format";
import { comments, documents, pledges, policyItems, projectFiles, projects, proposals, revisions, tasks, votes } from "../db/schema";
import type { Ctx } from "./context";
import { listVisibleFiles } from "./files";
import { requireActor } from "./permissions";
import { agentVisible, listMyProjects, loadProject, maintainsListed } from "./projects";
import { getTaxonomy, resolveTerm } from "./taxonomy";
import { getRoadmap } from "./roadmap";

// Numbers for reports and dashboards, shared by the MCP tools and (later) the
// app's own charts. Every figure comes from the database; amounts are in US
// dollars. Only totals are reported for pledges, never who pledged.

const DAY = 24 * 60 * 60 * 1000;
const dollars = (cents: number | null | undefined) => Math.round(cents ?? 0) / 100;

/** Monday-based week starts (UTC), oldest first, ending with the current week. */
export function weekStarts(weeks: number, now = new Date()): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  const thisMonday = today - sinceMonday * DAY;
  return Array.from({ length: weeks }, (_, index) => new Date(thisMonday - (weeks - 1 - index) * 7 * DAY).toISOString().slice(0, 10));
}

const weekOf = (column: AnyColumn) => sql<string>`to_char(date_trunc('week', ${column} at time zone 'UTC'), 'YYYY-MM-DD')`;

type Series = Map<string, number>;
const toSeries = (rows: Array<{ week: string; value: number }>): Series => new Map(rows.map((row) => [row.week, Number(row.value)]));

function countByStatus<T extends string>(statuses: readonly T[], rows: Array<{ status: T; total: number }>): Record<T, number> {
  return Object.fromEntries(statuses.map((status) => [status, rows.find((row) => row.status === status)?.total ?? 0])) as Record<T, number>;
}

export async function getProjectMetrics(ctx: Ctx, slug: string, options: { weeks?: number } = {}) {
  const loaded = await loadProject(ctx, slug);
  const { project } = loaded;
  const weeks = Math.max(1, Math.min(Math.round(options.weeks ?? 12), 104));
  const starts = weekStarts(weeks);
  const since = new Date(`${starts[0]}T00:00:00Z`);
  const db = ctx.db;
  const inProject = (column: AnyColumn) => eq(column, project.id);
  const weekly = async (column: AnyColumn, table: PgTable, where: SQL, value: SQL<number> = sql<number>`count(*)`) =>
    toSeries(
      await db
        .select({ week: weekOf(column), value: value.mapWith(Number) })
        .from(table)
        .where(and(where, gte(column, since)))
        .groupBy(weekOf(column)),
    );

  const [
    [supporterCount],
    pledgeRows,
    [commentCounts],
    proposalRows,
    [agentProposals],
    [planDoc],
    taskRows,
    policyRows,
    roadmap,
    files,
  ] = await Promise.all([
    db.select({ total: count() }).from(votes).where(inProject(votes.projectId)),
    db
      .select({
        kind: pledges.kind,
        total: count(),
        cents: sql<number>`coalesce(sum(${pledges.amountCents}), 0)`.mapWith(Number),
        hours: sql<number>`coalesce(sum(${pledges.hours}), 0)`.mapWith(Number),
      })
      .from(pledges)
      .where(inProject(pledges.projectId))
      .groupBy(pledges.kind),
    db
      .select({
        total: count(),
        fromAi: sql<number>`count(*) filter (where ${comments.origin} = 'agent')`.mapWith(Number),
      })
      .from(comments)
      .where(and(inProject(comments.projectId), eq(comments.hidden, false))),
    db.select({ status: proposals.status, total: count() }).from(proposals).where(inProject(proposals.projectId)).groupBy(proposals.status),
    db.select({ total: count() }).from(proposals).where(and(inProject(proposals.projectId), eq(proposals.origin, "agent"))),
    db.select({ id: documents.id, versions: documents.revisionSeq }).from(documents).where(and(inProject(documents.projectId), eq(documents.kind, "plan"))),
    db.select({ status: tasks.status, total: count() }).from(tasks).where(inProject(tasks.projectId)).groupBy(tasks.status),
    db.select({ status: policyItems.status, total: count() }).from(policyItems).where(inProject(policyItems.projectId)).groupBy(policyItems.status),
    getRoadmap(db, project.id),
    listVisibleFiles(ctx, loaded),
  ]);
  const [{ uniquePledgers }] = await db
    .select({ uniquePledgers: sql<number>`count(distinct ${pledges.userId})`.mapWith(Number) })
    .from(pledges)
    .where(inProject(pledges.projectId));

  const [newSupporters, pledgedCents, volunteerHours, newComments, proposalsOpened, proposalsMerged, planVersions, tasksCompleted] = await Promise.all([
    weekly(votes.createdAt, votes, inProject(votes.projectId)),
    weekly(pledges.createdAt, pledges, and(inProject(pledges.projectId), eq(pledges.kind, "money"))!, sql<number>`coalesce(sum(${pledges.amountCents}), 0)`),
    weekly(pledges.createdAt, pledges, and(inProject(pledges.projectId), eq(pledges.kind, "volunteer_hours"))!, sql<number>`coalesce(sum(${pledges.hours}), 0)`),
    weekly(comments.createdAt, comments, and(inProject(comments.projectId), eq(comments.hidden, false))!),
    weekly(proposals.createdAt, proposals, inProject(proposals.projectId)),
    weekly(proposals.closedAt, proposals, and(inProject(proposals.projectId), eq(proposals.status, "merged"))!),
    planDoc ? weekly(revisions.createdAt, revisions, eq(revisions.documentId, planDoc.id)) : Promise.resolve<Series>(new Map()),
    weekly(tasks.completedAt, tasks, and(inProject(tasks.projectId), isNotNull(tasks.completedAt))!),
  ]);

  const sharedFiles = files.filter((file) => file.status === "active");
  const filesByWeek = new Map<string, number>();
  for (const file of sharedFiles) {
    const start = weekStarts(1, file.createdAt)[0];
    filesByWeek.set(start, (filesByWeek.get(start) ?? 0) + 1);
  }

  const pledgeOf = (kind: string) => pledgeRows.find((row) => row.kind === kind);
  const pledged = pledgeOf("money")?.cents ?? 0;
  const taskCounts = countByStatus(["todo", "in_progress", "done"] as const, taskRows);
  const tasksTotal = taskCounts.todo + taskCounts.in_progress + taskCounts.done;
  const proposalCounts = countByStatus(PROPOSAL_STATUSES, proposalRows);
  const filesByCategory = Object.fromEntries(FILE_CATEGORIES.map((category) => [category, 0])) as Record<FileCategory, number>;
  for (const file of sharedFiles) filesByCategory[file.category] += 1;

  return {
    project: {
      slug: project.slug,
      title: project.title,
      stage: project.stage,
      category: project.category,
      visibility: project.visibility,
      neighborhood: project.neighborhood,
      city: project.city,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    },
    generatedAt: new Date().toISOString(),
    totals: {
      supporters: supporterCount.total,
      pledgedUsd: dollars(pledged),
      fundingGoalUsd: project.fundingGoalCents ? dollars(project.fundingGoalCents) : null,
      fundingPercent: project.fundingGoalCents ? percent(pledged, project.fundingGoalCents) : null,
      moneyPledges: pledgeOf("money")?.total ?? 0,
      volunteerHours: pledgeOf("volunteer_hours")?.hours ?? 0,
      volunteerPledges: pledgeOf("volunteer_hours")?.total ?? 0,
      inKindPledges: pledgeOf("in_kind")?.total ?? 0,
      uniquePledgers,
      comments: commentCounts.total,
      commentsFromAi: commentCounts.fromAi,
      proposals: { ...proposalCounts, total: proposalRows.reduce((sum, row) => sum + row.total, 0), fromAi: agentProposals.total },
      planVersions: planDoc?.versions ?? 0,
      tasks: { todo: taskCounts.todo, inProgress: taskCounts.in_progress, done: taskCounts.done, total: tasksTotal, percentDone: percent(taskCounts.done, tasksTotal) },
      policyItems: countByStatus(POLICY_STATUSES, policyRows),
      files: { total: sharedFiles.length, images: sharedFiles.filter((file) => file.kind === "image").length, byCategory: filesByCategory },
    },
    milestones: roadmap.milestones.map((milestone) => {
      const done = milestone.tasks.filter((task) => task.status === "done").length;
      return {
        title: milestone.title,
        targetDate: milestone.targetDate,
        tasksDone: done,
        tasksTotal: milestone.tasks.length,
        percentDone: percent(done, milestone.tasks.length),
      };
    }),
    weekly: starts.map((weekStart) => ({
      weekStart,
      newSupporters: newSupporters.get(weekStart) ?? 0,
      pledgedUsd: dollars(pledgedCents.get(weekStart)),
      volunteerHoursPledged: volunteerHours.get(weekStart) ?? 0,
      comments: newComments.get(weekStart) ?? 0,
      proposalsOpened: proposalsOpened.get(weekStart) ?? 0,
      proposalsMerged: proposalsMerged.get(weekStart) ?? 0,
      planVersions: planVersions.get(weekStart) ?? 0,
      tasksCompleted: tasksCompleted.get(weekStart) ?? 0,
      filesAdded: filesByWeek.get(weekStart) ?? 0,
    })),
  };
}

export type ProjectMetrics = Awaited<ReturnType<typeof getProjectMetrics>>;

/** Every project the person belongs to, side by side, for a personal dashboard. */
export async function getPortfolioMetrics(ctx: Ctx) {
  requireActor(ctx.actor);
  const mine = await listMyProjects(ctx);
  const ids = mine.map((project) => project.id);
  const none = ids.length === 0;
  const byProject = <T extends { projectId: string }>(rows: T[]) => new Map(rows.map((row) => [row.projectId, row]));

  const [taskRows, hourRows, mergedRows, fileRows] = none
    ? [[], [], [], []]
    : await Promise.all([
        ctx.db
          .select({
            projectId: tasks.projectId,
            done: sql<number>`count(*) filter (where ${tasks.status} = 'done')`.mapWith(Number),
            total: count(),
          })
          .from(tasks)
          .where(inArray(tasks.projectId, ids))
          .groupBy(tasks.projectId),
        ctx.db
          .select({ projectId: pledges.projectId, hours: sql<number>`coalesce(sum(${pledges.hours}), 0)`.mapWith(Number) })
          .from(pledges)
          .where(inArray(pledges.projectId, ids))
          .groupBy(pledges.projectId),
        ctx.db
          .select({ projectId: proposals.projectId, total: count() })
          .from(proposals)
          .where(and(inArray(proposals.projectId, ids), eq(proposals.status, "merged")))
          .groupBy(proposals.projectId),
        // Members see every shared file in their own projects.
        ctx.db
          .select({
            projectId: projectFiles.projectId,
            shared: sql<number>`count(*) filter (where ${projectFiles.status} = 'active')`.mapWith(Number),
            pending: sql<number>`count(*) filter (where ${projectFiles.status} = 'pending')`.mapWith(Number),
          })
          .from(projectFiles)
          .where(inArray(projectFiles.projectId, ids))
          .groupBy(projectFiles.projectId),
      ]);
  const tasksBy = byProject(taskRows);
  const hoursBy = byProject(hourRows);
  const mergedBy = byProject(mergedRows);
  const filesBy = byProject(fileRows);

  const rows = mine.map((project) => {
    const maintainer = maintainsListed(project);
    const taskRow = tasksBy.get(project.id);
    return {
      slug: project.slug,
      title: project.title,
      role: project.role ?? (project.orgRole ? `organization ${project.orgRole}` : null),
      visibility: project.visibility,
      stage: project.stage,
      category: project.category,
      neighborhood: project.neighborhood,
      supporters: project.votes,
      pledgedUsd: dollars(project.pledgedCents),
      fundingGoalUsd: project.fundingGoalCents ? dollars(project.fundingGoalCents) : null,
      fundingPercent: project.fundingGoalCents ? percent(project.pledgedCents, project.fundingGoalCents) : null,
      volunteerHours: hoursBy.get(project.id)?.hours ?? 0,
      openProposals: project.openProposals,
      mergedProposals: mergedBy.get(project.id)?.total ?? 0,
      tasksDone: taskRow?.done ?? 0,
      tasksTotal: taskRow?.total ?? 0,
      files: filesBy.get(project.id)?.shared ?? 0,
      filesWaitingForReview: maintainer ? (filesBy.get(project.id)?.pending ?? 0) : 0,
      updatedAt: project.updatedAt.toISOString(),
    };
  });

  const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      projects: rows.length,
      supporters: sum((row) => row.supporters),
      pledgedUsd: Math.round(sum((row) => row.pledgedUsd) * 100) / 100,
      volunteerHours: sum((row) => row.volunteerHours),
      openProposals: sum((row) => row.openProposals),
      tasksDone: sum((row) => row.tasksDone),
      tasksTotal: sum((row) => row.tasksTotal),
      files: sum((row) => row.files),
      filesWaitingForReview: sum((row) => row.filesWaitingForReview),
    },
    projects: rows,
  };
}

export type PortfolioMetrics = Awaited<ReturnType<typeof getPortfolioMetrics>>;

/**
 * Public projects across the community, optionally for one neighborhood or
 * city: for neighborhood associations, committees, and funders.
 */
export async function getCommunityMetrics(ctx: Ctx, filters: { neighborhood?: string; city?: string } = {}) {
  const conditions: SQL[] = [eq(projects.visibility, "public")];
  const agentFilter = agentVisible(ctx);
  if (agentFilter) conditions.push(agentFilter);
  const neighborhood = filters.neighborhood?.trim();
  const city = filters.city?.trim();
  if (neighborhood) conditions.push(sql`lower(${projects.neighborhood}) = lower(${neighborhood})`);
  if (city) conditions.push(sql`lower(${projects.city}) = lower(${city})`);

  const rows = await ctx.db
    .select({
      slug: projects.slug,
      title: projects.title,
      stage: projects.stage,
      category: projects.category,
      neighborhood: projects.neighborhood,
      city: projects.city,
      fundingGoalCents: projects.fundingGoalCents,
      updatedAt: projects.updatedAt,
      supporters: sql<number>`(select count(*) from ${votes} where ${votes.projectId} = ${projects.id})`.mapWith(Number),
      pledgedCents: sql<number>`(select coalesce(sum(${pledges.amountCents}), 0) from ${pledges} where ${pledges.projectId} = ${projects.id} and ${pledges.kind} = 'money')`.mapWith(Number),
      volunteerHours: sql<number>`(select coalesce(sum(${pledges.hours}), 0) from ${pledges} where ${pledges.projectId} = ${projects.id})`.mapWith(Number),
      openProposals: sql<number>`(select count(*) from ${proposals} where ${proposals.projectId} = ${projects.id} and ${proposals.status} = 'open')`.mapWith(Number),
    })
    .from(projects)
    .where(and(...conditions))
    .limit(2000);

  // Every approved stage and category appears (with zero when unused), plus any a project uses.
  const taxonomy = await getTaxonomy(ctx.db);
  const tally = (kind: "stage" | "category", listed: string[], pick: (row: (typeof rows)[number]) => string) => {
    const keys = [...new Set([...listed, ...rows.map(pick)])];
    return keys.map((key) => ({ key, label: resolveTerm(taxonomy, kind, key).label, projects: rows.filter((row) => pick(row) === key).length }));
  };

  const neighborhoods = new Map<string, { neighborhood: string; projects: number; supporters: number; pledgedUsd: number }>();
  for (const row of rows) {
    const name = row.neighborhood?.trim() || "Not given";
    const entry = neighborhoods.get(name.toLowerCase()) ?? { neighborhood: name, projects: 0, supporters: 0, pledgedUsd: 0 };
    entry.projects += 1;
    entry.supporters += row.supporters;
    entry.pledgedUsd = Math.round((entry.pledgedUsd + dollars(row.pledgedCents)) * 100) / 100;
    neighborhoods.set(name.toLowerCase(), entry);
  }

  const summary = (row: (typeof rows)[number]) => ({
    slug: row.slug,
    title: row.title,
    neighborhood: row.neighborhood,
    stage: row.stage,
    category: row.category,
    supporters: row.supporters,
    pledgedUsd: dollars(row.pledgedCents),
    fundingGoalUsd: row.fundingGoalCents ? dollars(row.fundingGoalCents) : null,
    updatedAt: row.updatedAt.toISOString(),
  });
  const total = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((sum, row) => sum + pick(row), 0);

  return {
    generatedAt: new Date().toISOString(),
    filter: { neighborhood: neighborhood ?? null, city: city ?? null },
    totals: {
      projects: rows.length,
      supporters: total((row) => row.supporters),
      pledgedUsd: dollars(total((row) => row.pledgedCents)),
      fundingGoalUsd: dollars(total((row) => row.fundingGoalCents ?? 0)),
      volunteerHours: total((row) => row.volunteerHours),
      openProposals: total((row) => row.openProposals),
    },
    byStage: tally("stage", taxonomy.stages.map((t) => t.key), (row) => row.stage).map(({ key, label, projects: n }) => ({ stage: key, label, projects: n })),
    byCategory: tally("category", taxonomy.categories.map((t) => t.key), (row) => row.category).map(({ key, label, projects: n }) => ({
      category: key,
      label,
      projects: n,
    })),
    byNeighborhood: [...neighborhoods.values()].sort((a, b) => b.projects - a.projects || a.neighborhood.localeCompare(b.neighborhood)),
    mostSupported: [...rows].sort((a, b) => b.supporters - a.supporters || a.title.localeCompare(b.title)).slice(0, 10).map(summary),
    recentlyActive: [...rows].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 10).map(summary),
  };
}

export type CommunityMetrics = Awaited<ReturnType<typeof getCommunityMetrics>>;
