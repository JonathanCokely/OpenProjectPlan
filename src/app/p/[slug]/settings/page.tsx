import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ProjectSettingsForm } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { updateProjectAction } from "@/server/actions/project-actions";
import { getProjectPermissions } from "@/server/domain";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Project settings" };

export default function SettingsPage({ params }: PageProps<"/p/[slug]/settings">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Settings params={params} />
      </Suspense>
    </div>
  );
}

async function Settings({ params }: { params: PageProps<"/p/[slug]/settings">["params"] }) {
  const { slug } = await params;
  await requireMember(`/p/${slug}/settings`);
  const { project, permissions } = await loadOrNotFound(getProjectPermissions(await getCtx(), slug));
  if (!permissions.canManage) redirect(`/p/${slug}`);
  return (
    <>
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">Project details</h2>
      <p className="mt-1 mb-6 text-muted-foreground">These appear at the top of the project page and in search.</p>
      <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
        <ProjectSettingsForm
          action={updateProjectAction.bind(null, slug)}
          values={project}
          canChangeVisibility={permissions.canAdminister}
        />
      </div>
    </>
  );
}
