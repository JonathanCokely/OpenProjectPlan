import "server-only";
import { headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";
import { isDomainError, type Actor, type Ctx } from "./domain";

/**
 * The Better Auth session for this request (deduplicated per request).
 * `connection()` marks everything after it as request-time work, so session
 * checks and database reads never run during prerendering.
 */
export const getSession = cache(async () => {
  await connection();
  return auth.api.getSession({ headers: await headers() });
});

export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await getSession();
  if (!session) return null;
  return {
    userId: session.user.id,
    name: session.user.name,
    isGuest: Boolean(session.user.isAnonymous),
    via: "web",
  };
});

export async function getCtx(): Promise<Ctx> {
  return { db, actor: await getActor() };
}

/** For pages that need a real account (not a guest session). */
export async function requireMember(next: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor || actor.isGuest) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return actor;
}

/** Turns domain "not found" into a 404 and "sign in first" into a redirect. */
export async function loadOrNotFound<T>(promise: Promise<T>, next?: string): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    unstable_rethrow(error);
    if (isDomainError(error)) {
      if (error.code === "not_found") notFound();
      if (error.code === "unauthenticated" && next) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
    }
    throw error;
  }
}
