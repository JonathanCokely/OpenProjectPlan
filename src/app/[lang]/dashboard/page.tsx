import { Building2, Inbox, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge, ProposalStatusBadge } from "@/components/badges";
import { ProjectCard } from "@/components/project-card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { ORG_ROLE_LABELS } from "@/lib/constants";
import type { Translator } from "@/lib/i18n/translator";
import {
  buildTaxonomy,
  getListTranslations,
  listFilesToReview,
  listMyOrganizations,
  listMyProjects,
  listNewContactsByProject,
  listProposalsForActor,
  loadTerms,
} from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getCtx, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/dashboard">) => titleMetadata(params, "Dashboard");

export default function DashboardPage({ searchParams }: PageProps<"/[lang]/dashboard">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type ProposalRow = Awaited<ReturnType<typeof listProposalsForActor>>["authored"][number];

function ProposalList({ proposals, empty, translator }: { proposals: ProposalRow[]; empty: string; translator: Translator }) {
  const { t, date } = translator;
  if (proposals.length === 0) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
      {proposals.map((proposal) => (
        <li key={proposal.id}>
          <Link
            href={`/p/${proposal.projectSlug}/proposals/${proposal.number}`}
            className="flex flex-col gap-1.5 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <ProposalStatusBadge status={proposal.status} />
              {proposal.origin === "agent" ? <AgentBadge client={proposal.agentClient} /> : null}
            </div>
            <span className="text-[1.05rem] leading-snug font-extrabold">{proposal.title}</span>
            <p className="text-sm text-muted-foreground">
              {t("{project}, proposal #{number} by {name} on {date}", {
                project: proposal.projectTitle,
                number: proposal.number,
                name: proposal.authorName?.trim() || t("Someone"),
                date: date(proposal.createdAt),
              })}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/[lang]/dashboard">, "searchParams">) {
  const actor = await requireMember("/dashboard");
  const query = await searchParams;
  const translator = await getT();
  const { t, tn, date } = translator;
  const locale = await getLocale();
  const ctx = await getCtx();
  const [projects, proposals, files, contacts, organizations] = await Promise.all([
    listMyProjects(ctx),
    listProposalsForActor(ctx),
    listFilesToReview(ctx),
    listNewContactsByProject(ctx),
    listMyOrganizations(ctx),
  ]);
  const [terms, translated] = await Promise.all([
    loadTerms(ctx.db, [...new Set(projects.map((project) => project.organizationId))]),
    getListTranslations(ctx.db, projects, locale),
  ]);
  const taxonomy = buildTaxonomy(terms, { locale });
  const firstName = actor.name.split(" ")[0] || actor.name;

  return (
    <div className="flex flex-col gap-10 sm:gap-12">
      {query.deleted === "1" ? (
        <p role="status" className="rounded-xl border border-primary-line bg-primary-soft px-4 py-3 font-semibold text-primary">
          {t("The project was deleted.")}
        </p>
      ) : null}
      {query.orgDeleted === "1" ? (
        <p role="status" className="rounded-xl border border-primary-line bg-primary-soft px-4 py-3 font-semibold text-primary">
          {t("The organization was deleted.")}
        </p>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Welcome, {name}", { name: firstName })}</h1>
          <p className="mt-1 text-muted-foreground">{t("Your projects, and the proposals, files, and people that need you.")}</p>
        </div>
        <Link href="/projects/new" className={buttonClass({ className: "w-full sm:w-auto" })}>
          <Plus aria-hidden /> {t("Start a project")}
        </Link>
      </div>

      <section aria-labelledby="review-heading">
        <h2 id="review-heading" className="text-xl font-extrabold sm:text-2xl">
          {t("Waiting for your review")}
        </h2>
        <div className="mt-4">
          <ProposalList proposals={proposals.toReview} empty={t("No proposals waiting on you.")} translator={translator} />
        </div>
        {files.length > 0 ? (
          <>
            <h3 className="mt-6 text-lg font-extrabold">{t("Files to review")}</h3>
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {files.map((file) => (
                <li key={file.id}>
                  <Link
                    href={`/p/${file.projectSlug}/files/${file.id}`}
                    className="flex flex-col gap-1.5 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
                  >
                    {file.origin === "agent" ? (
                      <div className="flex">
                        <AgentBadge client={file.agentClient} />
                      </div>
                    ) : null}
                    <span className="text-[1.05rem] leading-snug font-extrabold">{file.title}</span>
                    <p className="text-sm text-muted-foreground">
                      {t("{project}, from {name} on {date}", {
                        project: file.projectTitle,
                        name: file.uploaderName?.trim() || t("Someone"),
                        date: date(file.createdAt),
                      })}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {contacts.length > 0 ? (
          <>
            <h3 className="mt-6 text-lg font-extrabold">{t("People who want to get involved")}</h3>
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {contacts.map((row) => (
                <li key={row.slug}>
                  <Link
                    href={`/p/${row.slug}/contacts`}
                    className="flex items-center gap-3 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
                  >
                    <Inbox className="size-5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 font-bold">{row.title}</span>
                    <span className="shrink-0 text-sm font-semibold text-muted-foreground">
                      {tn(row.total, "{count} new contact", "{count} new contacts")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section aria-labelledby="projects-heading">
        <h2 id="projects-heading" className="text-xl font-extrabold sm:text-2xl">
          {t("Your projects")}
        </h2>
        {projects.length === 0 ? (
          <div className="mt-4">
            <EmptyState title={t("You haven't started a project yet.")}>
              <Link href="/projects/new" className="font-bold text-primary underline-offset-4 hover:underline">
                {t("Start one now")}
              </Link>
            </EmptyState>
          </div>
        ) : (
          <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <ProjectCard
                  project={project}
                  taxonomy={taxonomy}
                  showRole
                  titleOverride={translated.get(project.id)?.title}
                  summaryOverride={translated.get(project.id)?.summary}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="orgs-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="orgs-heading" className="text-xl font-extrabold sm:text-2xl">
            {t("Your organizations")}
          </h2>
          <Link href="/orgs/new" className={buttonClass({ variant: "outline", size: "sm", className: "self-start" })}>
            <Plus aria-hidden /> {t("Create an organization")}
          </Link>
        </div>
        {organizations.length === 0 ? (
          <p className="mt-3 max-w-2xl text-muted-foreground">
            {t("Neighborhood associations, nonprofits, businesses, and city teams can run projects together as an organization.")}{" "}
            <Link href="/orgs" className="font-semibold text-primary underline-offset-4 hover:underline">
              {t("See organizations")}
            </Link>
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {organizations.map((org) => (
              <li key={org.id}>
                <Link href={`/o/${org.slug}`} className="flex items-center gap-3 rounded-xl border border-line bg-card p-4 hover:border-ink/45">
                  <Building2 className="size-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold break-words">{org.name}</span>
                    <span className="block text-sm text-muted-foreground">{t(ORG_ROLE_LABELS[org.role])}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="authored-heading">
        <h2 id="authored-heading" className="text-xl font-extrabold sm:text-2xl">
          {t("Your proposals")}
        </h2>
        <div className="mt-4">
          <ProposalList proposals={proposals.authored} empty={t("You haven't proposed any changes yet.")} translator={translator} />
        </div>
      </section>
    </div>
  );
}
