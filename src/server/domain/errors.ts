import type { z } from "zod";
import { interpolate, type Vars } from "@/lib/i18n/interpolate";

export type DomainErrorCode = "unauthenticated" | "forbidden" | "not_found" | "invalid" | "conflict" | "unavailable" | "rate_limited";

/**
 * A rule the request broke, with a message for people. Messages are English with
 * `{placeholders}`; `template` and `vars` let the website show them in the visitor's
 * language (Server Actions translate them), while agents and logs read `message`.
 */
export class DomainError extends Error {
  public readonly template: string;

  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    public readonly details?: unknown,
    public readonly vars?: Vars,
  ) {
    super(interpolate(message, vars));
    this.name = "DomainError";
    this.template = message;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

/** Parse untrusted input with a Zod schema, turning failures into a readable DomainError. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join(".");
    const message = issue?.message ?? "Invalid input";
    // The field name is kept for agents and logs; the website shows the message alone, translated.
    throw new DomainError("invalid", field ? `{field}: ${message}` : message, result.error.issues, field ? { field } : undefined);
  }
  return result.data;
}
