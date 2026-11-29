"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function ProjectTabs({
  slug,
  openProposals,
  filesToReview = 0,
  canManage,
}: {
  slug: string;
  openProposals: number;
  /** Shown to maintainers: files neighbors or agents suggested. */
  filesToReview?: number;
  canManage: boolean;
}) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const base = `/p/${slug}`;
  const tabs = [
    { href: base, label: "Overview", match: (path: string) => path === base || path === `${base}/edit` || path === `${base}/propose` },
    { href: `${base}/proposals`, label: "Proposals", count: openProposals, match: (path: string) => path.startsWith(`${base}/proposals`) },
    { href: `${base}/roadmap`, label: "Roadmap & policy", short: "Roadmap", match: (path: string) => path.startsWith(`${base}/roadmap`) },
    {
      href: `${base}/files`,
      label: "Files",
      count: filesToReview,
      countLabel: "waiting for review",
      match: (path: string) => path.startsWith(`${base}/files`),
    },
    { href: `${base}/history`, label: "History", match: (path: string) => path.startsWith(`${base}/history`) },
    ...(canManage ? [{ href: `${base}/settings`, label: "Settings", match: (path: string) => path.startsWith(`${base}/settings`) }] : []),
  ];

  // On narrow screens the tab row scrolls; keep the current tab in view.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <nav
      ref={navRef}
      aria-label="Project"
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
                <span className="sr-only"> {"countLabel" in tab ? tab.countLabel : "open"}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
