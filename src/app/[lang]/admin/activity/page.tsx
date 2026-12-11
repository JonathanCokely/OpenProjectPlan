import { Suspense } from "react";
import { AuditLog } from "@/components/audit-log";
import { Skeleton } from "@/components/ui/card";
import { listSiteActivity } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin/activity">) => titleMetadata(params, "Activity");

export default function AdminActivityPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Activity />
    </Suspense>
  );
}

async function Activity() {
  await requireSiteAdminPage("/admin/activity");
  const { t } = await getT();
  const events = await listSiteActivity(await getCtx(), 300);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[0.95rem] text-muted-foreground">{t("The latest changes across the site. Each project and organization keeps its own full log in its settings.")}</p>
      <AuditLog events={events} showProject />
    </div>
  );
}
