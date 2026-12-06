import { describe, expect, it } from "vitest";
import {
  describeDatabase,
  directConnectionString,
  isLocalDatabase,
  withExplicitSslMode,
} from "@/server/db/connection-string";

const pooled =
  "postgresql://neondb_owner:npg_secret@ep-quiet-river-a1b2c3d4-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const direct =
  "postgresql://neondb_owner:npg_secret@ep-quiet-river-a1b2c3d4.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

describe("withExplicitSslMode", () => {
  it("writes verify-full for the modes pg already treats as verify-full", () => {
    expect(withExplicitSslMode(pooled)).toBe(pooled.replace("sslmode=require", "sslmode=verify-full"));
    expect(withExplicitSslMode("postgres://u@h/db?sslmode=prefer")).toBe("postgres://u@h/db?sslmode=verify-full");
    expect(withExplicitSslMode("postgres://u@h/db?a=1&sslmode=verify-ca")).toBe("postgres://u@h/db?a=1&sslmode=verify-full");
  });

  it("leaves other modes, libpq-compatible strings, and strings without sslmode alone", () => {
    for (const url of [
      "postgres://u@localhost/db",
      "postgres://u@h/db?sslmode=disable",
      "postgres://u@h/db?sslmode=verify-full",
      "postgres://u@h/db?uselibpqcompat=true&sslmode=require",
      "postgres://u@h/db?sslmode=required",
    ]) {
      expect(withExplicitSslMode(url)).toBe(url);
    }
  });
});

describe("directConnectionString", () => {
  it("drops -pooler from Neon hosts and keeps everything else as written", () => {
    expect(directConnectionString(pooled)).toBe(direct);
    expect(directConnectionString(direct)).toBe(direct);
  });

  it("handles a port and newer Neon host names", () => {
    expect(directConnectionString("postgres://u:p@ep-a-b-1-pooler.c-2.us-east-1.aws.neon.tech:5432/db")).toBe(
      "postgres://u:p@ep-a-b-1.c-2.us-east-1.aws.neon.tech:5432/db",
    );
  });

  it("leaves hosts that aren't Neon alone", () => {
    const url = "postgres://u:p@db-pooler.example.com:6543/app";
    expect(directConnectionString(url)).toBe(url);
  });
});

describe("describeDatabase", () => {
  it("shows the host and database without credentials", () => {
    const described = describeDatabase(pooled);
    expect(described).toBe("ep-quiet-river-a1b2c3d4-pooler.us-east-2.aws.neon.tech/neondb");
    expect(described).not.toContain("npg_secret");
    expect(describeDatabase("postgres://localhost:5433/app_dev")).toBe("localhost/app_dev");
  });
});

describe("isLocalDatabase", () => {
  it("tells a Postgres on this machine from a hosted one", () => {
    expect(isLocalDatabase("postgres://u:p@localhost:5432/app")).toBe(true);
    expect(isLocalDatabase("postgresql://127.0.0.1/app")).toBe(true);
    expect(isLocalDatabase("postgres://u@[::1]:5432/app")).toBe(true);
    expect(isLocalDatabase(pooled)).toBe(false);
  });
});
