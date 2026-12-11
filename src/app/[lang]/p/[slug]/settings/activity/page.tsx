import { Download } from "lucide-react";
import { Suspense } from "react";
import { AuditLog } from "@/components/audit-log";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { getProjectActivity } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings/activity">) => titleMetadata(params, "Activity");

export default function ActivityPage({ params }: PageProps<"/[lang]/p/[slug]/settings/activity">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Activity params={params} />
    </Suspense>
  );
}

async function Activity({ params }: { params: PageProps<"/[lang]/p/[slug]/settings/activity">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/p/${slug}/settings/activity`);
  const { events } = await loadOrNotFound(getProjectActivity(await getCtx(), slug, { limit: 200 }));
  return (
    <section aria-labelledby="activity-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="activity-title" className="text-2xl font-extrabold tracking-tight">
            {t("Activity")}
          </h2>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            {t("A record of changes to the plan, team, settings, files, and contacts: who did what, and when.")}
          </p>
        </div>
        <a href={`/api/export/project/${slug}?format=activity`} className={buttonClass({ variant: "outline", className: "shrink-0" })} download>
          <Download aria-hidden /> {t("Download (CSV)")}
        </a>
      </div>
      <div className="mt-5">
        <AuditLog events={events} />
      </div>
      {events.length >= 200 ? <p className="mt-3 text-sm text-muted-foreground">{t("Showing the latest 200. The download has everything.")}</p> : null}
    </section>
  );
}
