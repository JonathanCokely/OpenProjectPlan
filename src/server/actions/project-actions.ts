"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import * as domain from "../domain";
import { getCtx } from "../session";
import { detailFields, done, formFields, runAction, type ActionResult } from "./result";

/** "__new__" in a select means "Add a new …": the typed name arrives in `new<Field>`. */
function projectInput(formData: FormData, { update }: { update: boolean }) {
  const fields: Record<string, unknown> = formFields(formData);
  for (const key of ["category", "stage"]) {
    if (fields[key] === "__new__") delete fields[key];
    else delete fields[`new${key[0].toUpperCase()}${key.slice(1)}`];
  }
  if (fields.neighborhood === "__new__") fields.neighborhood = fields.newNeighborhood;
  delete fields.newNeighborhood;
  const details = detailFields(formData);
  if (details) fields.details = details;
  for (const key of Object.keys(fields)) if (key.startsWith("detail.")) delete fields[key];
  // Checkboxes are only sent when checked; the form marks which ones it showed.
  for (const box of ["autoTranslate", "contactEnabled", "embedEnabled"]) {
    if (formData.has(`${box}__present`)) fields[box] = formData.get(box) === "on";
    delete fields[`${box}__present`];
  }
  if (update) {
    // Optional text fields that were cleared should be cleared in the database too.
    for (const key of ["neighborhood", "city", "address", "fundingGoal", "contactPrompt", "embedDomains"]) {
      if (formData.has(key) && !(key in fields)) fields[key] = key === "contactPrompt" || key === "embedDomains" ? "" : undefined;
    }
  }
  return fields;
}

export async function createProjectAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.createProject(await getCtx(), projectInput(formData, { update: false })));
  if (result.ok && result.data) redirect(`/p/${result.data.slug}?created=1`);
  return result;
}

export async function updateProjectAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.updateProject(await getCtx(), slug, projectInput(formData, { update: true })));
  if (!result.ok) return result;
  refresh();
  return done("Project details saved.");
}

/** The AI-agent, translation, and contact settings (a separate form on the settings page). */
export async function updateProjectAccessAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const fields = projectInput(formData, { update: true });
  const result = await runAction(async () => domain.updateProject(await getCtx(), slug, fields));
  if (!result.ok) return result;
  refresh();
  return done("Settings saved.");
}

export async function requestTranslationAction(slug: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.requestTranslation(await getCtx(), slug));
  if (!result.ok) return result;
  refresh();
  return done("The translation agent is on it. Check back in a minute.");
}

export async function transferProjectAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const target = String(formData.get("target") ?? "");
  const input = target.startsWith("user:")
    ? { toUserId: target.slice(5) }
    : target.startsWith("org:")
      ? { toOrganizationId: target.slice(4) }
      : target === "none"
        ? { removeOrganization: true as const }
        : {};
  const result = await runAction(async () => domain.transferProject(await getCtx(), slug, input));
  if (!result.ok) return result;
  refresh();
  return done("Done. The project has moved.");
}

export async function deleteProjectAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.deleteProject(await getCtx(), slug, String(formData.get("confirm") ?? "")));
  if (result.ok) redirect("/dashboard?deleted=1");
  return result;
}
