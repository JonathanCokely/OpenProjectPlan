import { and, count, eq } from "drizzle-orm";
import { ArrowLeft, GitPullRequestArrow, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CategoryBadge, PrivateBadge, StageBadge } from "@/components/badges";
import { ProjectPlace } from "@/components/project-card";
import { ProjectTabs } from "@/components/project-tabs";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { projectFiles, proposals } from "@/server/db/schema";
import { getProjectPermissions } from "@/server/domain";
import { getCtx, loadOrNotFound } from "@/server/session";

export async function generateMetadata({ params }: LayoutProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  try {
    const { project } = await getProjectPermissions(await getCtx(), slug);
    return {
      title: project.title,
      description: project.summary || undefined,
      openGraph: { title: project.title, description: project.summary || undefined },
    };
  } catch {
    return { title: "Project" };
  }
}

export default function ProjectLayout({ children, params }: LayoutProps<"/p/[slug]">) {
  return (
    <>
      <Suspense fallback={<HeaderSkeleton />}>
        <ProjectHeader params={params} />
      </Suspense>
      {children}
    </>
  );
}

async function ProjectHeader({ params }: { params: LayoutProps<"/p/[slug]">["params"] }) {
  const { slug } = await params;
  const ctx = await getCtx();
  const { project, permissions } = await loadOrNotFound(getProjectPermissions(ctx, slug));
  const [open] = await ctx.db
    .select({ total: count() })
    .from(proposals)
    .where(and(eq(proposals.projectId, project.id), eq(proposals.status, "open")));
  // Only maintainers review files, so only they see how many are waiting.
  const [pendingFiles] = permissions.canPublishFiles
    ? await ctx.db
        .select({ total: count() })
        .from(projectFiles)
        .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.status, "pending")))
    : [{ total: 0 }];

  return (
    <div className="border-b border-line bg-card">
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:pt-6">
        <Link
          href="/#projects"
          className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> All projects
        </Link>
        <div className="mt-2 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <StageBadge stage={project.stage} />
              {project.visibility === "private" ? <PrivateBadge /> : null}
              <CategoryBadge category={project.category} />
            </div>
            <h1 className="mt-3 text-[2rem] leading-[1.06] font-extrabold tracking-[-0.02em] text-balance sm:text-[2.6rem]">
              {project.title}
            </h1>
            <ProjectPlace neighborhood={project.neighborhood} city={project.city} address={project.address} size="md" className="mt-3" />
          </div>
          <div className="flex shrink-0 sm:pb-1">
            {permissions.canEditPlan ? (
              <Link href={`/p/${slug}/edit`} className={buttonClass({ className: "w-full sm:w-auto" })}>
                <Pencil aria-hidden /> Edit plan
              </Link>
            ) : (
              <Link href={`/p/${slug}/propose`} className={buttonClass({ className: "w-full sm:w-auto" })}>
                <GitPullRequestArrow aria-hidden /> Propose a change
              </Link>
            )}
          </div>
        </div>
        <ProjectTabs slug={slug} openProposals={open.total} filesToReview={pendingFiles.total} canManage={permissions.canManage} />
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
