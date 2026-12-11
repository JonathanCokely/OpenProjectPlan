import { Download } from "lucide-react";
import { Suspense } from "react";
import { AuditLog } from "@/components/audit-log";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { getOrganizationActivity } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/o/[slug]/settings/activity">) => titleMetadata(params, "Activity");

export default function OrganizationActivityPage({ params }: PageProps<"/[lang]/o/[slug]/settings/activity">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Activity params={params} />
    </Suspense>
  );
}

async function Activity({ params }: { params: PageProps<"/[lang]/o/[slug]/settings/activity">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/o/${slug}/settings/activity`);
  const { events } = await loadOrNotFound(getOrganizationActivity(await getCtx(), slug, { limit: 200 }));
  return (
    <section aria-labelledby="org-activity-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="org-activity-title" className="text-2xl font-extrabold tracking-tight">
            {t("Activity")}
          </h2>
          <p className="mt-1 max-w-2xl text-muted-foreground">{t("Changes to the organization and every project it owns.")}</p>
        </div>
        <a href={`/api/export/organization/${slug}?format=activity`} className={buttonClass({ variant: "outline", className: "shrink-0" })} download>
          <Download aria-hidden /> {t("Download (CSV)")}
        </a>
      </div>
      <div className="mt-5">
        <AuditLog events={events} showProject />
      </div>
      {events.length >= 200 ? <p className="mt-3 text-sm text-muted-foreground">{t("Showing the latest 200. The download has everything.")}</p> : null}
    </section>
  );
}
