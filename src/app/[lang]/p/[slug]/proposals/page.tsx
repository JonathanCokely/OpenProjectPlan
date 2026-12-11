import { GitPullRequestArrow } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge, ProposalStatusBadge } from "@/components/badges";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { PROPOSAL_STATUSES, PROPOSAL_STATUS_LABELS, type ProposalStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { listProposals } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/proposals">) => titleMetadata(params, "Proposals");

export default function ProposalsPage({ params, searchParams }: PageProps<"/[lang]/p/[slug]/proposals">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Proposals params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Proposals({ params, searchParams }: Pick<PageProps<"/[lang]/p/[slug]/proposals">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const { t, date } = await getT();
  const status = PROPOSAL_STATUSES.find((s) => s === query.status) as ProposalStatus | undefined;
  const selected = query.status === "all" ? undefined : (status ?? "open");
  const { proposals } = await loadOrNotFound(listProposals(await getCtx(), slug, selected));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{t("Proposals")}</h2>
        <Link href={`/p/${slug}/propose`} className={buttonClass({ variant: "outline", size: "sm", className: "max-sm:hidden" })}>
          <GitPullRequestArrow /> {t("Propose a change")}
        </Link>
      </div>
      <p className="mt-1 max-w-2xl text-muted-foreground">
        {t("Changes neighbors have suggested for the plan. The owner reviews each one and merges it, edits it, or explains why not.")}
      </p>
      <nav aria-label={t("Filter proposals")} className="-mx-4 mt-5 sm:mx-0">
        <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:px-0 sm:[mask-image:none]">
          {[...PROPOSAL_STATUSES, "all" as const].map((option) => {
            const active = (selected ?? "all") === option;
            return (
              <li key={option}>
                <Link
                  href={`/p/${slug}/proposals?status=${option}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center rounded-full border px-4 pt-0.5 text-[0.95rem] font-bold",
                    active ? "border-ink bg-ink text-white" : "border-line-strong bg-card text-muted-foreground hover:border-ink hover:text-ink",
                  )}
                >
                  {option === "all" ? t("All") : t(PROPOSAL_STATUS_LABELS[option])}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {proposals.length === 0 ? (
        <div className="mt-5">
          <EmptyState title={selected === "open" ? t("No open proposals.") : t("Nothing here yet.")}>
            {t("Anyone with an account can suggest an improvement to the plan.")}
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {proposals.map((proposal) => (
            <li key={proposal.id}>
              <Link
                href={`/p/${slug}/proposals/${proposal.number}`}
                className="flex flex-col gap-2 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
              >
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <ProposalStatusBadge status={proposal.status} />
                  {proposal.origin === "agent" ? <AgentBadge client={proposal.agentClient} /> : null}
                </div>
                <span className="text-lg leading-snug font-extrabold">{proposal.title}</span>
                <p className="text-sm text-muted-foreground">
                  {t("Proposal #{number}, by {name} on {date}", { number: proposal.number, name: proposal.authorName, date: date(proposal.createdAt) })}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
