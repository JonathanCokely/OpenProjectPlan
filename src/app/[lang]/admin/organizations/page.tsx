import { Building2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { ORG_KIND_LABELS, type OrgKind } from "@/lib/constants";
import { listOrganizations } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin/organizations">) => titleMetadata(params, "Organizations");

export default function AdminOrganizationsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Organizations />
    </Suspense>
  );
}

async function Organizations() {
  await requireSiteAdminPage("/admin/organizations");
  const { t, tn } = await getT();
  const organizations = await listOrganizations(await getCtx());
  if (organizations.length === 0) return <EmptyState title={t("No organizations yet.")} />;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[0.95rem] text-muted-foreground">{t("As a site admin you can open any organization's settings to help its owners.")}</p>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {organizations.map((org) => (
          <li key={org.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
            <Building2 className="size-5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1 basis-56">
              <Link href={`/o/${org.slug}`} className="font-bold hover:underline">
                {org.name}
              </Link>
              <p className="text-sm text-muted-foreground">
                {t(ORG_KIND_LABELS[org.kind as OrgKind] ?? org.kind)} · {tn(org.members, "{count} member", "{count} members")} ·{" "}
                {tn(org.publicProjects, "{count} public project", "{count} public projects")}
              </p>
            </div>
            <Link href={`/o/${org.slug}/settings`} className="text-sm font-bold text-primary hover:underline">
              {t("Settings")}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
