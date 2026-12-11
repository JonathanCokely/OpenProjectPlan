"use client";

import { Check, ChevronUp, HandHeart, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useRef, useState, useTransition } from "react";
import {
  PLEDGE_KIND_LABELS,
  POLICY_STATUS_LABELS,
  POLICY_STATUSES,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type PledgeKind,
  type PolicyStatus,
  type TaskStatus,
} from "@/lib/constants";
import { ensureGuestSession } from "@/lib/auth-client";
import type { PlanSection } from "@/lib/sections";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/actions/result";
import { useT } from "./i18n-provider";
import { PlanEditor } from "./plan-editor";
import { Button, buttonClass } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

export type FormAction = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** Retries once with a guest session when the server says the visitor needs one. */
export function withGuestFallback(action: FormAction): FormAction {
  return async (previous, formData) => {
    const result = await action(previous, formData);
    if (!result.ok && result.code === "unauthenticated" && (await ensureGuestSession())) {
      return action(previous, formData);
    }
    return result;
  };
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
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="baseRevisionId" value={baseRevisionId} />
      <PlanEditor initialSections={sections} />
      <StickyActions>
        <Field label={t("What changed?")} htmlFor="message" className="min-w-0 flex-1" labelClassName="sr-only sm:not-sr-only">
          <Input id="message" name="message" maxLength={300} placeholder={t("What changed? e.g. Updated the budget")} />
        </Field>
        <Button type="submit" size="lg" disabled={pending} className="shrink-0">
          {pending ? (
            t("Saving…")
          ) : (
            <>
              <span className="sm:hidden">{t("Save")}</span>
              <span className="hidden sm:inline">{t("Save new version")}</span>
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
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="baseRevisionId" value={baseRevisionId} />
      <div className="grid gap-5 rounded-xl border border-line bg-card p-4 sm:p-5">
        <Field label={t("Proposal title")} htmlFor="title" hint={t("Say what the change does, like “Add a little free library”.")}>
          <Input id="title" name="title" required minLength={3} maxLength={160} />
        </Field>
        <Field label={t("Why this change?")} htmlFor="description" hint={t("Give the owner the reasons, sources, or neighbor feedback behind it.")}>
          <Textarea id="description" name="description" maxLength={10000} />
        </Field>
      </div>
      <div>
        <h2 className="text-xl font-extrabold">{t("Edit the plan")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Change any section, add new ones, or reorder them. The owner will see exactly what you changed.")}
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
          {pending ? t("Submitting…") : t("Submit proposal")}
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
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <PlanEditor initialSections={sections} conflictIds={conflictIds} />
      <StickyActions>
        <Field label={t("Note to the author (optional)")} htmlFor="note" className="min-w-0 flex-1" labelClassName="sr-only sm:not-sr-only">
          <Input id="note" name="note" maxLength={5000} placeholder={t("Note to the author (optional)")} />
        </Field>
        <Button type="submit" size="lg" disabled={pending} className="shrink-0">
          {pending ? (
            t("Merging…")
          ) : (
            <>
              <span className="sm:hidden">{t("Merge")}</span>
              <span className="hidden sm:inline">{t("Merge with my edits")}</span>
            </>
          )}
        </Button>
      </StickyActions>
      <FormMessage result={result} />
    </form>
  );
}

export function MergeForm({ action }: { action: FormAction }) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Textarea name="note" maxLength={5000} placeholder={t("Optional note to the author")} className="min-h-16" aria-label={t("Note to the author")} />
      <Button type="submit" disabled={pending}>
        {pending ? t("Merging…") : t("Merge into the plan")}
      </Button>
      <FormMessage result={result} />
    </form>
  );
}

export function RejectForm({ action }: { action: FormAction }) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("Decline…")}
      </Button>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Textarea name="note" maxLength={5000} placeholder={t("Let the author know why (recommended)")} className="min-h-16" aria-label={t("Reason for declining")} />
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? t("Declining…") : t("Decline proposal")}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t("Cancel")}
        </Button>
      </div>
      <FormMessage result={result} />
    </form>
  );
}

export function WithdrawButton({ action }: { action: () => Promise<ActionResult> }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(t("Withdraw this proposal?"))) return;
          startTransition(async () => setResult(await action()));
        }}
      >
        {t("Withdraw proposal")}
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
  contactAction,
  onVoted,
}: {
  action: () => Promise<ActionResult<{ voted: boolean; votes: number }>>;
  votes: number;
  hasVoted: boolean;
  /** Shorter label for the phone support bar. */
  compact?: boolean;
  className?: string;
  /** For visitors without an account: after they support the project, offer to share their contact details. */
  contactAction?: FormAction;
  /** Called after a new vote instead of showing the contact form below the button (the phone bar opens a sheet). */
  onVoted?: () => void;
}) {
  const { t, number } = useT();
  const [state, setState] = useState({ votes, hasVoted });
  const [error, setError] = useState<string | null>(null);
  const [askContact, setAskContact] = useState(false);
  const [pending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      setError(null);
      let result = await action();
      if (!result.ok && result.code === "unauthenticated" && (await ensureGuestSession())) result = await action();
      if (result.ok && result.data) {
        setState({ votes: result.data.votes, hasVoted: result.data.voted });
        const offer = result.data.voted && Boolean(contactAction);
        if (offer && onVoted) onVoted();
        setAskContact(offer && !onVoted);
      } else if (!result.ok) setError(result.error);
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
        {state.hasVoted ? t("Supported") : compact ? t("Support") : t("Support this project")}
        <span className={cn("rounded-md px-1.5 pt-0.5 pb-px text-sm leading-tight", state.hasVoted ? "bg-white/20" : "bg-primary-soft")}>
          {number(state.votes)}
        </span>
      </button>
      {error ? <p className="mt-2 text-sm font-semibold text-danger">{error}</p> : null}
      {askContact && contactAction ? <SupporterContactForm action={contactAction} onClose={() => setAskContact(false)} className="mt-3" /> : null}
    </div>
  );
}

/** Name, email, and phone, all optional, for the organizers' eyes only. */
function ContactDetailsFields({ id }: { id: string }) {
  const { t } = useT();
  return (
    <>
      <Field label={t("Your name")} htmlFor={`${id}-contactName`}>
        <Input id={`${id}-contactName`} name="contactName" maxLength={120} autoComplete="name" />
      </Field>
      <Field label={t("Email")} htmlFor={`${id}-contactEmail`}>
        <Input
          id={`${id}-contactEmail`}
          name="contactEmail"
          type="email"
          maxLength={200}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
        />
      </Field>
      <Field label={t("Phone")} htmlFor={`${id}-contactPhone`}>
        <Input id={`${id}-contactPhone`} name="contactPhone" type="tel" maxLength={40} autoComplete="tel" inputMode="tel" />
      </Field>
    </>
  );
}

/**
 * "Want the organizers to be able to reach you?", shown to visitors without an account
 * right after they support a project. Everything is optional; "No thanks" closes it.
 */
export function SupporterContactForm({
  action,
  onClose,
  showHeading = true,
  className,
}: {
  action: FormAction;
  onClose: () => void;
  /** Off inside the phone sheet, whose title says the same. */
  showHeading?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(
    async (previous: ActionResult | null, formData: FormData) => withGuestFallback(action)(previous, formData),
    null,
  );

  if (result?.ok) {
    return (
      <div role="status" className={cn("flex flex-col gap-2 rounded-lg border border-primary-line bg-primary-soft px-4 py-3 text-[0.95rem] text-primary", className)}>
        <p className="font-bold">{result.message}</p>
        <Button variant="outline" size="sm" className="self-start" onClick={onClose}>
          {t("Close")}
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className={cn("flex flex-col gap-3 rounded-lg border border-line bg-card p-3 sm:p-4", className)}>
      <div>
        {showHeading ? <p className="font-bold">{t("Thanks for your support!")}</p> : null}
        <p className="text-[0.95rem] text-muted-foreground">
          {t("Want the organizers to be able to reach you? Fill in any of these. Only they will see it.")}
        </p>
      </div>
      <ContactDetailsFields id={id} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? t("Sending…") : t("Share with the organizers")}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("No thanks")}
        </Button>
      </div>
      <FormMessage result={result} />
    </form>
  );
}

export function CommentForm({ action, placeholder }: { action: FormAction; placeholder?: string }) {
  const { t } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await withGuestFallback(action)(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      <Textarea name="body" required maxLength={5000} placeholder={placeholder ?? t("Share a thought, question, or idea")} aria-label={t("Comment")} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Posting…") : t("Post comment")}
        </Button>
        <p className="text-sm text-muted-foreground">{t("No account needed. Guests appear as “Guest”.")}</p>
      </div>
      <FormMessage result={result} />
    </form>
  );
}

export function PledgeForm({
  action,
  guest = false,
  collectContact = false,
}: {
  action: FormAction;
  /** A visitor without an account: their pledge shows as “A neighbor”, so there's no name to hide. */
  guest?: boolean;
  /** Offer the optional name, email, and phone fields for the organizers. */
  collectContact?: boolean;
}) {
  const { t } = useT();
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
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label={t("What would you like to pledge?")}>
        {(Object.keys(PLEDGE_KIND_LABELS) as PledgeKind[]).map((option) => (
          <label
            key={option}
            className={cn(
              "flex min-h-10 cursor-pointer items-center justify-center rounded-md px-2 pt-0.5 text-center text-sm font-bold has-focus-visible:outline-3 has-focus-visible:outline-ink",
              kind === option ? "bg-card text-ink shadow-sm ring-1 ring-line-strong" : "text-muted-foreground hover:text-ink",
            )}
          >
            <input type="radio" name="kind" value={option} checked={kind === option} onChange={() => setKind(option)} className="sr-only" />
            {option === "money" ? t("Money") : option === "volunteer_hours" ? t("Time") : t("In-kind")}
          </label>
        ))}
      </div>
      {kind === "money" ? (
        <Field label={t("Amount (USD)")} htmlFor={`${id}-amount`}>
          <Input id={`${id}-amount`} name="amount" type="number" min={1} step={1} inputMode="numeric" required />
        </Field>
      ) : null}
      {kind === "volunteer_hours" ? (
        <Field label={t("Hours you could give")} htmlFor={`${id}-hours`}>
          <Input id={`${id}-hours`} name="hours" type="number" min={1} step={1} inputMode="numeric" required />
        </Field>
      ) : null}
      <Field label={kind === "in_kind" ? t("What can you offer?") : t("Note (optional)")} htmlFor={`${id}-note`}>
        <Textarea id={`${id}-note`} name="note" maxLength={1000} className="min-h-20" required={kind === "in_kind"} />
      </Field>
      {collectContact ? (
        <div role="group" aria-labelledby={`${id}-contact`} className="flex flex-col gap-3 border-t border-line pt-4">
          <p id={`${id}-contact`} className="text-[0.95rem] font-bold">
            {t("Let the organizers reach you (optional)")}
          </p>
          <ContactDetailsFields id={id} />
          <p className="text-sm text-muted-foreground">{t("Only the organizers see this. It isn't shown publicly or to AI agents.")}</p>
        </div>
      ) : null}
      {guest ? null : (
        <label className="flex min-h-10 items-center gap-2.5 text-[0.95rem]">
          <input type="checkbox" name="hideName" className="size-5 shrink-0 accent-primary" /> {t("Don't show my name publicly")}
        </label>
      )}
      <Button type="submit" variant="support" size="lg" disabled={pending}>
        <HandHeart aria-hidden /> {pending ? t("Recording…") : t("Pledge support")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("Pledges are promises, not payments. Nothing is charged.")}</p>
      <FormMessage result={result} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Roadmap and policy tracker
// ---------------------------------------------------------------------------

export function MilestoneForm({ action }: { action: FormAction }) {
  const { t } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
      <Field label={t("Milestone name")} htmlFor="milestone-title">
        <Input id="milestone-title" name="title" required minLength={2} maxLength={160} placeholder={t("e.g. Secure the site")} />
      </Field>
      <Field label={t("Target date")} htmlFor="milestone-date">
        <Input id="milestone-date" name="targetDate" type="date" />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {t("Add milestone")}
      </Button>
      <div className="sm:col-span-3">
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function TaskForm({ action, milestones }: { action: FormAction; milestones: Array<{ id: string; title: string }> }) {
  const { t } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_200px_160px_auto]">
      <Field label={t("Task name")} htmlFor="task-title">
        <Input id="task-title" name="title" required minLength={2} maxLength={200} placeholder={t("e.g. Call the land bank")} />
      </Field>
      <Field label={t("Milestone")} htmlFor="task-milestone">
        <Select id="task-milestone" name="milestoneId" defaultValue="">
          <option value="">{t("No milestone")}</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Due")} htmlFor="task-due">
        <Input id="task-due" name="dueDate" type="date" />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {t("Add task")}
      </Button>
      <div className="sm:col-span-2 lg:col-span-4">
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function PolicyForm({ action }: { action: FormAction }) {
  const { t } = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await action(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);
  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-2">
      <Field label={t("Law, ordinance, permit, or decision")} htmlFor="policy-title">
        <Input id="policy-title" name="title" required minLength={2} maxLength={200} placeholder={t("e.g. Temporary use permit")} />
      </Field>
      <Field label={t("Who decides?")} htmlFor="policy-jurisdiction">
        <Input id="policy-jurisdiction" name="jurisdiction" maxLength={160} placeholder={t("e.g. City planning department")} />
      </Field>
      <Field label={t("Status")} htmlFor="policy-status">
        <Select id="policy-status" name="status" defaultValue="under_review">
          {POLICY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(POLICY_STATUS_LABELS[s])}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Link (optional)")} htmlFor="policy-url">
        <Input id="policy-url" name="url" type="url" maxLength={500} placeholder="https://" />
      </Field>
      <Field label={t("How it affects the project")} htmlFor="policy-impact" className="sm:col-span-2">
        <Textarea id="policy-impact" name="impact" maxLength={2000} className="min-h-16" />
      </Field>
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {t("Add to tracker")}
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
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={status}
      disabled={pending}
      aria-label={t("Task status")}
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
          {t(TASK_STATUS_LABELS[s])}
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
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={status}
      disabled={pending}
      aria-label={t("Policy status")}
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
          {t(POLICY_STATUS_LABELS[s])}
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
  const { t } = useT();
  return (
    <div className="rounded-xl border border-line bg-card p-6 text-center sm:p-8">
      <p className="mx-auto max-w-lg text-lg font-bold text-balance">{children}</p>
      <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className={buttonClass({ size: "lg" })}>
          {t("Create a free account")}
        </Link>
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonClass({ variant: "outline", size: "lg" })}>
          {t("Sign in")}
        </Link>
      </div>
    </div>
  );
}
