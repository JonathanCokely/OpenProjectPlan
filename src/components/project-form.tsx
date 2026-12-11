"use client";

import { Plus } from "lucide-react";
import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AGENT_ACCESS_HINTS,
  AGENT_ACCESS_LABELS,
  AGENT_ACCESS_LEVELS,
  type AgentAccess,
  type DetailFieldType,
  type ProjectVisibility,
} from "@/lib/constants";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";
import type { ActionResult } from "@/server/actions/result";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

type FormAction = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** A term as the form needs it (serializable). */
export type FormTerm = {
  key: string;
  label: string;
  status: "approved" | "pending" | "rejected";
  organizationId: string | null;
  fieldType?: DetailFieldType;
  options?: string[];
};

export type FormTaxonomy = { categories: FormTerm[]; stages: FormTerm[]; neighborhoods: FormTerm[]; details: FormTerm[] };

export type OwnerOption = {
  id: string;
  name: string;
  defaultVisibility: ProjectVisibility;
  defaultAgentAccess: AgentAccess;
};

export type ProjectFormValues = {
  title?: string;
  summary?: string;
  category?: string;
  stage?: string;
  visibility?: string;
  neighborhood?: string | null;
  city?: string | null;
  address?: string | null;
  fundingGoalCents?: number | null;
  language?: string;
  agentAccess?: string;
  details?: Record<string, string>;
  organizationId?: string | null;
};

const NEW = "__new__";
/** The neighborhood field's anchor (the project header links to /p/<slug>/settings#project-neighborhood). */
const NEIGHBORHOOD_ANCHOR = "project-neighborhood";

/** Terms for the chosen owner: everyone's, plus the organization's own (which win when both use a name). */
function scoped(terms: FormTerm[], organizationId: string | null) {
  const inScope = terms.filter((term) => term.organizationId === null || term.organizationId === organizationId);
  const own = new Set(inScope.filter((term) => term.organizationId !== null).map((term) => term.key));
  return inScope.filter((term) => term.organizationId !== null || !own.has(term.key));
}

/**
 * A select whose choice shows or hides more fields ("Add a new …"). The select itself is
 * uncontrolled: React resets a form after its action runs, and a reset puts each select
 * back on its default option, so the choice is read back from the select after a reset
 * instead of being forced onto it.
 */
function useChoice(initial: string) {
  const ref = useRef<HTMLSelectElement>(null);
  const [choice, setChoice] = useState(initial);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    // "reset" fires before the fields change, so read the value once they have.
    const onReset = () => setTimeout(() => setChoice(ref.current?.value ?? initial));
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initial]);
  return { ref, choice, onChange: (event: React.ChangeEvent<HTMLSelectElement>) => setChoice(event.target.value) };
}

/** A select of terms, with "Add a new …" revealing a text box. */
function TermSelect({
  name,
  label,
  terms,
  value,
  addLabel,
  newLabel,
  newHint,
}: {
  name: "category" | "stage";
  label: string;
  terms: FormTerm[];
  value: string;
  addLabel: string;
  newLabel: string;
  newHint: string;
}) {
  const { t } = useT();
  const id = useId();
  const { ref, choice, onChange } = useChoice(value);
  const newName = `new${name[0].toUpperCase()}${name.slice(1)}`;
  return (
    <div className="flex flex-col gap-3">
      <Field label={label} htmlFor={`${id}-${name}`}>
        <Select ref={ref} id={`${id}-${name}`} name={name} defaultValue={value} onChange={onChange}>
          {terms.map((term) => (
            <option key={term.key} value={term.key}>
              {term.label}
              {term.status === "pending" ? ` (${t("waiting for approval")})` : ""}
            </option>
          ))}
          <option value={NEW}>{addLabel}</option>
        </Select>
      </Field>
      {choice === NEW ? (
        <Field label={newLabel} htmlFor={`${id}-${newName}`} hint={newHint}>
          <Input id={`${id}-${newName}`} name={newName} required minLength={2} maxLength={60} autoFocus />
        </Field>
      ) : null}
    </div>
  );
}

/**
 * Neighborhoods are stored by name. The list holds the approved ones plus the project's
 * current one (even if it's waiting for approval); "Add a new neighborhood…" reveals a
 * text box, and "No neighborhood" clears it.
 */
function NeighborhoodSelect({ terms, value }: { terms: FormTerm[]; value: string | null | undefined }) {
  const { t } = useT();
  const id = useId();
  const current = value?.trim() ?? "";
  const options = useMemo(() => {
    const same = (term: FormTerm) => term.label.toLowerCase() === current.toLowerCase();
    const list = terms.filter((term) => term.status === "approved" || (current && same(term)));
    if (current && !list.some(same)) list.push({ key: "__current__", label: current, status: "pending", organizationId: null });
    return list;
  }, [terms, current]);
  const initial = options.find((term) => term.label.toLowerCase() === current.toLowerCase())?.label ?? "";
  const { ref: select, choice, onChange } = useChoice(initial);
  // "Change neighborhood" on the project page links here.
  useEffect(() => {
    if (window.location.hash !== `#${NEIGHBORHOOD_ANCHOR}`) return;
    select.current?.scrollIntoView({ block: "center" });
    select.current?.focus({ preventScroll: true });
  }, [select]);
  return (
    <div id={NEIGHBORHOOD_ANCHOR} className="flex scroll-mt-24 flex-col gap-3">
      <Field label={t("Neighborhood")} htmlFor={`${id}-neighborhood`} hint={t("Pick one from the list, or add yours if it isn't there.")}>
        <Select ref={select} id={`${id}-neighborhood`} name="neighborhood" defaultValue={initial} onChange={onChange}>
          <option value="">{t("No neighborhood")}</option>
          {options.map((term) => (
            <option key={term.key} value={term.label}>
              {term.label}
              {term.status === "pending" ? ` (${t("waiting for approval")})` : ""}
            </option>
          ))}
          <option value={NEW}>{t("Add a new neighborhood…")}</option>
        </Select>
      </Field>
      {choice === NEW ? (
        <Field
          label={t("New neighborhood")}
          htmlFor={`${id}-newNeighborhood`}
          hint={t("Your project uses the new neighborhood right away. Everyone can pick it once an admin approves it.")}
        >
          <Input id={`${id}-newNeighborhood`} name="newNeighborhood" required minLength={2} maxLength={120} autoFocus />
        </Field>
      ) : null}
    </div>
  );
}

function DetailInput({ field, id, value }: { field: FormTerm; id: string; value: string }) {
  const { t } = useT();
  const name = `detail.${field.key}`;
  switch (field.fieldType) {
    case "number":
      return <Input id={id} name={name} type="number" step="any" inputMode="decimal" defaultValue={value} />;
    case "date":
      return <Input id={id} name={name} type="date" defaultValue={value} />;
    case "url":
      return <Input id={id} name={name} type="url" placeholder="https://" defaultValue={value} />;
    case "select":
      return (
        <Select id={id} name={name} defaultValue={value}>
          <option value="">{t("Not set")}</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      );
    default:
      return <Input id={id} name={name} maxLength={200} defaultValue={value} />;
  }
}

export function ProjectFields({
  values = {},
  taxonomy,
  owners = [],
  mode,
  defaultLanguage,
  showVisibility = true,
}: {
  values?: ProjectFormValues;
  taxonomy: FormTaxonomy;
  /** Organizations the person can start projects for (create only). */
  owners?: OwnerOption[];
  mode: "create" | "edit";
  defaultLanguage: Locale;
  showVisibility?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const [ownerId, setOwnerId] = useState<string>(values.organizationId ?? "");
  const owner = owners.find((o) => o.id === ownerId);
  const organizationId = mode === "create" ? ownerId || null : (values.organizationId ?? null);
  const [visibility, setVisibility] = useState<string>(values.visibility ?? owner?.defaultVisibility ?? "public");
  const [agentAccess, setAgentAccess] = useState<string>(values.agentAccess ?? owner?.defaultAgentAccess ?? "contribute");
  const [addingDetail, setAddingDetail] = useState(false);

  const categories = useMemo(() => scoped(taxonomy.categories, organizationId), [taxonomy.categories, organizationId]);
  const stages = useMemo(() => scoped(taxonomy.stages, organizationId), [taxonomy.stages, organizationId]);
  const neighborhoods = useMemo(() => scoped(taxonomy.neighborhoods, organizationId), [taxonomy.neighborhoods, organizationId]);
  const details = useMemo(() => scoped(taxonomy.details, organizationId), [taxonomy.details, organizationId]);

  function chooseOwner(next: string) {
    setOwnerId(next);
    const org = owners.find((o) => o.id === next);
    // An organization's policies set the starting choices; people can still change them.
    setVisibility(org?.defaultVisibility ?? "public");
    setAgentAccess(org?.defaultAgentAccess ?? "contribute");
  }

  return (
    <>
      {mode === "create" && owners.length > 0 ? (
        <Field label={t("Who runs this project?")} htmlFor={`${id}-owner`} hint={t("Organization projects are managed by the organization's admins too.")}>
          <Select id={`${id}-owner`} name="organizationId" value={ownerId} onChange={(event) => chooseOwner(event.target.value)}>
            <option value="">{t("Just me")}</option>
            {owners.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      <Field label={t("Project name")} htmlFor={`${id}-title`} hint={t("Short and specific, like “Maple Street Pocket Park”.")}>
        <Input id={`${id}-title`} name="title" required minLength={3} maxLength={120} defaultValue={values.title} />
      </Field>
      <Field label={t("One-paragraph summary")} htmlFor={`${id}-summary`} hint={t("What it is, where, and who it helps. You can refine it later.")}>
        <Textarea id={`${id}-summary`} name="summary" maxLength={500} defaultValue={values.summary} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <TermSelect
          key={`category-${organizationId ?? "everyone"}-${values.category ?? ""}`}
          name="category"
          label={t("Category")}
          terms={categories}
          value={values.category ?? "public_space"}
          addLabel={t("Add a new category…")}
          newLabel={t("New category")}
          newHint={t("Your project uses it right away. It joins everyone's list after an admin approves it.")}
        />
        <TermSelect
          key={`stage-${organizationId ?? "everyone"}-${values.stage ?? ""}`}
          name="stage"
          label={t("Stage")}
          terms={stages}
          value={values.stage ?? "idea"}
          addLabel={t("Add a new stage…")}
          newLabel={t("New stage")}
          newHint={t("Your project uses it right away. It joins everyone's list after an admin approves it.")}
        />
        {/* Keyed by the saved value too, so the list shows what was saved (not "Add a new …") after a save. */}
        <NeighborhoodSelect
          key={`neighborhood-${organizationId ?? "everyone"}-${values.neighborhood ?? ""}`}
          terms={neighborhoods}
          value={values.neighborhood}
        />
        <Field label={t("City")} htmlFor={`${id}-city`}>
          <Input id={`${id}-city`} name="city" maxLength={120} defaultValue={values.city ?? ""} />
        </Field>
        <Field label={t("Address or site (optional)")} htmlFor={`${id}-address`}>
          <Input id={`${id}-address`} name="address" maxLength={200} defaultValue={values.address ?? ""} />
        </Field>
        <Field label={t("Funding goal in dollars (optional)")} htmlFor={`${id}-fundingGoal`}>
          <Input
            id={`${id}-fundingGoal`}
            name="fundingGoal"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            defaultValue={values.fundingGoalCents ? Math.round(values.fundingGoalCents / 100) : ""}
          />
        </Field>
        <Field label={t("The plan is written in")} htmlFor={`${id}-language`} hint={t("The AI translation agent keeps a copy in the site's other languages.")}>
          <Select id={`${id}-language`} name="language" defaultValue={values.language ?? defaultLanguage}>
            {LOCALES.map((locale) => (
              <option key={locale} value={locale} lang={locale}>
                {LOCALE_NAMES[locale]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-4">
        <legend className="px-1 text-[0.95rem] font-bold">{t("More details (optional)")}</legend>
        <p className="-mt-1 text-sm text-muted-foreground">
          {t("Facts officials and funders look for, like a council district or parcel number.")}
        </p>
        {details.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {details.map((field) => (
              <Field
                key={field.key}
                label={field.status === "pending" ? `${field.label} (${t("waiting for approval")})` : field.label}
                htmlFor={`${id}-detail-${field.key}`}
              >
                <DetailInput field={field} id={`${id}-detail-${field.key}`} value={values.details?.[field.key] ?? ""} />
              </Field>
            ))}
          </div>
        ) : null}
        {addingDetail ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Detail name")} htmlFor={`${id}-newDetailLabel`} hint={t("For example “Zoning” or “Lot size”.")}>
              <Input id={`${id}-newDetailLabel`} name="newDetailLabel" maxLength={60} required autoFocus />
            </Field>
            <Field label={t("Value for this project")} htmlFor={`${id}-newDetailValue`}>
              <Input id={`${id}-newDetailValue`} name="newDetailValue" maxLength={200} required />
            </Field>
          </div>
        ) : (
          <Button variant="outline" size="sm" className="self-start" onClick={() => setAddingDetail(true)}>
            <Plus aria-hidden /> {t("Add a detail that isn't listed")}
          </Button>
        )}
      </fieldset>

      {showVisibility ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[0.95rem] font-bold">{t("Who can see it?")}</legend>
          {[
            { value: "public", label: t("Public"), hint: t("Anyone can read it, comment, upvote, and propose changes.") },
            {
              value: "private",
              label: t("Private"),
              hint: organizationId ? t("Only the team and the organization's members.") : t("Only you and people you add. Make it public when you're ready."),
            },
          ].map((option) => (
            <ChoiceCard
              key={option.value}
              name="visibility"
              value={option.value}
              checked={visibility === option.value}
              onChange={() => setVisibility(option.value)}
              label={option.label}
              hint={option.hint}
            />
          ))}
        </fieldset>
      ) : null}

      {mode === "create" ? <AgentAccessChoices value={agentAccess} onChange={setAgentAccess} /> : null}
    </>
  );
}

function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  label,
  hint,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-xl border border-control bg-card p-4 has-checked:border-primary has-checked:bg-primary-soft has-checked:ring-1 has-checked:ring-primary">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="mt-1 size-5 shrink-0 accent-primary" />
      <span>
        <span className="font-bold">{label}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

/** The project's AI-agent setting: read and suggest, read only, or no AI agents at all. */
export function AgentAccessChoices({ value, onChange }: { value: string; onChange?: (value: string) => void }) {
  const { t } = useT();
  // Controlled when the parent tracks the choice (it changes with the chosen owner); otherwise it keeps its own.
  const [own, setOwn] = useState(value);
  const selected = onChange ? value : own;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[0.95rem] font-bold">{t("AI agents")}</legend>
      <p className="-mt-1 mb-1 text-sm text-muted-foreground">
        {t("People can connect AI apps (Claude, ChatGPT, and others) to this site. Choose what those agents may do here.")}
      </p>
      {AGENT_ACCESS_LEVELS.map((level) => (
        <ChoiceCard
          key={level}
          name="agentAccess"
          value={level}
          checked={selected === level}
          onChange={() => {
            setOwn(level);
            onChange?.(level);
          }}
          label={t(AGENT_ACCESS_LABELS[level])}
          hint={t(AGENT_ACCESS_HINTS[level])}
        />
      ))}
    </fieldset>
  );
}

export function CreateProjectForm({
  action,
  taxonomy,
  owners,
  city,
  defaultLanguage,
  defaultOrganizationId,
}: {
  action: FormAction;
  taxonomy: FormTaxonomy;
  owners: OwnerOption[];
  city: string;
  defaultLanguage: Locale;
  defaultOrganizationId?: string;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage result={result} />
      {/* Most projects here are in the instance's home city, so start with it filled in. */}
      <ProjectFields
        mode="create"
        values={{ city, organizationId: defaultOrganizationId ?? null }}
        taxonomy={taxonomy}
        owners={owners}
        defaultLanguage={defaultLanguage}
      />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? t("Creating…") : t("Create project and start the plan")}
      </Button>
    </form>
  );
}

export function ProjectSettingsForm({
  action,
  values,
  taxonomy,
  canChangeVisibility,
  defaultLanguage,
}: {
  action: FormAction;
  values: ProjectFormValues;
  taxonomy: FormTaxonomy;
  canChangeVisibility: boolean;
  defaultLanguage: Locale;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage result={result} />
      <ProjectFields mode="edit" values={values} taxonomy={taxonomy} defaultLanguage={defaultLanguage} showVisibility={canChangeVisibility} />
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? t("Saving…") : t("Save details")}
      </Button>
    </form>
  );
}

