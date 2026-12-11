"use client";

import { Check, GitMerge, Pencil, X } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import {
  CATEGORY_ICON_NAMES,
  DETAIL_FIELD_TYPE_LABELS,
  DETAIL_FIELD_TYPES,
  STAGE_TONE_LABELS,
  STAGE_TONES,
  TERM_KIND_LABELS,
  TERM_KINDS,
  TERM_STATUS_LABELS,
  type CategoryIconName,
  type DetailFieldType,
  type StageTone,
  type TermKind,
  type TermStatus,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/actions/result";
import type { FormAction } from "./forms";
import { useT } from "./i18n-provider";
import { CATEGORY_ICONS, STAGE_TONE_STYLES } from "./term-styles";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

export type AdminTerm = {
  id: string;
  kind: TermKind;
  key: string;
  label: string;
  labelEs: string;
  status: TermStatus;
  builtIn: boolean;
  tone: StageTone | null;
  icon: CategoryIconName | null;
  fieldType: DetailFieldType | null;
  options: string[];
  description: string;
  position: number;
  projectCount: number;
};

/** The look of a term: stage color, category icon, or detail type. */
function TermLook({ term }: { term: Pick<AdminTerm, "kind" | "label" | "tone" | "icon" | "fieldType"> }) {
  const { t } = useT();
  if (term.kind === "stage") {
    return (
      <span
        className={cn(
          "inline-flex h-6 items-center rounded-md border px-2 pt-px text-[0.8rem] leading-none font-bold whitespace-nowrap",
          STAGE_TONE_STYLES[term.tone ?? "neutral"],
        )}
      >
        {term.label}
      </span>
    );
  }
  if (term.kind === "category") {
    const Icon = CATEGORY_ICONS[term.icon ?? "shapes"];
    return (
      <span className="inline-flex items-center gap-1.5 font-bold">
        <Icon className="size-4 text-muted-foreground" aria-hidden /> {term.label}
      </span>
    );
  }
  return (
    <span className="font-bold">
      {term.label}
      {term.kind === "detail" && term.fieldType ? (
        <span className="ml-2 text-sm font-semibold text-muted-foreground">{t(DETAIL_FIELD_TYPE_LABELS[term.fieldType])}</span>
      ) : null}
    </span>
  );
}

/** Fields shared by "add" and "edit". */
function TermFields({ kind, term, idPrefix }: { kind: TermKind; term?: AdminTerm; idPrefix: string }) {
  const { t } = useT();
  const [fieldType, setFieldType] = useState<DetailFieldType>(term?.fieldType ?? "text");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")} htmlFor={`${idPrefix}-label`}>
          <Input id={`${idPrefix}-label`} name="label" required minLength={2} maxLength={60} defaultValue={term?.label} />
        </Field>
        <Field label={t("Name in Spanish (optional)")} htmlFor={`${idPrefix}-labelEs`} hint={t("Shown to people reading the site in Spanish.")}>
          <Input id={`${idPrefix}-labelEs`} name="labelEs" maxLength={60} defaultValue={term?.labelEs} lang="es" />
        </Field>
        {kind === "stage" ? (
          <Field label={t("Color")} htmlFor={`${idPrefix}-tone`}>
            <Select id={`${idPrefix}-tone`} name="tone" defaultValue={term?.tone ?? "neutral"}>
              {STAGE_TONES.map((tone) => (
                <option key={tone} value={tone}>
                  {t(STAGE_TONE_LABELS[tone])}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {kind === "category" ? (
          <Field label={t("Icon")} htmlFor={`${idPrefix}-icon`}>
            <Select id={`${idPrefix}-icon`} name="icon" defaultValue={term?.icon ?? "shapes"}>
              {CATEGORY_ICON_NAMES.map((icon) => (
                <option key={icon} value={icon}>
                  {icon}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {kind === "detail" ? (
          <Field label={t("Kind of value")} htmlFor={`${idPrefix}-fieldType`}>
            <Select
              id={`${idPrefix}-fieldType`}
              name="fieldType"
              value={fieldType}
              onChange={(event) => setFieldType(event.target.value as DetailFieldType)}
            >
              {DETAIL_FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(DETAIL_FIELD_TYPE_LABELS[type])}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label={t("Order in lists")} htmlFor={`${idPrefix}-position`} hint={t("Lower numbers come first.")}>
          <Input id={`${idPrefix}-position`} name="position" type="number" min={0} max={10000} step={1} defaultValue={term?.position ?? 100} />
        </Field>
      </div>
      {kind === "detail" && fieldType === "select" ? (
        <Field label={t("Choices, one per line")} htmlFor={`${idPrefix}-options`}>
          <Textarea id={`${idPrefix}-options`} name="options" defaultValue={term?.options.join("\n")} className="min-h-24" />
        </Field>
      ) : null}
      <Field label={t("Description (optional)")} htmlFor={`${idPrefix}-description`} hint={t("Helps people pick the right one.")}>
        <Input id={`${idPrefix}-description`} name="description" maxLength={500} defaultValue={term?.description} />
      </Field>
    </>
  );
}

export function NewTermForm({ action, defaultKind = "category" }: { action: FormAction; defaultKind?: TermKind }) {
  const { t } = useT();
  const id = useId();
  const [kind, setKind] = useState<TermKind>(defaultKind);
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field label={t("What are you adding?")} htmlFor={`${id}-kind`}>
        <Select id={`${id}-kind`} name="kind" value={kind} onChange={(event) => setKind(event.target.value as TermKind)} className="sm:w-64">
          {TERM_KINDS.map((value) => (
            <option key={value} value={value}>
              {t(TERM_KIND_LABELS[value])}
            </option>
          ))}
        </Select>
      </Field>
      <TermFields key={kind} kind={kind} idPrefix={id} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Adding…") : t("Add to the list")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

function EditTermForm({ term, action, onDone }: { term: AdminTerm; action: FormAction; onDone: () => void }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const next = await action(previous, formData);
    if (next.ok) onDone();
    return next;
  }, null);
  return (
    <form action={formAction} className="mt-3 flex flex-col gap-4 rounded-lg border border-line bg-paper p-4">
      <TermFields kind={term.kind} term={term} idPrefix={id} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("Saving…") : t("Save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t("Cancel")}
        </Button>
        <FormMessage result={result && !result.ok ? result : null} />
      </div>
    </form>
  );
}

function MergeForm({ term, targets, action }: { term: AdminTerm; targets: AdminTerm[]; action: FormAction }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  if (targets.length === 0) return null;
  return (
    <form
      action={formAction}
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        if (!window.confirm(t("Move every project using “{label}” to the other one, and take “{label}” off the list?", { label: term.label }))) {
          event.preventDefault();
        }
      }}
    >
      <Field label={t("Same as…")} htmlFor={`${id}-into`} className="min-w-48 flex-1 sm:flex-none" labelClassName="text-sm">
        <Select id={`${id}-into`} name="into" required defaultValue="" className="h-10 text-sm">
          <option value="" disabled>
            {t("Choose…")}
          </option>
          {targets.map((target) => (
            <option key={target.id} value={target.id}>
              {target.label}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        <GitMerge aria-hidden /> {t("Merge")}
      </Button>
      <FormMessage result={result} />
    </form>
  );
}

/** One term in an admin list: its look, usage, and what can be done with it. */
export function TermRow({
  term,
  mergeTargets,
  update,
  review,
  merge,
}: {
  term: AdminTerm;
  mergeTargets: AdminTerm[];
  update: FormAction;
  review: (decision: "approve" | "decline") => Promise<ActionResult>;
  merge: FormAction;
}) {
  const { t, tn } = useT();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <TermLook term={term} />
          <p className="mt-0.5 text-sm text-muted-foreground">
            {term.labelEs ? <span lang="es">{term.labelEs} · </span> : null}
            {tn(term.projectCount, "{count} project", "{count} projects")}
            {term.status !== "approved" ? ` · ${t(TERM_STATUS_LABELS[term.status])}` : ""}
            {term.builtIn ? ` · ${t("built in")}` : ""}
          </p>
          {term.description ? <p className="mt-0.5 text-sm">{term.description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {term.status === "pending" ? (
            <>
              <Button size="sm" disabled={pending} onClick={() => startTransition(async () => setResult(await review("approve")))}>
                <Check aria-hidden /> {t("Approve")}
              </Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => startTransition(async () => setResult(await review("decline")))}>
                <X aria-hidden /> {t("Decline")}
              </Button>
            </>
          ) : null}
          {term.status === "rejected" ? (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => startTransition(async () => setResult(await review("approve")))}>
              <Check aria-hidden /> {t("Put back on the list")}
            </Button>
          ) : null}
          {term.status === "approved" && !term.builtIn ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(t("Take “{label}” off the list? Projects using it keep it.", { label: term.label }))) return;
                startTransition(async () => setResult(await review("decline")));
              }}
            >
              <X aria-hidden /> {t("Remove")}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
            <Pencil aria-hidden /> {t("Edit")}
          </Button>
        </div>
      </div>
      {editing ? <EditTermForm term={term} action={update} onDone={() => setEditing(false)} /> : null}
      {term.status !== "rejected" && !term.builtIn && mergeTargets.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-bold text-muted-foreground hover:text-ink">{t("Merge into another")}</summary>
          <div className="mt-2">
            <MergeForm term={term} targets={mergeTargets} action={merge} />
          </div>
        </details>
      ) : null}
      <FormMessage result={result} />
    </li>
  );
}
