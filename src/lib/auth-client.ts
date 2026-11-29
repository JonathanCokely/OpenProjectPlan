"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { anonymousClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [anonymousClient(), oauthProviderClient()],
});

/** True when the current page is a step in an OAuth (MCP client) sign-in. */
export function isOAuthFlow(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).has("sig");
}

/** Starts a guest session so a visitor can upvote, comment, or pledge without an account. */
export async function ensureGuestSession(): Promise<boolean> {
  const { data } = await authClient.getSession();
  if (data?.session) return true;
  const result = await authClient.signIn.anonymous();
  return !result.error;
}
