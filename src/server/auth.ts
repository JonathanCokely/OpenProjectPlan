import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { anonymous, jwt } from "better-auth/plugins";
import { siteConfig } from "@/lib/site";
import { db } from "./db";
import * as schema from "./db/schema";
import { transferGuestActivity } from "./domain/guests";
import { env } from "./env";

/** The MCP endpoint is an OAuth protected resource; tokens are audience-bound to this URL. */
export const mcpResource = `${env.appUrl}/api/mcp`;

export const auth = betterAuth({
  appName: siteConfig.name,
  // Origin only (checked in env.ts): a path here would move every auth route off /api/auth.
  baseURL: env.appUrl,
  trustedOrigins: env.trustedOrigins,
  secret: env.authSecret,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
  },
  user: {
    // Profile fields people manage on /account. `input: false` keeps sign-up from setting them;
    // the account page writes them through the domain layer.
    additionalFields: {
      locale: { type: "string", required: false, input: false },
      bio: { type: "string", required: false, input: false },
      neighborhood: { type: "string", required: false, input: false },
    },
    // No email provider is set up yet, so addresses aren't verified. Unverified addresses
    // change at once; /account asks for the password first (see src/server/account.ts).
    changeEmail: { enabled: true, updateEmailWithoutVerification: true },
  },
  plugins: [
    // Guests can comment, upvote, and pledge without an account; their
    // activity follows them if they sign up later.
    anonymous({
      emailDomainName: "guest.openprojectplan.invalid",
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        await transferGuestActivity(db, anonymousUser.user.id, newUser.user.id);
      },
    }),
    // Signs access tokens; MCP resource checks verify them against /jwks.
    jwt(),
    // Makes this app the OAuth 2.1 authorization server MCP clients sign in through.
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource: mcpResource,
      // Older MCP clients register themselves (RFC 7591); newer ones use CIMD below.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Desktop MCP clients (Claude Code, Cursor) use http://localhost callbacks
      // without declaring themselves "native"; infer it from the redirect URI.
      clientRegistrationDefaultApplicationType: "infer",
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),
    // Must be last: lets Server Actions set auth cookies.
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
