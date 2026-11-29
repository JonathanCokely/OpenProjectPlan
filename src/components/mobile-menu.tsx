"use client";

import { Bot, LayoutDashboard, Menu, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";
import { buttonClass } from "./ui/button";

type Member = { name: string } | null;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

/** App-bar menu for phones and small tablets. Hidden from md up, where the bar has room for everything. */
export function MobileMenu({ member }: { member: Member }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Close after following any link inside the menu.
  function onPanelClick(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("a")) setOpen(false);
  }

  const links = [
    { href: "/#projects", label: "Browse projects", icon: Search },
    { href: "/projects/new", label: "Start a project", icon: Plus },
    ...(member ? [{ href: "/dashboard", label: "Your dashboard", icon: LayoutDashboard }] : []),
    { href: "/connect-ai", label: "Connect your AI", icon: Bot },
  ];

  return (
    <div className="flex items-center gap-1 md:hidden">
      {member ? (
        <Link
          href="/dashboard"
          aria-label="Your dashboard"
          className="flex size-11 items-center justify-center rounded-full"
          onClick={() => setOpen(false)}
        >
          <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-white/15 text-sm font-bold ring-1 ring-white/40">
            {initials(member.name) || "Me"}
          </span>
        </Link>
      ) : (
        <Link href="/sign-in" className={buttonClass({ variant: "onDarkGhost", size: "sm" })} onClick={() => setOpen(false)}>
          Sign in
        </Link>
      )}
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(buttonClass({ variant: "onDarkGhost", size: "icon" }), "size-11 [&_svg]:size-6", open && "bg-white/12")}
      >
        {open ? <X aria-hidden /> : <Menu aria-hidden />}
        <span className="sr-only">Menu</span>
      </button>

      {open ? (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            className="fixed inset-x-0 top-14 bottom-0 z-30 cursor-default bg-ink/45 sm:top-16"
            onClick={() => setOpen(false)}
          />
          <div
            ref={panelRef}
            id={panelId}
            onClick={onPanelClick}
            className="on-light fixed inset-x-0 top-14 z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto rounded-b-2xl bg-card px-4 pt-2 pb-5 text-ink shadow-[0_18px_40px_-18px_rgb(23_32_51/0.6)] sm:top-16"
          >
            <nav aria-label="Main">
              <ul className="divide-y divide-line">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="flex min-h-14 items-center gap-3 py-2 text-lg font-bold">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                        <link.icon className="size-5" aria-hidden />
                      </span>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-3 border-t border-line pt-4">
              {member ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 text-sm text-muted-foreground">
                    Signed in as <span className="font-bold text-ink">{member.name}</span>
                  </p>
                  <SignOutButton variant="full" className="shrink-0" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link href="/sign-up" className={buttonClass({ size: "lg" })}>
                    Create account
                  </Link>
                  <Link href="/sign-in" className={buttonClass({ variant: "outline", size: "lg" })}>
                    Sign in
                  </Link>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
