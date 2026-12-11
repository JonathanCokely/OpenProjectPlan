import { and, count, eq } from "drizzle-orm";
import { ArrowLeft, GitPullRequestArrow, MapPinned, Pencil, Share2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CategoryBadge, OrganizationBadge, PrivateBadge, StageBadge } from "@/components/badges";
import { ProjectPlace } from "@/components/project-card";
import { ProjectTabs } from "@/components/project-tabs";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { isLocale, LOCALES } from "@/lib/i18n/locales";
import { projectFiles, proposals } from "@/server/db/schema";
import { countNewContacts, getLocalizer, getProjectPermissions, getTaxonomy, resolveTerm } from "@/server/domain";
import { env } from "@/server/env";
import { getLocale, getT } from "@/server/i18n";
import { getProjectLocalizer } from "@/server/project-view";
import { getCtx, loadOrNotFound } from "@/server/session";

export async function generateMetadata({ params }: LayoutProps<"/[lang]/p/[slug]">): Promise<Metadata> {
  const { slug, lang } = await params;
  try {
    const ctx = await getCtx();
    const { project } = await getProjectPermissions(ctx, slug);
    const localizer = await getLocalizer(ctx, project, isLocale(lang) ? lang : "en");
    const title = localizer.text("title", project.title);
    const description = localizer.text("summary", project.summary) || undefined;
    return {
      title,
      description,
      openGraph: { title, description },
      alternates: {
        // Each language's version of the page, for search engines.
        languages: Object.fromEntries(LOCALES.map((locale) => [locale, `/${locale}/p/${project.slug}`])),
        // oEmbed discovery: tools like WordPress turn a pasted link into the project card.
        ...(project.visibility === "public" && project.embedEnabled
          ? {
              types: {
                "application/json+oembed": `${env.appUrl}/api/oembed?format=json&url=${encodeURIComponent(`${env.appUrl}${lang === "es" ? "/es" : ""}/p/${project.slug}`)}`,
              },
            }
          : {}),
      },
      // Owners who turned AI agents away also ask AI crawlers not to use the page.
      ...(project.agentAccess === "none" ? { robots: "noai, noimageai" } : {}),
    };
  } catch {
    return { title: "Project" };
  }
}

export default function ProjectLayout({ children, params }: LayoutProps<"/[lang]/p/[slug]">) {
  return (
    <>
      <Suspense fallback={<HeaderSkeleton />}>
        <ProjectHeader params={params} />
      </Suspense>
      {children}
    </>
  );
}

async function ProjectHeader({ params }: { params: LayoutProps<"/[lang]/p/[slug]">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  const ctx = await getCtx();
  const { project, permissions, organization } = await loadOrNotFound(getProjectPermissions(ctx, slug));
  const [taxonomy, localizer] = await Promise.all([
    getTaxonomy(ctx.db, { organizationId: project.organizationId, locale: await getLocale() }),
    getProjectLocalizer(slug),
  ]);
  const [open] = await ctx.db
    .select({ total: count() })
    .from(proposals)
    .where(and(eq(proposals.projectId, project.id), eq(proposals.status, "open")));
  // Only maintainers review files and contacts, so only they see how many are waiting.
  const [pendingFiles] = permissions.canPublishFiles
    ? await ctx.db
        .select({ total: count() })
        .from(projectFiles)
        .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.status, "pending")))
    : [{ total: 0 }];
  const newContacts = permissions.canViewContacts ? await countNewContacts(ctx, project.id) : 0;
  const neighborhood = project.neighborhood ? resolveTerm(taxonomy, "neighborhood", project.neighborhood).label : null;

  return (
    <div className="border-b border-line bg-card">
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:pt-6">
        <Link
          href="/#projects"
          className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> {t("All projects")}
        </Link>
        <div className="mt-2 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <StageBadge stage={resolveTerm(taxonomy, "stage", project.stage)} />
              {project.visibility === "private" ? <PrivateBadge /> : null}
              <CategoryBadge category={resolveTerm(taxonomy, "category", project.category)} />
              {organization ? (
                <Link href={`/o/${organization.slug}`} className="hover:text-ink hover:underline">
                  <OrganizationBadge name={organization.name} />
                </Link>
              ) : null}
            </div>
            <h1 className="mt-3 text-[2rem] leading-[1.06] font-extrabold tracking-[-0.02em] text-balance sm:text-[2.6rem]">
              {localizer.text("title", project.title)}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <ProjectPlace neighborhood={neighborhood} city={project.city} address={project.address} size="md" />
              {permissions.canManage ? (
                <Link
                  href={`/p/${slug}/settings#project-neighborhood`}
                  className="-mx-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-muted-foreground hover:text-primary hover:underline sm:min-h-8"
                >
                  <MapPinned className="size-4" aria-hidden /> {neighborhood ? t("Change neighborhood") : t("Add a neighborhood")}
                </Link>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 gap-2 sm:pb-1">
            <Link href={`/p/${slug}/share`} className={buttonClass({ variant: "outline", className: "shrink-0" })}>
              <Share2 aria-hidden /> {t("Share")}
            </Link>
            {permissions.canEditPlan ? (
              <Link href={`/p/${slug}/edit`} className={buttonClass({ className: "flex-1 sm:flex-none" })}>
                <Pencil aria-hidden /> {t("Edit plan")}
              </Link>
            ) : (
              <Link href={`/p/${slug}/propose`} className={buttonClass({ className: "flex-1 sm:flex-none" })}>
                <GitPullRequestArrow aria-hidden /> {t("Propose a change")}
              </Link>
            )}
          </div>
        </div>
        <ProjectTabs
          slug={slug}
          openProposals={open.total}
          filesToReview={pendingFiles.total}
          newContacts={newContacts}
          canManage={permissions.canManage}
          canViewContacts={permissions.canViewContacts}
        />
      </div>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div className="border-b border-line bg-card">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-5 h-6 w-40" />
        <Skeleton className="mt-4 h-10 w-2/3" />
        <Skeleton className="mt-8 h-8 w-full max-w-96" />
      </div>
    </div>
  );
}
