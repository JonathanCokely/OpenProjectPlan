import { Fragment, type ReactNode } from "react";
import { siteConfig } from "../site";
import { interpolate, type Vars } from "./interpolate";
import { DEFAULT_LOCALE, FORMAT_LOCALES, type Locale } from "./locales";
import { es } from "./messages/es";

// Interface text is written in English in the code and looked up in a catalog for
// other languages ("gettext style"): `t("Browse projects")`. A missing entry falls
// back to English, and `tests/i18n.test.ts` fails the build when a string passed to
// `t()` has no Spanish entry. Placeholders use braces: `t("Hi, {name}", { name })`.

export type Messages = Record<string, string>;
export type { Vars };
export { interpolate };
type RichTags = Record<string, (chunks: ReactNode) => ReactNode>;

const CATALOGS: Record<Locale, Messages | null> = { en: null, es };

export interface Translator {
  locale: Locale;
  /** BCP 47 tag for Intl formatting (`en-US`, `es-US`). */
  formatLocale: string;
  t(text: string, vars?: Vars): string;
  /** Picks the singular or plural English text by `count`, then translates it. `{count}` is filled in. */
  tn(count: number, one: string, other: string, vars?: Vars): string;
  /** Like `t`, with simple tags (`<b>…</b>`, `<link>…</link>`) mapped to React elements. */
  rich(text: string, tags: RichTags, vars?: Vars): ReactNode;
  /** True when the current language has its own text for this string. */
  has(text: string): boolean;
  date(value: Date | string | null | undefined): string;
  dateTime(value: Date | string | null | undefined): string;
  number(value: number): string;
  /** Whole dollars: $40,000. */
  cents(value: number | null | undefined): string;
  /** $40,000, or $1.2M once amounts get large. */
  compactCents(value: number | null | undefined): string;
  /** "A, B, and C" / "A, B y C". */
  list(items: readonly string[]): string;
  /** A language's name in the reader's language: "Spanish", or "inglés" for Spanish readers. */
  languageName(code: string): string;
}

const isCalendarDay = (value: Date | string): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function toDate(value: Date | string): Date {
  // Calendar days (YYYY-MM-DD) are read at noon UTC and shown in UTC, so no time zone moves them.
  return typeof value === "string" ? new Date(isCalendarDay(value) ? `${value}T12:00:00Z` : value) : value;
}

function siteTimeZone(): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: siteConfig.region.timeZone });
    return siteConfig.region.timeZone;
  } catch {
    return "UTC";
  }
}

/** Splits "Use <b>Edit plan</b> to start" into text and tagged chunks. Tags don't nest. */
function renderRich(text: string, tags: RichTags): ReactNode {
  const parts: ReactNode[] = [];
  const pattern = /<(\w+)>([\s\S]*?)<\/\1>/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const render = tags[match[1]];
    parts.push(<Fragment key={parts.length}>{render ? render(match[2]) : match[2]}</Fragment>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length === 1 ? parts[0] : <>{parts}</>;
}

function build(locale: Locale): Translator {
  const catalog = CATALOGS[locale];
  const formatLocale = FORMAT_LOCALES[locale];
  const lookup = (text: string) => catalog?.[text] ?? text;
  // One fixed time zone, so the server and the browser print the same thing.
  const timeZone = siteTimeZone();
  const dateFormat = new Intl.DateTimeFormat(formatLocale, { month: "short", day: "numeric", year: "numeric", timeZone });
  const dayFormat = new Intl.DateTimeFormat(formatLocale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const dateTimeFormat = new Intl.DateTimeFormat(formatLocale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  const numberFormat = new Intl.NumberFormat(formatLocale);
  const currency = new Intl.NumberFormat(formatLocale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const compactCurrency = new Intl.NumberFormat(formatLocale, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
    trailingZeroDisplay: "stripIfInteger",
  });
  const languageNames = new Intl.DisplayNames([formatLocale], { type: "language" });
  const listFormat = new Intl.ListFormat(formatLocale, { style: "long", type: "conjunction" });

  const t = (text: string, vars?: Vars) => interpolate(lookup(text), vars);
  return {
    locale,
    formatLocale,
    t,
    tn: (count, one, other, vars) => t(count === 1 ? one : other, { count: numberFormat.format(count), ...vars }),
    rich: (text, tags, vars) => renderRich(t(text, vars), tags),
    has: (text) => Boolean(catalog?.[text]) || locale === DEFAULT_LOCALE,
    date: (value) => (!value ? "" : isCalendarDay(value) ? dayFormat.format(toDate(value)) : dateFormat.format(toDate(value))),
    dateTime: (value) => (!value ? "" : isCalendarDay(value) ? dayFormat.format(toDate(value)) : dateTimeFormat.format(toDate(value))),
    number: (value) => numberFormat.format(value),
    cents: (value) => currency.format(Math.round((value ?? 0) / 100)),
    compactCents: (value) => {
      const dollars = Math.round((value ?? 0) / 100);
      return dollars < 10_000 ? currency.format(dollars) : compactCurrency.format(dollars);
    },
    list: (items) => listFormat.format(items),
    languageName: (code) => {
      try {
        return languageNames.of(code) ?? code;
      } catch {
        return code;
      }
    },
  };
}

const translators = new Map<Locale, Translator>();

/** One translator per language, shared by every request (they hold no request state). */
export function createTranslator(locale: Locale = DEFAULT_LOCALE): Translator {
  let translator = translators.get(locale);
  if (!translator) {
    translator = build(locale);
    translators.set(locale, translator);
  }
  return translator;
}
