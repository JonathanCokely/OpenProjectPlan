import { and, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import type { AgentAccess, MemberRole, OrgRole } from "@/lib/constants";
import { normalizeSections, PLAN_TEMPLATE } from "@/lib/sections";
import type { Database } from "../db";
import {
  documents,
  organizationMembers,
  organizations,
  pledges,
  projectMembers,
  projects,
  proposals,
  revisions,
  user,
  votes,
} from "../db/schema";
import { audit } from "./audit";
import { isAgentRequest, type Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { can, permissionsFor, requireActor, requirePermission, type ProjectAccess } from "./permissions";
import { createProjectInput, updateProjectInput, type CreateProjectInput, type UpdateProjectInput } from "./schemas";
import { ensureTerm, loadTerms, normalizeLabel, requireTermKey, validateDetails, type Term } from "./taxonomy";

export type Project = typeof projects.$inferSelect;

export interface LoadedProject {
  project: Project;
  role: MemberRole | null;
  orgRole: OrgRole | null;
  access: ProjectAccess;
}

type AccessSubject = Pick<Project, "id" | "visibility"> & Partial<Pick<Project, "organizationId" | "agentAccess">>;

/** The actor's role on a project (their own, and through its organization), and the access that gives them. */
export async function accessFor(ctx: Ctx, project: AccessSubject): Promise<ProjectAccess> {
  let role: MemberRole | null = null;
  let orgRole: OrgRole | null = null;
  if (ctx.actor) {
    const [membership] = await ctx.db
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, ctx.actor.userId)))
      .limit(1);
    role = membership?.role ?? null;
    if (project.organizationId) {
      const [orgMembership] = await ctx.db
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userId, ctx.actor.userId)))
        .limit(1);
      orgRole = orgMembership?.role ?? null;
    }
  }
  return {
    visibility: project.visibility,
    role,
    orgRole,
    agentAccess: project.agentAccess ?? "contribute",
    viaAgent: isAgentRequest(ctx),
  };
}

/** Loads a project the actor may see. Private projects (and, for agents, blocked ones) look "not found". */
export async function loadProject(ctx: Ctx, slug: string): Promise<LoadedProject> {
  const [project] = await ctx.db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
  if (!project) throw new DomainError("not_found", "Project not found.");
  const access = await accessFor(ctx, project);
  if (!can.view(ctx.actor, access)) throw new DomainError("not_found", "Project not found.");
  return { project, role: access.role, orgRole: access.orgRole ?? null, access };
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

/** The organization a new project goes under, after checking the person may start projects there. */
async function organizationForNewProject(ctx: Ctx, organizationId: string | undefined) {
  if (!organizationId) return null;
  const actor = requireActor(ctx.actor);
  const [row] = await ctx.db
    .select({ org: organizations, role: organizationMembers.role })
    .from(organizations)
    .leftJoin(
      organizationMembers,
      and(eq(organizationMembers.organizationId, organizations.id), eq(organizationMembers.userId, actor.userId)),
    )
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!row || !row.role) throw new DomainError("forbidden", "You're not a member of that organization.");
  const isAdmin = row.role === "owner" || row.role === "admin";
  if (!isAdmin && !row.org.membersCanCreateProjects) {
    throw new DomainError("forbidden", "Only this organization's admins can start projects for it.");
  }
  return row.org;
}

/**
 * Resolves the codified fields of a project form: category and stage keys (or a new
 * term typed into "Add a new …"), the neighborhood (matched to its term, or added),
 * and detail values (plus a new detail field typed into the form).
 */
async function resolveCodifiedFields(
  ctx: Ctx,
  input: {
    category?: string;
    newCategory?: string;
    stage?: string;
    newStage?: string;
    neighborhood?: string;
    details?: Record<string, string>;
    newDetailLabel?: string;
    newDetailValue?: string;
  },
  organizationId: string | null,
) {
  let terms: Term[] = await loadTerms(ctx.db, [organizationId]);
  const values: { category?: string; stage?: string; neighborhood?: string | null; details?: Record<string, string> } = {};

  if (input.newCategory) values.category = (await ensureTerm(ctx, "category", input.newCategory, { organizationId })).key;
  else if (input.category) values.category = requireTermKey(terms, "category", input.category, organizationId).key;

  if (input.newStage) values.stage = (await ensureTerm(ctx, "stage", input.newStage, { organizationId })).key;
  else if (input.stage) values.stage = requireTermKey(terms, "stage", input.stage, organizationId).key;

  if (input.neighborhood !== undefined) {
    const name = input.neighborhood ? normalizeLabel(input.neighborhood) : "";
    if (!name) values.neighborhood = null;
    else {
      const known = terms.find(
        (t) =>
          t.kind === "neighborhood" &&
          t.status !== "rejected" &&
          t.label.toLowerCase() === name.toLowerCase() &&
          (t.organizationId === null || t.organizationId === organizationId),
      );
      values.neighborhood = known ? known.label : (await ensureTerm(ctx, "neighborhood", name, { organizationId })).label;
    }
  }

  if (input.details !== undefined || input.newDetailLabel) {
    const details = { ...(input.details ?? {}) };
    if (input.newDetailLabel && input.newDetailValue) {
      const field = await ensureTerm(ctx, "detail", input.newDetailLabel, { organizationId, fieldType: "text" });
      terms = [...terms.filter((t) => t.id !== field.id), field];
      details[field.key] = input.newDetailValue;
    }
    values.details = validateDetails(terms, details, organizationId);
  }
  return values;
}

/** Accepts typed input or raw form fields; everything is validated here. */
export async function createProject(ctx: Ctx, rawInput: CreateProjectInput | Record<string, unknown>): Promise<Project> {
  const actor = requireActor(ctx.actor);
  if (actor.isGuest) throw new DomainError("unauthenticated", "Create a free account to start a project.");
  if (actor.via !== "web") throw new DomainError("forbidden", "Projects are started from the website.");
  const input = parseInput(createProjectInput, rawInput);
  const organization = await organizationForNewProject(ctx, input.organizationId);
  const organizationId = organization?.id ?? null;
  const codified = await resolveCodifiedFields(ctx, input, organizationId);
  const slug = await uniqueSlug(ctx.db, slugify(input.title));

  const project = await ctx.db.transaction(async (tx) => {
    const [created] = await tx
      .insert(projects)
      .values({
        slug,
        title: input.title,
        summary: input.summary,
        visibility: input.visibility ?? organization?.defaultVisibility ?? "public",
        stage: codified.stage ?? "idea",
        category: codified.category ?? "other",
        neighborhood: codified.neighborhood ?? null,
        city: input.city ?? null,
        address: input.address ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        fundingGoalCents: toCents(input.fundingGoal),
        ownerId: actor.userId,
        organizationId,
        language: input.language,
        agentAccess: input.agentAccess ?? organization?.defaultAgentAccess ?? "contribute",
        autoTranslate: input.autoTranslate ?? true,
        contactEnabled: input.contactEnabled ?? true,
        contactPrompt: input.contactPrompt ?? "",
        embedEnabled: input.embedEnabled ?? true,
        embedDomains: input.embedDomains ?? [],
        details: codified.details ?? {},
      })
      .returning();
    await tx.insert(projectMembers).values({ projectId: created.id, userId: actor.userId, role: "owner" });

    // Every project starts with a guided plan template.
    const [document] = await tx
      .insert(documents)
      .values({ projectId: created.id, kind: "plan", title: input.title, revisionSeq: 1 })
      .returning();
    const sections = normalizeSections(
      PLAN_TEMPLATE.map((section, index) => (index === 0 && input.summary ? { ...section, body: input.summary } : section)),
    );
    const [revision] = await tx
      .insert(revisions)
      .values({ documentId: document.id, number: 1, authorId: actor.userId, message: "Started the plan", sections })
      .returning();
    await tx.update(documents).set({ headRevisionId: revision.id }).where(eq(documents.id, document.id));
    return created;
  });
  await audit(ctx, {
    action: "project.created",
    projectId: project.id,
    projectTitle: project.title,
    organizationId,
    metadata: { visibility: project.visibility },
  });
  await requestTranslationHook(ctx, project.id);
  return project;
}

const FIELD_NAMES = ["title", "summary", "stage", "category", "neighborhood", "city", "address", "fundingGoalCents", "language", "details"] as const;

export async function updateProject(
  ctx: Ctx,
  slug: string,
  rawInput: UpdateProjectInput | Record<string, unknown>,
): Promise<Project> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const input = parseInput(updateProjectInput, rawInput);
  const administers = can.administer(ctx.actor, access);
  if (input.visibility && input.visibility !== project.visibility) requirePermission("administer", ctx.actor, access);
  if (input.agentAccess && input.agentAccess !== project.agentAccess) requirePermission("administer", ctx.actor, access);
  if (input.autoTranslate !== undefined && input.autoTranslate !== project.autoTranslate) requirePermission("administer", ctx.actor, access);
  const embedChanged =
    (input.embedEnabled !== undefined && input.embedEnabled !== project.embedEnabled) ||
    (input.embedDomains !== undefined && JSON.stringify(input.embedDomains) !== JSON.stringify(project.embedDomains ?? []));
  if (embedChanged) requirePermission("administer", ctx.actor, access);
  // A cleared neighborhood arrives as a present-but-empty field.
  const codified = await resolveCodifiedFields(
    ctx,
    { ...input, neighborhood: "neighborhood" in input ? (input.neighborhood ?? "") : undefined },
    project.organizationId,
  );

  const [updated] = await ctx.db
    .update(projects)
    .set({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.summary !== undefined && { summary: input.summary }),
      ...(input.visibility !== undefined && administers && { visibility: input.visibility }),
      ...(codified.stage !== undefined && { stage: codified.stage }),
      ...(codified.category !== undefined && { category: codified.category }),
      ...(codified.neighborhood !== undefined && { neighborhood: codified.neighborhood }),
      ...(codified.details !== undefined && { details: codified.details }),
      ...("city" in input && { city: input.city ?? null }),
      ...("address" in input && { address: input.address ?? null }),
      ...("fundingGoal" in input && { fundingGoalCents: toCents(input.fundingGoal) }),
      ...(input.language !== undefined && { language: input.language }),
      ...(input.agentAccess !== undefined && administers && { agentAccess: input.agentAccess }),
      ...(input.autoTranslate !== undefined && administers && { autoTranslate: input.autoTranslate }),
      ...(input.contactEnabled !== undefined && { contactEnabled: input.contactEnabled }),
      ...(input.contactPrompt !== undefined && { contactPrompt: input.contactPrompt }),
      ...(input.embedEnabled !== undefined && administers && { embedEnabled: input.embedEnabled }),
      ...(input.embedDomains !== undefined && administers && { embedDomains: input.embedDomains }),
    })
    .where(eq(projects.id, project.id))
    .returning();

  const changed = FIELD_NAMES.filter((field) => JSON.stringify(updated[field]) !== JSON.stringify(project[field]));
  const base = { projectId: project.id, projectTitle: updated.title, organizationId: project.organizationId };
  if (changed.length > 0 || updated.contactEnabled !== project.contactEnabled || updated.contactPrompt !== project.contactPrompt) {
    await audit(ctx, { action: "project.updated", ...base, metadata: { fields: changed } });
  }
  if (updated.visibility !== project.visibility) {
    await audit(ctx, { action: "project.visibility_changed", ...base, metadata: { from: project.visibility, to: updated.visibility } });
  }
  if (updated.agentAccess !== project.agentAccess) {
    await audit(ctx, { action: "project.agent_access_changed", ...base, metadata: { from: project.agentAccess, to: updated.agentAccess } });
  }
  if (updated.embedEnabled !== project.embedEnabled || JSON.stringify(updated.embedDomains) !== JSON.stringify(project.embedDomains)) {
    await audit(ctx, { action: "project.embed_changed", ...base, metadata: { enabled: updated.embedEnabled, domains: updated.embedDomains } });
  }
  const textChanged = changed.some((field) => field === "title" || field === "summary" || field === "language") || updated.contactPrompt !== project.contactPrompt;
  if (textChanged || (updated.autoTranslate && !project.autoTranslate)) {
    await requestTranslationHook(ctx, project.id);
  }
  return updated;
}

/** Marks a project as recently active so it rises in listings. */
export async function touchProject(db: Database, projectId: string) {
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
}

// The translation cache imports this module, so it registers itself instead of being imported here.
type TranslationHook = (ctx: Ctx, projectId: string) => Promise<void>;
let translationHook: TranslationHook | null = null;
export function setTranslationHook(hook: TranslationHook) {
  translationHook = hook;
}
/** Asks the translation cache to refresh a project's other languages (after the response, when possible). */
export async function requestTranslationHook(ctx: Ctx, projectId: string) {
  if (!translationHook) return;
  try {
    await translationHook(ctx, projectId);
  } catch (error) {
    console.error("[translation] could not queue", error);
  }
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
  language: projects.language,
  agentAccess: projects.agentAccess,
  fundingGoalCents: projects.fundingGoalCents,
  updatedAt: projects.updatedAt,
  organizationId: projects.organizationId,
  organizationName: organizations.name,
  organizationSlug: organizations.slug,
  ownerName: user.name,
  votes: sql<number>`(select count(*) from ${votes} where ${votes.projectId} = ${projects.id})`.mapWith(Number),
  pledgedCents: sql<number>`(select coalesce(sum(${pledges.amountCents}), 0) from ${pledges} where ${pledges.projectId} = ${projects.id} and ${pledges.kind} = 'money')`.mapWith(
    Number,
  ),
  openProposals: sql<number>`(select count(*) from ${proposals} where ${proposals.projectId} = ${projects.id} and ${proposals.status} = 'open')`.mapWith(
    Number,
  ),
};

export type ProjectListItem = Awaited<ReturnType<typeof listProjects>>[number] & { role?: MemberRole | null; orgRole?: OrgRole | null };

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Projects AI agents may see: everything except projects whose owners turned agents away. */
export function agentVisible(ctx: Ctx): SQL | undefined {
  return isAgentRequest(ctx) ? ne(projects.agentAccess, "none" satisfies AgentAccess) : undefined;
}

export async function listProjects(
  ctx: Ctx,
  filters: {
    query?: string;
    category?: string;
    stage?: string;
    neighborhood?: string;
    organizationId?: string;
    /** Include private projects. Only for callers that checked the actor belongs to `organizationId`. */
    includePrivate?: boolean;
    limit?: number;
  } = {},
) {
  const conditions: SQL[] = filters.includePrivate && filters.organizationId ? [] : [eq(projects.visibility, "public")];
  const agentFilter = agentVisible(ctx);
  if (agentFilter) conditions.push(agentFilter);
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
        ilike(organizations.name, like),
      )!,
    );
  }
  if (filters.category) conditions.push(eq(projects.category, filters.category));
  if (filters.stage) conditions.push(eq(projects.stage, filters.stage));
  if (filters.organizationId) conditions.push(eq(projects.organizationId, filters.organizationId));

  return ctx.db
    .select(listColumns)
    .from(projects)
    .innerJoin(user, eq(user.id, projects.ownerId))
    .leftJoin(organizations, eq(organizations.id, projects.organizationId))
    .where(and(...conditions))
    .orderBy(desc(projects.updatedAt))
    .limit(Math.min(filters.limit ?? 48, 100));
}

/**
 * Projects the person works on: their own teams, plus every project of the
 * organizations they belong to. Agents don't see projects that turned them away.
 */
export async function listMyProjects(ctx: Ctx): Promise<ProjectListItem[]> {
  const actor = requireActor(ctx.actor);
  const agentFilter = agentVisible(ctx);
  const direct = await ctx.db
    .select({ ...listColumns, role: projectMembers.role })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(user, eq(user.id, projects.ownerId))
    .leftJoin(organizations, eq(organizations.id, projects.organizationId))
    .where(and(eq(projectMembers.userId, actor.userId), agentFilter))
    .orderBy(desc(projects.updatedAt));
  const throughOrgs = await ctx.db
    .select({ ...listColumns, orgRole: organizationMembers.role })
    .from(organizationMembers)
    .innerJoin(projects, eq(projects.organizationId, organizationMembers.organizationId))
    .innerJoin(user, eq(user.id, projects.ownerId))
    .leftJoin(organizations, eq(organizations.id, projects.organizationId))
    .where(and(eq(organizationMembers.userId, actor.userId), agentFilter))
    .orderBy(desc(projects.updatedAt));

  const byId = new Map<string, ProjectListItem>();
  for (const row of direct) byId.set(row.id, { ...row, orgRole: null });
  for (const row of throughOrgs) {
    const existing = byId.get(row.id);
    if (existing) existing.orgRole = row.orgRole;
    else byId.set(row.id, { ...row, role: null });
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** True when the person maintains the project directly or through its organization. */
export function maintainsListed(item: Pick<ProjectListItem, "role" | "orgRole">): boolean {
  return item.role === "owner" || item.role === "maintainer" || item.orgRole === "owner" || item.orgRole === "admin";
}

/**
 * SQL for "projects this person maintains": owner or maintainer on the team, or an
 * admin of the organization that owns the project. For review queues.
 */
export function maintainedProjectIds(userId: string): SQL {
  return sql`(
    select ${projectMembers.projectId} from ${projectMembers}
      where ${projectMembers.userId} = ${userId} and ${projectMembers.role} in ('owner', 'maintainer')
    union
    select p.id from ${projects} p
      join ${organizationMembers} om on om.organization_id = p.organization_id
      where om.user_id = ${userId} and om.role in ('owner', 'admin')
  )`;
}

export async function getProjectPermissions(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  let organization: { id: string; slug: string; name: string } | null = null;
  if (loaded.project.organizationId) {
    const [org] = await ctx.db
      .select({ id: organizations.id, slug: organizations.slug, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, loaded.project.organizationId))
      .limit(1);
    organization = org ?? null;
  }
  return { ...loaded, organization, permissions: permissionsFor(ctx.actor, loaded.access) };
}

/** Project ids for many slugs at once (used by exports). */
export async function projectIdsForOrganization(db: Database, organizationId: string): Promise<string[]> {
  const rows = await db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, organizationId));
  return rows.map((row) => row.id);
}
