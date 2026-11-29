import Link from "next/link";
import { Suspense } from "react";
import { siteConfig } from "@/lib/site";
import { BrandMark, Wordmark } from "./brand";
import { UserMenu } from "./user-menu";

export function SiteHeader() {
  return (
    <header className="on-dark sticky top-0 z-40 bg-primary text-white shadow-[0_1px_0_rgb(0_0_0/0.18)]">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:h-16">
        <Wordmark className="-ml-1 px-1 py-1" />
        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex">
          <Link href="/#projects" className="rounded-md px-3 py-2 text-[0.95rem] font-semibold text-white/85 hover:bg-white/10 hover:text-white">
            Browse projects
          </Link>
          <Link href="/connect-ai" className="rounded-md px-3 py-2 text-[0.95rem] font-semibold text-white/85 hover:bg-white/10 hover:text-white">
            Connect your AI
          </Link>
        </nav>
        <div className="ml-auto flex items-center">
          <Suspense fallback={<div className="h-10 w-12 md:w-48" aria-hidden />}>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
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
            {siteConfig.tagline} Made for the {region.name} of {region.city}: {listNames(region.neighborhoods)}.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col items-start gap-1 md:items-end">
          {[
            ["/#projects", "Browse projects"],
            ["/projects/new", "Start a project"],
            ["/connect-ai", "Connect your AI"],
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

function listNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}
