"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { PlanSection } from "@/lib/sections";
import * as domain from "../domain";
import { getCtx } from "../session";
import { jsonField, runAction, type ActionResult } from "./result";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function savePlanAction(slug: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () =>
    domain.saveRevision(await getCtx(), slug, {
      sections: jsonField<PlanSection[]>(formData, "sections"),
      message: text(formData, "message"),
      baseRevisionId: text(formData, "baseRevisionId"),
    }),
  );
  if (result.ok) redirect(`/p/${slug}?saved=1`);
  return result;
}

export async function createProposalAction(
  slug: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(async () =>
    domain.createProposal(await getCtx(), slug, {
      title: text(formData, "title"),
      description: text(formData, "description"),
      sections: jsonField<PlanSection[]>(formData, "sections"),
      baseRevisionId: text(formData, "baseRevisionId") || undefined,
    }),
  );
  if (result.ok && result.data) redirect(`/p/${slug}/proposals/${result.data.number}`);
  return result;
}

export async function mergeProposalAction(
  slug: string,
  number: number,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(async () =>
    domain.mergeProposal(await getCtx(), slug, number, { note: text(formData, "note") || undefined }),
  );
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Merged. The plan is updated." };
}

export async function mergeWithEditsAction(
  slug: string,
  number: number,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(async () =>
    domain.mergeProposal(await getCtx(), slug, number, {
      sections: jsonField<PlanSection[]>(formData, "sections"),
      note: text(formData, "note") || undefined,
    }),
  );
  if (result.ok) redirect(`/p/${slug}/proposals/${number}`);
  return result;
}

export async function rejectProposalAction(
  slug: string,
  number: number,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(async () =>
    domain.rejectProposal(await getCtx(), slug, number, { note: text(formData, "note") || undefined }),
  );
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Proposal declined." };
}

export async function withdrawProposalAction(slug: string, number: number): Promise<ActionResult> {
  const result = await runAction(async () => domain.withdrawProposal(await getCtx(), slug, number));
  if (result.ok) refresh();
  return result.ok ? { ok: true, message: "Proposal withdrawn." } : result;
}
