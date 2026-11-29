import { db } from "@/server/db";
import { cleanupAbandonedUploads } from "@/server/domain/files";
import { env } from "@/server/env";
import { getStorage } from "@/server/storage";

// Removes uploads that were started but never finished. Vercel Cron calls this
// daily (see vercel.json) with CRON_SECRET as a bearer token; uploads are also
// cleaned up a project at a time whenever someone starts a new one.
export async function GET(request: Request) {
  if (!env.cronSecret || request.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const storage = getStorage();
  if (!storage) return Response.json({ removed: 0, skipped: "storage is not configured" });
  const removed = await cleanupAbandonedUploads(db, storage, { limit: 500, sweepUploadLinks: true });
  return Response.json({ removed });
}
