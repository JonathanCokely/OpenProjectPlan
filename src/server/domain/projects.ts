import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { MemberRole, ProjectCategory, ProjectStage } from "@/lib/constants";
import { normalizeSections, PLAN_TEMPLATE } from "@/lib/sections";
import type { Database } from "../db";
import { documents, pledges, projectMembers, projects, proposals, revisions, user, votes } from "../db/schema";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { can, permissionsFor, requireActor, requirePermission, type ProjectAccess } from "./permissions";
import { createProjectInput, updateProjectInput, type CreateProjectInput, type UpdateProjectInput } from "./schemas";

export type Project = typeof projects.$inferSelect;

export interface LoadedProject {
  project: Project;
  role: MemberRole | null;
  access: ProjectAccess;
}

/** The actor's role on a project, and the access that gives them. */
export async function accessFor(ctx: Ctx, project: Pick<Project, "id" | "visibility">): Promise<ProjectAccess> {
  let role: MemberRole | null = null;
  if (ctx.actor) {
    const [membership] = await ctx.db
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, ctx.actor.userId)))
      .limit(1);
    role = membership?.role ?? null;
  }
  return { visibility: project.visibility, role };
}

/** Loads a project the actor may see. Private projects look "not found" to outsiders. */
export async function loadProject(ctx: Ctx, slug: string): Promise<LoadedProject> {
  const [project] = await ctx.db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
  if (!project) throw new DomainError("not_found", "Project not found.");
  const access = await accessFor(ctx, project);
  if (!can.view(ctx.actor, access)) throw new DomainError("not_found", "Project not found.");
  return { project, role: access.role, access };
}

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "project";
}

async function uniqueSlug(db: Database, base: string): Promise<string> {
  for (let attempt = 1; attempt < 1000; attempt++) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    const [taken] = await db.select({ id: projects.id }).from(projects).where(eq(projects.slug, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

const toCents = (dollars: number | undefined) => (dollars === undefined ? null : Math.round(dollars * 100));

/** Accepts typed input or raw form fields; everything is validated here. */
export async function createProject(ctx: Ctx, rawInput: CreateProjectInput | Record<string, unknown>): Promise<Project> {
  const actor = requireActor(ctx.actor);
  if (actor.isGuest) throw new DomainError("unauthenticated", "Create a free account to start a project.");
  if (actor.via !== "web") throw new DomainError("forbidden", "Projects are started from the website.");
  const input = parseInput(createProjectInput, rawInput);
  const slug = await uniqueSlug(ctx.db, slugify(input.title));

  return ctx.db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        slug,
        title: input.title,
        summary: input.summary,
        visibility: input.visibility,
        stage: input.stage,
        category: input.category,
        neighborhood: input.neighborhood ?? null,
        city: input.city ?? null,
        address: input.address ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        fundingGoalCents: toCents(input.fundingGoal),
        ownerId: actor.userId,
      })
      .returning();
    await tx.insert(projectMembers).values({ projectId: project.id, userId: actor.userId, role: "owner" });

    // Every project starts with a guided plan template.
    const [document] = await tx
      .insert(documents)
      .values({ projectId: project.id, kind: "plan", title: input.title, revisionSeq: 1 })
      .returning();
    const sections = normalizeSections(
      PLAN_TEMPLATE.map((section, index) =>
        index === 0 && input.summary ? { ...section, body: input.summary } : section,
      ),
    );
    const [revision] = await tx
      .insert(revisions)
      .values({ documentId: document.id, number: 1, authorId: actor.userId, message: "Started the plan", sections })
      .returning();
    await tx.update(documents).set({ headRevisionId: revision.id }).where(eq(documents.id, document.id));
    return project;
  });
}

export async function updateProject(
  ctx: Ctx,
  slug: string,
  rawInput: UpdateProjectInput | Record<string, unknown>,
): Promise<Project> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const input = parseInput(updateProjectInput, rawInput);
  if (input.visibility && input.visibility !== project.visibility) {
    requirePermission("administer", ctx.actor, access);
  }
  const [updated] = await ctx.db
    .update(projects)
    .set({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.summary !== undefined && { summary: input.summary }),
      ...(input.visibility !== undefined && { visibility: input.visibility }),
      ...(input.stage !== undefined && { stage: input.stage }),
      ...(input.category !== undefined && { category: input.category }),
      ...("neighborhood" in input && { neighborhood: input.neighborhood ?? null }),
      ...("city" in input && { city: input.city ?? null }),
      ...("address" in input && { address: input.address ?? null }),
      ...("fundingGoal" in input && { fundingGoalCents: toCents(input.fundingGoal) }),
    })
    .where(eq(projects.id, project.id))
    .returning();
  return updated;
}

/** Marks a project as recently active so it rises in listings. */
export async function touchProject(db: Database, projectId: string) {
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
}

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

const listColumns = {
  id: projects.id,
  slug: projects.slug,
  title: projects.title,
  summary: projects.summary,
  stage: projects.stage,
  category: projects.category,
  visibility: projects.visibility,
  neighborhood: projects.neighborhood,
  city: projects.city,
  fundingGoalCents: projects.fundingGoalCents,
  updatedAt: projects.updatedAt,
  ownerName: user.name,
  votes: sql<number>`(select count(*) from ${votes} where ${votes.projectId} = ${projects.id})`.mapWith(Number),
  pledgedCents: sql<number>`(select coalesce(sum(${pledges.amountCents}), 0) from ${pledges} where ${pledges.projectId} = ${projects.id} and ${pledges.kind} = 'money')`.mapWith(
    Number,
  ),
  openProposals: sql<number>`(select count(*) from ${proposals} where ${proposals.projectId} = ${projects.id} and ${proposals.status} = 'open')`.mapWith(
    Number,
  ),
};

export type ProjectListItem = Awaited<ReturnType<typeof listProjects>>[number];

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export async function listProjects(
  ctx: Ctx,
  filters: { query?: string; category?: ProjectCategory; stage?: ProjectStage; neighborhood?: string; limit?: number } = {},
) {
  const conditions: SQL[] = [eq(projects.visibility, "public")];
  const neighborhood = filters.neighborhood?.trim();
  if (neighborhood) conditions.push(ilike(projects.neighborhood, escapeLike(neighborhood)));
  const query = filters.query?.trim();
  if (query) {
    const like = `%${escapeLike(query)}%`;
    conditions.push(
      or(
        ilike(projects.title, like),
        ilike(projects.summary, like),
        ilike(projects.neighborhood, like),
        ilike(projects.city, like),
      )!,
    );
  }
  if (filters.category) conditions.push(eq(projects.category, filters.category));
  if (filters.stage) conditions.push(eq(projects.stage, filters.stage));

  return ctx.db
    .select(listColumns)
    .from(projects)
    .innerJoin(user, eq(user.id, projects.ownerId))
    .where(and(...conditions))
    .orderBy(desc(projects.updatedAt))
    .limit(Math.min(filters.limit ?? 48, 100));
}

export async function listMyProjects(ctx: Ctx) {
  const actor = requireActor(ctx.actor);
  return ctx.db
    .select({ ...listColumns, role: projectMembers.role })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(user, eq(user.id, projects.ownerId))
    .where(eq(projectMembers.userId, actor.userId))
    .orderBy(desc(projects.updatedAt));
}

export async function getProjectPermissions(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  return { ...loaded, permissions: permissionsFor(ctx.actor, loaded.access) };
}
