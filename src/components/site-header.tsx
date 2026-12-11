import { Languages } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { LOCALE_NAMES, LOCALES, otherLocale, type Locale } from "@/lib/i18n/locales";
import { siteConfig } from "@/lib/site";
import { cn } from "@/lib/utils";
import { getT } from "@/server/i18n";
import { BrandMark, Wordmark } from "./brand";
import { UserMenu } from "./user-menu";

export async function SiteHeader() {
  const { t, locale } = await getT();
  return (
    <header className="on-dark sticky top-0 z-40 bg-primary text-white shadow-[0_1px_0_rgb(0_0_0/0.18)]">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:h-16">
        <Wordmark className="-ml-1 px-1 py-1" />
        <nav aria-label={t("Main")} className="ml-6 hidden items-center gap-1 md:flex">
          <Link href="/#projects" className="rounded-md px-3 py-2 text-[0.95rem] font-semibold text-white/85 hover:bg-white/10 hover:text-white">
            {t("Browse projects")}
          </Link>
          <Link href="/connect-ai" className="rounded-md px-3 py-2 text-[0.95rem] font-semibold text-white/85 hover:bg-white/10 hover:text-white">
            MCP
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <LanguageSwitch locale={locale} className="hidden md:inline-flex" />
          <Suspense fallback={<div className="h-10 w-12 md:w-48" aria-hidden />}>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

/**
 * One tap to the other language. A plain link (not client-side navigation) so the
 * whole page, including anything already loaded, comes back in the new language.
 * The proxy remembers the choice in a cookie and drops `?lang` from the address.
 */
export function LanguageSwitch({ locale, className, onDark = true }: { locale: Locale; className?: string; onDark?: boolean }) {
  const target = otherLocale(locale);
  return (
    <a
      href={`?lang=${target}`}
      hrefLang={target}
      lang={target}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-[0.95rem] font-semibold",
        onDark ? "text-white/90 hover:bg-white/10 hover:text-white" : "text-primary hover:bg-primary-soft",
        className,
      )}
    >
      <Languages className="size-4" aria-hidden />
      {LOCALE_NAMES[target]}
    </a>
  );
}

export async function SiteFooter() {
  const { t, locale, list } = await getT();
  const { region } = siteConfig;
  return (
    <footer className="on-dark bg-ink text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="flex items-center gap-2.5 text-lg font-extrabold">
            <BrandMark tile={false} className="size-7" />
            <span translate="no" className="pt-0.5">
              {siteConfig.name}
            </span>
          </p>
          <p className="mt-3 max-w-md text-white/80">
            {t(siteConfig.tagline)}{" "}
            {t("Made for the {region} of {city}: {neighborhoods}.", {
              region: t(region.name),
              city: region.city,
              neighborhoods: list(region.neighborhoods),
            })}
          </p>
          <nav aria-label={t("Language")} className="mt-5 flex flex-wrap items-center gap-2">
            <Languages className="size-4 text-white/70" aria-hidden />
            {LOCALES.map((option) =>
              option === locale ? (
                <span key={option} lang={option} aria-current="true" className="rounded-md bg-white/12 px-2.5 py-1.5 text-sm font-bold">
                  {LOCALE_NAMES[option]}
                </span>
              ) : (
                <a
                  key={option}
                  href={`?lang=${option}`}
                  hrefLang={option}
                  lang={option}
                  className="rounded-md px-2.5 py-1.5 text-sm font-semibold text-white/90 underline-offset-4 hover:text-white hover:underline"
                >
                  {LOCALE_NAMES[option]}
                </a>
              ),
            )}
          </nav>
        </div>
        <nav aria-label={t("Footer")} className="flex flex-col items-start gap-1 md:items-end">
          {[
            ["/#projects", t("Browse projects")],
            ["/projects/new", t("Start a project")],
            ["/orgs", t("Organizations")],
            ["/connect-ai", t("Connect your AI")],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-md py-2 font-semibold text-white/90 underline-offset-4 hover:text-white hover:underline md:px-2">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
