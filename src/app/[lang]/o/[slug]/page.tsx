import { Building2, ExternalLink, Mail, MapPin, Plus, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LeaveOrganizationButton } from "@/components/org-forms";
import { ProjectCard } from "@/components/project-card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { ORG_KIND_LABELS, ORG_ROLE_LABELS, type OrgKind } from "@/lib/constants";
import { leaveOrganizationAction } from "@/server/actions/org-actions";
import { getListTranslations, getOrganizationPage, getTaxonomy, loadOrganization } from "@/server/domain";
import { getLocale, getT } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/[lang]/o/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  try {
    const { organization } = await loadOrganization(await getCtx(), slug);
    return { title: organization.name, description: organization.description || undefined };
  } catch {
    return { title: "Organization" };
  }
}

export default function OrganizationPage({ params, searchParams }: PageProps<"/[lang]/o/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Organization params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Organization({ params, searchParams }: Pick<PageProps<"/[lang]/o/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const { t, tn } = await getT();
  const locale = await getLocale();
  const ctx = await getCtx();
  const page = await loadOrNotFound(getOrganizationPage(ctx, slug));
  const { organization, role, permissions, projects, memberCount } = page;
  const [taxonomy, translated] = await Promise.all([
    getTaxonomy(ctx.db, { organizationId: organization.id, locale }),
    getListTranslations(ctx.db, projects, locale),
  ]);
  const banner =
    query.created === "1"
      ? t("Your organization is ready. Invite people from Settings, then start a project for it.")
      : query.joined === "1"
        ? t("Welcome! You're a member now.")
        : query.left === "1"
          ? t("You left the organization.")
          : null;

  return (
    <div className="flex flex-col gap-10">
      {banner ? (
        <p role="status" className="rounded-xl border border-primary-line bg-primary-soft px-4 py-3 font-semibold text-primary">
          {banner}
        </p>
      ) : null}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold text-muted-foreground">
            <Building2 className="size-4" aria-hidden /> {t(ORG_KIND_LABELS[organization.kind as OrgKind] ?? organization.kind)}
            {role ? <span className="text-primary">· {t(ORG_ROLE_LABELS[role])}</span> : null}
          </p>
          <h1 className="mt-1 text-[2rem] leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">{organization.name}</h1>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem] text-muted-foreground">
            {organization.neighborhood ? (
              <li className="flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden /> {organization.neighborhood}
              </li>
            ) : null}
            {organization.website ? (
              <li>
                <a href={organization.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
                  <ExternalLink className="size-4" aria-hidden /> {new URL(organization.website).hostname}
                </a>
              </li>
            ) : null}
            {organization.contactEmail ? (
              <li>
                <a href={`mailto:${organization.contactEmail}`} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
                  <Mail className="size-4" aria-hidden /> {organization.contactEmail}
                </a>
              </li>
            ) : null}
            <li>{tn(memberCount, "{count} member", "{count} members")}</li>
          </ul>
          {organization.description ? <p className="mt-4 max-w-[65ch] text-[1.05rem] leading-relaxed whitespace-pre-line">{organization.description}</p> : null}
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          {permissions.canStartProjects ? (
            <Link href={`/projects/new?org=${organization.slug}`} className={buttonClass({ className: "w-full sm:w-auto" })}>
              <Plus aria-hidden /> {t("Start a project")}
            </Link>
          ) : null}
          {permissions.canManage ? (
            <Link href={`/o/${organization.slug}/settings`} className={buttonClass({ variant: "outline", className: "w-full sm:w-auto" })}>
              <Settings aria-hidden /> {t("Settings")}
            </Link>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="org-projects">
        <h2 id="org-projects" className="text-xl font-extrabold sm:text-2xl">
          {t("Projects")}
        </h2>
        {projects.length === 0 ? (
          <div className="mt-4">
            <EmptyState title={t("No projects yet.")} />
          </div>
        ) : (
          <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <ProjectCard
                  project={project}
                  taxonomy={taxonomy}
                  titleOverride={translated.get(project.id)?.title}
                  summaryOverride={translated.get(project.id)?.summary}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {role ? (
        <section aria-label={t("Membership")} className="border-t border-line pt-6">
          <LeaveOrganizationButton action={leaveOrganizationAction.bind(null, organization.slug)} name={organization.name} />
        </section>
      ) : null}
    </div>
  );
}
