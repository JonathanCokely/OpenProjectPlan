import type { Database } from "../db";
import type { Storage } from "../storage/types";

/**
 * Who is acting. The web UI and the MCP server both build an Actor and call
 * the same domain functions, so permission checks are identical everywhere.
 */
export type Actor = {
  userId: string;
  name: string;
  /** Anonymous session: can comment, upvote, and pledge, but not contribute to plans. */
  isGuest: boolean;
  /** `mcp` = an AI agent acting for this user through the MCP server. */
  via: "web" | "mcp";
  clientId?: string;
  clientName?: string;
};

/** `storage` is set by tests; everywhere else the configured storage is used. */
export type Ctx = { db: Database; actor: Actor | null; storage?: Storage | null };
