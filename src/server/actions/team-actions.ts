"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import * as domain from "../domain";
import { getCtx, getSession } from "../session";
import { done, formFields, runAction, type ActionResult } from "./result";

export type CreatedInvitation = { path: string; expiresAt: string };

/** Makes an invitation link for an organization (`org:<slug>`) or a project team (`project:<slug>`). */
export async function createInvitationAction(
  target: string,
  _previous: ActionResult<CreatedInvitation> | null,
  formData: FormData,
): Promise<ActionResult<CreatedInvitation>> {
  const result = await runAction(async () => {
    const created = await domain.createInvitation(await getCtx(), invitationTarget(target), formFields(formData));
    return { path: created.path, expiresAt: created.invitation.expiresAt.toISOString() };
  });
  if (!result.ok) return result;
  refresh();
  return done("Invitation link ready. Copy it now: it won't be shown again.", undefined, result.data);
}

export async function revokeInvitationAction(target: string, invitationId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.revokeInvitation(await getCtx(), invitationTarget(target), invitationId));
  if (result.ok) refresh();
  return result.ok ? done("Invitation link turned off.") : result;
}

function invitationTarget(target: string): domain.InvitationTarget {
  if (target.startsWith("org:")) return { organizationSlug: target.slice(4) };
  if (target.startsWith("project:")) return { projectSlug: target.slice(8) };
  throw new Error(`Unknown invitation target ${target}`);
}

export async function acceptInvitationAction(token: string): Promise<ActionResult> {
  const session = await getSession();
  const result = await runAction(async () => domain.acceptInvitation(await getCtx(), token, session?.user.email ?? null));
  if (result.ok && result.data) redirect(`${result.data.href}?joined=1`);
  return result;
}

export async function changeProjectMemberRoleAction(slug: string, userId: string, role: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.changeProjectMemberRole(await getCtx(), slug, userId, role));
  if (result.ok) refresh();
  return result.ok ? done("Role updated.") : result;
}

export async function removeProjectMemberAction(slug: string, userId: string): Promise<ActionResult> {
  const result = await runAction(async () => domain.removeProjectMember(await getCtx(), slug, userId));
  if (result.ok) refresh();
  return result.ok ? done("Removed from the team.") : result;
}
