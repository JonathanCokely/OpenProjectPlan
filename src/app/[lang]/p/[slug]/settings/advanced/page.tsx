import { Download } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DangerDeleteForm, TransferForm } from "@/components/settings-forms";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { deleteProjectAction, transferProjectAction } from "@/server/actions/project-actions";
import { listProjectMembers, permissionsFor, transferTargets } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings/advanced">) => titleMetadata(params, "Export, move, or delete");

export default function AdvancedPage({ params }: PageProps<"/[lang]/p/[slug]/settings/advanced">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Advanced params={params} />
    </Suspense>
  );
}

async function Advanced({ params }: { params: PageProps<"/[lang]/p/[slug]/settings/advanced">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  const actor = await requireMember(`/p/${slug}/settings/advanced`);
  const ctx = await getCtx();
  const { project, access, members } = await loadOrNotFound(listProjectMembers(ctx, slug));
  const permissions = permissionsFor(ctx.actor, access);
  if (!permissions.canAdminister) redirect(`/p/${slug}/settings`);
  const organizations = (await transferTargets(ctx)).filter((org) => org.id !== project.organizationId);
  const people = members.filter((member) => member.userId !== actor.userId && member.role !== "owner");

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="export-title">
        <h2 id="export-title" className="text-2xl font-extrabold tracking-tight">
          {t("Download everything")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t(
            "One file (JSON) with the plan and its full history, proposals, discussion, pledges, roadmap, policy tracker, team, activity, and links to files. Keep it as a backup or move the project to another system.",
          )}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href={`/api/export/project/${slug}`} className={buttonClass({ variant: "outline" })} download>
            <Download aria-hidden /> {t("Download the project")}
          </a>
          {permissions.canViewContacts ? (
            <a href={`/api/export/project/${slug}?contacts=1`} className={buttonClass({ variant: "outline" })} download>
              <Download aria-hidden /> {t("Download, with contacts")}
            </a>
          ) : null}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{t("Downloads are noted in the project's activity.")}</p>
      </section>

      <section aria-labelledby="transfer-title">
        <h2 id="transfer-title" className="text-xl font-extrabold">
          {t("Move the project")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t("Hand it to a teammate, or put it under an organization so its admins can help run it. Links to the project keep working.")}
        </p>
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <TransferForm
            action={transferProjectAction.bind(null, slug)}
            people={people.map((person) => ({ userId: person.userId, name: person.name }))}
            organizations={organizations.map((org) => ({ id: org.id, name: org.name }))}
            inOrganization={Boolean(project.organizationId)}
          />
        </div>
      </section>

      <section aria-labelledby="delete-title">
        <h2 id="delete-title" className="text-xl font-extrabold text-danger">
          {t("Delete the project")}
        </h2>
        <div className="mt-3 rounded-xl border border-danger-line bg-card p-4 sm:p-6">
          <DangerDeleteForm
            action={deleteProjectAction.bind(null, slug)}
            name={project.title}
            buttonLabel={t("Delete this project")}
            warning={t(
              "This removes the plan, its history, proposals, discussion, pledges, roadmap, files, and contacts for good. Download a copy first if you might need it.",
            )}
          />
        </div>
      </section>
    </div>
  );
}
