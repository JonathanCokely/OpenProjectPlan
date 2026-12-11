import { Suspense } from "react";
import { CreateProjectForm } from "@/components/project-form";
import { Skeleton } from "@/components/ui/card";
import { siteConfig } from "@/lib/site";
import { createProjectAction } from "@/server/actions/project-actions";
import { getFormTaxonomy, listMyOrganizations } from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/projects/new">) => titleMetadata(params, "Start a project");

export default async function NewProjectPage({ searchParams }: PageProps<"/[lang]/projects/new">) {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Start a community project")}</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        {t(
          "Give it a name and a short summary. You'll get a plan template with sections for the need, the solution, the budget, policy and permits, and more.",
        )}
      </p>
      <div className="mt-6 rounded-xl border border-line bg-card p-4 sm:mt-8 sm:p-6">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <NewProjectForm searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function NewProjectForm({ searchParams }: Pick<PageProps<"/[lang]/projects/new">, "searchParams">) {
  await requireMember("/projects/new");
  const query = await searchParams;
  const ctx = await getCtx();
  const locale = await getLocale();
  // Organizations the person may start projects for: admins always, members when the organization allows it.
  const organizations = (await listMyOrganizations(ctx)).filter((org) => org.role !== "member" || org.membersCanCreateProjects);
  const taxonomy = await getFormTaxonomy(ctx.db, { organizationIds: organizations.map((org) => org.id), locale });
  const requested = typeof query.org === "string" ? organizations.find((org) => org.slug === query.org || org.id === query.org) : undefined;
  return (
    <CreateProjectForm
      action={createProjectAction}
      taxonomy={taxonomy}
      owners={organizations.map((org) => ({
        id: org.id,
        name: org.name,
        defaultVisibility: org.defaultVisibility,
        defaultAgentAccess: org.defaultAgentAccess,
      }))}
      city={siteConfig.region.city}
      defaultLanguage={locale}
      defaultOrganizationId={requested?.id}
    />
  );
}
