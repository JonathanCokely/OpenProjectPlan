"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { stripLocalePrefix } from "@/lib/i18n/locales";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";

export function ProjectTabs({
  slug,
  openProposals,
  filesToReview = 0,
  newContacts = 0,
  canManage,
  canViewContacts = false,
}: {
  slug: string;
  openProposals: number;
  /** Shown to maintainers: files neighbors or agents suggested. */
  filesToReview?: number;
  /** Shown to organizers: contact information people shared that nobody has handled yet. */
  newContacts?: number;
  canManage: boolean;
  canViewContacts?: boolean;
}) {
  const { t } = useT();
  // The address may carry a language prefix (/es/p/...); tabs match without it.
  const pathname = stripLocalePrefix(usePathname());
  const navRef = useRef<HTMLElement>(null);
  const base = `/p/${slug}`;
  const tabs = [
    { href: base, label: t("Overview"), match: (path: string) => path === base || path === `${base}/edit` || path === `${base}/propose` },
    {
      href: `${base}/proposals`,
      label: t("Proposals"),
      count: openProposals,
      countLabel: t("open"),
      match: (path: string) => path.startsWith(`${base}/proposals`),
    },
    { href: `${base}/roadmap`, label: t("Roadmap & policy"), short: t("Roadmap"), match: (path: string) => path.startsWith(`${base}/roadmap`) },
    {
      href: `${base}/files`,
      label: t("Files"),
      count: filesToReview,
      countLabel: t("waiting for review"),
      match: (path: string) => path.startsWith(`${base}/files`),
    },
    { href: `${base}/history`, label: t("History"), match: (path: string) => path.startsWith(`${base}/history`) },
    ...(canViewContacts
      ? [
          {
            href: `${base}/contacts`,
            label: t("Contacts"),
            count: newContacts,
            countLabel: t("new"),
            match: (path: string) => path.startsWith(`${base}/contacts`),
          },
        ]
      : []),
    ...(canManage ? [{ href: `${base}/settings`, label: t("Settings"), match: (path: string) => path.startsWith(`${base}/settings`) }] : []),
  ];

  // On narrow screens the tab row scrolls; keep the current tab in view.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <nav
      ref={navRef}
      aria-label={t("Project")}
      className="chip-scroller -mx-4 mt-5 scroll-px-1 gap-0 pr-10 pl-1 sm:mx-0 sm:mt-6 sm:-ml-3 sm:px-0 sm:[mask-image:none]"
    >
      {tabs.map((tab) => {
        const active = tab.match(pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center gap-2 border-b-[3px] px-3 pt-1 text-[0.95rem] font-bold whitespace-nowrap",
              active ? "border-primary text-ink" : "border-transparent text-muted-foreground hover:border-line-strong hover:text-ink",
            )}
          >
            {"short" in tab && tab.short ? (
              <>
                <span className="sm:hidden">{tab.short}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </>
            ) : (
              tab.label
            )}
            {"count" in tab && tab.count ? (
              <span className="rounded-md bg-info px-1.5 pt-0.5 pb-px text-xs leading-none text-white">
                {tab.count}
                <span className="sr-only"> {"countLabel" in tab ? tab.countLabel : t("open")}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
