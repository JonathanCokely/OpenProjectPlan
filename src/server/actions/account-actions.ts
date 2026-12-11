"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "@/lib/i18n/locales";
import { changeEmail, changePassword } from "../account";
import * as domain from "../domain";
import { getCtx, getSession } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

export async function updateProfileAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const fields = formFields(formData);
  const result = await runAction(async () => domain.updateProfile(await getCtx(), { ...fields, neighborhood: fields.neighborhood ?? "" }));
  if (!result.ok) return result;
  if (isLocale(fields.locale)) {
    (await cookies()).set(LOCALE_COOKIE, fields.locale, { path: "/", maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax" });
  }
  // A fresh request, so a new language takes effect right away.
  redirect("/account?saved=1");
}

export async function changeEmailAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () =>
    changeEmail({ newEmail: String(formData.get("newEmail") ?? ""), password: String(formData.get("password") ?? "") }),
  );
  if (!result.ok) return result;
  refresh();
  return done("Email address changed.");
}

export async function changePasswordAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () =>
    changePassword({
      currentPassword: String(formData.get("currentPassword") ?? ""),
      newPassword: String(formData.get("newPassword") ?? ""),
      signOutOthers: formData.get("signOutOthers") === "on",
    }),
  );
  if (!result.ok) return result;
  refresh();
  return done("Password changed.");
}

export async function revokeSessionAction(sessionId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.revokeSession(await getCtx(), sessionId));
  if (result.ok) refresh();
  return result.ok ? done("Signed out of that device.") : result;
}

export async function revokeOtherSessionsAction(): Promise<ActionResult> {
  const session = await getSession();
  const result = await runAction(async () => domain.revokeOtherSessions(await getCtx(), session?.session.token ?? ""));
  if (!result.ok) return result;
  refresh();
  return done("Signed out everywhere else.");
}

export async function disconnectAppAction(clientId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.disconnectApp(await getCtx(), clientId));
  if (result.ok) refresh();
  return result.ok ? done("Disconnected. That AI app can't reach your account anymore.") : result;
}

export async function deleteAccountAction(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(async () => domain.deleteAccount(await getCtx(), String(formData.get("confirm") ?? "")));
  if (!result.ok) return result;
  (await cookies()).delete("better-auth.session_token");
  (await cookies()).delete("__Secure-better-auth.session_token");
  redirect("/?closed=1");
}

/** Saves the language someone is using to their account (after signing up, or when they switch). */
export async function saveLocaleAction(locale: string): Promise<ActionResult> {
  return runAction(async () => domain.setPreferredLocale(await getCtx(), locale));
}
