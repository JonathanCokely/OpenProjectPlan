"use server";

import { refresh } from "next/cache";
import type { PolicyStatus, TaskStatus } from "@/lib/constants";
import * as domain from "../domain";
import { getCtx } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

async function mutate(work: () => Promise<unknown>, message?: string): Promise<ActionResult> {
  const result = await runAction(work);
  if (!result.ok) return result;
  refresh();
  return message ? done(message) : { ok: true };
}

export async function addMilestoneAction(slug: string, _previous: ActionResult | null, formData: FormData) {
  return mutate(async () => domain.addMilestone(await getCtx(), slug, formFields(formData)), "Milestone added.");
}

export async function deleteMilestoneAction(slug: string, milestoneId: string) {
  return mutate(async () => domain.deleteMilestone(await getCtx(), slug, milestoneId));
}

export async function addTaskAction(slug: string, _previous: ActionResult | null, formData: FormData) {
  return mutate(async () => domain.addTask(await getCtx(), slug, formFields(formData)), "Task added.");
}

export async function setTaskStatusAction(slug: string, taskId: string, status: TaskStatus) {
  return mutate(async () => domain.setTaskStatus(await getCtx(), slug, taskId, status));
}

export async function deleteTaskAction(slug: string, taskId: string) {
  return mutate(async () => domain.deleteTask(await getCtx(), slug, taskId));
}

export async function addPolicyItemAction(slug: string, _previous: ActionResult | null, formData: FormData) {
  return mutate(async () => domain.addPolicyItem(await getCtx(), slug, formFields(formData)), "Added to the policy tracker.");
}

export async function setPolicyStatusAction(slug: string, itemId: string, status: PolicyStatus) {
  return mutate(async () => domain.setPolicyStatus(await getCtx(), slug, itemId, status));
}

export async function deletePolicyItemAction(slug: string, itemId: string) {
  return mutate(async () => domain.deletePolicyItem(await getCtx(), slug, itemId));
}
