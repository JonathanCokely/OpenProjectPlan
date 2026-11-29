import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth, mcpResource } from "@/server/auth";
import { db } from "@/server/db";
import type { Actor } from "@/server/domain";
import { actorFromToken, buildMcpServer } from "@/server/mcp/server";

// Stateless MCP (2026-07-28 spec). Older 2025-era clients are served statelessly too.
const mcpHandler = createMcpHandler(
  ({ authInfo }) => buildMcpServer({ db, actor: (authInfo?.extra?.actor as Actor | undefined) ?? null }),
  { legacy: "stateless" },
);

// Every request needs an OAuth access token issued by this app's Better Auth
// server. Without one, the response tells the MCP client where to sign in.
export const POST = requireMcpAuth(
  auth,
  async (request, claims) => {
    const actor = await actorFromToken(db, claims as Record<string, unknown>);
    if (!actor || actor.isGuest) {
      return Response.json({ error: "This token isn't linked to an account." }, { status: 403 });
    }
    return mcpHandler.fetch(request, {
      authInfo: {
        token: "verified",
        clientId: actor.clientId ?? "unknown",
        scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
        extra: { actor },
      },
    });
  },
  { resource: mcpResource },
);
