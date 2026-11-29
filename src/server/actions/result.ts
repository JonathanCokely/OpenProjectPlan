import { unstable_rethrow } from "next/navigation";
import { isDomainError, type DomainErrorCode } from "../domain";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; code?: DomainErrorCode | "unknown" };

/** Runs domain work for a Server Action and converts domain errors into a result the form can show. */
export async function runAction<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    unstable_rethrow(error);
    if (isDomainError(error)) return { ok: false, error: error.message, code: error.code };
    console.error(error);
    return { ok: false, error: "Something went wrong. Please try again.", code: "unknown" };
  }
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

export function jsonField<T>(formData: FormData, name: string): T {
  const raw = formData.get(name);
  if (typeof raw !== "string") throw new Error(`Missing ${name}`);
  return JSON.parse(raw) as T;
}
