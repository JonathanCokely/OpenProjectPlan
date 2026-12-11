import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { after, connection } from "next/server";
import { cache } from "react";
import { detectAiAgent } from "./ai-agents";
import { db } from "./db";
import { isDomainError, type Actor, type Ctx, type RequestInfo } from "./domain";
import { env } from "./env";

/**
 * The Better Auth session for this request (deduplicated per request).
 * `connection()` marks everything after it as request-time work, so session
 * checks and database reads never run during prerendering.
 *
 * Better Auth is loaded on first use, not when this module is imported: pages import
 * this module, and Next.js also loads pages in helper processes (to list static
 * params), where starting Better Auth would try to open the embedded database.
 */
export const getSession = cache(async () => {
  await connection();
  const { auth } = await import("./auth");
  return auth.api.getSession({ headers: await headers() });
});

export function isSiteAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && env.siteAdminEmails.includes(email!.trim().toLowerCase());
}

export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await getSession();
  if (!session) return null;
  const isGuest = Boolean(session.user.isAnonymous);
  return {
    userId: session.user.id,
    name: session.user.name,
    isGuest,
    via: "web",
    isSiteAdmin: !isGuest && isSiteAdminEmail(session.user.email),
  };
});

/** Keyed hash of an address: enough to rate-limit, useless for finding the person. */
export function hashSource(value: string): string {
  return createHmac("sha256", env.authSecret ?? "local").update(`source:${value}`).digest("base64url").slice(0, 32);
}

/** What the domain layer needs to know about the request: AI agents and a rate-limit key. */
export const getRequestInfo = cache(async (): Promise<RequestInfo> => {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip")?.trim();
  return {
    aiAgent: detectAiAgent(list.get("user-agent")),
    sourceHash: forwarded ? hashSource(forwarded) : undefined,
  };
});

/** Background work (translations) runs after the response is sent, so pages and actions stay fast. */
export function scheduleAfterResponse(task: () => Promise<void>) {
  after(async () => {
    try {
      await task();
    } catch (error) {
      console.error("[background]", error);
    }
  });
}

export async function getCtx(): Promise<Ctx> {
  return { db, actor: await getActor(), request: await getRequestInfo(), schedule: scheduleAfterResponse };
}

/** For pages that need a real account (not a guest session). */
export async function requireMember(next: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor || actor.isGuest) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return actor;
}

/** For site-admin pages: others get a 404, so the console isn't advertised. */
export async function requireSiteAdminPage(next: string): Promise<Actor> {
  const actor = await requireMember(next);
  if (!actor.isSiteAdmin) notFound();
  return actor;
}

/** Turns domain "not found" and "not allowed" into a 404, and "sign in first" into a redirect. */
export async function loadOrNotFound<T>(promise: Promise<T>, next?: string): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    unstable_rethrow(error);
    if (isDomainError(error)) {
      if (error.code === "not_found" || error.code === "forbidden") notFound();
      if (error.code === "unauthenticated" && next) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
    }
    throw error;
  }
}
