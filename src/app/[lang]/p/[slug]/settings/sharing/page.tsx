import { Globe } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { EmbedSettingsForm } from "@/components/settings-forms";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { updateProjectAccessAction } from "@/server/actions/project-actions";
import { getEmbedStats, permissionsFor } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings/sharing">) => titleMetadata(params, "Sharing and embeds");

export default function SharingSettingsPage({ params }: PageProps<"/[lang]/p/[slug]/settings/sharing">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Sharing params={params} />
    </Suspense>
  );
}

async function Sharing({ params }: { params: PageProps<"/[lang]/p/[slug]/settings/sharing">["params"] }) {
  const { slug } = await params;
  const { t, tn, number, date } = await getT();
  await requireMember(`/p/${slug}/settings/sharing`);
  const ctx = await getCtx();
  const stats = await loadOrNotFound(getEmbedStats(ctx, slug, { days: 30 }));
  const { project, access } = stats;
  const canAdminister = permissionsFor(ctx.actor, access).canAdminister;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="embed-settings">
        <h2 id="embed-settings" className="text-2xl font-extrabold tracking-tight">
          {t("Showing the project on other websites")}
        </h2>
        <p className="mt-1 mb-5 max-w-2xl text-muted-foreground">
          {t("Neighborhood groups, partners, and news sites can add a card for this project to their pages.")}{" "}
          <Link href={`/p/${slug}/share`} className="font-semibold text-primary underline-offset-4 hover:underline">
            {t("Get the code")}
          </Link>
        </p>
        {project.visibility === "private" ? (
          <p className="mb-4 rounded-xl border border-line bg-muted px-4 py-3 text-[0.95rem]">
            {t("This project is private, so it can't be shown on other websites until it's public.")}
          </p>
        ) : null}
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <EmbedSettingsForm
            action={updateProjectAccessAction.bind(null, slug)}
            enabled={project.embedEnabled}
            domains={project.embedDomains ?? []}
            canAdminister={canAdminister}
          />
        </div>
      </section>

      <section aria-labelledby="embed-stats-title">
        <h2 id="embed-stats-title" className="text-xl font-extrabold">
          {t("Where it's been seen")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t("Views and click-throughs of the card in the last 30 days, by website. Only the website's name is recorded, nothing about visitors.")}
        </p>
        {stats.sites.length === 0 ? (
          <EmptyState title={t("No one has seen the card on another site yet.")} />
        ) : (
          <>
            <p className="mb-3 text-[0.95rem] font-semibold">
              {tn(stats.totals.views, "{count} view", "{count} views")} · {tn(stats.totals.clicks, "{count} click-through", "{count} click-throughs")}
            </p>
            <div className="overflow-x-auto rounded-xl border border-line bg-card">
              <table className="w-full text-left text-[0.95rem]">
                <thead className="border-b border-line bg-paper text-sm text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      {t("Website")}
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      {t("Views")}
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      {t("Click-throughs")}
                    </th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">
                      {t("Last seen")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {stats.sites.map((site) => (
                    <tr key={site.host}>
                      <td className="px-4 py-2.5 font-semibold break-all">
                        <span className="inline-flex items-center gap-2">
                          <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          {site.host || t("Unknown website")}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{number(site.views)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{number(site.clicks)}</td>
                      <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{date(site.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
