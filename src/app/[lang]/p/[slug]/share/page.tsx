import { BarChart3, Code2, Link2, Lock } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { EmbedBuilder, ShareLink } from "@/components/share-panel";
import { Skeleton } from "@/components/ui/card";
import { getEmbedStats, getProjectPermissions } from "@/server/domain";
import { env } from "@/server/env";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getProjectLocalizer } from "@/server/project-view";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/share">) => titleMetadata(params, "Share");

export default function SharePage({ params }: PageProps<"/[lang]/p/[slug]/share">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Share params={params} />
      </Suspense>
    </div>
  );
}

async function Share({ params }: { params: PageProps<"/[lang]/p/[slug]/share">["params"] }) {
  const { slug } = await params;
  const { t, tn, rich } = await getT();
  const locale = await getLocale();
  const ctx = await getCtx();
  const { project, permissions } = await loadOrNotFound(getProjectPermissions(ctx, slug));
  const localizer = await getProjectLocalizer(slug);
  const title = localizer.text("title", project.title);
  const url = `${env.appUrl}${locale === "es" ? "/es" : ""}/p/${project.slug}`;
  const stats = permissions.canManage ? await getEmbedStats(ctx, slug, { days: 30 }) : null;

  if (project.visibility === "private") {
    return (
      <section className="max-w-2xl">
        <h2 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <Lock className="size-6" aria-hidden /> {t("Share")}
        </h2>
        <p className="mt-2 text-[1.05rem]">{t("This project is private, so only its team can open the link.")}</p>
        <div className="mt-4">
          <ShareLink url={url} title={title} />
        </div>
        {permissions.canAdminister ? (
          <p className="mt-4 text-[0.95rem]">
            {rich("When you're ready to share it more widely, make it public in <link>project settings</link>.", {
              link: (chunks) => (
                <Link href={`/p/${slug}/settings`} className="font-semibold text-primary underline-offset-4 hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="share-link" className="max-w-3xl">
        <h2 id="share-link" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          <Link2 className="size-6 text-primary" aria-hidden /> {t("Share the project")}
        </h2>
        <p className="mt-1 mb-4 text-muted-foreground">
          {t("Send the link to neighbors, officials, and funders. It opens in each person's language, with the Spanish or English version one tap away.")}
        </p>
        <ShareLink url={url} title={title} />
      </section>

      <section aria-labelledby="embed">
        <h2 id="embed" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          <Code2 className="size-6 text-primary" aria-hidden /> {t("Show it on your website")}
        </h2>
        {project.embedEnabled ? (
          <>
            <p className="mt-1 mb-2 max-w-3xl text-muted-foreground">
              {t(
                "Add a card that stays up to date on your organization's website, a newsletter page, or a blog. It shows the stage, support, and progress, and links back here.",
              )}
            </p>
            <p className="mb-5 max-w-3xl text-sm text-muted-foreground">
              {t("Many site builders (WordPress, Ghost, Discourse, and others) also show the card when you paste the project's link on its own line.")}
              {project.embedDomains.length > 0 ? ` ${t("The owners allow it only on: {sites}.", { sites: project.embedDomains.join(", ") })}` : ""}
            </p>
            <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
              <EmbedBuilder appUrl={env.appUrl} slug={project.slug} title={title} />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {rich("Developers can also read the same information as <link>JSON</link>.", {
                link: (chunks) => (
                  <a href={`/api/public/projects/${project.slug}`} className="font-semibold text-primary underline-offset-4 hover:underline">
                    {chunks}
                  </a>
                ),
              })}
            </p>
          </>
        ) : (
          <p className="mt-2 max-w-3xl text-[1.05rem]">{t("The project's owners turned off embedding on other websites.")}</p>
        )}
      </section>

      {stats ? (
        <section aria-labelledby="embed-stats" className="max-w-3xl">
          <h2 id="embed-stats" className="flex items-center gap-2 text-xl font-extrabold">
            <BarChart3 className="size-5 text-primary" aria-hidden /> {t("Where it's been seen")}
          </h2>
          <p className="mt-1 text-[0.95rem]">
            {stats.totals.views > 0
              ? `${tn(stats.totals.views, "The card was seen {count} time", "The card was seen {count} times")} ${tn(stats.sites.length, "on {count} site in the last 30 days.", "on {count} sites in the last 30 days.")}`
              : t("No one has seen the card on another site yet.")}{" "}
            <Link href={`/p/${slug}/settings/sharing`} className="font-semibold text-primary underline-offset-4 hover:underline">
              {t("Sharing settings")}
            </Link>
          </p>
        </section>
      ) : null}
    </div>
  );
}
