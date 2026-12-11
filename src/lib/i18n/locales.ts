// Languages the interface speaks. Safe to import anywhere (proxy, server, client).
//
// Every page lives under `app/[lang]`. Visitors don't see the language in the URL:
// `src/proxy.ts` rewrites `/p/maple` to `/es/p/maple` or `/en/p/maple` from the
// language cookie (or the browser's language on a first visit). `/es/...` links and
// `?lang=es` also work, so a Spanish page can be shared as a link.

export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Remembers the visitor's language for a year. Not a secret, so readable by scripts. */
export const LOCALE_COOKIE = "opp_locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language's own name for itself, for the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", es: "Español" };

/** Formatting locales: US English and US Spanish (dollars, month names, number grouping). */
export const FORMAT_LOCALES: Record<Locale, string> = { en: "en-US", es: "es-US" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The other interface language, for a one-tap switch. */
export function otherLocale(locale: Locale): Locale {
  return locale === "es" ? "en" : "es";
}

/**
 * Picks the best supported language from an Accept-Language header
 * ("es-MX,es;q=0.9,en;q=0.8" → "es"). Falls back to English.
 */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const quality = q ? Number.parseFloat(q.slice(2)) : 1;
      return { base: tag.trim().toLowerCase().split("-")[0], quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((entry) => entry.base && entry.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  for (const entry of ranked) {
    if (isLocale(entry.base)) return entry.base;
  }
  return DEFAULT_LOCALE;
}

/** `/es/p/maple` → `/p/maple`; `/es` → `/`. Paths without a language prefix are returned as they are. */
export function stripLocalePrefix(pathname: string): string {
  const match = /^\/(en|es)(?=\/|$)/.exec(pathname);
  if (!match) return pathname;
  return pathname.slice(match[0].length) || "/";
}
