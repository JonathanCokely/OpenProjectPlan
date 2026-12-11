"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { buttonVariants } from "./ui/button";

/** `icon` sits in the app bar; `full` is a labeled button for menus. */
export function SignOutButton({ variant = "icon", className }: { variant?: "icon" | "full"; className?: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function signOut() {
    startTransition(async () => {
      await authClient.signOut();
      router.push("/");
      router.refresh();
    });
  }

  if (variant === "full") {
    return (
      <button type="button" disabled={pending} onClick={signOut} className={cn(buttonVariants({ variant: "outline" }), className)}>
        <LogOut aria-hidden /> {pending ? t("Signing out…") : t("Sign out")}
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={t("Sign out")}
      title={t("Sign out")}
      disabled={pending}
      onClick={signOut}
      className={cn(buttonVariants({ variant: "onDarkGhost", size: "icon" }), className)}
    >
      <LogOut aria-hidden />
    </button>
  );
}
