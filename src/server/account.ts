import "server-only";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { z } from "zod";
import { DomainError, parseInput } from "./domain";
import { getActor } from "./session";

// Email and password changes. Better Auth owns credentials, so these call its API with
// the request's session; everything else about the account is in domain/account.ts.

async function requirePerson() {
  const actor = await getActor();
  if (!actor || actor.isGuest) throw new DomainError("unauthenticated", "Sign in to do that.");
  return actor;
}

function authFailure(error: unknown, fallback: string): never {
  if (error instanceof APIError) {
    const code = (error.body as { code?: string } | undefined)?.code ?? "";
    if (code === "INVALID_PASSWORD" || code === "INVALID_EMAIL_OR_PASSWORD") throw new DomainError("invalid", "That password isn't right.");
    if (code.includes("PASSWORD_TOO_SHORT")) throw new DomainError("invalid", "Use at least 8 characters for your password.");
    if (code.includes("PASSWORD_TOO_LONG")) throw new DomainError("invalid", "That password is too long.");
    if (code.includes("USER_ALREADY_EXISTS") || code.includes("EMAIL_ALREADY")) {
      throw new DomainError("conflict", "Another account already uses that email address.");
    }
    if (code === "EMAIL_IS_THE_SAME") throw new DomainError("invalid", "That's already your email address.");
    if (code.includes("FRESH") || code.includes("SESSION_EXPIRED")) {
      throw new DomainError("unauthenticated", "For your security, sign out and sign back in, then try again.");
    }
  }
  console.error("[account]", error);
  throw new DomainError("unavailable", fallback);
}

const emailChange = z.object({
  newEmail: z.string().trim().toLowerCase().email("Enter an email address like name@example.org").max(200),
  password: z.string().min(1, "Enter your password to confirm"),
});

/** Changes the sign-in email after confirming the current password. */
export async function changeEmail(rawInput: { newEmail: string; password: string }) {
  await requirePerson();
  const { auth } = await import("./auth");
  const input = parseInput(emailChange, rawInput);
  const requestHeaders = await headers();
  try {
    await auth.api.verifyPassword({ body: { password: input.password }, headers: requestHeaders });
  } catch (error) {
    authFailure(error, "Couldn't confirm your password. Please try again.");
  }
  try {
    await auth.api.changeEmail({ body: { newEmail: input.newEmail }, headers: requestHeaders });
  } catch (error) {
    authFailure(error, "Couldn't change your email address. Please try again.");
  }
}

const passwordChange = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "Use at least 8 characters for your password").max(128),
  signOutOthers: z.boolean().default(true),
});

export async function changePassword(rawInput: { currentPassword: string; newPassword: string; signOutOthers: boolean }) {
  await requirePerson();
  const { auth } = await import("./auth");
  const input = parseInput(passwordChange, rawInput);
  try {
    await auth.api.changePassword({
      body: { currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: input.signOutOthers },
      headers: await headers(),
    });
  } catch (error) {
    authFailure(error, "Couldn't change your password. Please try again.");
  }
}
