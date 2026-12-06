import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { migrate as migrateNodePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";
import { env } from "../env";
import { withExplicitSslMode } from "./connection-string";
import * as schema from "./schema";

export type Schema = typeof schema;
/** Works for both drivers, and for transactions (PgTransaction extends PgDatabase). */
export type Database = PgDatabase<PgQueryResultHKT, Schema>;

export interface DbConnection {
  db: Database;
  kind: "pglite" | "postgres";
  migrate(): Promise<void>;
  close(): Promise<void>;
}

const migrationsFolder = path.join(process.cwd(), "drizzle");

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Prevents two local processes (for example `npm run dev` and `npm run seed`)
 * from opening the same PGlite directory concurrently and corrupting its WAL.
 */
function acquirePgliteLock(dataDir: string): () => void {
  const lockPath = `${path.resolve(dataDir)}.lock`;
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  if (fs.existsSync(lockPath)) {
    const raw = fs.readFileSync(lockPath, "utf8").trim();
    const pid = Number.parseInt(raw, 10);
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && isProcessAlive(pid)) {
      throw new Error(
        `Embedded PGlite database at "${dataDir}" is already in use by process ${pid}. ` +
          `Stop the other running server or script before starting this one.`,
      );
    }
  }

  fs.writeFileSync(lockPath, `${process.pid}\n`, "utf8");
  let released = false;

  return () => {
    if (released) return;
    released = true;
    try {
      const current = fs.readFileSync(lockPath, "utf8").trim();
      if (current === String(process.pid)) {
        fs.unlinkSync(lockPath);
      }
    } catch {
      // Lock file already removed or inaccessible during shutdown.
    }
  };
}

/** Embedded Postgres (WASM). Pass no directory for an in-memory database (tests). */
export function connectPglite(dataDir?: string): DbConnection {
  let releaseLock: (() => void) | undefined;
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    releaseLock = acquirePgliteLock(dataDir);
  }

  const client = new PGlite(dataDir);
  const db = drizzlePglite({ client, schema });
  let closing: Promise<void> | undefined;

  const onExit = () => {
    releaseLock?.();
  };
  const onSignal = () => {
    void close();
  };

  if (releaseLock) {
    process.once("exit", onExit);
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
  }

  const close = () => {
    closing ??= (async () => {
      if (releaseLock) {
        process.off("exit", onExit);
        process.off("SIGINT", onSignal);
        process.off("SIGTERM", onSignal);
      }
      try {
        if (!client.closed) {
          await client.close();
        }
      } finally {
        releaseLock?.();
      }
    })();
    return closing;
  };

  return {
    db: db as unknown as Database,
    kind: "pglite",
    migrate: async () => {
      await migratePglite(db, { migrationsFolder });
      // Flush a clean checkpoint to disk so restarts have a valid recovery point.
      if (dataDir) {
        await client.exec("CHECKPOINT");
      }
    },
    close,
  };
}

/** Real Postgres (Neon in production). Use the pooled connection string on serverless hosts. */
export function connectPostgres(connectionString: string): DbConnection {
  const pool = new Pool({ connectionString: withExplicitSslMode(connectionString), max: env.isProduction ? 5 : 10 });
  const db = drizzleNodePg({ client: pool, schema });
  return {
    db: db as unknown as Database,
    kind: "postgres",
    migrate: () => migrateNodePg(db, { migrationsFolder }),
    close: () => pool.end(),
  };
}

// One connection per server process, shared across Next.js module graphs and hot reloads.
const globalStore = globalThis as unknown as {
  __oppDb?: { connection?: DbConnection; ready?: Promise<void> };
};
const store = (globalStore.__oppDb ??= {});

export function getConnection(): DbConnection {
  store.connection ??= env.databaseUrl ? connectPostgres(env.databaseUrl) : connectPglite(env.pgliteDir);
  return store.connection;
}

/**
 * Lazily connected database handle. Nothing connects until the first query,
 * so importing server modules during `next build` never opens a database.
 */
export const db: Database = new Proxy({} as Database, {
  get(_target, property) {
    const real = getConnection().db as unknown as Record<PropertyKey, unknown>;
    const value = real[property];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
  },
});

/** Applies pending migrations once per process (always for PGlite, opt-in for Postgres). */
export function ensureDatabaseReady(): Promise<void> {
  if (!store.ready) {
    const connection = getConnection();
    const run =
      connection.kind === "pglite" || env.autoMigrate ? connection.migrate() : Promise.resolve();
    store.ready = run.catch(async (error: unknown) => {
      store.ready = undefined;
      store.connection = undefined;
      await connection.close().catch(() => {});

      const cause = error instanceof Error ? error.cause : undefined;
      const isPgliteAbort =
        connection.kind === "pglite" &&
        ((error instanceof Error && error.message.includes("Aborted")) ||
          (cause instanceof Error && cause.message.includes("Aborted")));

      if (isPgliteAbort) {
        throw new Error(
          `Embedded PGlite database at "${env.pgliteDir}" failed to start (corrupted WAL or unclean shutdown). ` +
            `Back up or remove "${env.pgliteDir}" (e.g. \`rm -rf ${env.pgliteDir}\`) and restart the server.`,
          { cause: error },
        );
      }
      throw error;
    });
  }
  return store.ready;
}
