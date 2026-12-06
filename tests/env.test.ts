import { describe, expect, it, vi } from "vitest";
import { checkAppUrl, resolveAppUrl, resolveTrustedOrigins } from "@/server/env";

// What the live site had on 2026-12-06: Neon Auth's address in BETTER_AUTH_URL. Better Auth
// took its path (/neondb/auth) as the place auth routes live, so every /api/auth/* request,
// sign-up included, answered an empty 404.
const neonAuthUrl = "https://ep-quiet-river-a1b2c3d4.neonauth.c-2.us-east-2.aws.neon.tech/neondb/auth";

const production = {
  VERCEL_ENV: "production",
  VERCEL_PROJECT_PRODUCTION_URL: "openprojectplan.vercel.app",
  VERCEL_BRANCH_URL: "openprojectplan-git-main-jonathancokelys-projects.vercel.app",
  VERCEL_URL: "openprojectplan-abc123-jonathancokelys-projects.vercel.app",
};

const preview = {
  VERCEL_ENV: "preview",
  VERCEL_PROJECT_PRODUCTION_URL: "openprojectplan.vercel.app",
  VERCEL_BRANCH_URL: "openprojectplan-git-fix-jonathancokelys-projects.vercel.app",
  VERCEL_URL: "openprojectplan-xyz789-jonathancokelys-projects.vercel.app",
};

describe("checkAppUrl", () => {
  it("accepts an origin and normalizes case and trailing slashes", () => {
    expect(checkAppUrl("https://openprojectplan.vercel.app")).toEqual({ url: "https://openprojectplan.vercel.app" });
    expect(checkAppUrl("https://OpenProjectPlan.org/")).toEqual({ url: "https://openprojectplan.org" });
    expect(checkAppUrl("http://localhost:3000")).toEqual({ url: "http://localhost:3000" });
  });

  it("rejects Neon hosts, paths, and values that aren't full web addresses", () => {
    for (const value of [
      neonAuthUrl,
      "https://ep-quiet-river-a1b2c3d4.neonauth.c-2.us-east-2.aws.neon.tech",
      "https://openprojectplan.vercel.app/api/auth",
      "https://openprojectplan.vercel.app/?ref=1",
      "openprojectplan.vercel.app",
      "localhost:3000",
      "ftp://openprojectplan.vercel.app",
    ]) {
      expect(checkAppUrl(value), value).toHaveProperty("problem");
    }
  });
});

describe("resolveAppUrl", () => {
  it("skips Neon Auth's URL, says why, and uses the production domain Vercel provides", () => {
    const report = vi.fn();
    expect(resolveAppUrl({ ...production, BETTER_AUTH_URL: neonAuthUrl }, report)).toBe(
      "https://openprojectplan.vercel.app",
    );
    expect(report).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledWith(
      expect.stringMatching(/BETTER_AUTH_URL points to Neon .*Ignoring it and using https:\/\/openprojectplan\.vercel\.app/),
    );
  });

  it("uses a valid BETTER_AUTH_URL, such as a custom domain, without complaint", () => {
    const report = vi.fn();
    expect(resolveAppUrl({ ...production, BETTER_AUTH_URL: " https://openprojectplan.org/ " }, report)).toBe(
      "https://openprojectplan.org",
    );
    expect(report).not.toHaveBeenCalled();
  });

  it("falls back to NEXT_PUBLIC_APP_URL, then Vercel's address, then localhost", () => {
    const report = vi.fn();
    expect(resolveAppUrl({ NEXT_PUBLIC_APP_URL: "https://example.org" }, report)).toBe("https://example.org");
    expect(resolveAppUrl({ BETTER_AUTH_URL: "", ...production }, report)).toBe("https://openprojectplan.vercel.app");
    expect(resolveAppUrl({}, report)).toBe("http://localhost:3000");
    expect(report).not.toHaveBeenCalled();
  });

  it("reports the address actually used when a later variable is valid", () => {
    const report = vi.fn();
    const url = resolveAppUrl({ BETTER_AUTH_URL: neonAuthUrl, NEXT_PUBLIC_APP_URL: "https://example.org" }, report);
    expect(url).toBe("https://example.org");
    expect(report).toHaveBeenCalledWith(expect.stringContaining("using https://example.org"));
  });

  it("gives a preview deployment its own address instead of production's", () => {
    expect(resolveAppUrl(preview)).toBe("https://openprojectplan-git-fix-jonathancokelys-projects.vercel.app");
    expect(resolveAppUrl({ ...preview, VERCEL_BRANCH_URL: undefined })).toBe(
      "https://openprojectplan-xyz789-jonathancokelys-projects.vercel.app",
    );
  });

  it("stays on localhost outside a Vercel deployment, even with Vercel variables pulled locally", () => {
    expect(resolveAppUrl({ ...production, VERCEL_ENV: "development" })).toBe("http://localhost:3000");
  });
});

describe("resolveTrustedOrigins", () => {
  it("trusts every address Vercel gives the deployment", () => {
    expect(resolveTrustedOrigins("https://openprojectplan.vercel.app", production)).toEqual([
      "https://openprojectplan.vercel.app",
      "https://openprojectplan-git-main-jonathancokelys-projects.vercel.app",
      "https://openprojectplan-abc123-jonathancokelys-projects.vercel.app",
    ]);
  });

  it("trusts only the app URL outside Vercel", () => {
    expect(resolveTrustedOrigins("http://localhost:3000", {})).toEqual(["http://localhost:3000"]);
  });
});
