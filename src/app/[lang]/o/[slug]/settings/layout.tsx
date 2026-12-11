import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SettingsNav } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { loadOrganization } from "@/server/domain";
import { getT } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";
import { notFound } from "next/navigation";

export default function OrganizationSettingsLayout({ children, params }: LayoutProps<"/[lang]/o/[slug]/settings">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="mb-8 h-28" />}>
        <SettingsHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function SettingsHeader({ params }: { params: LayoutProps<"/[lang]/o/[slug]/settings">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  await requireMember(`/o/${slug}/settings`);
  const { organization, permissions } = await loadOrNotFound(loadOrganization(await getCtx(), slug));
  if (!permissions.canManage) notFound();
  const base = `/o/${slug}/settings`;
  return (
    <div className="mb-8 flex flex-col gap-4">
      <div>
        <Link href={`/o/${slug}`} className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> {organization.name}
        </Link>
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-3xl">{t("Organization settings")}</h1>
      </div>
      <SettingsNav
        label={t("Settings")}
        items={[
          { href: base, label: t("Details"), exact: true },
          { href: `${base}/members`, label: t("Members") },
          { href: `${base}/lists`, label: t("Lists") },
          { href: `${base}/activity`, label: t("Activity") },
          { href: `${base}/advanced`, label: t("Export or delete") },
        ]}
      />
    </div>
  );
}
