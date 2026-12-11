import { NextResponse, type NextRequest } from "next/server";
import {
  isLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  negotiateLocale,
  type Locale,
} from "@/lib/i18n/locales";

// Chooses the interface language for every page request.
//
// Pages live under `app/[lang]`, but people don't see the language in the address:
// `/p/maple` is rewritten to `/en/p/maple` or `/es/p/maple`. The choice comes from
//   1. `?lang=es` (the language switcher's link): remembered in a cookie, then the
//      address is cleaned up with a redirect;
//   2. an explicit `/es/...` or `/en/...` address (shareable links): served as is,
//      and remembered;
//   3. the language cookie;
//   4. the browser's preferred language on a first visit.

const cookieOptions = {
  path: "/",
  maxAge: LOCALE_COOKIE_MAX_AGE,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

function remember(response: NextResponse, request: NextRequest, locale: Locale): NextResponse {
  if (request.cookies.get(LOCALE_COOKIE)?.value !== locale) response.cookies.set(LOCALE_COOKIE, locale, cookieOptions);
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const prefix = pathname.split("/")[1];

  const requested = request.nextUrl.searchParams.get("lang");
  if (isLocale(requested) && (request.method === "GET" || request.method === "HEAD")) {
    const clean = request.nextUrl.clone();
    clean.searchParams.delete("lang");
    // Drop an explicit language prefix too, so the new choice isn't overridden by the address.
    if (isLocale(prefix)) clean.pathname = pathname.slice(prefix.length + 1) || "/";
    return remember(NextResponse.redirect(clean, 303), request, requested);
  }

  if (isLocale(prefix)) return remember(NextResponse.next(), request, prefix);

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : negotiateLocale(request.headers.get("accept-language"));
  const destination = request.nextUrl.clone();
  destination.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(destination);
}

export const config = {
  matcher: [
    // Everything except APIs, file downloads, embedded cards (they pick their own
    // language), OAuth discovery, Next.js internals, and files with an extension
    // (icons, the web manifest, robots.txt, fonts, the embed loader).
    "/((?!api/|_next/|files/|embed/|\\.well-known/|.*\\.[^/]+$).*)",
  ],
};
