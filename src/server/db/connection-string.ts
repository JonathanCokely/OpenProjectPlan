// Small, pure helpers for Postgres connection strings (Neon in production).
// No I/O, so scripts, the app, and tests can all import them.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Splits `postgres://user:pass@host:port/db?query` into the parts we need, without re-encoding anything. */
function parts(connectionString: string): { prefix: string; host: string; rest: string } | undefined {
  const match = /^(postgres(?:ql)?:\/\/(?:[^@/?#]*@)?)(\[[^\]]+\]|[^/:?#]+)(.*)$/i.exec(connectionString);
  if (!match) return undefined;
  const [, prefix, host, rest] = match;
  return { prefix, host, rest };
}

/**
 * Spells out the TLS check node-postgres already does. pg 8 treats `sslmode=require`,
 * `prefer`, and `verify-ca` as `verify-full`, and logs a SECURITY WARNING on every cold
 * start because pg 9 will give them libpq's weaker meaning. Neon's strings say
 * `sslmode=require`, so this writes `verify-full`: same behavior today, no warning,
 * and no quiet downgrade later. Strings that opt into libpq semantics are left alone.
 */
export function withExplicitSslMode(connectionString: string): string {
  if (/[?&]uselibpqcompat=/i.test(connectionString)) return connectionString;
  return connectionString.replace(/([?&]sslmode=)(require|prefer|verify-ca)(?=&|#|$)/i, "$1verify-full");
}

/**
 * The direct (unpooled) form of a Neon connection string. Neon's pooled hosts end their
 * first label in `-pooler` (ep-name-123456-pooler.us-east-2.aws.neon.tech); migrations
 * should skip the pooler because PgBouncer doesn't keep session state such as the
 * advisory lock that stops two deploys migrating at once. Other hosts are unchanged.
 */
export function directConnectionString(connectionString: string): string {
  const parsed = parts(connectionString);
  if (!parsed || !/\.neon\.tech$/i.test(parsed.host)) return connectionString;
  const [first, ...others] = parsed.host.split(".");
  if (!first.endsWith("-pooler")) return connectionString;
  return `${parsed.prefix}${[first.slice(0, -"-pooler".length), ...others].join(".")}${parsed.rest}`;
}

/** `host/database`, without the user name or password, for log lines. */
export function describeDatabase(connectionString: string): string {
  const parsed = parts(connectionString);
  if (!parsed) return "the configured Postgres database";
  const database = /^(?::\d+)?\/([^?#]+)/.exec(parsed.rest)?.[1];
  return database ? `${parsed.host}/${decodeURIComponent(database)}` : parsed.host;
}

/** True for a Postgres server on this machine (a local install or Docker), not a hosted one. */
export function isLocalDatabase(connectionString: string): boolean {
  const parsed = parts(connectionString);
  return parsed ? LOCAL_HOSTS.has(parsed.host.toLowerCase()) : false;
}
