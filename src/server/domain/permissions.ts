import type { MemberRole, ProjectVisibility } from "@/lib/constants";
import type { FileAccess, FileStatus } from "@/lib/files";
import type { Actor } from "./context";
import { DomainError } from "./errors";

export type ProjectAccess = { visibility: ProjectVisibility; role: MemberRole | null };

const maintains = (access: ProjectAccess) => access.role === "owner" || access.role === "maintainer";
const isPerson = (actor: Actor | null): actor is Actor => actor !== null && !actor.isGuest;

/**
 * Every permission rule in one place.
 * - Anyone can read public projects; private ones only their members.
 * - Guests (anonymous sessions) can comment, upvote, and pledge.
 * - Signed-in people can propose amendments and suggest files.
 * - Owners and maintainers edit the plan directly, review proposals, and
 *   publish files (theirs go live at once; they approve everyone else's).
 * - AI agents (via MCP) never change a plan or publish a file directly: they
 *   read, comment, file proposals, and upload files that a person reviews.
 */
export const can = {
  view: (_actor: Actor | null, access: ProjectAccess) => access.visibility === "public" || access.role !== null,
  engage: (actor: Actor | null, access: ProjectAccess) => actor !== null && can.view(actor, access),
  propose: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && can.view(actor, access),
  editPlan: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  review: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  manage: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  administer: (actor: Actor | null, access: ProjectAccess) =>
    isPerson(actor) && actor.via === "web" && access.role === "owner",
  /** Add a file. Whether it's shared at once or waits for review is `publishFile`. */
  uploadFile: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && can.view(actor, access),
  /** Share files without review, approve or decline suggested files, edit and delete files. */
  publishFile: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
};

export type Permission = keyof typeof can;

/**
 * Who can open a file.
 * - Shared files follow the project, except "members only" files.
 * - Files waiting for review: maintainers (to review them) and the person who added them.
 * - Unfinished uploads: only the person uploading.
 */
export function canViewFile(
  actor: Actor | null,
  access: ProjectAccess,
  file: { status: FileStatus; access: FileAccess; uploaderId: string },
): boolean {
  if (!can.view(actor, access)) return false;
  if (file.status === "active") return file.access === "public" || access.role !== null;
  if (file.status === "pending") return maintains(access) || actor?.userId === file.uploaderId;
  return actor?.userId === file.uploaderId;
}

export function permissionsFor(actor: Actor | null, access: ProjectAccess) {
  return {
    canEngage: can.engage(actor, access),
    canPropose: can.propose(actor, access),
    canEditPlan: can.editPlan(actor, access),
    canReview: can.review(actor, access),
    canManage: can.manage(actor, access),
    canAdminister: can.administer(actor, access),
    canUploadFiles: can.uploadFile(actor, access),
    canPublishFiles: can.publishFile(actor, access),
  };
}

const AGENT_ALLOWED: Permission[] = ["engage", "propose", "uploadFile"];

export function requirePermission(permission: Permission, actor: Actor | null, access: ProjectAccess): void {
  if (can[permission](actor, access)) return;
  if (!actor) throw new DomainError("unauthenticated", "Sign in to do that.");
  if (actor.isGuest && permission !== "engage") {
    throw new DomainError(
      "unauthenticated",
      permission === "uploadFile" ? "Create a free account to add files." : "Create a free account to contribute to plans.",
    );
  }
  if (actor.via === "mcp" && !AGENT_ALLOWED.includes(permission)) {
    throw new DomainError(
      "forbidden",
      permission === "publishFile"
        ? "AI agents can't publish or change files directly. Upload it and a maintainer will review it."
        : "AI agents can't change plans directly. File a proposal instead.",
    );
  }
  throw new DomainError("forbidden", "You don't have permission to do that on this project.");
}

export function requireActor(actor: Actor | null): Actor {
  if (!actor) throw new DomainError("unauthenticated", "Sign in to do that.");
  return actor;
}
