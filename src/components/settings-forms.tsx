"use client";

import { Check, Copy, Languages, Link2, Trash2, UserMinus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useId, useState, useTransition } from "react";
import { MEMBER_ROLE_LABELS, ORG_ROLE_LABELS, type MemberRole, type OrgRole } from "@/lib/constants";
import { stripLocalePrefix } from "@/lib/i18n/locales";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/actions/result";
import type { CreatedInvitation } from "@/server/actions/team-actions";
import type { FormAction } from "./forms";
import { useT } from "./i18n-provider";
import { AgentAccessChoices } from "./project-form";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

/** Sub-navigation for settings pages (project and organization). */
export function SettingsNav({ items, label }: { items: Array<{ href: string; label: string; exact?: boolean }>; label: string }) {
  const pathname = stripLocalePrefix(usePathname());
  return (
    <nav aria-label={label} className="-mx-4 sm:mx-0">
      <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:px-0 sm:[mask-image:none]">
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center rounded-full border px-4 pt-0.5 text-[0.95rem] font-bold whitespace-nowrap",
                  active ? "border-ink bg-ink text-white" : "border-line-strong bg-card text-muted-foreground hover:border-ink hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SaveRow({ pending, result, label }: { pending: boolean; result: ActionResult | null; label?: string }) {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? t("Saving…") : (label ?? t("Save"))}
      </Button>
      <FormMessage result={result} />
    </div>
  );
}

/** AI-agent access and automatic translation (owners and organization admins). */
export function AgentAndTranslationForm({
  action,
  agentAccess,
  autoTranslate,
  canAdminister,
}: {
  action: FormAction;
  agentAccess: string;
  autoTranslate: boolean;
  canAdminister: boolean;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  if (!canAdminister) {
    return <p className="text-[0.95rem] text-muted-foreground">{t("Only the project's owner (or its organization's admins) can change these.")}</p>;
  }
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <AgentAccessChoices value={agentAccess} />
      <input type="hidden" name="autoTranslate__present" value="1" />
      <label className="flex items-start gap-3 rounded-xl border border-control bg-card p-4">
        <input type="checkbox" name="autoTranslate" defaultChecked={autoTranslate} className="mt-1 size-5 shrink-0 accent-primary" />
        <span>
          <span className="flex items-center gap-2 font-bold">
            <Languages className="size-4" aria-hidden /> {t("Translate automatically with AI")}
          </span>
          <span className="block text-sm text-muted-foreground">
            {t(
              "An AI agent keeps a copy of the plan in the site's other languages, updated after every change. Turn this off if the plan shouldn't be sent to an AI service.",
            )}
          </span>
        </span>
      </label>
      <SaveRow pending={pending} result={result} />
    </form>
  );
}

/** Whether visitors can share contact info, and what to ask them. */
export function ContactSettingsForm({ action, enabled, prompt }: { action: FormAction; enabled: boolean; prompt: string }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="contactEnabled__present" value="1" />
      <label className="flex items-start gap-3">
        <input type="checkbox" name="contactEnabled" defaultChecked={enabled} className="mt-1 size-5 shrink-0 accent-primary" />
        <span>
          <span className="font-bold">{t("Let visitors share their contact information")}</span>
          <span className="block text-sm text-muted-foreground">
            {t("A “Get involved” form on the project page, and optional contact fields when visitors without an account pledge or support the project. Only the team sees what people send, under Contacts.")}
          </span>
        </span>
      </label>
      <Field label={t("What to ask people (optional)")} htmlFor={`${id}-prompt`} hint={t("Shown above the form. It's translated along with the plan.")}>
        <Textarea
          id={`${id}-prompt`}
          name="contactPrompt"
          maxLength={500}
          defaultValue={prompt}
          className="min-h-20"
          placeholder={t("e.g. We need volunteers with trucks on Saturdays.")}
        />
      </Field>
      <SaveRow pending={pending} result={result} />
    </form>
  );
}

export function TranslateNowButton({ action, label }: { action: () => Promise<ActionResult>; label?: string }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Button variant="outline" disabled={pending} onClick={() => startTransition(async () => setResult(await action()))}>
        <Languages aria-hidden /> {pending ? t("Starting…") : (label ?? t("Translate now"))}
      </Button>
      <FormMessage result={result} />
    </div>
  );
}

type Member = { userId: string; name: string; email: string | null; role: string };

/** The team (or an organization's members), with role changes and removal. */
export function MemberTable({
  members,
  roles,
  kind,
  currentUserId,
  canManage,
  changeRole,
  remove,
}: {
  members: Member[];
  roles: readonly string[];
  kind: "project" | "organization";
  currentUserId: string;
  canManage: boolean;
  changeRole: (userId: string, role: string) => Promise<ActionResult>;
  remove: (userId: string) => Promise<ActionResult>;
}) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const label = (role: string) =>
    kind === "project" ? t(MEMBER_ROLE_LABELS[role as MemberRole] ?? role) : t(ORG_ROLE_LABELS[role as OrgRole] ?? role);
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {members.map((member) => {
          const isOwner = kind === "project" && member.role === "owner";
          return (
            <li key={member.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-bold">
                  {member.name}
                  {member.userId === currentUserId ? <span className="ml-1.5 text-sm font-semibold text-muted-foreground">({t("you")})</span> : null}
                </p>
                {member.email ? <p className="text-sm break-all text-muted-foreground">{member.email}</p> : null}
              </div>
              {canManage && !isOwner ? (
                <div className="flex items-center gap-1">
                  <Select
                    aria-label={t("Role for {name}", { name: member.name })}
                    className="h-10 w-40 text-sm"
                    value={member.role}
                    disabled={pending}
                    onChange={(event) => {
                      const role = event.target.value;
                      startTransition(async () => setResult(await changeRole(member.userId, role)));
                    }}
                  >
                    {roles.map((role) => (
                      <option key={role} value={role}>
                        {label(role)}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={pending}
                    aria-label={t("Remove {name}", { name: member.name })}
                    title={t("Remove {name}", { name: member.name })}
                    onClick={() => {
                      if (!window.confirm(t("Remove {name}?", { name: member.name }))) return;
                      startTransition(async () => setResult(await remove(member.userId)));
                    }}
                  >
                    <UserMinus />
                  </Button>
                </div>
              ) : (
                <span className="text-sm font-bold text-muted-foreground">{label(member.role)}</span>
              )}
            </li>
          );
        })}
      </ul>
      <FormMessage result={result && !result.ok ? result : null} />
    </div>
  );
}

/** Makes an invitation link, shows it once with a copy button. */
export function InvitationForm({
  action,
  roles,
  kind,
  appUrl,
}: {
  action: (previous: ActionResult<CreatedInvitation> | null, formData: FormData) => Promise<ActionResult<CreatedInvitation>>;
  roles: readonly string[];
  kind: "project" | "organization";
  appUrl: string;
}) {
  const { t, date } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  const [copied, setCopied] = useState(false);
  const link = result?.ok && result.data ? `${appUrl}${result.data.path}` : null;
  const label = (role: string) =>
    kind === "project" ? t(MEMBER_ROLE_LABELS[role as MemberRole] ?? role) : t(ORG_ROLE_LABELS[role as OrgRole] ?? role);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Role")} htmlFor={`${id}-role`}>
          <Select id={`${id}-role`} name="role" defaultValue={kind === "project" ? "contributor" : "member"}>
            {roles.map((role) => (
              <option key={role} value={role}>
                {label(role)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Only for this email (optional)")} htmlFor={`${id}-email`} hint={t("Leave empty for a link anyone can use once.")}>
          <Input id={`${id}-email`} name="email" type="email" maxLength={200} autoCapitalize="none" />
        </Field>
        <Field label={t("Link works for")} htmlFor={`${id}-days`}>
          <Select id={`${id}-days`} name="days" defaultValue="14">
            {[1, 7, 14, 30].map((days) => (
              <option key={days} value={days}>
                {days === 1 ? t("1 day") : t("{count} days", { count: days })}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          <Link2 aria-hidden /> {pending ? t("Making the link…") : t("Make an invitation link")}
        </Button>
        {!link ? <FormMessage result={result} /> : null}
      </div>
      {link ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border border-primary-line bg-primary-soft p-4">
          <p className="text-sm font-bold text-primary">{result?.ok ? result.message : null}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={link} aria-label={t("Invitation link")} className="font-mono text-sm" onFocus={(event) => event.currentTarget.select()} />
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(link).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? t("Copied") : t("Copy")}
            </Button>
          </div>
          {result?.ok && result.data ? (
            <p className="text-sm text-muted-foreground">{t("Works once, until {date}.", { date: date(result.data.expiresAt) })}</p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

export function RevokeInvitationButton({ action }: { action: () => Promise<ActionResult> }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("Turn off this invitation link?"))) return;
        startTransition(async () => {
          await action();
        });
      }}
    >
      <Trash2 aria-hidden /> {t("Turn off")}
    </Button>
  );
}

/** Hand the project to a teammate or an organization. */
export function TransferForm({
  action,
  people,
  organizations,
  inOrganization,
}: {
  action: FormAction;
  people: Array<{ userId: string; name: string }>;
  organizations: Array<{ id: string; name: string }>;
  inOrganization: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  if (people.length === 0 && organizations.length === 0 && !inOrganization) {
    return <p className="text-[0.95rem] text-muted-foreground">{t("Invite someone to the team first; then you can hand the project to them.")}</p>;
  }
  return (
    <form
      action={formAction}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        if (!window.confirm(t("Move this project? You may lose the ability to manage it."))) event.preventDefault();
      }}
    >
      <Field label={t("Move the project to")} htmlFor={`${id}-target`}>
        <Select id={`${id}-target`} name="target" required defaultValue="">
          <option value="" disabled>
            {t("Choose…")}
          </option>
          {people.length > 0 ? (
            <optgroup label={t("A teammate (they become the owner)")}>
              {people.map((person) => (
                <option key={person.userId} value={`user:${person.userId}`}>
                  {person.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {organizations.length > 0 ? (
            <optgroup label={t("An organization")}>
              {organizations.map((org) => (
                <option key={org.id} value={`org:${org.id}`}>
                  {org.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {inOrganization ? <option value="none">{t("Out of its organization (back to its owner)")}</option> : null}
        </Select>
      </Field>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Moving…") : t("Move the project")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

/** Type the name to confirm, then delete (projects and organizations). */
export function DangerDeleteForm({ action, name, buttonLabel, warning }: { action: FormAction; name: string; buttonLabel: string; warning: string }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  const [typed, setTyped] = useState("");
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <p className="text-[0.95rem]">{warning}</p>
      <Field label={t("Type “{name}” to confirm", { name })} htmlFor={`${id}-confirm`}>
        <Input id={`${id}-confirm`} name="confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
      </Field>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant="danger" disabled={pending || typed.trim() !== name.trim()} className="w-full sm:w-auto">
          <Trash2 aria-hidden /> {pending ? t("Deleting…") : buttonLabel}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

/** Whether other websites may show the project's card, and which ones. */
export function EmbedSettingsForm({
  action,
  enabled,
  domains,
  canAdminister,
}: {
  action: FormAction;
  enabled: boolean;
  domains: string[];
  canAdminister: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  const [on, setOn] = useState(enabled);
  if (!canAdminister) {
    return (
      <p className="text-[0.95rem] text-muted-foreground">
        {enabled
          ? domains.length
            ? t("Other websites can show this project: {sites}.", { sites: domains.join(", ") })
            : t("Any website can show this project.")
          : t("Embedding on other websites is off.")}{" "}
        {t("Only the project's owner (or its organization's admins) can change these.")}
      </p>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="embedEnabled__present" value="1" />
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="embedEnabled"
          checked={on}
          onChange={(event) => setOn(event.target.checked)}
          className="mt-1 size-5 shrink-0 accent-primary"
        />
        <span>
          <span className="font-bold">{t("Let other websites show this project")}</span>
          <span className="block text-sm text-muted-foreground">
            {t("A card with the stage, support, and progress that links back here. Only public projects can be shown, and only what anyone can see.")}
          </span>
        </span>
      </label>
      <Field
        label={t("Only on these websites (optional)")}
        htmlFor={`${id}-domains`}
        hint={t("One per line, like example.org or *.example.org for all its subdomains. Leave empty to allow any website.")}
      >
        <Textarea
          id={`${id}-domains`}
          name="embedDomains"
          defaultValue={domains.join("\n")}
          disabled={!on}
          className="min-h-24 font-mono text-sm"
          placeholder={"northeastnews.example\n*.kcneighbors.example"}
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      {!on ? <input type="hidden" name="embedDomains" value={domains.join("\n")} /> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : t("Save")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}
