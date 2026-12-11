"use server";

import { refresh } from "next/cache";
import * as domain from "../domain";
import { getCtx } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

// Lists everyone picks from (site admins), or an organization's own lists (its admins).
// `organizationId` is null for everyone's lists.

export async function createTermAction(organizationId: string | null, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.createTerm(await getCtx(), formFields(formData), organizationId));
  if (!result.ok) return result;
  refresh();
  return done("Added to the list.");
}

export async function updateTermAction(termId: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  // Keep empty values for fields that can be cleared.
  const fields: Record<string, string> = formFields(formData);
  for (const key of ["labelEs", "labelEn", "description", "options"]) {
    const value = formData.get(key);
    if (typeof value === "string") fields[key] = value;
  }
  const result = await runAction(async () => domain.updateTerm(await getCtx(), termId, fields));
  if (!result.ok) return result;
  refresh();
  return done("Saved.");
}

export async function reviewTermAction(termId: string, decision: "approve" | "decline"): Promise<ActionResult> {
  const result = await runAction(async () => domain.reviewTerm(await getCtx(), termId, decision));
  if (!result.ok) return result;
  refresh();
  return done(decision === "approve" ? "Approved. It's on everyone's list now." : "Declined. It's off the list.");
}

export async function mergeTermAction(fromId: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const intoId = String(formData.get("into") ?? "");
  const result = await runAction(async () => domain.mergeTerm(await getCtx(), fromId, intoId));
  if (!result.ok) return result;
  refresh();
  const moved = result.data?.moved ?? 0;
  return done(moved === 1 ? "Merged. 1 project moved." : "Merged. {count} projects moved.", { count: moved });
}

export async function runTranslationQueueAction(): Promise<ActionResult> {
  const result = await runAction(async () => domain.runTranslationQueue(await getCtx(), 5));
  if (!result.ok) return result;
  refresh();
  const ran = result.data?.length ?? 0;
  return done(ran === 0 ? "Nothing was waiting to be translated." : ran === 1 ? "Ran 1 translation job." : "Ran {count} translation jobs.", { count: ran });
}
