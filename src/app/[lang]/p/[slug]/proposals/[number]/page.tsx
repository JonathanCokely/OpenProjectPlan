import { CheckCircle2, Info, TriangleAlert, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AgentBadge, ProposalStatusBadge } from "@/components/badges";
import { CommentList } from "@/components/comment-list";
import { CommentForm, MergeForm, RejectForm, WithdrawButton } from "@/components/forms";
import { Markdown } from "@/components/markdown";
import { SectionDiff } from "@/components/section-diff";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui/card";
import type { Translator } from "@/lib/i18n/translator";
import { addCommentAction } from "@/server/actions/engagement-actions";
import { mergeProposalAction, rejectProposalAction, withdrawProposalAction } from "@/server/actions/plan-actions";
import { getProposal } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/[lang]/p/[slug]/proposals/[number]">) {
  const { number } = await params;
  return titleMetadata(params, "Proposal #{number}", { number });
}

export default function ProposalPage({ params }: PageProps<"/[lang]/p/[slug]/proposals/[number]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <ProposalDetail params={params} />
      </Suspense>
    </div>
  );
}

async function ProposalDetail({ params }: { params: PageProps<"/[lang]/p/[slug]/proposals/[number]">["params"] }) {
  const { slug, number: rawNumber } = await params;
  const translator = await getT();
  const { t, rich, date } = translator;
  const number = Number(rawNumber);
  if (!Number.isInteger(number) || number < 1) notFound();
  const data = await loadOrNotFound(getProposal(await getCtx(), slug, number));
  const { proposal, permissions, merge } = data;
  const conflictIds = merge.conflicts.map((c) => c.id);
  const isOpen = proposal.status === "open";

  // On phones the review panel sits between the changes and the discussion, so a
  // reviewer reads the changes and then decides. On wide screens it's a sticky sidebar.
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <header className="flex min-w-0 flex-col gap-6 lg:col-start-1">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ProposalStatusBadge status={proposal.status} />
            {proposal.origin === "agent" ? <AgentBadge client={proposal.agentClient} /> : null}
          </div>
          <h2 className="mt-3 text-[1.75rem] leading-tight font-extrabold tracking-tight text-balance sm:text-3xl">
            {proposal.title} <span className="font-semibold text-muted-foreground">#{proposal.number}</span>
          </h2>
          <p className="mt-2 text-muted-foreground">
            {rich(
              proposal.origin === "agent"
                ? "Proposed by <b>{name}</b> on {date}, starting from version {number}. Drafted by an AI agent acting for them."
                : "Proposed by <b>{name}</b> on {date}, starting from version {number}.",
              { b: (chunks) => <span className="font-bold text-ink">{chunks}</span> },
              { name: data.authorName, date: date(proposal.createdAt), number: data.base.number },
            )}
          </p>
          {proposal.description ? (
            <div className="mt-4 rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
              <Markdown>{proposal.description}</Markdown>
            </div>
          ) : null}
        </div>
        <StatusNotice data={data} slug={slug} translator={translator} />
      </header>

      <section aria-labelledby="changes-heading" className="min-w-0 lg:col-start-1">
        <h3 id="changes-heading" className="text-xl font-extrabold sm:text-2xl">
          {t("Proposed changes")}
        </h3>
        <div className="mt-4">
          <SectionDiff changes={data.changes} conflictIds={isOpen ? conflictIds : []} />
        </div>
      </section>

      <aside
        aria-label={t("Review")}
        className="flex flex-col gap-4 self-start empty:hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-span-3 lg:row-start-1"
      >
        {isOpen && permissions.canReview ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("Review")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {merge.conflicts.length > 0 ? (
                <>
                  <p className="flex gap-2 text-sm font-semibold text-support-ink">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {translator.tn(
                      merge.conflicts.length,
                      "One section was also changed in the plan since this proposal was written. Resolve it to merge.",
                      "{count} sections were also changed in the plan since this proposal was written. Resolve them to merge.",
                    )}
                  </p>
                  <Link href={`/p/${slug}/proposals/${proposal.number}/resolve`} className={buttonClass()}>
                    {t("Resolve and merge")}
                  </Link>
                </>
              ) : (
                <>
                  {data.planMovedOn ? (
                    <p className="flex gap-2 text-sm text-muted-foreground">
                      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {t("The plan changed since this was proposed, but the changes don't overlap. Merging keeps both.")}
                    </p>
                  ) : null}
                  <MergeForm action={mergeProposalAction.bind(null, slug, proposal.number)} />
                  <Link href={`/p/${slug}/proposals/${proposal.number}/resolve`} className={buttonClass({ variant: "outline" })}>
                    {t("Edit, then merge")}
                  </Link>
                </>
              )}
              <RejectForm action={rejectProposalAction.bind(null, slug, proposal.number)} />
            </CardContent>
          </Card>
        ) : null}
        {permissions.canWithdraw ? (
          <Card>
            <CardContent>
              <p className="mb-3 text-[0.95rem] text-muted-foreground">{t("Changed your mind? You can withdraw your proposal while it's open.")}</p>
              <WithdrawButton action={withdrawProposalAction.bind(null, slug, proposal.number)} />
            </CardContent>
          </Card>
        ) : null}
        {isOpen && !permissions.canReview ? (
          <Card>
            <CardContent className="text-[0.95rem] text-muted-foreground">
              {t("The project's owner or maintainers review proposals. Comments help them decide.")}
            </CardContent>
          </Card>
        ) : null}
      </aside>

      <section aria-labelledby="proposal-discussion" className="min-w-0 lg:col-start-1">
        <h3 id="proposal-discussion" className="text-xl font-extrabold sm:text-2xl">
          {t("Discussion")}
        </h3>
        <div className="mt-4">
          <CommentList comments={data.comments} empty={t("No comments on this proposal yet.")} />
        </div>
        {permissions.canEngage ? (
          <div className="mt-5">
            <CommentForm action={addCommentAction.bind(null, slug, proposal.number)} placeholder={t("Ask a question or suggest a tweak")} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function StatusNotice({ data, slug, translator }: { data: Awaited<ReturnType<typeof getProposal>>; slug: string; translator: Translator }) {
  const { t, date } = translator;
  const { proposal } = data;
  const reviewer = data.reviewerName ?? t("a maintainer");
  if (proposal.status === "merged") {
    return (
      <div className="flex gap-3 rounded-xl border border-primary-line bg-primary-soft px-4 py-4 text-[0.95rem] sm:px-5">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div>
          <p className="font-bold text-primary">
            {proposal.modifiedOnMerge
              ? t("Merged by {name} on {date}, with the reviewer's edits.", { name: reviewer, date: date(proposal.closedAt) })
              : t("Merged by {name} on {date}.", { name: reviewer, date: date(proposal.closedAt) })}
          </p>
          {proposal.reviewNote ? <p className="mt-1">“{proposal.reviewNote}”</p> : null}
          <Link href={`/p/${slug}/history`} className="mt-1 inline-flex min-h-10 items-center font-bold text-primary hover:underline">
            {t("See it in the history")}
          </Link>
        </div>
      </div>
    );
  }
  if (proposal.status === "rejected") {
    return (
      <div className="flex gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-4 text-[0.95rem] sm:px-5">
        <XCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div>
          <p className="font-bold text-danger">{t("Declined by {name} on {date}.", { name: reviewer, date: date(proposal.closedAt) })}</p>
          {proposal.reviewNote ? <p className="mt-1">“{proposal.reviewNote}”</p> : null}
        </div>
      </div>
    );
  }
  if (proposal.status === "withdrawn") {
    return (
      <p className="rounded-xl border border-line bg-muted px-4 py-4 text-[0.95rem] sm:px-5">
        {t("Withdrawn by the author on {date}.", { date: date(proposal.closedAt) })}
      </p>
    );
  }
  return null;
}
