import type { Database } from "../db";
import type { Storage } from "../storage/types";
import type { MachineTranslator } from "../translation/types";

/**
 * Who is acting. The web UI and the MCP server both build an Actor and call
 * the same domain functions, so permission checks are identical everywhere.
 */
export type Actor = {
  userId: string;
  name: string;
  /** Anonymous session: can comment, upvote, pledge, and share contact info, but not contribute to plans. */
  isGuest: boolean;
  /** `mcp` = an AI agent acting for this user through the MCP server. */
  via: "web" | "mcp";
  clientId?: string;
  clientName?: string;
  /** Listed in SITE_ADMIN_EMAILS. Site-admin powers only apply on the website, never through agents. */
  isSiteAdmin?: boolean;
};

/** Facts about the request itself, gathered by `getCtx()` from its headers. */
export type RequestInfo = {
  /**
   * Set when the request comes from an AI crawler or browsing agent that names itself
   * in its User-Agent (GPTBot, ClaudeBot, PerplexityBot, ...). Treated like an AI agent
   * for each project's AI-agent setting.
   */
  aiAgent?: string;
  /** Keyed hash of the client's address, for rate limits. Never the address itself. */
  sourceHash?: string;
};

/**
 * `storage` and `translator` are set by tests; everywhere else the configured ones
 * are used. `schedule` runs work after the response is sent (Next.js `after()` on the
 * website and the MCP endpoint); without it, background work waits for the cron job.
 */
export type Ctx = {
  db: Database;
  actor: Actor | null;
  storage?: Storage | null;
  translator?: MachineTranslator | null;
  request?: RequestInfo;
  schedule?: (task: () => Promise<void>) => void;
};

/** True when an AI agent is behind this request: the MCP connector, or a self-identified AI crawler. */
export function isAgentRequest(ctx: Pick<Ctx, "actor" | "request">): boolean {
  return ctx.actor?.via === "mcp" || Boolean(ctx.request?.aiAgent);
}
