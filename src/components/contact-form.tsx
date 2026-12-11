"use client";

import { Send } from "lucide-react";
import { useActionState, useId, useRef } from "react";
import { CONTACT_INTEREST_LABELS, CONTACT_INTERESTS } from "@/lib/constants";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n/locales";
import type { ActionResult } from "@/server/actions/result";
import { withGuestFallback, type FormAction } from "./forms";
import { useLocale, useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

/**
 * "Share your contact information with the organizers." Works for visitors without an
 * account (a guest session is started for them), and only the project's organizers see
 * what's sent.
 */
export function ContactForm({
  action,
  projectTitle,
  prompt,
  defaults,
}: {
  action: FormAction;
  projectTitle: string;
  /** The organizers' note, e.g. "We need volunteers with trucks on Saturdays." */
  prompt?: string;
  defaults?: { name?: string; email?: string; neighborhood?: string | null };
}) {
  const { t } = useT();
  const locale = useLocale();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [result, formAction, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const outcome = await withGuestFallback(action)(previous, formData);
    if (outcome.ok) formRef.current?.reset();
    return outcome;
  }, null);

  if (result?.ok) {
    return (
      <div role="status" className="rounded-lg border border-primary-line bg-primary-soft px-4 py-4 text-[0.95rem] text-primary">
        <p className="font-bold">{result.message}</p>
        <p className="mt-1">{t("Only the people organizing “{title}” can see what you shared.", { title: projectTitle })}</p>
      </div>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      {prompt ? <p className="rounded-lg bg-support-soft px-3 py-2.5 text-[0.95rem] text-support-ink">{prompt}</p> : null}
      <Field label={t("Your name")} htmlFor={`${id}-name`}>
        <Input id={`${id}-name`} name="name" required maxLength={120} autoComplete="name" defaultValue={defaults?.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Field label={t("Email")} htmlFor={`${id}-email`}>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            maxLength={200}
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            defaultValue={defaults?.email}
          />
        </Field>
        <Field label={t("Phone (optional)")} htmlFor={`${id}-phone`}>
          <Input id={`${id}-phone`} name="phone" type="tel" maxLength={40} autoComplete="tel" inputMode="tel" />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-[0.95rem] font-bold">{t("How would you like to help?")}</legend>
        <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-1">
          {CONTACT_INTERESTS.map((interest) => (
            <label key={interest} className="flex min-h-10 items-center gap-2.5 text-[0.95rem]">
              <input type="checkbox" name="interests" value={interest} className="size-5 shrink-0 accent-primary" />
              {t(CONTACT_INTEREST_LABELS[interest])}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t("Message (optional)")} htmlFor={`${id}-message`}>
        <Textarea id={`${id}-message`} name="message" maxLength={2000} className="min-h-20" placeholder={t("When you're free, what you can bring, questions…")} />
      </Field>
      <Field label={t("Language you'd like to be contacted in")} htmlFor={`${id}-language`}>
        <Select id={`${id}-language`} name="preferredLanguage" defaultValue={locale}>
          {LOCALES.map((option) => (
            <option key={option} value={option} lang={option}>
              {LOCALE_NAMES[option]}
            </option>
          ))}
          <option value="other">{t("Another language")}</option>
        </Select>
      </Field>
      {defaults?.neighborhood ? <input type="hidden" name="neighborhood" value={defaults.neighborhood} /> : null}
      {/* Bots fill in every field; people never see this one. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          {t("Leave this empty")}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label className="flex items-start gap-2.5 text-[0.95rem]">
        <input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0 accent-primary" />
        <span>{t("Share my contact information with this project's organizers so they can follow up.")}</span>
      </label>
      <Button type="submit" disabled={pending}>
        <Send aria-hidden /> {pending ? t("Sending…") : t("Share my contact info")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("It isn't shown publicly or to AI agents. Organizers can delete it at your request.")}</p>
      <FormMessage result={result} />
    </form>
  );
}
