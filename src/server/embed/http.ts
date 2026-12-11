import { randomBytes } from "node:crypto";
import { frameAncestors } from "@/lib/embed";
import { isLocale, negotiateLocale, type Locale } from "@/lib/i18n/locales";
import { detectAiAgent, isLikelyBot } from "../ai-agents";
import { db } from "../db";
import type { Ctx } from "../domain";
import { hostFromReferrer } from "../domain/embeds";
import { env } from "../env";

// Shared by the embed routes. They're public and cookie-free: no session is read, so an
// embed shows exactly what anyone sees, and nothing personal is set or sent.

/** A request context with no one signed in, that still recognizes AI crawlers. */
export function anonymousCtx(request: Request): Ctx {
  return { db, actor: null, request: { aiAgent: detectAiAgent(request.headers.get("user-agent")) } };
}

/** `?lang=` first, then the browser's language. */
export function requestLocale(request: Request): Locale {
  const lang = new URL(request.url).searchParams.get("lang");
  return isLocale(lang) ? lang : negotiateLocale(request.headers.get("accept-language"));
}

/** Whether to count this request as a person seeing (or clicking) an embed. */
export function countable(request: Request): boolean {
  if (request.headers.get("sec-purpose")?.includes("prefetch") || request.headers.get("purpose") === "prefetch") return false;
  return !isLikelyBot(request.headers.get("user-agent"));
}

export function embeddingSite(request: Request): string {
  return hostFromReferrer(request.headers.get("referer"), new URL(env.appUrl).host);
}

/** The `site` an embed's links pass along: a host name, or "" if it isn't one. */
export function siteParam(value: string | null): string {
  const host = (value ?? "").trim().toLowerCase();
  return /^[a-z0-9.-]{1,200}(:\d{1,5})?$/.test(host) ? host : "";
}

export const newNonce = () => randomBytes(16).toString("base64");

/** An embed page: may be framed by the listed sites (any site when empty), may run only its own script. */
export function embedHtmlResponse(html: string, options: { status?: number; ancestors: readonly string[]; nonce: string; cache: string }) {
  const ancestors = frameAncestors(options.ancestors);
  return new Response(html, {
    status: options.status ?? 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": [
        "default-src 'none'",
        "img-src 'self' https: data:",
        "style-src 'unsafe-inline'",
        "font-src 'self'",
        `script-src 'nonce-${options.nonce}'`,
        "base-uri 'none'",
        "form-action 'none'",
        ...(ancestors ? [`frame-ancestors ${ancestors}`] : []),
      ].join("; "),
      "Cache-Control": options.cache,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      Vary: "Accept-Language",
    },
  });
}
