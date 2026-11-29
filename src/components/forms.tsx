"use client";

import { Check, ChevronUp, HandHeart, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useRef, useState, useTransition } from "react";
import {
  CATEGORY_LABELS,
  PLEDGE_KIND_LABELS,
  POLICY_STATUS_LABELS,
  POLICY_STATUSES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  STAGE_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type PledgeKind,
  type PolicyStatus,
  type TaskStatus,
} from "@/lib/constants";
import { ensureGuestSession } from "@/lib/auth-client";
import { siteConfig } from "@/lib/site";
import type { PlanSection } from "@/lib/sections";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/actions/result";
import { PlanEditor } from "./plan-editor";
import { Button, buttonClass } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

type FormAction = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** Retries once with a guest session when the server says the visitor needs one. */
function withGuestFallback(action: FormAction): FormAction {
  return async (previous, formData) => {
    const result = await action(previous, formData);
    if (!result.ok && result.code === "unauthenticated" && (await ensureGuestSession())) {
      return action(previous, formData);
    }
    return result;
  };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

type ProjectValues = {
  title?: string;
  summary?: string;
  category?: string;
  stage?: string;
  visibility?: string;
  neighborhood?: string | null;
  city?: string | null;
  address?: string | null;
  fundingGoalCents?: number | null;
};

function ProjectFields({ values = {}, showVisibility = true }: { values?: ProjectValues; showVisibility?: boolean }) {
  return (
    <>
      <Field label="Project name" htmlFor="title" hint="Short and specific, like “Maple Street Pocket Park”.">
        <Input id="title" name="title" required minLength={3} maxLength={120} defaultValue={values.title} />
      </Field>
      <Field label="One-paragraph summary" htmlFor="summary" hint="What it is, where, and who it helps. You can refine it later.">
        <Textarea id="summary" name="summary" maxLength={500} defaultValue={values.summary} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="category">
          <Select id="category" name="category" defaultValue={values.category ?? "public_space"}>
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Stage" htmlFor="stage">
          <Select id="stage" name="stage" defaultValue={values.stage ?? "idea"}>
            {PROJECT_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Neighborhood" htmlFor="neighborhood" hint="Pick from the list or type your own.">
          <Input
            id="neighborhood"
            name="neighborhood"
            maxLength={120}
            defaultValue={values.neighborhood ?? ""}
            list="neighborhood-suggestions"
            autoComplete="off"
          />
          <datalist id="neighborhood-suggestions">
            {siteConfig.region.neighborhoods.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label="City" htmlFor="city">
          <Input id="city" name="city" maxLength={120} defaultValue={values.city ?? ""} />
        </Field>
        <Field label="Address or site (optional)" htmlFor="address">
          <Input id="address" name="address" maxLength={200} defaultValue={values.address ?? ""} />
        </Field>
        <Field label="Funding goal in dollars (optional)" htmlFor="fundingGoal">
          <Input
            id="fundingGoal"
            name="fundingGoal"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            defaultValue={values.fundingGoalCents ? Math.round(values.fundingGoalCents / 100) : ""}
          />
        </Field>
      </div>
      {showVisibility ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[0.95rem] font-bold">Who can see it?</legend>
          {[
            { value: "public", label: "Public", hint: "Anyone can read it, comment, upvote, and propose changes." },
            { value: "private", label: "Private", hint: "Only you and people you add. Make it public when you're ready." },
          ].map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer gap-3 rounded-xl border border-control bg-card p-4 has-checked:border-primary has-checked:bg-primary-soft has-checked:ring-1 has-checked:ring-primary"
            >
              <input
                type="radio"
                name="visibility"
                value={option.value}
                defaultChecked={(values.visibility ?? "public") === option.value}
                className="mt-1 size-5 shrink-0 accent-primary"
              />
              <span>
                <span className="font-bold">{option.label}</span>
                <span className="block text-sm text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
    </>
  );
}

export function CreateProjectForm({ action }: { action: FormAction }) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage result={result} />
      {/* Most projects here are in the instance's home city, so start with it filled in. */}
      <ProjectFields values={{ city: siteConfig.region.city }} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Creating…" : "Create project and start the plan"}
      </Button>
    </form>
  );
}

export function ProjectSettingsForm({
  action,
  values,
  canChangeVisibility,
}: {
  action: FormAction;
  values: ProjectValues;
  canChangeVisibility: boolean;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage result={result} />
      <ProjectFields values={values} showVisibility={canChangeVisibility} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Saving…" : "Save details"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Plan editing and proposals
// ---------------------------------------------------------------------------

/** Save bar that stays at the bottom of the screen while a long plan is edited. */
function StickyActions({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex items-end gap-3 border-t border-line bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-16px_rgb(23_32_51/0.35)] backdrop-blur max-sm:flex-wrap sm:mx-0 sm:rounded-t-xl sm:border-x sm:px-5">
      {children}
    </div>
  );
}

export function SavePlanForm({
  action,
  sections,
  baseRevisionId,
}: {
  action: FormAction;
  sections: PlanSection[];
  baseRevisionId: string;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="baseRevisionId" value={baseRevisionId} />
      <PlanEditor initialSections={sections} />
      <StickyActions>
        <Field label="What changed?" htmlFor="message" className="min-w-0 flex-1" labelClassName="sr-only sm:not-sr-only">
          <Input id="message" name="message" maxLength={300} placeholder="What changed? e.g. Updated the budget" />
        </Field>
        <Button type="submit" size="lg" disabled={pending} className="shrink-0">
          {pending ? (
            "Saving…"
          ) : (
            <>
              <span className="sm:hidden">Save</span>
              <span className="hidden sm:inline">Save new version</span>
            </>
          )}
        </Button>
      </StickyActions>
      <FormMessage result={result} />
    </form>
  );
}

export function ProposalForm({
  action,
  sections,
  baseRevisionId,
}: {
  action: FormAction;
  sections: PlanSection[];
  baseRevisionId: string;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="baseRevisionId" value={baseRevisionId} />
      <div className="grid gap-5 rounded-xl border border-line bg-card p-4 sm:p-5">
        <Field label="Proposal title" htmlFor="title" hint="Say what the change does, like “Add a little free library”.">
          <Input id="title" name="title" required minLength={3} maxLength={160} />
        </Field>
        <Field label="Why this change?" htmlFor="description" hint="Give the owner the reasons, sources, or neighbor feedback behind it.">
          <Textarea id="description" name="description" maxLength={10000} />
        </Field>
      </div>
      <div>
        <h2 className="text-xl font-extrabold">Edit the plan</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Change any section, add new ones, or reorder them. The owner will see exactly what you changed.
        </p>
      </div>
      <PlanEditor initialSections={sections} />
      <StickyActions>
        {result ? (
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <FormMessage result={result} />
          </div>
        ) : null}
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:ml-auto sm:w-auto">
          {pending ? "Submitting…" : "Submit proposal"}
        </Button>
      </StickyActions>
    </form>
  );
}

export function ResolveMergeForm({
  action,
  sections,
  conflictIds,
}: {
  action: FormAction;
  sections: PlanSection[];
  conflictIds: string[];
}) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <PlanEditor initialSections={sections} conflictIds={conflictIds} />
      <StickyActions>
        <Field label="Note to the author (optional)" htmlFor="note" className="min-w-0 flex-1" labelClassName="sr-only sm:not-sr-only">
          <Input id="note" name="note" maxLength={5000} placeholder="Note to the author (optional)" />
        </Field>
        <Button type="submit" size="lg" disabled={pending} className="shrink-0">
          {pending ? (
            "Merging…"
          ) : (
            <>
              <span className="sm:hidden">Merge</span>
              <span className="hidden sm:inline">Merge with my edits</span>
            </>
          )}
        </Button>
      </StickyActions>
      <FormMessage result={result} />
    </form>
  );
}

export function MergeForm({ action }: { action: FormAction }) {
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Textarea name="note" maxLength={5000} placeholder="Optional note to the author" className="min-h-16" aria-label="Note to the author" />
      <Button type="submit" disabled={pending}>
        {pending ? "Merging…" : "Merge into the plan"}
      </Button>
      <FormMessage result={result} />
    </form>
  );
}

export function RejectForm({ action }: { action: FormAction }) {
  const [result, formAction, pending] = useActionState(action, null);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Decline…
      </Button>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Textarea name="note" maxLength={5000} placeholder="Let the author know why (recommended)" className="min-h-16" aria-label="Reason for declining" />
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? "Declining…" : "Decline proposal"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <FormMessage result={result} />
    </form>
  );
}

export function WithdrawButton({ action }: { action: () => Promise<ActionResult> }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Withdraw this proposal?")) return;
          startTransition(async () => setResult(await action()));
        }}
      >
        Withdraw proposal
      </Button>
      <FormMessage result={result} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Support: votes, comments, pledges
// ---------------------------------------------------------------------------

export function VoteButton({
  action,
  votes,
  hasVoted,
  compact = false,
  className,
}: {
  action: () => Promise<ActionResult<{ voted: boolean; votes: number }>>;
  votes: number;
  hasVoted: boolean;
  /** Shorter label for the phone support bar. */
  compact?: boolean;
  className?: string;
}) {
  const [state, setState] = useState({ votes, hasVoted });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      setError(null);
      let result = await action();
      if (!result.ok && result.code === "unauthenticated" && (await ensureGuestSession())) result = await action();
      if (result.ok && result.data) setState({ votes: result.data.votes, hasVoted: result.data.voted });
      else if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-pressed={state.hasVoted}
        className={cn(
          "flex h-12 w-full items-center justify-center gap-2 rounded-lg border-2 px-3 font-bold transition-colors active:translate-y-px disabled:opacity-60",
          state.hasVoted
            ? "border-primary bg-primary text-white hover:bg-primary-hover"
            : "border-primary bg-card text-primary hover:bg-primary-soft",
        )}
      >
        {state.hasVoted ? <Check className="size-5" aria-hidden /> : <ChevronUp className="size-5" aria-hidden />}
        {state.hasVoted ? "Supported" : compact ? "Support" : "Support this project"}
        <span className={cn("rounded-md px-1.5 pt-0.5 pb-px text-sm leading-tight", state.hasVoted ? "bg-white/20" : "bg-primary-soft")}>
          {state.votes}
        </span>
      </button>
      {error ? <p className="mt-2 text-sm font-semibold text-danger">{error}</p> : null}
    </div>
  );
}

export function CommentForm({
  action,
  placeholder = "Share a thought, question, or idea",
}: {
  action: FormAction;
  placeholder?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await withGuestFallback(action)(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      <Textarea name="body" required maxLength={5000} placeholder={placeholder} aria-label="Comment" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Posting…" : "Post comment"}
        </Button>
        <p className="text-sm text-muted-foreground">No account needed. Guests appear as “Guest”.</p>
      </div>
      <FormMessage result={result} />
    </form>
  );
}

export function PledgeForm({ action }: { action: FormAction }) {
  const [kind, setKind] = useState<PledgeKind>("money");
  const formRef = useRef<HTMLFormElement>(null);
  // The form can appear twice on a page (sidebar and phone sheet), so ids are generated.
  const id = useId();
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await withGuestFallback(action)(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="What would you like to pledge?">
        {(Object.keys(PLEDGE_KIND_LABELS) as PledgeKind[]).map((option) => (
          <label
            key={option}
            className={cn(
              "flex min-h-10 cursor-pointer items-center justify-center rounded-md px-2 pt-0.5 text-center text-sm font-bold has-focus-visible:outline-3 has-focus-visible:outline-ink",
              kind === option ? "bg-card text-ink shadow-sm ring-1 ring-line-strong" : "text-muted-foreground hover:text-ink",
            )}
          >
            <input type="radio" name="kind" value={option} checked={kind === option} onChange={() => setKind(option)} className="sr-only" />
            {option === "money" ? "Money" : option === "volunteer_hours" ? "Time" : "In-kind"}
          </label>
        ))}
      </div>
      {kind === "money" ? (
        <Field label="Amount (USD)" htmlFor={`${id}-amount`}>
          <Input id={`${id}-amount`} name="amount" type="number" min={1} step={1} inputMode="numeric" required />
        </Field>
      ) : null}
      {kind === "volunteer_hours" ? (
        <Field label="Hours you could give" htmlFor={`${id}-hours`}>
          <Input id={`${id}-hours`} name="hours" type="number" min={1} step={1} inputMode="numeric" required />
        </Field>
      ) : null}
      <Field label={kind === "in_kind" ? "What can you offer?" : "Note (optional)"} htmlFor={`${id}-note`}>
        <Textarea id={`${id}-note`} name="note" maxLength={1000} className="min-h-20" required={kind === "in_kind"} />
      </Field>
      <label className="flex min-h-10 items-center gap-2.5 text-[0.95rem]">
        <input type="checkbox" name="hideName" className="size-5 shrink-0 accent-primary" /> Don&apos;t show my name publicly
      </label>
      <Button type="submit" variant="support" size="lg" disabled={pending}>
        <HandHeart aria-hidden /> {pending ? "Recording…" : "Pledge support"}
      </Button>
      <p className="text-sm text-muted-foreground">Pledges are promises, not payments. Nothing is charged.</p>
      <FormMessage result={result} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Roadmap and policy tracker
// ---------------------------------------------------------------------------

export function MilestoneForm({ action }: { action: FormAction }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
      <Field label="Milestone name" htmlFor="milestone-title">
        <Input id="milestone-title" name="title" required minLength={2} maxLength={160} placeholder="e.g. Secure the site" />
      </Field>
      <Field label="Target date" htmlFor="milestone-date">
        <Input id="milestone-date" name="targetDate" type="date" />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Add milestone
      </Button>
      <div className="sm:col-span-3">
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function TaskForm({ action, milestones }: { action: FormAction; milestones: Array<{ id: string; title: string }> }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_200px_160px_auto]">
      <Field label="Task name" htmlFor="task-title">
        <Input id="task-title" name="title" required minLength={2} maxLength={200} placeholder="e.g. Call the land bank" />
      </Field>
      <Field label="Milestone" htmlFor="task-milestone">
        <Select id="task-milestone" name="milestoneId" defaultValue="">
          <option value="">No milestone</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Due" htmlFor="task-due">
        <Input id="task-due" name="dueDate" type="date" />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Add task
      </Button>
      <div className="sm:col-span-2 lg:col-span-4">
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function PolicyForm({ action }: { action: FormAction }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-2">
      <Field label="Law, ordinance, permit, or decision" htmlFor="policy-title">
        <Input id="policy-title" name="title" required minLength={2} maxLength={200} placeholder="e.g. Temporary use permit" />
      </Field>
      <Field label="Who decides?" htmlFor="policy-jurisdiction">
        <Input id="policy-jurisdiction" name="jurisdiction" maxLength={160} placeholder="e.g. City planning department" />
      </Field>
      <Field label="Status" htmlFor="policy-status">
        <Select id="policy-status" name="status" defaultValue="under_review">
          {POLICY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {POLICY_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Link (optional)" htmlFor="policy-url">
        <Input id="policy-url" name="url" type="url" maxLength={500} placeholder="https://" />
      </Field>
      <Field label="How it affects the project" htmlFor="policy-impact" className="sm:col-span-2">
        <Textarea id="policy-impact" name="impact" maxLength={2000} className="min-h-16" />
      </Field>
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          Add to tracker
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function TaskStatusSelect({
  status,
  action,
}: {
  status: TaskStatus;
  action: (status: TaskStatus) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={status}
      disabled={pending}
      aria-label="Task status"
      className="h-10 w-36 text-sm"
      onChange={(event) => {
        const next = event.target.value as TaskStatus;
        startTransition(async () => {
          await action(next);
        });
      }}
    >
      {TASK_STATUSES.map((s) => (
        <option key={s} value={s}>
          {TASK_STATUS_LABELS[s]}
        </option>
      ))}
    </Select>
  );
}

export function PolicyStatusSelect({
  status,
  action,
}: {
  status: PolicyStatus;
  action: (status: PolicyStatus) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={status}
      disabled={pending}
      aria-label="Policy status"
      className="h-10 w-44 text-sm"
      onChange={(event) => {
        const next = event.target.value as PolicyStatus;
        startTransition(async () => {
          await action(next);
        });
      }}
    >
      {POLICY_STATUSES.map((s) => (
        <option key={s} value={s}>
          {POLICY_STATUS_LABELS[s]}
        </option>
      ))}
    </Select>
  );
}

export function DeleteButton({ action, label, confirmText }: { action: () => Promise<ActionResult>; label: string; confirmText: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() => {
        if (!window.confirm(confirmText)) return;
        startTransition(async () => {
          await action();
        });
      }}
    >
      <Trash2 />
    </Button>
  );
}

export function SignInPrompt({ next, children }: { next: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-card p-6 text-center sm:p-8">
      <p className="mx-auto max-w-lg text-lg font-bold text-balance">{children}</p>
      <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className={buttonClass({ size: "lg" })}>
          Create a free account
        </Link>
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonClass({ variant: "outline", size: "lg" })}>
          Sign in
        </Link>
      </div>
    </div>
  );
}
