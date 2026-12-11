import { UserRound } from "lucide-react";
import Link from "next/link";
import { getT } from "@/server/i18n";
import { getActor, getSession } from "@/server/session";
import { MobileMenu } from "./mobile-menu";
import { SignOutButton } from "./sign-out-button";
import { buttonClass } from "./ui/button";

export async function UserMenu() {
  const { t, locale } = await getT();
  const session = await getSession();
  const actor = await getActor();
  const member = session && !session.user.isAnonymous ? session.user : null;
  const firstName = member?.name.split(" ")[0] || t("Dashboard");

  return (
    <>
      {/* Wide screens: everything in the bar. */}
      <div className="hidden items-center gap-2 md:flex">
        {member ? (
          <>
            <Link href="/projects/new" className={buttonClass({ variant: "onDark", size: "sm" })}>
              {t("New project")}
            </Link>
            <Link href="/dashboard" className={buttonClass({ variant: "onDarkGhost", size: "sm" })}>
              {firstName}
            </Link>
            <Link
              href="/account"
              aria-label={t("Your account")}
              title={t("Your account")}
              className={buttonClass({ variant: "onDarkGhost", size: "icon" })}
            >
              <UserRound aria-hidden />
            </Link>
            <SignOutButton />
          </>
        ) : (
          <>
            <Link href="/sign-in" className={buttonClass({ variant: "onDarkGhost", size: "sm" })}>
              {t("Sign in")}
            </Link>
            <Link href="/sign-up" className={buttonClass({ variant: "onDark", size: "sm" })}>
              {t("Create account")}
            </Link>
          </>
        )}
      </div>
      {/* Phones and small tablets: a menu. */}
      <MobileMenu member={member ? { name: member.name } : null} locale={locale} isSiteAdmin={Boolean(actor?.isSiteAdmin)} />
    </>
  );
}
