import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { MEMBER_ROLES, PROJECT_CATEGORIES, PROJECT_STAGES, PROJECT_VISIBILITIES } from "@/lib/constants";
import { getCommunityMetrics, getPortfolioMetrics, getProjectMetrics, type Ctx } from "../../domain";
import { projectUrl, run, structured } from "../helpers";

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const n = z.number();
const nullableNumber = z.number().nullable();

// Output schemas let AI apps chart the numbers directly (structured content).

export const projectMetricsOutput = z.object({
  project: z.object({
    slug: z.string(),
    title: z.string(),
    stage: z.enum(PROJECT_STAGES),
    category: z.enum(PROJECT_CATEGORIES),
    visibility: z.enum(PROJECT_VISIBILITIES),
    neighborhood: z.string().nullable(),
    city: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    url: z.string(),
  }),
  generatedAt: z.string(),
  notes: z.string(),
  totals: z.object({
    supporters: n,
    pledgedUsd: n,
    fundingGoalUsd: nullableNumber,
    fundingPercent: nullableNumber,
    moneyPledges: n,
    volunteerHours: n,
    volunteerPledges: n,
    inKindPledges: n,
    uniquePledgers: n,
    comments: n,
    commentsFromAi: n,
    proposals: z.object({ open: n, merged: n, rejected: n, withdrawn: n, total: n, fromAi: n }),
    planVersions: n,
    tasks: z.object({ todo: n, inProgress: n, done: n, total: n, percentDone: n }),
    policyItems: z.object({ under_review: n, proposed: n, in_effect: n, needs_change: n, not_applicable: n }),
    files: z.object({ total: n, images: n, byCategory: z.record(z.string(), n) }),
  }),
  milestones: z.array(z.object({ title: z.string(), targetDate: z.string().nullable(), tasksDone: n, tasksTotal: n, percentDone: n })),
  weekly: z.array(
    z.object({
      weekStart: z.string(),
      newSupporters: n,
      pledgedUsd: n,
      volunteerHoursPledged: n,
      comments: n,
      proposalsOpened: n,
      proposalsMerged: n,
      planVersions: n,
      tasksCompleted: n,
      filesAdded: n,
    }),
  ),
});

export const portfolioMetricsOutput = z.object({
  generatedAt: z.string(),
  notes: z.string(),
  totals: z.object({
    projects: n,
    supporters: n,
    pledgedUsd: n,
    volunteerHours: n,
    openProposals: n,
    tasksDone: n,
    tasksTotal: n,
    files: n,
    filesWaitingForReview: n,
  }),
  projects: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      role: z.enum(MEMBER_ROLES),
      visibility: z.enum(PROJECT_VISIBILITIES),
      stage: z.enum(PROJECT_STAGES),
      category: z.enum(PROJECT_CATEGORIES),
      neighborhood: z.string().nullable(),
      supporters: n,
      pledgedUsd: n,
      fundingGoalUsd: nullableNumber,
      fundingPercent: nullableNumber,
      volunteerHours: n,
      openProposals: n,
      mergedProposals: n,
      tasksDone: n,
      tasksTotal: n,
      files: n,
      filesWaitingForReview: n,
      updatedAt: z.string(),
      url: z.string(),
    }),
  ),
});

const communityProject = z.object({
  slug: z.string(),
  title: z.string(),
  neighborhood: z.string().nullable(),
  stage: z.enum(PROJECT_STAGES),
  category: z.enum(PROJECT_CATEGORIES),
  supporters: n,
  pledgedUsd: n,
  fundingGoalUsd: nullableNumber,
  updatedAt: z.string(),
  url: z.string(),
});

export const communityMetricsOutput = z.object({
  generatedAt: z.string(),
  notes: z.string(),
  filter: z.object({ neighborhood: z.string().nullable(), city: z.string().nullable() }),
  totals: z.object({ projects: n, supporters: n, pledgedUsd: n, fundingGoalUsd: n, volunteerHours: n, openProposals: n }),
  byStage: z.array(z.object({ stage: z.enum(PROJECT_STAGES), label: z.string(), projects: n })),
  byCategory: z.array(z.object({ category: z.enum(PROJECT_CATEGORIES), label: z.string(), projects: n })),
  byNeighborhood: z.array(z.object({ neighborhood: z.string(), projects: n, supporters: n, pledgedUsd: n })),
  mostSupported: z.array(communityProject),
  recentlyActive: z.array(communityProject),
});

const PLEDGE_NOTE = "Amounts are US dollars. Pledges are promises recorded on the site, not money collected.";

/** Numbers for reports and dashboards. */
export function registerMetricsTools(server: McpServer, ctx: Ctx) {
  server.registerTool(
    "get_project_metrics",
    {
      title: "Project metrics",
      description:
        "Numbers for one project's report or dashboard: supporters, pledges against the funding goal, volunteer hours, discussion, proposals, plan versions, task and milestone progress, policy status, files, and a week-by-week activity series.",
      inputSchema: z.object({
        slug: z.string().min(1).max(80),
        weeks: z.number().int().min(1).max(104).optional().describe("Weeks of history in the weekly series (default 12)"),
      }),
      outputSchema: projectMetricsOutput,
      annotations: READ,
    },
    async ({ slug, weeks }) =>
      run(async () => {
        const metrics = await getProjectMetrics(ctx, slug, { weeks });
        return structured({
          ...metrics,
          project: { ...metrics.project, url: projectUrl(metrics.project.slug) },
          notes: `${PLEDGE_NOTE} Weeks start on Monday (UTC).`,
        });
      }),
  );

  server.registerTool(
    "get_portfolio_metrics",
    {
      title: "My projects, side by side",
      description:
        "Every project the signed-in person belongs to (including private ones) with its key numbers, for a personal dashboard or a progress report across projects.",
      outputSchema: portfolioMetricsOutput,
      annotations: READ,
    },
    async () =>
      run(async () => {
        const metrics = await getPortfolioMetrics(ctx);
        return structured({
          ...metrics,
          projects: metrics.projects.map((project) => ({ ...project, url: projectUrl(project.slug) })),
          notes: PLEDGE_NOTE,
        });
      }),
  );

  server.registerTool(
    "get_community_metrics",
    {
      title: "Community metrics",
      description:
        "Public projects across the community, or in one neighborhood or city: counts by stage, category, and neighborhood, total support, and the most supported and most recently active projects. Useful for neighborhood associations, committees, and funders.",
      inputSchema: z.object({
        neighborhood: z.string().max(120).optional().describe("e.g. Pendleton Heights"),
        city: z.string().max(120).optional(),
      }),
      outputSchema: communityMetricsOutput,
      annotations: READ,
    },
    async ({ neighborhood, city }) =>
      run(async () => {
        const metrics = await getCommunityMetrics(ctx, { neighborhood, city });
        const withUrl = (project: (typeof metrics.mostSupported)[number]) => ({ ...project, url: projectUrl(project.slug) });
        return structured({
          ...metrics,
          mostSupported: metrics.mostSupported.map(withUrl),
          recentlyActive: metrics.recentlyActive.map(withUrl),
          notes: `${PLEDGE_NOTE} Only public projects are counted.`,
        });
      }),
  );
}
