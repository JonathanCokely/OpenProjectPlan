/**
 * Applies the SQL migrations in drizzle/ to the app's database.
 *
 *   npm run db:migrate
 *     Migrates the database the app uses: DATABASE_URL from the shell, .env.local, or .env,
 *     or the embedded database (.data/pglite) when it isn't set. Prints which one first.
 *
 *   npm run build   (runs `tsx scripts/migrate.ts --deploy` before `next build`)
 *     On Vercel production builds, migrates the database before the new code goes live. If
 *     that fails, the build stops and Vercel keeps serving the last successful deployment.
 *     Other builds skip it: preview deployments share the production database unless Neon
 *     gives each one its own branch. MIGRATE_ON_BUILD=true or false overrides the default.
 */
import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { describeDatabase, directConnectionString, withExplicitSslMode } from "@/server/db/connection-string";

const migrationsFolder = path.join(process.cwd(), "drizzle");
const deploying = process.argv.includes("--deploy");

/** Any fixed number: two runs of this script at once wait for each other on this lock. */
const MIGRATION_LOCK = 4_157_310_092;

/** A setup problem with a plain-language fix; printed without a stack trace. */
class SetupError extends Error {}

function buildDecision(): { run: boolean; reason: string } {
  const setting = process.env.MIGRATE_ON_BUILD?.trim().toLowerCase();
  if (setting === "true") return { run: true, reason: "MIGRATE_ON_BUILD=true" };
  if (setting === "false") return { run: false, reason: "MIGRATE_ON_BUILD=false" };
  if (process.env.VERCEL_ENV === "production") return { run: true, reason: "Vercel production build" };
  if (process.env.VERCEL_ENV === "preview") {
    return {
      run: false,
      reason:
        "preview builds share the production database unless Neon gives each preview its own branch " +
        "(if it does, set MIGRATE_ON_BUILD=true for the Preview environment)",
    };
  }
  return { run: false, reason: "not a Vercel production build (run `npm run db:migrate` to migrate by hand)" };
}

function migrationsInRepo(): number {
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
    entries: unknown[];
  };
  return journal.entries.length;
}

async function appliedMigrations(client: Client): Promise<number> {
  const table = await client.query<{ name: string | null }>(
    "select to_regclass('drizzle.__drizzle_migrations')::text as name",
  );
  if (!table.rows[0]?.name) return 0;
  const result = await client.query<{ count: number }>("select count(*)::int as count from drizzle.__drizzle_migrations");
  return result.rows[0]?.count ?? 0;
}

async function migratePostgres(databaseUrl: string): Promise<void> {
  const target = describeDatabase(databaseUrl);
  console.log(`Applying database migrations to ${target}...`);

  // Direct connection (not Neon's pooler), so the advisory lock below holds for the whole run.
  const client = new Client({
    connectionString: withExplicitSslMode(directConnectionString(databaseUrl)),
    connectionTimeoutMillis: 30_000,
  });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1::bigint)", [MIGRATION_LOCK]);
    const before = await appliedMigrations(client);
    await migrate(drizzle({ client }), { migrationsFolder });
    const after = await appliedMigrations(client);
    const added = after - before;
    const total = migrationsInRepo();
    console.log(
      added > 0
        ? `Applied ${added} migration${added === 1 ? "" : "s"}; ${target} is up to date (${after} of ${total}).`
        : `${target} was already up to date (${after} of ${total} migrations).`,
    );
  } finally {
    // Ending the session also releases the advisory lock.
    await client.end();
  }
}

async function migrateEmbedded(): Promise<void> {
  const [{ connectPglite }, { env }] = await Promise.all([import("@/server/db"), import("@/server/env")]);
  console.log(`DATABASE_URL isn't set, so applying migrations to the embedded database at ${env.pgliteDir}...`);
  const connection = connectPglite(env.pgliteDir);
  try {
    await connection.migrate();
  } finally {
    await connection.close();
  }
  console.log(`The embedded database at ${env.pgliteDir} is up to date.`);
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL || undefined;

  if (deploying) {
    const decision = buildDecision();
    if (!decision.run) {
      console.log(`Skipping database migrations: ${decision.reason}.`);
      return;
    }
    if (!databaseUrl) {
      throw new SetupError(
        "DATABASE_URL isn't set for this deployment, so there's no database to migrate. In Vercel, " +
          "connect the Neon database to this environment (Storage, then the database, then Projects) and redeploy.",
      );
    }
  }

  if (databaseUrl) await migratePostgres(databaseUrl);
  else await migrateEmbedded();
}

main().catch((error: unknown) => {
  console.error(error instanceof SetupError ? error.message : error);
  if (deploying) {
    console.error(
      "\nThe database migration failed, so this build stopped before going live. " +
        "Vercel keeps serving the last successful deployment.",
    );
  }
  process.exitCode = 1;
});
