"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import * as domain from "../domain";
import { getCtx } from "../session";
import { formFields, runAction, type ActionResult } from "./result";

export async function createProjectAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.createProject(await getCtx(), formFields(formData)));
  if (result.ok && result.data) redirect(`/p/${result.data.slug}?created=1`);
  return result;
}

export async function updateProjectAction(
  slug: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = formFields(formData);
  // Optional text fields that were cleared should be cleared in the database too.
  for (const key of ["neighborhood", "city", "address", "fundingGoal"]) {
    if (formData.has(key) && !(key in fields)) (fields as Record<string, string | undefined>)[key] = undefined;
  }
  const result = await runAction(async () => domain.updateProject(await getCtx(), slug, fields));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Project details saved." };
}
