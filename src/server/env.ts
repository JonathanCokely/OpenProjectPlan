// Central place for server configuration. Read lazily-safe values only;
// never throw at import time, because `next build` imports server modules.

const isProduction = process.env.NODE_ENV === "production";
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

type EnvVars = Record<string, string | undefined>;

const LOCAL_APP_URL = "http://localhost:3000";

/** Variables that can set the app's public address, in order of precedence. */
const APP_URL_VARIABLES = ["BETTER_AUTH_URL", "NEXT_PUBLIC_APP_URL"] as const;

/**
 * Checks that a configured app URL is only an origin (scheme and host), which is how this
 * app is served. Better Auth treats a path in its base URL as the place its routes live, so
 * a URL with a path (Neon Auth's `https://…neonauth….neon.tech/neondb/auth`, for example)
 * moves every auth route off `/api/auth`, and sign-up, sign-in, and sessions all answer 404.
 */
export function checkAppUrl(value: string): { url: string } | { problem: string } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { problem: "is not a full URL; it should look like https://openprojectplan.vercel.app" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { problem: "should start with https://" };
  }
  if (url.hostname.endsWith(".neon.tech")) {
    return {
      problem:
        `points to Neon (${url.host}), not to this app. ` +
        "The NEON_AUTH_* variables the Neon integration adds are for Neon Auth, which this app doesn't use",
    };
  }
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/+$/, "")) {
    return {
      problem: `has more than the site's address (path "${url.pathname}"); it should be only ${url.origin}`,
    };
  }
  return { url: url.origin };
}

/** The address Vercel gives this deployment (from its system environment variables). */
function vercelAppUrl(vars: EnvVars): string | undefined {
  let host: string | undefined;
  if (vars.VERCEL_ENV === "production") host = vars.VERCEL_PROJECT_PRODUCTION_URL || vars.VERCEL_URL;
  else if (vars.VERCEL_ENV === "preview") host = vars.VERCEL_BRANCH_URL || vars.VERCEL_URL;
  return host ? `https://${host}` : undefined;
}

/**
 * The app's public address: the base for Better Auth, links, and the MCP endpoint's OAuth
 * resource id. BETTER_AUTH_URL wins, then NEXT_PUBLIC_APP_URL, then the address Vercel gives
 * this deployment (the production domain, or a preview's own address), then localhost.
 * A configured value that isn't a bare origin is reported and skipped rather than used,
 * because it would take every auth route offline (see `checkAppUrl`).
 */
export function resolveAppUrl(
  vars: EnvVars = process.env,
  report: (message: string) => void = console.error,
): string {
  const problems: string[] = [];
  let configured: string | undefined;
  for (const name of APP_URL_VARIABLES) {
    const value = vars[name]?.trim();
    if (!value) continue;
    const checked = checkAppUrl(value);
    if ("url" in checked) {
      configured = checked.url;
      break;
    }
    problems.push(`${name} ${checked.problem}`);
  }

  const appUrl = configured ?? vercelAppUrl(vars) ?? LOCAL_APP_URL;
  for (const problem of problems) {
    report(
      `[config] ${problem}. Ignoring it and using ${appUrl}. ` +
        "Fix or remove it in your environment variables (on Vercel: Settings > Environment Variables).",
    );
  }
  return appUrl;
}

/**
 * Origins Better Auth accepts sign-in requests and redirects from. Better Auth trusts the app
 * URL already; on Vercel the same deployment also answers at its own deployment address and
 * its branch address, and signing in has to work from each of them.
 */
export function resolveTrustedOrigins(appUrl: string, vars: EnvVars = process.env): string[] {
  const origins = new Set([appUrl]);
  if (vars.VERCEL_ENV === "production" || vars.VERCEL_ENV === "preview") {
    for (const host of [vars.VERCEL_PROJECT_PRODUCTION_URL, vars.VERCEL_BRANCH_URL, vars.VERCEL_URL]) {
      if (host) origins.add(`https://${host}`);
    }
  }
  return [...origins];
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

const appUrl = resolveAppUrl();

export const env = {
  isProduction,
  /** Postgres connection string (Neon in production). Unset = embedded PGlite. */
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** Where the embedded PGlite database lives when DATABASE_URL is unset. */
  pgliteDir: process.env.PGLITE_DIR ?? ".data/pglite",
  /** Run pending migrations when the server starts (always on for PGlite). */
  autoMigrate: process.env.AUTO_MIGRATE === "true",
  /** Public address of the app, origin only (no trailing slash). */
  appUrl,
  /** Origins Better Auth accepts requests and redirects from: appUrl plus this deployment's Vercel addresses. */
  trustedOrigins: resolveTrustedOrigins(appUrl),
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

  /**
   * People who can open the site admin console (/admin): approve new categories,
   * stages, neighborhoods, and detail fields; see organizations, people, activity,
   * and translations. Comma-separated email addresses.
   */
  siteAdminEmails: parseList(process.env.SITE_ADMIN_EMAILS).map((email) => email.toLowerCase()),

  /**
   * The AI agent that keeps Spanish (and English) versions of project plans. Without an
   * API key, pages show the plan in the language it was written in.
   */
  translation: {
    apiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
    model: process.env.TRANSLATION_MODEL?.trim() || "gemini-3.8-flash",
    /** Thinking level for the translation model: low keeps it quick and inexpensive. */
    effort: process.env.TRANSLATION_EFFORT?.trim() || "low",
  },
};

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
