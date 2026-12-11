import {
  CalendarDays,
  CheckCircle2,
  Circle,
  CircleDot,
  ExternalLink,
  FileUp,
  GitPullRequestArrow,
  History,
  Inbox,
  Landmark,
  Languages,
  ListChecks,
  Paperclip,
  Pencil,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CategoryBadge, PolicyStatusBadge, StageBadge, TranslatedBadge } from "@/components/badges";
import { CommentList } from "@/components/comment-list";
import { ContactForm } from "@/components/contact-form";
import { DocumentList, OverviewGallery } from "@/components/files";
import { CommentForm, PledgeForm, VoteButton } from "@/components/forms";
import { Markdown } from "@/components/markdown";
import { SupportBar } from "@/components/support-bar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Progress, Skeleton } from "@/components/ui/card";
import type { Translator } from "@/lib/i18n/translator";
import { percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { shareContactAction, submitContactAction } from "@/server/actions/contact-actions";
import { addCommentAction, createPledgeAction, toggleVoteAction } from "@/server/actions/engagement-actions";
import { getProjectOverview, type Localizer, type ProjectOverview } from "@/server/domain";
import { getLocale, getT } from "@/server/i18n";
import { getProjectLocalizer } from "@/server/project-view";
import { getCtx, getSession, loadOrNotFound } from "@/server/session";

export default function ProjectOverviewPage({ params, searchParams }: PageProps<"/[lang]/p/[slug]">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ params, searchParams }: Pick<PageProps<"/[lang]/p/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const translator = await getT();
  const { t, tn, date, cents } = translator;
  const locale = await getLocale();
  const data = await loadOrNotFound(getProjectOverview(await getCtx(), slug, { locale }));
  const { project, plan, support, roadmap, policy, permissions } = data;
  const showOriginal = query.original === "1";
  const L = await getProjectLocalizer(slug, showOriginal);
  const tr = (key: string, value: string) => L.text(key, value);
  const session = await getSession();
  const member = session && !session.user.isAnonymous ? session.user : null;
  const voteAction = toggleVoteAction.bind(null, slug);
  const pledgeAction = createPledgeAction.bind(null, slug);
  const contactAction = submitContactAction.bind(null, slug);
  // Visitors without an account can leave a name, email, or phone with their pledge or support.
  const guest = !member;
  const supporterContactAction = guest && project.contactEnabled ? shareContactAction.bind(null, slug) : undefined;
  const summary = tr("summary", project.summary);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:pt-8">
      {query.created ? (
        <Banner>
          {t("Your project is live. The plan starts from a template.")}{" "}
          {translator.rich("Use <b>Edit plan</b> to fill it in, then share this page.", { b: (chunks) => <strong>{chunks}</strong> })}
        </Banner>
      ) : null}
      {query.saved ? <Banner>{t("Saved a new version of the plan.")}</Banner> : null}
      {query.joined ? <Banner>{t("Welcome to the team! You can now help manage this project.")}</Banner> : null}
      <TranslationNotice localizer={L} slug={slug} showOriginal={showOriginal} translator={translator} />

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-10 sm:gap-12">
          <div className="flex flex-col gap-6">
            {summary ? <p className="max-w-[60ch] text-xl leading-relaxed text-pretty sm:text-[1.35rem]">{summary}</p> : null}
            <StatStrip data={data} translator={translator} />
          </div>

          <OverviewGallery images={data.files.images} total={data.files.imageCount} slug={slug} />

          <article aria-labelledby="plan-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="plan-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                {t("The plan")}
              </h2>
              <Link
                href={`/p/${slug}/history`}
                className="flex min-h-10 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-ink"
              >
                <History className="size-4" aria-hidden />{" "}
                {t("Version {number}, updated {date}", { number: plan.revisionNumber, date: date(plan.updatedAt) })}
              </Link>
            </div>
            <nav aria-label={t("Plan sections")} className="-mx-4 mt-3 sm:mx-0">
              <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]">
                {plan.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="flex min-h-10 items-center rounded-full border border-line-strong bg-card px-3.5 pt-0.5 text-[0.95rem] font-semibold hover:border-primary hover:text-primary"
                    >
                      {tr(`section:${section.id}:title`, section.title)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-5 flex flex-col divide-y divide-line rounded-xl border border-line bg-card">
              {plan.sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24 px-4 py-6 sm:px-7 sm:py-7">
                  <h3 className="text-xl font-extrabold sm:text-[1.35rem]">{tr(`section:${section.id}:title`, section.title)}</h3>
                  {section.body ? (
                    <Markdown className="mt-3">{tr(`section:${section.id}:body`, section.body)}</Markdown>
                  ) : (
                    <p className="mt-3 text-muted-foreground italic">{t("Not written yet.")}</p>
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
                  ? t("You maintain this plan. Edit it directly, or review proposals from neighbors.")
                  : t("See something to improve? Propose a change. The owner reviews every proposal.")}
              </p>
              <Link
                href={permissions.canEditPlan ? `/p/${slug}/edit` : `/p/${slug}/propose`}
                className={buttonClass({ className: "w-full sm:w-auto" })}
              >
                {permissions.canEditPlan ? t("Edit plan") : t("Propose a change")}
              </Link>
            </div>
          </article>

          <section aria-labelledby="roadmap-heading">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="roadmap-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                {t("Roadmap")}
              </h2>
              <Link href={`/p/${slug}/roadmap`} className="flex min-h-10 items-center text-sm font-bold text-primary hover:underline">
                {permissions.canManage ? t("Manage roadmap") : t("See the roadmap")}
              </Link>
            </div>
            {roadmap.milestones.length === 0 && roadmap.looseTasks.length === 0 ? (
              <p className="mt-3 text-muted-foreground">{t("No milestones yet.")}</p>
            ) : (
              <ol className="mt-4 flex flex-col gap-3">
                {roadmap.milestones.map((milestone) => {
                  const done = milestone.tasks.filter((t) => t.status === "done").length;
                  return (
                    <li key={milestone.id} className="rounded-xl border border-line bg-card p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <h3 className="text-lg font-extrabold">{tr(`milestone:${milestone.id}:title`, milestone.title)}</h3>
                        {milestone.targetDate ? (
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                            <CalendarDays className="size-4" aria-hidden /> {date(milestone.targetDate)}
                          </span>
                        ) : null}
                      </div>
                      {milestone.tasks.length > 0 ? (
                        <>
                          <div className="mt-3 flex items-center gap-3">
                            <Progress
                              className="flex-1"
                              value={percent(done, milestone.tasks.length)}
                              label={t("{name} progress", { name: tr(`milestone:${milestone.id}:title`, milestone.title) })}
                            />
                            <span className="text-sm font-semibold text-muted-foreground">
                              {t("{done} of {total}", { done, total: milestone.tasks.length })}
                            </span>
                          </div>
                          <ul className="mt-3 grid gap-2 text-[0.95rem] sm:grid-cols-2">
                            {milestone.tasks.map((task) => (
                              <li key={task.id} className="flex items-start gap-2">
                                <TaskIcon status={task.status} t={t} />
                                <span className={task.status === "done" ? "text-muted-foreground line-through" : ""}>{tr(`task:${task.id}:title`, task.title)}</span>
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
                    <h3 className="text-lg font-extrabold">{t("Other tasks")}</h3>
                    <ul className="mt-3 grid gap-2 text-[0.95rem] sm:grid-cols-2">
                      {roadmap.looseTasks.map((task) => (
                        <li key={task.id} className="flex items-start gap-2">
                          <TaskIcon status={task.status} t={t} />
                          <span className={task.status === "done" ? "text-muted-foreground line-through" : ""}>{tr(`task:${task.id}:title`, task.title)}</span>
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
              {t("Policy, permits, and approvals")}
            </h2>
            {policy.length === 0 ? (
              <p className="mt-3 text-muted-foreground">{t("Nothing tracked yet.")}</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {policy.map((item) => (
                  <li key={item.id} className="flex gap-3 rounded-xl border border-line bg-card p-4 sm:gap-4 sm:p-5">
                    <Landmark className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <h3 className="font-extrabold">{tr(`policy:${item.id}:title`, item.title)}</h3>
                        <PolicyStatusBadge status={item.status} />
                      </div>
                      {item.jurisdiction ? (
                        <p className="mt-0.5 text-sm text-muted-foreground">{tr(`policy:${item.id}:jurisdiction`, item.jurisdiction)}</p>
                      ) : null}
                      {item.impact ? <p className="mt-2 text-[0.95rem] leading-relaxed">{tr(`policy:${item.id}:impact`, item.impact)}</p> : null}
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary hover:underline"
                        >
                          {t("Source")} <ExternalLink className="size-3.5" aria-hidden />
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
              {t("Discussion")}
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

          {project.contactEnabled ? (
            <section aria-labelledby="contact-heading" id="get-involved" className="scroll-mt-24 lg:hidden">
              <h2 id="contact-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                {t("Get involved")}
              </h2>
              <p className="mt-1 text-muted-foreground">{t("Share your contact information with the organizers.")}</p>
              <div className="mt-4 rounded-xl border border-line bg-card p-4 sm:p-5">
                <ContactForm
                  action={contactAction}
                  projectTitle={tr("title", project.title)}
                  prompt={tr("contactPrompt", project.contactPrompt) || undefined}
                  defaults={member ? { name: member.name, email: member.email } : undefined}
                />
              </div>
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-24" aria-label={t("Support and project facts")}>
          {/* On phones these actions live in the support bar at the bottom of the screen. */}
          <Card className="hidden lg:block">
            <CardContent className="flex flex-col gap-4 py-5">
              <VoteButton action={voteAction} votes={support.votes} hasVoted={support.hasVoted} contactAction={supporterContactAction} />
              {project.fundingGoalCents ? (
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-3xl font-extrabold">{cents(support.pledgedCents)}</span>
                    <span className="text-sm text-muted-foreground">{t("of {amount}", { amount: cents(project.fundingGoalCents) })}</span>
                  </div>
                  <Progress className="mt-2" value={percent(support.pledgedCents, project.fundingGoalCents)} label={t("Pledged toward the funding goal")} />
                  <p className="mt-2 text-sm text-muted-foreground">{t("Pledged, not yet collected.")}</p>
                </div>
              ) : support.pledgedCents > 0 ? (
                <p>
                  <span className="text-3xl font-extrabold">{cents(support.pledgedCents)}</span>{" "}
                  <span className="text-sm text-muted-foreground">{t("pledged")}</span>
                </p>
              ) : null}
              <details className="group rounded-lg border border-support-line bg-support-soft/60 px-4 py-3 open:bg-card open:pb-4">
                <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 font-bold marker:hidden [&::-webkit-details-marker]:hidden">
                  {t("Pledge money, time, or help")}
                  <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180">
                    ⌄
                  </span>
                </summary>
                <div className="mt-3">
                  <PledgeForm action={pledgeAction} guest={guest} collectContact={Boolean(supporterContactAction)} />
                </div>
              </details>
            </CardContent>
          </Card>

          {permissions.canViewContacts && data.newContacts > 0 ? (
            <Link
              href={`/p/${slug}/contacts`}
              className="flex items-center gap-3 rounded-xl border border-info-line bg-info-soft px-4 py-3 font-bold text-info hover:underline"
            >
              <Inbox className="size-5 shrink-0" aria-hidden />
              {tn(data.newContacts, "{count} person shared their contact information", "{count} people shared their contact information")}
            </Link>
          ) : null}

          {project.contactEnabled ? (
            <Card className="hidden lg:block">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="size-4" aria-hidden /> {t("Get involved")}
                </CardTitle>
                <p className="text-sm text-muted-foreground">{t("Share your contact information with the organizers.")}</p>
              </CardHeader>
              <CardContent>
                {/* Opened when people arrive from "Get involved" on an embedded card. */}
                <details className="group" open={query.involved === "1"}>
                  <summary className={buttonClass({ variant: "outline", className: "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden group-open:hidden" })}>
                    {t("Share my contact info")}
                  </summary>
                  <ContactForm
                    action={contactAction}
                    projectTitle={tr("title", project.title)}
                    prompt={tr("contactPrompt", project.contactPrompt) || undefined}
                    defaults={member ? { name: member.name, email: member.email } : undefined}
                  />
                </details>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>{t("At a glance")}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[0.95rem]">
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Led by")}</dt>
                  <dd className="font-bold">
                    {data.organization ? (
                      <Link href={`/o/${data.organization.slug}`} className="text-primary hover:underline">
                        {data.organization.name}
                      </Link>
                    ) : (
                      data.ownerName
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Supporters")}</dt>
                  <dd className="font-bold">{support.votes}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Volunteer hours")}</dt>
                  <dd className="font-bold">{support.volunteerHours}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Tasks done")}</dt>
                  <dd className="font-bold">{t("{done} of {total}", { done: roadmap.tasksDone, total: roadmap.tasksTotal })}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Open proposals")}</dt>
                  <dd className="font-bold">
                    <Link href={`/p/${slug}/proposals`} className="text-primary hover:underline">
                      {data.proposals.open}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Changes merged")}</dt>
                  <dd className="font-bold">{data.proposals.merged}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t("Files")}</dt>
                  <dd className="font-bold">
                    <Link href={`/p/${slug}/files`} className="text-primary hover:underline">
                      {data.files.total}
                    </Link>
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <ProjectDetailsCard data={data} translator={translator} />

          {data.files.documents.length > 0 ? (
            <section aria-labelledby="documents-heading" className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 id="documents-heading" className="flex items-center gap-2 text-[1.05rem] font-bold">
                  <Paperclip className="size-4" aria-hidden /> {t("Supporting documents")}
                </h2>
                <Link href={`/p/${slug}/files`} className="flex min-h-10 items-center text-sm font-bold text-primary hover:underline">
                  {data.files.documentCount > data.files.documents.length ? t("All {count}", { count: data.files.documentCount }) : t("All files")}
                </Link>
              </div>
              <DocumentList files={data.files.documents.slice(0, 5)} compact />
            </section>
          ) : permissions.canPublishFiles && data.files.total === 0 ? (
            <Card>
              <CardContent className="flex flex-col gap-3 py-5">
                <p className="flex gap-2.5 text-[0.95rem]">
                  <FileUp className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                  {t("Add a rendering, site photos, a budget, or letters of support. Pictures appear at the top of this page.")}
                </p>
                <Link href={`/p/${slug}/files`} className={buttonClass({ variant: "outline", className: "w-full" })}>
                  {t("Add files")}
                </Link>
              </CardContent>
            </Card>
          ) : null}

          {support.recentPledges.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-4" aria-hidden /> {t("Recent pledges")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2 text-[0.95rem]">
                  {support.recentPledges.map((pledge) => (
                    <li key={pledge.id} className="flex justify-between gap-3">
                      <span className="truncate">{pledge.displayName || t("A neighbor")}</span>
                      <span className="shrink-0 font-bold">
                        {pledge.kind === "money"
                          ? cents(pledge.amountCents)
                          : pledge.kind === "volunteer_hours"
                            ? tn(pledge.hours ?? 0, "{count} hour", "{count} hours")
                            : t("In-kind")}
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
        guest={guest}
        contactAction={supporterContactAction}
        votes={support.votes}
        hasVoted={support.hasVoted}
        projectTitle={tr("title", project.title)}
      />
      <div className="hidden h-12 lg:block" aria-hidden />
    </div>
  );
}

/** The project's support at a glance. On phones it also carries the funding progress the sidebar shows on desktop. */
function StatStrip({ data, translator }: { data: ProjectOverview; translator: Translator }) {
  const { t, tn, cents, number } = translator;
  const goal = data.project.fundingGoalCents;
  const { votes, volunteerHours, pledgedCents } = data.support;
  const open = data.proposals.open;
  const stats = [
    { key: "supporters", label: tn(votes, "supporter", "supporters"), value: number(votes) },
    { key: "pledged", label: goal ? t("pledged of {amount}", { amount: cents(goal) }) : t("pledged"), value: cents(pledgedCents) },
    { key: "hours", label: tn(volunteerHours, "volunteer hour", "volunteer hours"), value: number(volunteerHours) },
    { key: "proposals", label: tn(open, "open proposal", "open proposals"), value: number(open) },
  ];
  return (
    <div className="rounded-xl border border-line bg-card">
      <dl className="grid grid-cols-2 sm:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.key}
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
          <Progress value={percent(data.support.pledgedCents, goal)} label={t("Pledged toward the funding goal")} />
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t("{percent}% of the goal, pledged and not yet collected.", { percent: percent(data.support.pledgedCents, goal) })}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Codified details: stage, category, neighborhood, and any detail fields (council district, parcel...). */
function ProjectDetailsCard({ data, translator }: { data: ProjectOverview; translator: Translator }) {
  const { t } = translator;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="size-4" aria-hidden /> {t("Project details")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-3 text-[0.95rem]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-sm text-muted-foreground">{t("Stage")}</dt>
            <dd>
              <StageBadge stage={data.terms.stage} />
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-sm text-muted-foreground">{t("Category")}</dt>
            <dd>
              <CategoryBadge category={data.terms.category} className="text-ink" />
            </dd>
          </div>
          {data.terms.neighborhood ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-sm text-muted-foreground">{t("Neighborhood")}</dt>
              <dd className="font-bold">{data.terms.neighborhood.label}</dd>
            </div>
          ) : null}
          {data.details.map((detail) => (
            <div key={detail.key} className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-sm text-muted-foreground">{detail.field.label}</dt>
              <dd className="min-w-0 font-bold break-words">
                {detail.field.fieldType === "url" ? (
                  <a href={detail.value} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    {t("Link")} <ExternalLink className="inline size-3.5" aria-hidden />
                  </a>
                ) : detail.field.fieldType === "date" ? (
                  translator.date(detail.value)
                ) : (
                  detail.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Explains when the page shows an AI translation, with a way to read the original. */
async function TranslationNotice({
  localizer,
  slug,
  showOriginal,
  translator,
}: {
  localizer: Localizer;
  slug: string;
  showOriginal: boolean;
  translator: Translator;
}) {
  if (!localizer.active) return null;
  const { t } = translator;
  const source = translator.languageName(localizer.sourceLocale);
  const message = showOriginal
    ? t("You're reading the original, written in {language}.", { language: source })
    : localizer.status === "off"
      ? t("This plan is written in {language}. Its owners turned automatic translation off.", { language: source })
      : localizer.status === "unavailable"
        ? t("This plan is written in {language}. Translation isn't available on this site yet.", { language: source })
        : localizer.status === "ready"
          ? t("This plan was written in {language} and translated by an AI agent. It may contain mistakes.", { language: source })
          : localizer.status === "failed" && localizer.missing > 0 && localizer.translatedAt === null
            ? t("This plan is written in {language}. The translation didn't work this time; it will be tried again.", { language: source })
            : t("This plan was written in {language}. An AI agent is translating it; parts still in {language} will update soon.", { language: source });
  return (
    <div role="note" className="mb-6 flex flex-col gap-2 rounded-xl border border-agent-line bg-agent-soft/60 px-4 py-3 text-[0.95rem] sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2.5">
        <Languages className="mt-0.5 size-5 shrink-0 text-agent" aria-hidden />
        <span>
          {message}
          {!showOriginal && localizer.status !== "off" && localizer.status !== "unavailable" ? (
            <span className="ml-2 inline-block align-middle">
              <TranslatedBadge />
            </span>
          ) : null}
        </span>
      </p>
      {localizer.status !== "off" && localizer.status !== "unavailable" ? (
        <Link
          href={showOriginal ? `/p/${slug}` : `/p/${slug}?original=1`}
          className="flex min-h-10 shrink-0 items-center font-bold text-agent underline-offset-4 hover:underline"
        >
          {showOriginal ? t("Show the translation") : t("Show the original")}
        </Link>
      ) : null}
    </div>
  );
}

function TaskIcon({ status, t }: { status: string; t: Translator["t"] }) {
  if (status === "done") return <CheckCircle2 className="mt-0.5 size-[1.1rem] shrink-0 text-primary" aria-label={t("Done")} />;
  if (status === "in_progress") return <CircleDot className="mt-0.5 size-[1.1rem] shrink-0 text-work" aria-label={t("In progress")} />;
  return <Circle className="mt-0.5 size-[1.1rem] shrink-0 text-muted-foreground" aria-label={t("To do")} />;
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
