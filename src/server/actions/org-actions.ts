"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import * as domain from "../domain";
import { getCtx } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

function orgInput(formData: FormData, update: boolean) {
  const fields: Record<string, unknown> = formFields(formData);
  if (formData.has("membersCanCreateProjects__present")) fields.membersCanCreateProjects = formData.get("membersCanCreateProjects") === "on";
  delete fields.membersCanCreateProjects__present;
  if (update) {
    // Cleared optional fields should be cleared, not ignored.
    for (const key of ["website", "contactEmail", "neighborhood", "description"]) {
      if (formData.has(key) && !(key in fields)) fields[key] = "";
    }
  }
  return fields;
}

export async function createOrganizationAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.createOrganization(await getCtx(), orgInput(formData, false)));
  if (result.ok && result.data) redirect(`/o/${result.data.slug}?created=1`);
  return result;
}

export async function updateOrganizationAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.updateOrganization(await getCtx(), slug, orgInput(formData, true)));
  if (!result.ok) return result;
  refresh();
  return done("Organization saved.");
}

export async function deleteOrganizationAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.deleteOrganization(await getCtx(), slug, String(formData.get("confirm") ?? "")));
  if (result.ok) redirect("/orgs?deleted=1");
  return result;
}

export async function changeOrgMemberRoleAction(slug: string, userId: string, role: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.changeOrganizationMemberRole(await getCtx(), slug, userId, role));
  if (result.ok) refresh();
  return result.ok ? done("Role updated.") : result;
}

export async function removeOrgMemberAction(slug: string, userId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.removeOrganizationMember(await getCtx(), slug, userId));
  if (result.ok) refresh();
  return result.ok ? done("Removed from the organization.") : result;
}

export async function leaveOrganizationAction(slug: string): Promise<ActionResult> {
  const ctx = await getCtx();
  const result = await runAction(async () => domain.removeOrganizationMember(ctx, slug, ctx.actor?.userId ?? ""));
  if (result.ok) redirect(`/o/${slug}?left=1`);
  return result;
}
