import { Suspense } from "react";
import { OrganizationForm } from "@/components/org-forms";
import { Skeleton } from "@/components/ui/card";
import { createOrganizationAction } from "@/server/actions/org-actions";
import { getTaxonomy } from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/orgs/new">) => titleMetadata(params, "Create an organization");

export default async function NewOrganizationPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Create an organization")}</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        {t("Run projects as a group. Its admins can manage every project it owns, and members can see its private projects.")}
      </p>
      <div className="mt-6 rounded-xl border border-line bg-card p-4 sm:mt-8 sm:p-6">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <NewOrganizationForm />
        </Suspense>
      </div>
    </div>
  );
}

async function NewOrganizationForm() {
  await requireMember("/orgs/new");
  const ctx = await getCtx();
  const taxonomy = await getTaxonomy(ctx.db, { locale: await getLocale() });
  return <OrganizationForm action={createOrganizationAction} mode="create" neighborhoods={taxonomy.neighborhoods.map((term) => term.label)} />;
}
