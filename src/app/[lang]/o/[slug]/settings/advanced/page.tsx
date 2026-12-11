import { Download } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DangerDeleteForm } from "@/components/settings-forms";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { deleteOrganizationAction } from "@/server/actions/org-actions";
import { loadOrganization } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/o/[slug]/settings/advanced">) => titleMetadata(params, "Export or delete");

export default function OrganizationAdvancedPage({ params }: PageProps<"/[lang]/o/[slug]/settings/advanced">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Advanced params={params} />
    </Suspense>
  );
}

async function Advanced({ params }: { params: PageProps<"/[lang]/o/[slug]/settings/advanced">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/o/${slug}/settings/advanced`);
  const { organization, permissions } = await loadOrNotFound(loadOrganization(await getCtx(), slug));
  if (!permissions.canManage) notFound();
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="org-export-title">
        <h2 id="org-export-title" className="text-2xl font-extrabold tracking-tight">
          {t("Download everything")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t("One file (JSON) with the organization's members, invitations, activity, and every project it owns, with their full history.")}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href={`/api/export/organization/${slug}`} className={buttonClass({ variant: "outline" })} download>
            <Download aria-hidden /> {t("Download the organization")}
          </a>
          <a href={`/api/export/organization/${slug}?contacts=1`} className={buttonClass({ variant: "outline" })} download>
            <Download aria-hidden /> {t("Download, with contacts")}
          </a>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{t("Downloads are noted in the organization's activity.")}</p>
      </section>

      {permissions.isOwner ? (
        <section aria-labelledby="org-delete-title">
          <h2 id="org-delete-title" className="text-xl font-extrabold text-danger">
            {t("Delete the organization")}
          </h2>
          <div className="mt-3 rounded-xl border border-danger-line bg-card p-4 sm:p-6">
            <DangerDeleteForm
              action={deleteOrganizationAction.bind(null, slug)}
              name={organization.name}
              buttonLabel={t("Delete this organization")}
              warning={t(
                "Members, invitations, and the organization's own lists are removed. Its projects aren't deleted: they stay with the people who started them.",
              )}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
