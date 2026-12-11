import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/card";
import { getAdminOverview } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin">) => titleMetadata(params, "Site admin");

export default function AdminPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Overview />
    </Suspense>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <>
      <span className="block text-3xl font-extrabold tabular-nums">{value}</span>
      <span className="mt-1 block text-sm font-semibold text-muted-foreground">{label}</span>
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="block h-full rounded-xl border border-line bg-card p-4 hover:border-ink/45">
          {body}
        </Link>
      ) : (
        <div className="h-full rounded-xl border border-line bg-card p-4">{body}</div>
      )}
    </li>
  );
}

async function Overview() {
  await requireSiteAdminPage("/admin");
  const { t, tn, number } = await getT();
  const overview = await getAdminOverview(await getCtx());
  return (
    <div className="flex flex-col gap-8">
      {overview.pendingTerms > 0 ? (
        <p className="rounded-xl border border-info-line bg-info-soft px-4 py-3 text-[0.95rem]">
          {tn(overview.pendingTerms, "{count} new name is waiting for approval.", "{count} new names are waiting for approval.")}{" "}
          <Link href="/admin/lists" className="font-bold text-info underline-offset-4 hover:underline">
            {t("Review them")}
          </Link>
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("People with accounts")} value={number(overview.people)} href="/admin/people" />
        <Stat label={t("Guest sessions")} value={number(overview.guests)} />
        <Stat label={t("Projects")} value={number(overview.projects)} />
        <Stat label={t("Public projects")} value={number(overview.publicProjects)} />
        <Stat label={t("Organizations")} value={number(overview.organizations)} href="/admin/organizations" />
        <Stat label={t("Names waiting for approval")} value={number(overview.pendingTerms)} href="/admin/lists" />
        <Stat label={t("Contacts shared with projects")} value={number(overview.contactsShared)} />
        <Stat label={t("Projects closed to AI agents")} value={number(overview.agentBlockedProjects)} />
      </ul>
      <section aria-labelledby="translation-status">
        <h2 id="translation-status" className="text-xl font-extrabold">
          {t("AI translation")}
        </h2>
        <p className="mt-1 text-[0.95rem]">
          {overview.translationConfigured
            ? t("On. {ready} up to date, {pending} waiting, {failed} failed.", {
                ready: number(overview.translations.ready ?? 0),
                pending: number(overview.translations.pending ?? 0),
                failed: number(overview.translations.failed ?? 0),
              })
            : t("Off: add ANTHROPIC_API_KEY to the site's settings to translate projects automatically.")}{" "}
          <Link href="/admin/translations" className="font-semibold text-primary underline-offset-4 hover:underline">
            {t("See translations")}
          </Link>
        </p>
      </section>
    </div>
  );
}
