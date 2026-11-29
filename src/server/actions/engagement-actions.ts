"use server";

import { refresh } from "next/cache";
import * as domain from "../domain";
import { getCtx } from "../session";
import { formFields, runAction, type ActionResult } from "./result";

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
  return { ok: true, message: "Comment posted." };
}

export async function createPledgeAction(
  slug: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = formFields(formData);
  const result = await runAction(async () =>
    domain.createPledge(await getCtx(), slug, {
      ...fields,
      isPublic: formData.get("hideName") !== "on",
    }),
  );
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Thank you! Your pledge is recorded. No money has been charged." };
}

export async function setCommentHiddenAction(slug: string, commentId: string, hidden: boolean): Promise<ActionResult> {
  const result = await runAction(async () => domain.setCommentHidden(await getCtx(), slug, commentId, hidden));
  if (result.ok) refresh();
  return result.ok ? { ok: true } : result;
}
