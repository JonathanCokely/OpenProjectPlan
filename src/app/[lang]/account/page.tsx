import { Building2, Download } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ChangeEmailForm, ChangePasswordForm, ConnectedApps, ProfileForm, SessionList } from "@/components/account-forms";
import { DangerDeleteForm } from "@/components/settings-forms";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { ORG_ROLE_LABELS } from "@/lib/constants";
import { isLocale } from "@/lib/i18n/locales";
import {
  changeEmailAction,
  changePasswordAction,
  deleteAccountAction,
  disconnectAppAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
  updateProfileAction,
} from "@/server/actions/account-actions";
import { accountClosureBlockers, getAccount, getTaxonomy } from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getCtx, getSession, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/account">) => titleMetadata(params, "Your account");

export default function AccountPage({ searchParams }: PageProps<"/[lang]/account">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="h-[70vh]" />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <h2 id={id} className="text-xl font-extrabold sm:text-2xl">
        {title}
      </h2>
      {description ? <p className="mt-1 max-w-2xl text-muted-foreground">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/[lang]/account">, "searchParams">) {
  await requireMember("/account");
  const query = await searchParams;
  const { t, date } = await getT();
  const ctx = await getCtx();
  const session = await getSession();
  const locale = await getLocale();
  const [account, blockers, taxonomy] = await Promise.all([
    getAccount(ctx, session?.session.token),
    accountClosureBlockers(ctx),
    getTaxonomy(ctx.db, { locale }),
  ]);
  const { profile } = account;
  const canClose = blockers.personalProjects.length === 0 && blockers.soleOwnerOf.length === 0;

  return (
    <div className="flex flex-col gap-12">
      <div>
        <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Your account")}</h1>
        <p className="mt-1 text-muted-foreground">{t("Member since {date}", { date: date(profile.createdAt) })}</p>
        {query.saved === "1" ? (
          <p role="status" className="mt-4 rounded-xl border border-primary-line bg-primary-soft px-4 py-3 font-semibold text-primary">
            {t("Profile saved.")}
          </p>
        ) : null}
      </div>

      <Section id="profile" title={t("Profile")}>
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <ProfileForm
            action={updateProfileAction}
            values={{ name: profile.name, bio: profile.bio ?? "", neighborhood: profile.neighborhood, locale: isLocale(profile.locale) ? profile.locale : locale }}
            neighborhoods={taxonomy.neighborhoods.map((term) => term.label)}
          />
        </div>
      </Section>

      <Section id="sign-in" title={t("Signing in")}>
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
            {account.hasPassword ? (
              <ChangeEmailForm action={changeEmailAction} email={profile.email} />
            ) : (
              <p className="text-[0.95rem]">{t("You sign in with {email}.", { email: profile.email })}</p>
            )}
          </div>
          {account.hasPassword ? (
            <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
              <ChangePasswordForm action={changePasswordAction} />
            </div>
          ) : null}
        </div>
      </Section>

      <Section id="devices" title={t("Where you're signed in")} description={t("Sign out of a device you don't use or don't recognize.")}>
        <SessionList
          sessions={account.sessions.map((row) => ({ id: row.id, current: row.current, updatedAt: row.updatedAt.toISOString(), userAgent: row.userAgent }))}
          revoke={revokeSessionAction}
          revokeOthers={revokeOtherSessionsAction}
        />
      </Section>

      <Section
        id="ai-apps"
        title={t("Connected AI apps")}
        description={t("AI apps you've allowed to work with OpenProjectPlan for you. They see what you can see, except contact information people shared with projects.")}
      >
        {account.apps.length === 0 ? (
          <p className="text-[0.95rem]">
            {t("None yet.")}{" "}
            <Link href="/connect-ai" className="font-semibold text-primary underline-offset-4 hover:underline">
              {t("How to connect an AI app")}
            </Link>
          </p>
        ) : (
          <ConnectedApps
            apps={account.apps.map((app) => ({
              clientId: app.clientId,
              name: app.name,
              connectedAt: app.connectedAt.toISOString(),
              updatedAt: app.updatedAt.toISOString(),
            }))}
            disconnect={disconnectAppAction}
          />
        )}
      </Section>

      {account.organizations.length > 0 ? (
        <Section id="organizations" title={t("Your organizations")}>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {account.organizations.map((org) => (
              <li key={org.slug}>
                <Link href={`/o/${org.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper sm:px-5">
                  <Building2 className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 font-bold">{org.name}</span>
                  <span className="text-sm font-semibold text-muted-foreground">{t(ORG_ROLE_LABELS[org.role])}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        id="data"
        title={t("Your data")}
        description={t("Download a copy of your profile and everything you've added: proposals, comments, pledges, files, and the contact details you've shared.")}
      >
        <a href="/api/export/account" className={buttonClass({ variant: "outline" })} download>
          <Download aria-hidden /> {t("Download my data")}
        </a>
      </Section>

      <Section id="close" title={t("Close your account")}>
        <div className="rounded-xl border border-danger-line bg-card p-4 sm:p-6">
          {canClose ? (
            <DangerDeleteForm
              action={deleteAccountAction}
              name={profile.email}
              buttonLabel={t("Close my account")}
              warning={t(
                "Your sign-in, profile, pledges, and the contact details you've shared are deleted. Plans, proposals, and comments you wrote stay on their projects, credited to “Former member”.",
              )}
            />
          ) : (
            <div className="flex flex-col gap-3 text-[0.95rem]">
              <p>{t("Before you can close your account:")}</p>
              <ul className="list-disc pl-5">
                {blockers.personalProjects.map((project) => (
                  <li key={project.slug}>
                    {t("Move or delete {title}", { title: project.title })} —{" "}
                    <Link href={`/p/${project.slug}/settings/advanced`} className="font-semibold text-primary underline-offset-4 hover:underline">
                      {t("project settings")}
                    </Link>
                  </li>
                ))}
                {blockers.soleOwnerOf.map((org) => (
                  <li key={org.slug}>
                    {t("Make someone else an owner of {name}", { name: org.name })} —{" "}
                    <Link href={`/o/${org.slug}/settings/members`} className="font-semibold text-primary underline-offset-4 hover:underline">
                      {t("members")}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Section>
    </div>
  );
}
