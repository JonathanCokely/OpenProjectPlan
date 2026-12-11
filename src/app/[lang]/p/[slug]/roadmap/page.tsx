import { CalendarDays, ExternalLink } from "lucide-react";
import { Suspense } from "react";
import { PolicyStatusBadge } from "@/components/badges";
import { DeleteButton, MilestoneForm, PolicyForm, PolicyStatusSelect, TaskForm, TaskStatusSelect } from "@/components/forms";
import { EmptyState, Progress, Skeleton } from "@/components/ui/card";
import { TASK_STATUS_LABELS } from "@/lib/constants";
import { percent } from "@/lib/format";
import {
  addMilestoneAction,
  addPolicyItemAction,
  addTaskAction,
  deleteMilestoneAction,
  deletePolicyItemAction,
  deleteTaskAction,
  setPolicyStatusAction,
  setTaskStatusAction,
} from "@/server/actions/roadmap-actions";
import { getProjectOverview, type Task } from "@/server/domain";
import { getLocale, getT, titleMetadata } from "@/server/i18n";
import { getProjectLocalizer } from "@/server/project-view";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/roadmap">) => titleMetadata(params, "Roadmap and policy");

export default function RoadmapPage({ params }: PageProps<"/[lang]/p/[slug]/roadmap">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Roadmap params={params} />
      </Suspense>
    </div>
  );
}

async function Roadmap({ params }: { params: PageProps<"/[lang]/p/[slug]/roadmap">["params"] }) {
  const { slug } = await params;
  const { t, date } = await getT();
  const { roadmap, policy, permissions } = await loadOrNotFound(getProjectOverview(await getCtx(), slug, { locale: await getLocale() }));
  const L = await getProjectLocalizer(slug);
  const tr = (key: string, value: string) => L.text(key, value);
  const manage = permissions.canManage;

  // Title first; on phones the status and delete controls wrap under it.
  const taskRow = (task: Task) => (
    <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <span className={task.status === "done" ? "min-w-0 flex-1 basis-48 text-muted-foreground line-through" : "min-w-0 flex-1 basis-48"}>
        {tr(`task:${task.id}:title`, task.title)}
        {task.dueDate ? (
          <span className="ml-2 text-sm whitespace-nowrap text-muted-foreground no-underline">{t("due {date}", { date: date(task.dueDate) })}</span>
        ) : null}
      </span>
      {manage ? (
        <span className="flex items-center gap-1">
          <TaskStatusSelect status={task.status} action={setTaskStatusAction.bind(null, slug, task.id)} />
          <DeleteButton
            action={deleteTaskAction.bind(null, slug, task.id)}
            label={t("Delete task")}
            confirmText={t("Delete “{title}”?", { title: task.title })}
          />
        </span>
      ) : (
        <span className="text-sm font-semibold text-muted-foreground">{t(TASK_STATUS_LABELS[task.status])}</span>
      )}
    </li>
  );

  return (
    <div className="flex flex-col gap-14">
      <section aria-labelledby="roadmap-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="roadmap-title" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
            {t("Roadmap")}
          </h2>
          <span className="text-sm font-semibold text-muted-foreground">
            {t("{done} of {total} tasks done", { done: roadmap.tasksDone, total: roadmap.tasksTotal })}
          </span>
        </div>
        <Progress className="mt-3" value={percent(roadmap.tasksDone, roadmap.tasksTotal)} label={t("Overall progress")} />

        <div className="mt-6 flex flex-col gap-4">
          {roadmap.milestones.length === 0 && roadmap.looseTasks.length === 0 ? (
            <EmptyState title={t("No milestones yet.")}>
              {manage ? t("Break the project into a few big steps below, then add tasks under each.") : t("The project team hasn't set a roadmap yet.")}
            </EmptyState>
          ) : null}
          {roadmap.milestones.map((milestone) => (
            <div key={milestone.id} className="rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-extrabold">{tr(`milestone:${milestone.id}:title`, milestone.title)}</h3>
                  {milestone.description ? (
                    <p className="mt-1 text-[0.95rem] text-muted-foreground">{tr(`milestone:${milestone.id}:description`, milestone.description)}</p>
                  ) : null}
                  {milestone.targetDate ? (
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                      <CalendarDays className="size-4" aria-hidden /> {t("Target: {date}", { date: date(milestone.targetDate) })}
                    </p>
                  ) : null}
                </div>
                {manage ? (
                  <DeleteButton
                    action={deleteMilestoneAction.bind(null, slug, milestone.id)}
                    label={t("Delete milestone")}
                    confirmText={t("Delete the “{title}” milestone? Its tasks stay, without a milestone.", { title: milestone.title })}
                  />
                ) : null}
              </div>
              {milestone.tasks.length > 0 ? (
                <ul className="mt-1 divide-y divide-line">{milestone.tasks.map(taskRow)}</ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t("No tasks yet.")}</p>
              )}
            </div>
          ))}
          {roadmap.looseTasks.length > 0 ? (
            <div className="rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
              <h3 className="text-lg font-extrabold">{t("Other tasks")}</h3>
              <ul className="mt-1 divide-y divide-line">{roadmap.looseTasks.map(taskRow)}</ul>
            </div>
          ) : null}
        </div>

        {manage ? (
          <div className="mt-6 rounded-xl border border-primary-line bg-primary-soft/50 p-4 sm:p-5">
            <h3 className="text-lg font-extrabold">{t("Add to the roadmap")}</h3>
            <div className="mt-4 flex flex-col gap-5">
              <MilestoneForm action={addMilestoneAction.bind(null, slug)} />
              <div className="border-t border-primary-line pt-5">
                <TaskForm action={addTaskAction.bind(null, slug)} milestones={roadmap.milestones.map((m) => ({ id: m.id, title: m.title }))} />
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="policy-title">
        <h2 id="policy-title" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          {t("Policy, permits, and approvals")}
        </h2>
        <p className="mt-1 max-w-2xl text-muted-foreground">{t("Track the laws, ordinances, permits, and public decisions this project depends on.")}</p>
        <ul className="mt-6 flex flex-col gap-3">
          {policy.length === 0 ? (
            <li>
              <EmptyState title={t("Nothing tracked yet.")} />
            </li>
          ) : (
            policy.map((item) => (
              <li key={item.id} className="rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <h3 className="min-w-0 flex-1 basis-48 text-lg font-extrabold">{tr(`policy:${item.id}:title`, item.title)}</h3>
                  {manage ? (
                    <span className="flex items-center gap-1">
                      <PolicyStatusSelect status={item.status} action={setPolicyStatusAction.bind(null, slug, item.id)} />
                      <DeleteButton
                        action={deletePolicyItemAction.bind(null, slug, item.id)}
                        label={t("Remove")}
                        confirmText={t("Remove “{title}”?", { title: item.title })}
                      />
                    </span>
                  ) : (
                    <PolicyStatusBadge status={item.status} />
                  )}
                </div>
                {item.jurisdiction ? <p className="mt-1 text-sm text-muted-foreground">{tr(`policy:${item.id}:jurisdiction`, item.jurisdiction)}</p> : null}
                {item.impact ? <p className="mt-2 text-[0.95rem] leading-relaxed">{tr(`policy:${item.id}:impact`, item.impact)}</p> : null}
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary hover:underline"
                  >
                    {t("Source")} <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : null}
              </li>
            ))
          )}
        </ul>
        {manage ? (
          <div className="mt-6 rounded-xl border border-primary-line bg-primary-soft/50 p-4 sm:p-5">
            <h3 className="text-lg font-extrabold">{t("Track a law, permit, or decision")}</h3>
            <div className="mt-4">
              <PolicyForm action={addPolicyItemAction.bind(null, slug)} />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
