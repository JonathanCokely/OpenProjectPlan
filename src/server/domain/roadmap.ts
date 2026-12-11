import { and, asc, eq, max } from "drizzle-orm";
import type { TaskStatus } from "@/lib/constants";
import type { Database } from "../db";
import { milestones, policyItems, tasks } from "../db/schema";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requirePermission } from "./permissions";
import { loadProject, requestTranslationHook, touchProject } from "./projects";
import { milestoneInput, policyItemInput, policyStatusInput, taskInput, taskStatusInput } from "./schemas";

export type Milestone = typeof milestones.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type PolicyItem = typeof policyItems.$inferSelect;

// ---------------------------------------------------------------------------
// Roadmap: milestones and the tasks under them
// ---------------------------------------------------------------------------

export async function getRoadmap(db: Database, projectId: string) {
  const milestoneRows = await db
    .select()
    .from(milestones)
    .where(eq(milestones.projectId, projectId))
    .orderBy(asc(milestones.position), asc(milestones.createdAt));
  const taskRows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.projectId, projectId))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
  const grouped = milestoneRows.map((milestone) => ({
    ...milestone,
    tasks: taskRows.filter((task) => task.milestoneId === milestone.id),
  }));
  return {
    milestones: grouped,
    looseTasks: taskRows.filter((task) => !task.milestoneId),
    tasksDone: taskRows.filter((task) => task.status === "done").length,
    tasksTotal: taskRows.length,
  };
}

async function nextPosition(db: Database, table: typeof milestones | typeof tasks, projectId: string) {
  const [row] = await db.select({ top: max(table.position) }).from(table).where(eq(table.projectId, projectId));
  return (row?.top ?? -1) + 1;
}

export async function addMilestone(ctx: Ctx, slug: string, rawInput: Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const input = parseInput(milestoneInput, rawInput);
  const [milestone] = await ctx.db
    .insert(milestones)
    .values({
      projectId: project.id,
      title: input.title,
      description: input.description,
      targetDate: input.targetDate ?? null,
      position: await nextPosition(ctx.db, milestones, project.id),
    })
    .returning();
  await touchProject(ctx.db, project.id);
  await requestTranslationHook(ctx, project.id);
  return milestone;
}

export async function deleteMilestone(ctx: Ctx, slug: string, milestoneId: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const removed = await ctx.db
    .delete(milestones)
    .where(and(eq(milestones.id, milestoneId), eq(milestones.projectId, project.id)))
    .returning();
  if (removed.length === 0) throw new DomainError("not_found", "Milestone not found.");
  await requestTranslationHook(ctx, project.id);
}

export async function addTask(ctx: Ctx, slug: string, rawInput: Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const input = parseInput(taskInput, rawInput);
  if (input.milestoneId) {
    const [milestone] = await ctx.db
      .select({ id: milestones.id })
      .from(milestones)
      .where(and(eq(milestones.id, input.milestoneId), eq(milestones.projectId, project.id)));
    if (!milestone) throw new DomainError("invalid", "That milestone doesn't belong to this project.");
  }
  const [task] = await ctx.db
    .insert(tasks)
    .values({
      projectId: project.id,
      milestoneId: input.milestoneId ?? null,
      title: input.title,
      dueDate: input.dueDate ?? null,
      position: await nextPosition(ctx.db, tasks, project.id),
    })
    .returning();
  await touchProject(ctx.db, project.id);
  await requestTranslationHook(ctx, project.id);
  return task;
}

export async function setTaskStatus(ctx: Ctx, slug: string, taskId: string, rawStatus: TaskStatus) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const status = parseInput(taskStatusInput, rawStatus);
  const [task] = await ctx.db
    .update(tasks)
    .set({ status, completedAt: status === "done" ? new Date() : null })
    .where(and(eq(tasks.id, taskId), eq(tasks.projectId, project.id)))
    .returning();
  if (!task) throw new DomainError("not_found", "Task not found.");
  await touchProject(ctx.db, project.id);
  return task;
}

export async function deleteTask(ctx: Ctx, slug: string, taskId: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const removed = await ctx.db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.projectId, project.id)))
    .returning();
  if (removed.length === 0) throw new DomainError("not_found", "Task not found.");
  await requestTranslationHook(ctx, project.id);
}

// ---------------------------------------------------------------------------
// Policy tracker: laws, ordinances, permits, and decisions that affect the project
// ---------------------------------------------------------------------------

export async function listPolicyItems(db: Database, projectId: string) {
  return db.select().from(policyItems).where(eq(policyItems.projectId, projectId)).orderBy(asc(policyItems.createdAt));
}

export async function addPolicyItem(ctx: Ctx, slug: string, rawInput: Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const input = parseInput(policyItemInput, rawInput);
  const [item] = await ctx.db
    .insert(policyItems)
    .values({
      projectId: project.id,
      title: input.title,
      jurisdiction: input.jurisdiction,
      status: input.status,
      url: input.url ?? null,
      impact: input.impact,
    })
    .returning();
  await touchProject(ctx.db, project.id);
  await requestTranslationHook(ctx, project.id);
  return item;
}

export async function setPolicyStatus(ctx: Ctx, slug: string, itemId: string, rawStatus: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const status = parseInput(policyStatusInput, rawStatus);
  const [item] = await ctx.db
    .update(policyItems)
    .set({ status })
    .where(and(eq(policyItems.id, itemId), eq(policyItems.projectId, project.id)))
    .returning();
  if (!item) throw new DomainError("not_found", "Policy item not found.");
  return item;
}

export async function deletePolicyItem(ctx: Ctx, slug: string, itemId: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("manage", ctx.actor, access);
  const removed = await ctx.db
    .delete(policyItems)
    .where(and(eq(policyItems.id, itemId), eq(policyItems.projectId, project.id)))
    .returning();
  if (removed.length === 0) throw new DomainError("not_found", "Policy item not found.");
  await requestTranslationHook(ctx, project.id);
}

/** The roadmap and policy tracker together, for one project the actor can see. */
export async function getProjectRoadmap(ctx: Ctx, slug: string) {
  const loaded = await loadProject(ctx, slug);
  const [roadmap, policy] = await Promise.all([getRoadmap(ctx.db, loaded.project.id), listPolicyItems(ctx.db, loaded.project.id)]);
  return { ...loaded, roadmap, policy };
}
