import { connection } from "next/server";
import { embedLoaderScript } from "@/server/embed/loader";
import { env } from "@/server/env";

// The embed loader script (see src/server/embed/loader.ts).
export async function GET() {
  // Built at request time, so a server that gets its address when it starts (not when it's
  // built) still points embeds at itself. Browsers and the CDN keep it for an hour.
  await connection();
  const script = embedLoaderScript(new URL(env.appUrl).origin);
  return new Response(script, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
