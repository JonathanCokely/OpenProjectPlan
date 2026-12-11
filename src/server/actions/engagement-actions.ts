"use server";

import { refresh } from "next/cache";
import * as domain from "../domain";
import { getRequestLocale } from "../i18n";
import { getCtx } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

export async function toggleVoteAction(slug: string): Promise<ActionResult<{ voted: boolean; votes: number }>> {
  const result = await runAction(async () => domain.toggleVote(await getCtx(), slug));
  if (result.ok) refresh();
  return result;
}

export async function addCommentAction(
  slug: string,
  proposalNumber: number | null,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const body = formData.get("body");
  const result = await runAction(async () =>
    domain.addComment(await getCtx(), slug, {
      body: typeof body === "string" ? body : "",
      proposalNumber: proposalNumber ?? undefined,
    }),
  );
  if (!result.ok) return result;
  refresh();
  return done("Comment posted.");
}

export async function createPledgeAction(
  slug: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = formFields(formData);
  const sharedContact = Boolean(fields.contactName || fields.contactEmail || fields.contactPhone);
  const result = await runAction(async () =>
    domain.createPledge(await getCtx(), slug, {
      ...fields,
      isPublic: formData.get("hideName") !== "on",
      preferredLanguage: await getRequestLocale(),
    }),
  );
  if (!result.ok) return result;
  refresh();
  return sharedContact
    ? done("Thank you! Your pledge is recorded, and the organizers can reach you. No money has been charged.")
    : done("Thank you! Your pledge is recorded. No money has been charged.");
}

export async function setCommentHiddenAction(slug: string, commentId: string, hidden: boolean): Promise<ActionResult> {
  const result = await runAction(async () => domain.setCommentHidden(await getCtx(), slug, commentId, hidden));
  if (result.ok) refresh();
  return result.ok ? { ok: true } : result;
}
