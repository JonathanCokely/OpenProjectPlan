import Link from "next/link";
import { getSession } from "@/server/session";
import { MobileMenu } from "./mobile-menu";
import { SignOutButton } from "./sign-out-button";
import { buttonClass } from "./ui/button";

export async function UserMenu() {
  const session = await getSession();
  const member = session && !session.user.isAnonymous ? session.user : null;
  const firstName = member?.name.split(" ")[0] || "Dashboard";

  return (
    <>
      {/* Wide screens: everything in the bar. */}
      <div className="hidden items-center gap-2 md:flex">
        {member ? (
          <>
            <Link href="/projects/new" className={buttonClass({ variant: "onDark", size: "sm" })}>
              New project
            </Link>
            <Link href="/dashboard" className={buttonClass({ variant: "onDarkGhost", size: "sm" })}>
              {firstName}
            </Link>
            <SignOutButton />
          </>
        ) : (
          <>
            <Link href="/sign-in" className={buttonClass({ variant: "onDarkGhost", size: "sm" })}>
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonClass({ variant: "onDark", size: "sm" })}>
              Create account
            </Link>
          </>
        )}
      </div>
      {/* Phones and small tablets: a menu. */}
      <MobileMenu member={member ? { name: member.name } : null} />
    </>
  );
}
