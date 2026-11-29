import { CalendarDays, CheckCircle2, Circle, CircleDot, ExternalLink, FileUp, GitPullRequestArrow, History, Landmark, Paperclip, Pencil, Users } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PolicyStatusBadge } from "@/components/badges";
import { CommentList } from "@/components/comment-list";
import { DocumentList, OverviewGallery } from "@/components/files";
import { CommentForm, PledgeForm, VoteButton } from "@/components/forms";
import { Markdown } from "@/components/markdown";
import { SupportBar } from "@/components/support-bar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Progress, Skeleton } from "@/components/ui/card";
import { formatCents, formatDate, percent, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addCommentAction, createPledgeAction, toggleVoteAction } from "@/server/actions/engagement-actions";
import { getProjectOverview, type ProjectOverview } from "@/server/domain";
import { getCtx, loadOrNotFound } from "@/server/session";

export default function ProjectOverviewPage({ params, searchParams }: PageProps<"/p/[slug]">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ params, searchParams }: Pick<PageProps<"/p/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const data = await loadOrNotFound(getProjectOverview(await getCtx(), slug));
  const { project, plan, support, roadmap, policy, permissions } = data;
  const voteAction = toggleVoteAction.bind(null, slug);
  const pledgeAction = createPledgeAction.bind(null, slug);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:pt-8">
      {query.created ? (
        <Banner>
          Your project is live. The plan starts from a template. Use <strong>Edit plan</strong> to fill it in, then share this page.
        </Banner>
      ) : null}
      {query.saved ? <Banner>Saved a new version of the plan.</Banner> : null}

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-10 sm:gap-12">
          <div className="flex flex-col gap-6">
            {project.summary ? (
              <p className="max-w-[60ch] text-xl leading-relaxed text-pretty sm:text-[1.35rem]">{project.summary}</p>
            ) : null}
            <StatStrip data={data} />
          </div>

          <OverviewGallery images={data.files.images} total={data.files.imageCount} slug={slug} />

          <article aria-labelledby="plan-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="plan-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                The plan
              </h2>
              <Link
                href={`/p/${slug}/history`}
                className="flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-ink"
              >
                <History className="size-4" aria-hidden /> Version {plan.revisionNumber}, updated {formatDate(plan.updatedAt)}
              </Link>
            </div>
            <nav aria-label="Plan sections" className="-mx-4 mt-3 sm:mx-0">
              <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]">
                {plan.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="flex min-h-10 items-center rounded-full border border-line-strong bg-card px-3.5 pt-0.5 text-[0.95rem] font-semibold hover:border-primary hover:text-primary"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-5 flex flex-col divide-y divide-line rounded-xl border border-line bg-card">
              {plan.sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24 px-4 py-6 sm:px-7 sm:py-7">
                  <h3 className="text-xl font-extrabold sm:text-[1.35rem]">{section.title}</h3>
                  {section.body ? (
                    <Markdown className="mt-3">{section.body}</Markdown>
                  ) : (
                    <p className="mt-3 text-muted-foreground italic">Not written yet.</p>
                  )}
                </section>
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-primary-line bg-primary-soft px-4 py-4 sm:flex-row sm:items-center sm:px-5">
              <p className="flex flex-1 gap-2.5 text-[0.95rem]">
                {permissions.canEditPlan ? (
                  <Pencil className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                ) : (
                  <GitPullRequestArrow className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                )}
                {permissions.canEditPlan
                  ? "You maintain this plan. Edit it directly, or review proposals from neighbors."
                  : "See something to improve? Propose a change. The owner reviews every proposal."}
              </p>
              <Link
                href={permissions.canEditPlan ? `/p/${slug}/edit` : `/p/${slug}/propose`}
                className={buttonClass({ className: "w-full sm:w-auto" })}
              >
                {permissions.canEditPlan ? "Edit plan" : "Propose a change"}
              </Link>
            </div>
          </article>

          <section aria-labelledby="roadmap-heading">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="roadmap-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                Roadmap
              </h2>
              <Link href={`/p/${slug}/roadmap`} className="flex min-h-10 items-center text-sm font-bold text-primary hover:underline">
                {permissions.canManage ? "Manage roadmap" : "Details"}
              </Link>
            </div>
            {roadmap.milestones.length === 0 && roadmap.looseTasks.length === 0 ? (
              <p className="mt-3 text-muted-foreground">No milestones yet.</p>
            ) : (
              <ol className="mt-4 flex flex-col gap-3">
                {roadmap.milestones.map((milestone) => {
                  const done = milestone.tasks.filter((t) => t.status === "done").length;
                  return (
                    <li key={milestone.id} className="rounded-xl border border-line bg-card p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <h3 className="text-lg font-extrabold">{milestone.title}</h3>
                        {milestone.targetDate ? (
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                            <CalendarDays className="size-4" aria-hidden /> {formatDate(milestone.targetDate)}
                          </span>
                        ) : null}
                      </div>
                      {milestone.tasks.length > 0 ? (
                        <>
                          <div className="mt-3 flex items-center gap-3">
                            <Progress className="flex-1" value={percent(done, milestone.tasks.length)} label={`${milestone.title} progress`} />
                            <span className="text-sm font-semibold text-muted-foreground">
                              {done} of {milestone.tasks.length}
                            </span>
                          </div>
                          <ul className="mt-3 grid gap-2 text-[0.95rem] sm:grid-cols-2">
                            {milestone.tasks.map((task) => (
                              <li key={task.id} className="flex items-start gap-2">
                                <TaskIcon status={task.status} />
                                <span className={task.status === "done" ? "text-muted-foreground line-through" : ""}>{task.title}</span>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </li>
                  );
                })}
                {roadmap.looseTasks.length > 0 ? (
                  <li className="rounded-xl border border-line bg-card p-4 sm:p-5">
                    <h3 className="text-lg font-extrabold">Other tasks</h3>
                    <ul className="mt-3 grid gap-2 text-[0.95rem] sm:grid-cols-2">
                      {roadmap.looseTasks.map((task) => (
                        <li key={task.id} className="flex items-start gap-2">
                          <TaskIcon status={task.status} />
                          <span className={task.status === "done" ? "text-muted-foreground line-through" : ""}>{task.title}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : null}
              </ol>
            )}
          </section>

          <section aria-labelledby="policy-heading">
            <h2 id="policy-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
              Policy, permits, and approvals
            </h2>
            {policy.length === 0 ? (
              <p className="mt-3 text-muted-foreground">Nothing tracked yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {policy.map((item) => (
                  <li key={item.id} className="flex gap-3 rounded-xl border border-line bg-card p-4 sm:gap-4 sm:p-5">
                    <Landmark className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <h3 className="font-extrabold">{item.title}</h3>
                        <PolicyStatusBadge status={item.status} />
                      </div>
                      {item.jurisdiction ? <p className="mt-0.5 text-sm text-muted-foreground">{item.jurisdiction}</p> : null}
                      {item.impact ? <p className="mt-2 text-[0.95rem] leading-relaxed">{item.impact}</p> : null}
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary hover:underline"
                        >
                          Source <ExternalLink className="size-3.5" aria-hidden />
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="discussion-heading" id="discussion" className="scroll-mt-24">
            <h2 id="discussion-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
              Discussion
            </h2>
            <div className="mt-4">
              <CommentList comments={data.discussion} />
            </div>
            {permissions.canEngage || !data.role ? (
              <div className="mt-5">
                <CommentForm action={addCommentAction.bind(null, slug, null)} />
              </div>
            ) : null}
          </section>
        </div>

        <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-24" aria-label="Support and project facts">
          {/* On phones these actions live in the support bar at the bottom of the screen. */}
          <Card className="hidden lg:block">
            <CardContent className="flex flex-col gap-4 py-5">
              <VoteButton action={voteAction} votes={support.votes} hasVoted={support.hasVoted} />
              {project.fundingGoalCents ? (
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-3xl font-extrabold">{formatCents(support.pledgedCents)}</span>
                    <span className="text-sm text-muted-foreground">of {formatCents(project.fundingGoalCents)}</span>
                  </div>
                  <Progress className="mt-2" value={percent(support.pledgedCents, project.fundingGoalCents)} label="Pledged toward the funding goal" />
                  <p className="mt-2 text-sm text-muted-foreground">Pledged, not yet collected.</p>
                </div>
              ) : support.pledgedCents > 0 ? (
                <p>
                  <span className="text-3xl font-extrabold">{formatCents(support.pledgedCents)}</span>{" "}
                  <span className="text-sm text-muted-foreground">pledged</span>
                </p>
              ) : null}
              <details className="group rounded-lg border border-support-line bg-support-soft/60 px-4 py-3 open:bg-card open:pb-4">
                <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 font-bold marker:hidden [&::-webkit-details-marker]:hidden">
                  Pledge money, time, or help
                  <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180">
                    ⌄
                  </span>
                </summary>
                <div className="mt-3">
                  <PledgeForm action={pledgeAction} />
                </div>
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>At a glance</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[0.95rem]">
                <div>
                  <dt className="text-sm text-muted-foreground">Led by</dt>
                  <dd className="font-bold">{data.ownerName}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Supporters</dt>
                  <dd className="font-bold">{support.votes}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Volunteer hours</dt>
                  <dd className="font-bold">{support.volunteerHours}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Tasks done</dt>
                  <dd className="font-bold">
                    {roadmap.tasksDone} of {roadmap.tasksTotal}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Open proposals</dt>
                  <dd className="font-bold">
                    <Link href={`/p/${slug}/proposals`} className="text-primary hover:underline">
                      {data.proposals.open}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Changes merged</dt>
                  <dd className="font-bold">{data.proposals.merged}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Files</dt>
                  <dd className="font-bold">
                    <Link href={`/p/${slug}/files`} className="text-primary hover:underline">
                      {data.files.total}
                    </Link>
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {data.files.documents.length > 0 ? (
            <section aria-labelledby="documents-heading" className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 id="documents-heading" className="flex items-center gap-2 text-[1.05rem] font-bold">
                  <Paperclip className="size-4" aria-hidden /> Supporting documents
                </h2>
                <Link href={`/p/${slug}/files`} className="flex min-h-10 items-center text-sm font-bold text-primary hover:underline">
                  {data.files.documentCount > data.files.documents.length ? `All ${data.files.documentCount}` : "All files"}
                </Link>
              </div>
              <DocumentList files={data.files.documents.slice(0, 5)} compact />
            </section>
          ) : permissions.canPublishFiles && data.files.total === 0 ? (
            <Card>
              <CardContent className="flex flex-col gap-3 py-5">
                <p className="flex gap-2.5 text-[0.95rem]">
                  <FileUp className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                  Add a rendering, site photos, a budget, or letters of support. Pictures appear at the top of this page.
                </p>
                <Link href={`/p/${slug}/files`} className={buttonClass({ variant: "outline", className: "w-full" })}>
                  Add files
                </Link>
              </CardContent>
            </Card>
          ) : null}

          {support.recentPledges.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-4" aria-hidden /> Recent pledges
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2 text-[0.95rem]">
                  {support.recentPledges.map((pledge) => (
                    <li key={pledge.id} className="flex justify-between gap-3">
                      <span className="truncate">{pledge.displayName || "A neighbor"}</span>
                      <span className="shrink-0 font-bold">
                        {pledge.kind === "money"
                          ? formatCents(pledge.amountCents)
                          : pledge.kind === "volunteer_hours"
                            ? pluralize(pledge.hours ?? 0, "hour")
                            : "In-kind"}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>

      <SupportBar
        voteAction={voteAction}
        pledgeAction={pledgeAction}
        votes={support.votes}
        hasVoted={support.hasVoted}
        projectTitle={project.title}
      />
      <div className="hidden h-12 lg:block" aria-hidden />
    </div>
  );
}

/** The project's support at a glance. On phones it also carries the funding progress the sidebar shows on desktop. */
function StatStrip({ data }: { data: ProjectOverview }) {
  const goal = data.project.fundingGoalCents;
  const { votes, volunteerHours, pledgedCents } = data.support;
  const open = data.proposals.open;
  const stats = [
    { label: votes === 1 ? "supporter" : "supporters", value: votes.toLocaleString("en-US") },
    { label: goal ? `pledged of ${formatCents(goal)}` : "pledged", value: formatCents(pledgedCents) },
    { label: volunteerHours === 1 ? "volunteer hour" : "volunteer hours", value: volunteerHours.toLocaleString("en-US") },
    { label: open === 1 ? "open proposal" : "open proposals", value: open.toLocaleString("en-US") },
  ];
  return (
    <div className="rounded-xl border border-line bg-card">
      <dl className="grid grid-cols-2 sm:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className={cn(
              "flex flex-col-reverse border-line px-4 py-3.5",
              index % 2 === 1 && "border-l",
              index >= 2 && "border-t sm:border-t-0",
              index === 2 && "sm:border-l",
            )}
          >
            <dt className="text-sm leading-snug text-muted-foreground">{stat.label}</dt>
            <dd className="text-2xl leading-tight font-extrabold">{stat.value}</dd>
          </div>
        ))}
      </dl>
      {goal ? (
        <div className="border-t border-line px-4 py-3 lg:hidden">
          <Progress value={percent(data.support.pledgedCents, goal)} label="Pledged toward the funding goal" />
          <p className="mt-1.5 text-sm text-muted-foreground">
            {percent(data.support.pledgedCents, goal)}% of the goal, pledged and not yet collected.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function TaskIcon({ status }: { status: string }) {
  if (status === "done") return <CheckCircle2 className="mt-0.5 size-[1.1rem] shrink-0 text-primary" aria-label="Done" />;
  if (status === "in_progress") return <CircleDot className="mt-0.5 size-[1.1rem] shrink-0 text-work" aria-label="In progress" />;
  return <Circle className="mt-0.5 size-[1.1rem] shrink-0 text-muted-foreground" aria-label="To do" />;
}

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mb-6 rounded-xl border border-primary-line bg-primary-soft px-4 py-3 text-[0.95rem] text-primary">
      {children}
    </p>
  );
}

function OverviewSkeleton() {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-6">
        <Skeleton className="h-16" />
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
      <Skeleton className="hidden h-80 lg:block" />
    </div>
  );
}
