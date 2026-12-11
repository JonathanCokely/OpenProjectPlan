import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TermManager } from "@/components/term-manager";
import { Skeleton } from "@/components/ui/card";
import { loadOrganization } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/o/[slug]/settings/lists">) => titleMetadata(params, "Lists");

export default function OrganizationListsPage({ params }: PageProps<"/[lang]/o/[slug]/settings/lists">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Lists params={params} />
    </Suspense>
  );
}

async function Lists({ params }: { params: PageProps<"/[lang]/o/[slug]/settings/lists">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/o/${slug}/settings/lists`);
  const { organization, permissions } = await loadOrNotFound(loadOrganization(await getCtx(), slug));
  if (!permissions.canManage) notFound();
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-2xl text-muted-foreground">
        {t(
          "Categories, stages, neighborhoods, and detail fields only this organization's projects use, on top of everyone's lists. Names your members add while creating a project wait here for your approval.",
        )}
      </p>
      <TermManager organizationId={organization.id} />
    </div>
  );
}
