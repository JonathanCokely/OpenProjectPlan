import { Suspense } from "react";
import { SettingsNav } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { getT } from "@/server/i18n";
import { requireSiteAdminPage } from "@/server/session";

export default function AdminLayout({ children }: LayoutProps<"/[lang]/admin">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="mb-8 h-24" />}>
        <AdminHeader />
      </Suspense>
      {children}
    </div>
  );
}

async function AdminHeader() {
  await requireSiteAdminPage("/admin");
  const { t } = await getT();
  return (
    <div className="mb-8 flex flex-col gap-4">
      <div>
        <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Site admin")}</h1>
        <p className="mt-1 text-muted-foreground">{t("Run this OpenProjectPlan site: shared lists, organizations, people, activity, and translations.")}</p>
      </div>
      <SettingsNav
        label={t("Site admin")}
        items={[
          { href: "/admin", label: t("Overview"), exact: true },
          { href: "/admin/lists", label: t("Lists") },
          { href: "/admin/organizations", label: t("Organizations") },
          { href: "/admin/people", label: t("People") },
          { href: "/admin/activity", label: t("Activity") },
          { href: "/admin/translations", label: t("Translations") },
        ]}
      />
    </div>
  );
}
