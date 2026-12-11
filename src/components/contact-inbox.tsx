"use client";

import { ChevronUp, HandHeart, Mail, Phone, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  CONTACT_INTEREST_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_STATUSES,
  type ContactInterest,
  type ContactStatus,
  type PledgeKind,
} from "@/lib/constants";
import { isLocale } from "@/lib/i18n/locales";
import type { ActionResult } from "@/server/actions/result";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { FormMessage, Select, Textarea } from "./ui/form";

export type InboxContact = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  interests: string[];
  message: string;
  preferredLanguage: string | null;
  neighborhood: string | null;
  status: ContactStatus;
  note: string;
  createdAt: string;
  handledByName: string | null;
  handledAt: string | null;
  /** Whether this person upvoted the project. */
  supports: boolean;
  /** Their pledges to the project, newest first. */
  pledges: Array<{ id: string; kind: PledgeKind; amountCents: number | null; hours: number | null; note: string; createdAt: string }>;
};

/** One person who shared their contact information, with the team's status and notes. */
export function ContactCard({
  contact,
  update,
  remove,
}: {
  contact: InboxContact;
  update: (input: { status?: string; note?: string }) => Promise<ActionResult>;
  remove: () => Promise<ActionResult>;
}) {
  const { t, tn, cents, date, dateTime, languageName } = useT();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState(contact.note);
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = (work: () => Promise<ActionResult>) => startTransition(async () => setResult(await work()));
  // Stored as a language code ("es"), "other", or (from older forms) a language's name.
  const preferredLanguage = (value: string) => (isLocale(value) ? languageName(value) : value === "other" ? t("Another language") : value);
  // Someone who pledged or supported may have left only an email or a phone number.
  const name = contact.name || t("Name not given");

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={contact.name ? "text-lg font-extrabold break-words" : "text-lg font-extrabold text-muted-foreground italic"}>{name}</p>
          <p className="text-sm text-muted-foreground">
            {dateTime(new Date(contact.createdAt))}
            {contact.neighborhood ? ` · ${contact.neighborhood}` : ""}
            {contact.preferredLanguage ? ` · ${t("Prefers {language}", { language: preferredLanguage(contact.preferredLanguage) })}` : ""}
          </p>
        </div>
        <Select
          aria-label={t("Status for {name}", { name })}
          className="h-10 w-36 text-sm"
          defaultValue={contact.status}
          disabled={pending}
          onChange={(event) => {
            const status = event.target.value;
            run(() => update({ status }));
          }}
        >
          {CONTACT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(CONTACT_STATUS_LABELS[status])}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-col gap-1.5 text-[0.95rem] sm:flex-row sm:flex-wrap sm:gap-x-5">
        {contact.email ? (
          <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-1.5 font-semibold break-all text-primary hover:underline">
            <Mail className="size-4 shrink-0" aria-hidden /> {contact.email}
          </a>
        ) : null}
        {contact.phone ? (
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
            <Phone className="size-4 shrink-0" aria-hidden /> {contact.phone}
          </a>
        ) : null}
      </div>

      {contact.interests.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("Interested in")}>
          {contact.interests.map((interest) => (
            <li key={interest} className="rounded-full bg-primary-soft px-2.5 py-1 text-sm font-semibold text-primary">
              {t(CONTACT_INTEREST_LABELS[interest as ContactInterest] ?? interest)}
            </li>
          ))}
        </ul>
      ) : null}

      {contact.message ? <p className="max-w-[65ch] text-[0.95rem] leading-relaxed whitespace-pre-line">{contact.message}</p> : null}

      {contact.supports || contact.pledges.length > 0 ? (
        <ul className="flex flex-col gap-1.5 rounded-lg bg-support-soft/60 px-3 py-2.5 text-[0.95rem]" aria-label={t("Support for this project")}>
          {contact.pledges.map((pledge) => (
            <li key={pledge.id} className="flex flex-wrap items-baseline gap-x-2">
              <HandHeart className="size-4 shrink-0 self-center text-support-ink" aria-hidden />
              <span className="font-bold">
                {pledge.kind === "money"
                  ? t("Pledged {amount}", { amount: cents(pledge.amountCents) })
                  : pledge.kind === "volunteer_hours"
                    ? tn(pledge.hours ?? 0, "Pledged {count} hour", "Pledged {count} hours")
                    : t("Offered in-kind help")}
              </span>
              <span className="text-sm text-muted-foreground">{date(new Date(pledge.createdAt))}</span>
              {pledge.note ? <span className="basis-full pl-6 text-muted-foreground">“{pledge.note}”</span> : null}
            </li>
          ))}
          {contact.supports ? (
            <li className="flex items-center gap-2">
              <ChevronUp className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="font-bold">{t("Supports this project")}</span>
            </li>
          ) : null}
        </ul>
      ) : null}

      <details className="group">
        <summary className="cursor-pointer text-sm font-bold text-muted-foreground hover:text-ink">
          {contact.note ? t("Team notes") : t("Add a note for the team")}
        </summary>
        <div className="mt-2 flex flex-col gap-2">
          <Textarea
            aria-label={t("Notes about {name}", { name })}
            value={note}
            maxLength={2000}
            onChange={(event) => setNote(event.target.value)}
            className="min-h-20"
          />
          <Button variant="outline" size="sm" className="self-start" disabled={pending || note === contact.note} onClick={() => run(() => update({ note }))}>
            {t("Save note")}
          </Button>
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="text-sm text-muted-foreground">
          {contact.handledByName && contact.handledAt
            ? t("Last updated by {name} on {date}", { name: contact.handledByName, date: dateTime(new Date(contact.handledAt)) })
            : null}
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(t("Delete {name}'s contact information? This can't be undone.", { name }))) return;
            run(remove);
          }}
        >
          <Trash2 aria-hidden /> {t("Delete")}
        </Button>
      </div>
      <FormMessage result={result && !result.ok ? result : null} />
    </li>
  );
}
