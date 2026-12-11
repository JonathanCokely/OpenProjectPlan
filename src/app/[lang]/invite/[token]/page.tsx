import { Building2, FolderKanban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AcceptInvitationButton } from "@/components/invite-form";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { MEMBER_ROLE_LABELS, ORG_ROLE_LABELS, type MemberRole, type OrgRole } from "@/lib/constants";
import { acceptInvitationAction } from "@/server/actions/team-actions";
import { getInvitation } from "@/server/domain";
import { getT } from "@/server/i18n";
import { getActor, getCtx, loadOrNotFound } from "@/server/session";

// Invitation links are secrets: keep them out of search engines and other sites' logs.
export const metadata: Metadata = { title: "Invitation", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function InvitationPage({ params }: PageProps<"/[lang]/invite/[token]">) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:py-16">
      <Suspense fallback={<Skeleton className="h-72" />}>
        <Invitation params={params} />
      </Suspense>
    </div>
  );
}

async function Invitation({ params }: { params: PageProps<"/[lang]/invite/[token]">["params"] }) {
  const { token } = await params;
  const { t, date } = await getT();
  const invitation = await loadOrNotFound(getInvitation(await getCtx(), token));
  const actor = await getActor();
  const signedIn = Boolean(actor && !actor.isGuest);
  const next = `/invite/${token}`;
  const role =
    invitation.kind === "organization"
      ? t(ORG_ROLE_LABELS[invitation.role as OrgRole] ?? invitation.role)
      : t(MEMBER_ROLE_LABELS[invitation.role as MemberRole] ?? invitation.role);
  const Icon = invitation.kind === "organization" ? Building2 : FolderKanban;

  return (
    <div className="rounded-2xl border border-line bg-card p-6 sm:p-8">
      <Icon className="size-8 text-primary" aria-hidden />
      <h1 className="mt-3 text-2xl leading-tight font-extrabold tracking-tight text-balance sm:text-3xl">
        {invitation.kind === "organization"
          ? t("Join {name}", { name: invitation.name })
          : t("Join the team for {name}", { name: invitation.name })}
      </h1>
      <p className="mt-2 text-[1.05rem]">
        {t("{inviter} invited you as {role}.", { inviter: invitation.inviterName, role: role.toLowerCase() })}
      </p>
      {invitation.note ? <p className="mt-3 rounded-lg bg-muted px-4 py-3 text-[0.95rem] whitespace-pre-line">{invitation.note}</p> : null}

      <div className="mt-6">
        {invitation.state === "expired" ? (
          <p className="font-semibold text-danger">{t("This invitation expired on {date}. Ask {inviter} for a new link.", { date: date(invitation.expiresAt), inviter: invitation.inviterName })}</p>
        ) : invitation.state === "used" ? (
          <p className="font-semibold">
            {t("This invitation was already used.")}{" "}
            <Link href={invitation.href} className="text-primary underline-offset-4 hover:underline">
              {t("Go to {name}", { name: invitation.name })}
            </Link>
          </p>
        ) : invitation.state === "revoked" ? (
          <p className="font-semibold text-danger">{t("This invitation was turned off. Ask {inviter} for a new link.", { inviter: invitation.inviterName })}</p>
        ) : signedIn ? (
          <div className="flex flex-col gap-3">
            {invitation.email ? <p className="text-sm text-muted-foreground">{t("This invitation is for {email}.", { email: invitation.email })}</p> : null}
            <AcceptInvitationButton action={acceptInvitationAction.bind(null, token)} label={t("Accept and join")} />
            <p className="text-sm text-muted-foreground">{t("Works until {date}.", { date: date(invitation.expiresAt) })}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-[0.95rem]">{t("Sign in or create a free account to accept.")}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className={buttonClass({ size: "lg" })}>
                {t("Create an account")}
              </Link>
              <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonClass({ size: "lg", variant: "outline" })}>
                {t("Sign in")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
