"use server";

import { refresh } from "next/cache";
import * as domain from "../domain";
import { getRequestLocale } from "../i18n";
import { getCtx } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

export async function submitContactAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const fields: Record<string, unknown> = formFields(formData);
  fields.interests = formData.getAll("interests").filter((value): value is string => typeof value === "string");
  const result = await runAction(async () => domain.submitContact(await getCtx(), slug, fields));
  if (!result.ok) return result;
  return done("Thanks! The organizers will get in touch.");
}

/** Name, email, or phone from a visitor who just supported the project. */
export async function shareContactAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const fields: Record<string, unknown> = { ...formFields(formData), preferredLanguage: await getRequestLocale() };
  const result = await runAction(async () => domain.shareContactDetails(await getCtx(), slug, fields));
  if (!result.ok) return result;
  refresh();
  return done("Thanks! The organizers can reach you now.");
}

export async function updateContactAction(slug: string, contactId: string, input: { status?: string; note?: string }): Promise<ActionResult> {
  const result = await runAction(async () => domain.updateContact(await getCtx(), slug, contactId, input));
  if (result.ok) refresh();
  return result.ok ? done("Saved.") : result;
}

export async function deleteContactAction(slug: string, contactId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.deleteContact(await getCtx(), slug, contactId));
  if (result.ok) refresh();
  return result.ok ? done("Deleted.") : result;
}
