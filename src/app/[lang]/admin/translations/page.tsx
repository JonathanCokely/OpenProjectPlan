import Link from "next/link";
import { Suspense } from "react";
import { TranslateNowButton } from "@/components/settings-forms";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { runTranslationQueueAction } from "@/server/actions/admin-actions";
import { getAdminOverview, listTranslationJobs } from "@/server/domain";
import { env } from "@/server/env";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin/translations">) => titleMetadata(params, "Translations");

export default function AdminTranslationsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Translations />
    </Suspense>
  );
}

async function Translations() {
  await requireSiteAdminPage("/admin/translations");
  const { t, dateTime, languageName } = await getT();
  const ctx = await getCtx();
  const [overview, jobs] = await Promise.all([getAdminOverview(ctx), listTranslationJobs(ctx)]);
  const statusLabel = (status: string) =>
    status === "ready" ? t("Up to date") : status === "pending" ? t("Waiting") : status === "failed" ? t("Failed") : status;
  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl border border-line bg-card p-4 text-[0.95rem] sm:p-5">
        {overview.translationConfigured ? (
          <p>
            {t("Projects are translated by {model} right after each change, and a daily job catches anything left over.", {
              model: env.translation.model,
            })}
          </p>
        ) : (
          <p>{t("Off: add ANTHROPIC_API_KEY to the site's settings to translate projects automatically.")}</p>
        )}
        {overview.translationConfigured ? (
          <div className="mt-3">
            <TranslateNowButton action={runTranslationQueueAction} label={t("Run waiting translations now")} />
          </div>
        ) : null}
      </div>
      {jobs.length === 0 ? (
        <EmptyState title={t("No translations yet.")} />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {jobs.map((job) => (
            <li key={`${job.projectSlug}-${job.locale}`} className="flex flex-col gap-0.5 px-4 py-3 sm:px-5">
              <p className="font-bold">
                <Link href={`/p/${job.projectSlug}`} className="hover:underline">
                  {job.projectTitle}
                </Link>{" "}
                <span className="text-sm font-semibold text-muted-foreground">
                  → {languageName(job.locale)}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {statusLabel(job.status)}
                {job.completedAt ? ` · ${t("Finished {date}", { date: dateTime(job.completedAt) })}` : ` · ${t("Asked {date}", { date: dateTime(job.requestedAt) })}`}
                {job.attempts > 1 ? ` · ${t("{count} tries", { count: job.attempts })}` : ""}
                {job.model ? ` · ${job.model}` : ""}
              </p>
              {job.error ? <p className="text-sm text-danger">{job.error}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
