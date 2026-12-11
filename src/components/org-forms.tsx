"use client";

import { LogOut } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { ORG_KIND_LABELS, ORG_KINDS, type AgentAccess, type OrgKind, type ProjectVisibility } from "@/lib/constants";
import type { ActionResult } from "@/server/actions/result";
import type { FormAction } from "./forms";
import { useT } from "./i18n-provider";
import { AgentAccessChoices } from "./project-form";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

export type OrganizationFormValues = {
  name?: string;
  kind?: OrgKind | string;
  description?: string;
  website?: string | null;
  contactEmail?: string | null;
  neighborhood?: string | null;
  defaultVisibility?: ProjectVisibility;
  defaultAgentAccess?: AgentAccess;
  membersCanCreateProjects?: boolean;
};

/** Create or edit an organization: who it is, and the starting choices for its projects. */
export function OrganizationForm({
  action,
  values = {},
  mode,
  neighborhoods,
}: {
  action: FormAction;
  values?: OrganizationFormValues;
  mode: "create" | "edit";
  neighborhoods: string[];
}) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      {mode === "create" ? <FormMessage result={result} /> : null}
      <Field label={t("Name")} htmlFor={`${id}-name`}>
        <Input id={`${id}-name`} name="name" required minLength={3} maxLength={120} defaultValue={values.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Kind of group")} htmlFor={`${id}-kind`}>
          <Select id={`${id}-kind`} name="kind" defaultValue={values.kind ?? "neighborhood_association"}>
            {ORG_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(ORG_KIND_LABELS[kind])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Neighborhood (optional)")} htmlFor={`${id}-neighborhood`}>
          <Input id={`${id}-neighborhood`} name="neighborhood" maxLength={120} defaultValue={values.neighborhood ?? ""} list={`${id}-neighborhoods`} />
          <datalist id={`${id}-neighborhoods`}>
            {neighborhoods.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Website (optional)")} htmlFor={`${id}-website`}>
          <Input id={`${id}-website`} name="website" type="url" maxLength={300} placeholder="https://" defaultValue={values.website ?? ""} />
        </Field>
        <Field label={t("Public contact email (optional)")} htmlFor={`${id}-contactEmail`}>
          <Input id={`${id}-contactEmail`} name="contactEmail" type="email" maxLength={200} defaultValue={values.contactEmail ?? ""} />
        </Field>
      </div>
      <Field label={t("About the organization (optional)")} htmlFor={`${id}-description`}>
        <Textarea id={`${id}-description`} name="description" maxLength={2000} defaultValue={values.description} />
      </Field>

      <fieldset className="flex flex-col gap-4 rounded-xl border border-line p-4">
        <legend className="px-1 text-[0.95rem] font-bold">{t("Starting choices for new projects")}</legend>
        <p className="-mt-2 text-sm text-muted-foreground">{t("People can change these on each project.")}</p>
        <Field label={t("Who can see new projects?")} htmlFor={`${id}-visibility`}>
          <Select id={`${id}-visibility`} name="defaultVisibility" defaultValue={values.defaultVisibility ?? "public"} className="sm:w-80">
            <option value="public">{t("Public")}</option>
            <option value="private">{t("Private (the team and the organization's members)")}</option>
          </Select>
        </Field>
        <AgentAccessField value={values.defaultAgentAccess ?? "contribute"} />
        <input type="hidden" name="membersCanCreateProjects__present" value="1" />
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="membersCanCreateProjects"
            defaultChecked={values.membersCanCreateProjects ?? true}
            className="mt-1 size-5 shrink-0 accent-primary"
          />
          <span>
            <span className="font-bold">{t("Members can start projects for the organization")}</span>
            <span className="block text-sm text-muted-foreground">{t("When off, only owners and admins can.")}</span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : mode === "create" ? t("Create the organization") : t("Save")}
        </Button>
        {mode === "edit" ? <FormMessage result={result} /> : null}
      </div>
    </form>
  );
}

/** The project AI-agent choices, sent as `defaultAgentAccess`. */
function AgentAccessField({ value }: { value: string }) {
  const [selected, setSelected] = useState(value);
  return (
    <div>
      <AgentAccessChoices value={selected} onChange={setSelected} />
      <input type="hidden" name="defaultAgentAccess" value={selected} />
    </div>
  );
}

export function LeaveOrganizationButton({ action, name }: { action: () => Promise<ActionResult>; name: string }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(t("Leave {name}?", { name }))) return;
          startTransition(async () => setResult(await action()));
        }}
      >
        <LogOut aria-hidden /> {t("Leave the organization")}
      </Button>
      <FormMessage result={result} />
    </div>
  );
}
