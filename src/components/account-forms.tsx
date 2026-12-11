"use client";

import { Bot, Laptop, LogOut, Smartphone, Unplug } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";
import type { Translator } from "@/lib/i18n/translator";
import type { ActionResult } from "@/server/actions/result";
import type { FormAction } from "./forms";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

export function ProfileForm({
  action,
  values,
  neighborhoods,
}: {
  action: FormAction;
  values: { name: string; bio: string; neighborhood: string | null; locale: Locale };
  neighborhoods: string[];
}) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field label={t("Name")} htmlFor={`${id}-name`} hint={t("Shown with your comments, proposals, and pledges.")}>
        <Input id={`${id}-name`} name="name" required maxLength={80} defaultValue={values.name} autoComplete="name" />
      </Field>
      <Field label={t("About you (optional)")} htmlFor={`${id}-bio`} hint={t("A sentence or two, like your block or what you know about.")}>
        <Textarea id={`${id}-bio`} name="bio" maxLength={500} defaultValue={values.bio} className="min-h-20" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Your neighborhood (optional)")} htmlFor={`${id}-neighborhood`}>
          <Input id={`${id}-neighborhood`} name="neighborhood" maxLength={120} defaultValue={values.neighborhood ?? ""} list={`${id}-neighborhoods`} />
          <datalist id={`${id}-neighborhoods`}>
            {neighborhoods.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Language for the site")} htmlFor={`${id}-locale`}>
          <Select id={`${id}-locale`} name="locale" defaultValue={values.locale}>
            {LOCALES.map((locale) => (
              <option key={locale} value={locale} lang={locale}>
                {LOCALE_NAMES[locale]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : t("Save profile")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function ChangeEmailForm({ action, email }: { action: FormAction; email: string }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <p className="text-[0.95rem]">{t("You sign in with {email}.", { email })}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("New email address")} htmlFor={`${id}-newEmail`}>
          <Input id={`${id}-newEmail`} name="newEmail" type="email" required maxLength={200} autoComplete="email" autoCapitalize="none" />
        </Field>
        <Field label={t("Your password, to confirm")} htmlFor={`${id}-password`}>
          <Input id={`${id}-password`} name="password" type="password" required autoComplete="current-password" />
        </Field>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : t("Change email")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function ChangePasswordForm({ action }: { action: FormAction }) {
  const { t } = useT();
  const id = useId();
  const [result, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Current password")} htmlFor={`${id}-current`}>
          <Input id={`${id}-current`} name="currentPassword" type="password" required autoComplete="current-password" />
        </Field>
        <Field label={t("New password")} htmlFor={`${id}-new`} hint={t("At least 8 characters.")}>
          <Input id={`${id}-new`} name="newPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
        </Field>
      </div>
      <label className="flex items-center gap-2.5 text-[0.95rem]">
        <input type="checkbox" name="signOutOthers" defaultChecked className="size-5 accent-primary" />
        {t("Sign out of my other devices")}
      </label>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : t("Change password")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

type SessionRow = { id: string; current: boolean; updatedAt: string; userAgent: string | null };

/** A readable name for a browser's User-Agent ("Safari on iPhone"). */
function describeDevice(userAgent: string | null, t: Translator["t"]): { label: string; mobile: boolean } {
  if (!userAgent) return { label: t("Unknown device"), mobile: false };
  const ua = userAgent;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /CrOS/.test(ua)
              ? "Chromebook"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const mobile = /iPhone|Android|Mobile/.test(ua);
  if (browser && os) return { label: t("{browser} on {device}", { browser, device: os }), mobile };
  return { label: browser ?? os ?? t("Unknown device"), mobile };
}

export function SessionList({
  sessions,
  revoke,
  revokeOthers,
}: {
  sessions: SessionRow[];
  revoke: (sessionId: string) => Promise<ActionResult>;
  revokeOthers: () => Promise<ActionResult>;
}) {
  const { t, dateTime } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const others = sessions.filter((s) => !s.current).length;
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {sessions.map((row) => {
          const device = describeDevice(row.userAgent, t);
          const Icon = device.mobile ? Smartphone : Laptop;
          return (
            <li key={row.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {device.label}
                  {row.current ? <span className="ml-2 text-sm font-semibold text-primary">{t("This device")}</span> : null}
                </p>
                <p className="text-sm text-muted-foreground">{t("Last active {date}", { date: dateTime(row.updatedAt) })}</p>
              </div>
              {!row.current ? (
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => startTransition(async () => setResult(await revoke(row.id)))}>
                  <LogOut aria-hidden /> {t("Sign out")}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {others > 0 ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={pending}
          onClick={() => startTransition(async () => setResult(await revokeOthers()))}
        >
          <LogOut aria-hidden /> {t("Sign out everywhere else")}
        </Button>
      ) : null}
      <FormMessage result={result} />
    </div>
  );
}

type AppRow = { clientId: string; name: string; connectedAt: string; updatedAt: string };

export function ConnectedApps({ apps, disconnect }: { apps: AppRow[]; disconnect: (clientId: string) => Promise<ActionResult> }) {
  const { t, date } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {apps.map((app) => (
          <li key={app.clientId} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <Bot className="size-5 shrink-0 text-agent" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-bold break-words">{app.name}</p>
              <p className="text-sm text-muted-foreground">{t("Connected {date}", { date: date(app.connectedAt) })}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(t("Disconnect {name}? It won't be able to read or suggest anything for you here.", { name: app.name }))) return;
                startTransition(async () => setResult(await disconnect(app.clientId)));
              }}
            >
              <Unplug aria-hidden /> {t("Disconnect")}
            </Button>
          </li>
        ))}
      </ul>
      <FormMessage result={result} />
    </div>
  );
}
