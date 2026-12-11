import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrganizationForm } from "@/components/org-forms";
import { Skeleton } from "@/components/ui/card";
import { updateOrganizationAction } from "@/server/actions/org-actions";
import { getTaxonomy, loadOrganization } from "@/server/domain";
import { getLocale, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/o/[slug]/settings">) => titleMetadata(params, "Organization settings");

export default function OrganizationSettingsPage({ params }: PageProps<"/[lang]/o/[slug]/settings">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Details params={params} />
    </Suspense>
  );
}

async function Details({ params }: { params: PageProps<"/[lang]/o/[slug]/settings">["params"] }) {
  const { slug } = await params;
  await requireMember(`/o/${slug}/settings`);
  const ctx = await getCtx();
  const { organization, permissions } = await loadOrNotFound(loadOrganization(ctx, slug));
  if (!permissions.canManage) notFound();
  const taxonomy = await getTaxonomy(ctx.db, { organizationId: organization.id, locale: await getLocale() });
  return (
    <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
      <OrganizationForm
        action={updateOrganizationAction.bind(null, slug)}
        mode="edit"
        neighborhoods={taxonomy.neighborhoods.map((term) => term.label)}
        values={{
          name: organization.name,
          kind: organization.kind,
          description: organization.description,
          website: organization.website,
          contactEmail: organization.contactEmail,
          neighborhood: organization.neighborhood,
          defaultVisibility: organization.defaultVisibility,
          defaultAgentAccess: organization.defaultAgentAccess,
          membersCanCreateProjects: organization.membersCanCreateProjects,
        }}
      />
    </div>
  );
}
