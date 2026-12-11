import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { ORG_KIND_LABELS, type OrgKind } from "@/lib/constants";
import { listOrganizations } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/orgs">) => titleMetadata(params, "Organizations");

export default async function OrganizationsPage({ searchParams }: PageProps<"/[lang]/orgs">) {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Organizations")}</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            {t("Neighborhood associations, nonprofits, businesses, schools, and city teams that run projects together.")}
          </p>
        </div>
        <Link href="/orgs/new" className={buttonClass({ className: "w-full sm:w-auto" })}>
          <Plus aria-hidden /> {t("Create an organization")}
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="mt-8 h-64" />}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Directory({ searchParams }: Pick<PageProps<"/[lang]/orgs">, "searchParams">) {
  const { t, tn } = await getT();
  const query = await searchParams;
  const organizations = await listOrganizations(await getCtx());
  return (
    <div className="mt-8 flex flex-col gap-4">
      {query.deleted === "1" ? (
        <p role="status" className="rounded-xl border border-primary-line bg-primary-soft px-4 py-3 font-semibold text-primary">
          {t("The organization was deleted. Its projects stay with the people who started them.")}
        </p>
      ) : null}
      {organizations.length === 0 ? (
        <EmptyState title={t("No organizations yet.")}>{t("Start one for your block club, association, or business.")}</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {organizations.map((org) => (
            <li key={org.id}>
              <Link href={`/o/${org.slug}`} className="flex h-full flex-col gap-2 rounded-xl border border-line bg-card p-5 hover:border-ink/45">
                <span className="flex items-center gap-2 text-lg font-extrabold">
                  <Building2 className="size-5 shrink-0 text-primary" aria-hidden /> {org.name}
                </span>
                <span className="text-sm font-semibold text-muted-foreground">
                  {t(ORG_KIND_LABELS[org.kind as OrgKind] ?? org.kind)}
                  {org.neighborhood ? ` · ${org.neighborhood}` : ""}
                </span>
                {org.description ? <span className="line-clamp-3 text-[0.95rem]">{org.description}</span> : null}
                <span className="mt-auto text-sm text-muted-foreground">
                  {tn(org.publicProjects, "{count} public project", "{count} public projects")} · {tn(org.members, "{count} member", "{count} members")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
