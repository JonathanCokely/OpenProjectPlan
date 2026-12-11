import { cookies, headers } from "next/headers";
import { lang } from "next/root-params";
import { cache } from "react";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, negotiateLocale, type Locale } from "@/lib/i18n/locales";
import { createTranslator, type Translator } from "@/lib/i18n/translator";

/**
 * The page's language in Server Components: the `[lang]` root segment, which the
 * proxy fills from the visitor's choice. Works while prerendering, because every
 * language's shell is generated at build time.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = await lang();
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

/** The translator for Server Components (`const { t } = await getT()`). */
export async function getT(): Promise<Translator> {
  return createTranslator(await getLocale());
}

/**
 * The visitor's language where root params aren't available (Server Actions and
 * Route Handlers): the language cookie, then the browser's preference.
 */
export async function getRequestLocale(): Promise<Locale> {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  return negotiateLocale((await headers()).get("accept-language"));
}

export async function getRequestT(): Promise<Translator> {
  return createTranslator(await getRequestLocale());
}

/** `generateMetadata` for a page whose title is fixed text: `({ params }) => titleMetadata(params, "Sign in")`. */
export async function titleMetadata(params: Promise<{ lang: string }>, title: string, vars?: Record<string, string | number>) {
  const { lang } = await params;
  const { t } = createTranslator(isLocale(lang) ? lang : DEFAULT_LOCALE);
  return { title: t(title, vars) };
}
