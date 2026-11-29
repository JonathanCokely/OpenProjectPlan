// Central place for server configuration. Read lazily-safe values only;
// never throw at import time, because `next build` imports server modules.

const isProduction = process.env.NODE_ENV === "production";
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

function resolveAppUrl(): string {
  const raw =
    process.env.BETTER_AUTH_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ??
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function resolveAuthSecret(): string | undefined {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  // Local development and the build step get a fixed placeholder; a running
  // production server without a secret will refuse to start auth.
  if (!isProduction || isBuildPhase) return "local-development-secret-not-for-production-use";
  return undefined;
}

function megabytes(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Math.round((Number.isFinite(value) && value > 0 ? value : fallback) * 1024 * 1024);
}

/**
 * Where uploaded files live.
 * - `s3`: any S3-compatible service. Cloudflare R2 is the default choice (see docs/files.md).
 * - `local`: a folder on this machine. The default in development; in production only
 *   when STORAGE_DRIVER=local is set explicitly (a server with a persistent disk).
 * - `none`: uploads are turned off (production without storage settings).
 */
function resolveStorageDriver(): "s3" | "local" | "none" {
  const explicit = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  if (explicit === "s3" || explicit === "local" || explicit === "none") return explicit;
  if (process.env.S3_BUCKET) return "s3";
  return isProduction ? "none" : "local";
}

function resolveS3Endpoint(): string | undefined {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  if (endpoint) return endpoint.replace(/\/+$/, "");
  // Shortcut for Cloudflare R2: the account id is enough to build the endpoint.
  const r2Account = process.env.R2_ACCOUNT_ID?.trim();
  return r2Account ? `https://${r2Account}.r2.cloudflarestorage.com` : undefined;
}

export const env = {
  isProduction,
  /** Postgres connection string (Neon in production). Unset = embedded PGlite. */
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** Where the embedded PGlite database lives when DATABASE_URL is unset. */
  pgliteDir: process.env.PGLITE_DIR ?? ".data/pglite",
  /** Run pending migrations when the server starts (always on for PGlite). */
  autoMigrate: process.env.AUTO_MIGRATE === "true",
  appUrl: resolveAppUrl(),
  authSecret: resolveAuthSecret(),
  /** Vercel Cron sends this as a bearer token to /api/cron/* routes. */
  cronSecret: process.env.CRON_SECRET || undefined,

  storage: {
    driver: resolveStorageDriver(),
    localDir: process.env.LOCAL_STORAGE_DIR ?? ".data/uploads",
    s3: {
      endpoint: resolveS3Endpoint(),
      // R2 uses "auto"; other services use their region name (e.g. us-east-005 for Backblaze).
      region: process.env.S3_REGION?.trim() || "auto",
      bucket: process.env.S3_BUCKET?.trim(),
      accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim(),
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim(),
      // Path-style (endpoint/bucket/key) works on R2, Backblaze B2, Neon, and MinIO.
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    },
  },

  uploads: {
    /** Largest single file. Keep under what your plan's functions can process. */
    maxFileBytes: megabytes("UPLOAD_MAX_MB", 25),
    /** Total storage per project, counting files waiting for review. */
    projectQuotaBytes: megabytes("PROJECT_STORAGE_QUOTA_MB", 500),
  },
};
