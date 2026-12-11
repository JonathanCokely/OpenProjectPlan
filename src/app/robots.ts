import { and, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { LOCALES } from "@/lib/i18n/locales";
import { AI_AGENT_USER_AGENTS } from "@/server/ai-agents";
import { db } from "@/server/db";
import { projects } from "@/server/db/schema";
import { env } from "@/server/env";

// Personal and API pages are off-limits to every crawler. AI crawlers are also asked
// to skip projects whose owners chose "No AI agents" (the pages refuse them anyway).
const PRIVATE_PATHS = ["/api/", "/dashboard", "/account", "/admin", "/consent", "/invite/", "/orgs/new", "/projects/new"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const blocked = await db
    .select({ slug: projects.slug })
    .from(projects)
    .where(and(eq(projects.agentAccess, "none"), eq(projects.visibility, "public")));
  const blockedPaths = blocked.flatMap(({ slug }) => [`/p/${slug}`, ...LOCALES.map((locale) => `/${locale}/p/${slug}`)]);
  const privatePaths = PRIVATE_PATHS.flatMap((path) => (path.startsWith("/api/") ? [path] : [path, ...LOCALES.map((locale) => `/${locale}${path}`)]));
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: privatePaths },
      // A crawler follows only the most specific group that names it, so this one repeats the private paths.
      { userAgent: [...AI_AGENT_USER_AGENTS], allow: "/", disallow: [...privatePaths, ...blockedPaths] },
    ],
    host: env.appUrl,
  };
}
