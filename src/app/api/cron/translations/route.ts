import { db } from "@/server/db";
import { runPendingTranslations } from "@/server/domain";
import { env } from "@/server/env";
import { getMachineTranslator } from "@/server/translation";

// Translations normally run right after each change. This daily safety net (see vercel.json)
// finishes any that were cut short, for example when a deployment restarted mid-job.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!env.cronSecret || request.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const translator = getMachineTranslator();
  if (!translator) return Response.json({ translated: 0, skipped: "translation is not configured (ANTHROPIC_API_KEY)" });
  const results = await runPendingTranslations(db, translator, { limit: 20 });
  return Response.json({ translated: results.length, results });
}
