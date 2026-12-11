import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ProjectSettingsForm } from "@/components/project-form";
import { Skeleton } from "@/components/ui/card";
import { isLocale } from "@/lib/i18n/locales";
import { updateProjectAction } from "@/server/actions/project-actions";
import { getFormTaxonomy, getProjectPermissions } from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings">) => titleMetadata(params, "Project settings");

export default function SettingsPage({ params }: PageProps<"/[lang]/p/[slug]/settings">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: { params: PageProps<"/[lang]/p/[slug]/settings">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/p/${slug}/settings`);
  const ctx = await getCtx();
  const { project, permissions } = await loadOrNotFound(getProjectPermissions(ctx, slug));
  if (!permissions.canManage) redirect(`/p/${slug}`);
  const locale = await getLocale();
  const details = (project.details ?? {}) as Record<string, string>;
  const taxonomy = await getFormTaxonomy(ctx.db, {
    organizationIds: [project.organizationId],
    locale,
    keep: { category: project.category, stage: project.stage, neighborhood: project.neighborhood, details: Object.keys(details) },
  });
  return (
    <>
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{t("Project details")}</h2>
      <p className="mt-1 mb-6 text-muted-foreground">{t("These appear at the top of the project page and in search.")}</p>
      <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
        <ProjectSettingsForm
          action={updateProjectAction.bind(null, slug)}
          values={{
            title: project.title,
            summary: project.summary,
            category: project.category,
            stage: project.stage,
            visibility: project.visibility,
            neighborhood: project.neighborhood,
            city: project.city,
            address: project.address,
            fundingGoalCents: project.fundingGoalCents,
            language: project.language,
            agentAccess: project.agentAccess,
            details,
            organizationId: project.organizationId,
          }}
          taxonomy={taxonomy}
          canChangeVisibility={permissions.canAdminister}
          defaultLanguage={isLocale(project.language) ? project.language : locale}
        />
      </div>
    </>
  );
}
