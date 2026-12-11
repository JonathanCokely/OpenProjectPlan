import { unstable_rethrow } from "next/navigation";
import type { Vars } from "@/lib/i18n/interpolate";
import type { Translator } from "@/lib/i18n/translator";
import { isDomainError, type DomainError, type DomainErrorCode } from "../domain";
import { getRequestT } from "../i18n";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; code?: DomainErrorCode | "unknown" };

/** A domain error's message in the visitor's language. Field names are left off on the website. */
export function translateError(t: Translator["t"], error: DomainError): string {
  if (error.vars?.field !== undefined && error.template.startsWith("{field}: ")) return t(error.template.slice("{field}: ".length));
  return t(error.template, error.vars);
}

/** Runs domain work for a Server Action and converts domain errors into a result the form can show. */
export async function runAction<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    unstable_rethrow(error);
    const { t } = await getRequestT();
    if (isDomainError(error)) return { ok: false, error: translateError(t, error), code: error.code };
    console.error(error);
    return { ok: false, error: t("Something went wrong. Please try again."), code: "unknown" };
  }
}

/** A success result with a message in the visitor's language. */
export async function done<T>(message: string, vars?: Vars, data?: T): Promise<ActionResult<T>> {
  const { t } = await getRequestT();
  return { ok: true, message: t(message, vars), ...(data !== undefined ? { data } : {}) };
}

/** FormData → plain object, skipping Next.js internals and empty optional fields. */
export function formFields(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION") || typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed !== "") fields[key] = trimmed;
  }
  return fields;
}

/** `detail.<key>` form fields → `{ key: value }` (empty values kept, so cleared details are removed). */
export function detailFields(formData: FormData): Record<string, string> | undefined {
  let found = false;
  const details: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("detail.") || typeof value !== "string") continue;
    found = true;
    details[key.slice("detail.".length)] = value.trim();
  }
  return found ? details : undefined;
}

export function jsonField<T>(formData: FormData, name: string): T {
  const raw = formData.get(name);
  if (typeof raw !== "string") throw new Error(`Missing ${name}`);
  return JSON.parse(raw) as T;
}
