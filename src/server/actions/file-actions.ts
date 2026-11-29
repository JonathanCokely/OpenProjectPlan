"use server";

import { refresh } from "next/cache";
import type { FileAccess, FileCategory } from "@/lib/files";
import * as domain from "../domain";
import { getCtx } from "../session";
import { formFields, runAction, type ActionResult } from "./result";

export type StartedUpload = {
  fileId: string;
  reviewRequired: boolean;
  upload: { url: string; method: "PUT"; headers: Record<string, string> };
};

/** Step 1 of a browser upload: checks the file and returns a short-lived link to send it to. */
export async function startFileUploadAction(
  slug: string,
  input: { filename: string; sizeBytes: number; title?: string; category?: FileCategory; access?: FileAccess },
): Promise<ActionResult<StartedUpload>> {
  return runAction(async () => {
    const started = await domain.startFileUpload(await getCtx(), slug, input);
    return {
      fileId: started.file.id,
      reviewRequired: started.reviewRequired,
      upload: { url: started.upload.url, method: started.upload.method, headers: started.upload.headers },
    };
  });
}

/** Step 2: the bytes arrived; check and share (or queue) the file. */
export async function completeFileUploadAction(slug: string, fileId: string): Promise<ActionResult<{ status: string; title: string }>> {
  const result = await runAction(async () => {
    const file = await domain.completeFileUpload(await getCtx(), slug, fileId);
    return { status: file.status, title: file.title };
  });
  if (result.ok) refresh();
  return result;
}

/** Abandons an upload that failed in the browser. */
export async function cancelFileUploadAction(slug: string, fileId: string): Promise<ActionResult> {
  return runAction(async () => domain.deleteFile(await getCtx(), slug, fileId));
}

export async function reviewFileAction(slug: string, fileId: string, decision: "approve" | "decline"): Promise<ActionResult> {
  const result = await runAction(async () => domain.reviewFile(await getCtx(), slug, fileId, decision));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: decision === "approve" ? "Shared on the project." : "Declined and deleted." };
}

export async function updateFileAction(slug: string, fileId: string, _previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  // An emptied description should clear it, so it isn't dropped like other blank fields.
  const description = formData.get("description");
  const input = { ...formFields(formData), ...(typeof description === "string" && { description }) };
  const result = await runAction(async () => domain.updateFileDetails(await getCtx(), slug, fileId, input));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Saved." };
}

export async function deleteFileAction(slug: string, fileId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.deleteFile(await getCtx(), slug, fileId));
  if (result.ok) refresh();
  return result.ok ? { ok: true } : result;
}
