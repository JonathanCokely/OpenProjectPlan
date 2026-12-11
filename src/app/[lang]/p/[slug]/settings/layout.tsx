import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SettingsNav } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { getProjectPermissions } from "@/server/domain";
import { getT } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export default function SettingsLayout({ children, params }: LayoutProps<"/[lang]/p/[slug]/settings">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Suspense fallback={<Skeleton className="mb-8 h-11" />}>
        <SettingsHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function SettingsHeader({ params }: { params: LayoutProps<"/[lang]/p/[slug]/settings">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/p/${slug}/settings`);
  const { permissions } = await loadOrNotFound(getProjectPermissions(await getCtx(), slug));
  if (!permissions.canManage) redirect(`/p/${slug}`);
  const base = `/p/${slug}/settings`;
  const items = [
    { href: base, label: t("Details"), exact: true },
    { href: `${base}/access`, label: t("Access and languages") },
    { href: `${base}/sharing`, label: t("Sharing and embeds") },
    { href: `${base}/team`, label: t("Team") },
    { href: `${base}/activity`, label: t("Activity") },
    ...(permissions.canAdminister ? [{ href: `${base}/advanced`, label: t("Export, move, or delete") }] : []),
  ];
  return (
    <div className="mb-8">
      <SettingsNav items={items} label={t("Settings")} />
    </div>
  );
}
