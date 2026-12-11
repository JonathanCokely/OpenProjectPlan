import type { AgentAccess, MemberRole, OrgRole, ProjectVisibility } from "@/lib/constants";
import type { FileAccess, FileStatus } from "@/lib/files";
import type { Actor } from "./context";
import { DomainError } from "./errors";

/**
 * What the current request may do on one project. Built by `accessFor()`:
 * - `role`: the actor's own role on the project team.
 * - `orgRole`: the actor's role in the organization that owns the project, if any.
 *   Organization owners and admins manage every project the organization owns;
 *   members can see its private projects.
 * - `agentAccess`: the project's AI-agent setting, and `viaAgent`, whether an AI
 *   agent is behind this request (the MCP connector or a self-identified crawler).
 */
export type ProjectAccess = {
  visibility: ProjectVisibility;
  role: MemberRole | null;
  orgRole?: OrgRole | null;
  agentAccess?: AgentAccess;
  viaAgent?: boolean;
};

const orgManages = (access: ProjectAccess) => access.orgRole === "owner" || access.orgRole === "admin";
const maintains = (access: ProjectAccess) => access.role === "owner" || access.role === "maintainer" || orgManages(access);
const isPerson = (actor: Actor | null): actor is Actor => actor !== null && !actor.isGuest;
const onTeam = (access: ProjectAccess) => access.role !== null || Boolean(access.orgRole);
/** The project's owner allows agents to suggest changes (the default). */
const agentsMayContribute = (access: ProjectAccess) => !access.viaAgent || (access.agentAccess ?? "contribute") === "contribute";

/**
 * Every permission rule in one place.
 * - Anyone can read public projects; private ones only their team and the owning
 *   organization's members.
 * - Guests (anonymous sessions) can comment, upvote, pledge, and share contact info.
 * - Signed-in people can propose amendments and suggest files.
 * - Owners and maintainers (and the owning organization's admins) edit the plan
 *   directly, review proposals, publish files, and see contacts and activity.
 * - AI agents (via MCP) never change a plan or publish a file directly: they read,
 *   comment, file proposals, and upload files that a person reviews, and only as far
 *   as the project's AI-agent setting allows ("none" hides the project from them).
 */
export const can = {
  view: (_actor: Actor | null, access: ProjectAccess) => {
    if (access.viaAgent && access.agentAccess === "none") return false;
    return access.visibility === "public" || onTeam(access);
  },
  engage: (actor: Actor | null, access: ProjectAccess) => actor !== null && can.view(actor, access) && agentsMayContribute(access),
  propose: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && can.view(actor, access) && agentsMayContribute(access),
  editPlan: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  review: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  manage: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  /** Visibility, AI-agent access, team, transfer, export, and deletion. */
  administer: (actor: Actor | null, access: ProjectAccess) =>
    isPerson(actor) && actor.via === "web" && (access.role === "owner" || orgManages(access)),
  /** Add a file. Whether it's shared at once or waits for review is `publishFile`. */
  uploadFile: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && can.view(actor, access) && agentsMayContribute(access),
  /** Share files without review, approve or decline suggested files, edit and delete files. */
  publishFile: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
  /** Read contact information people shared. People only, on the website. */
  viewContacts: (actor: Actor | null, access: ProjectAccess) => isPerson(actor) && actor.via === "web" && maintains(access),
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
  if (file.status === "active") return file.access === "public" || onTeam(access);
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
    canViewContacts: can.viewContacts(actor, access),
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
  if (access.viaAgent && AGENT_ALLOWED.includes(permission) && access.agentAccess === "read") {
    throw new DomainError(
      "forbidden",
      "This project's owners allow AI agents to read it, but not to comment, propose changes, or add files.",
    );
  }
  if (actor.via === "mcp" && !AGENT_ALLOWED.includes(permission)) {
    if (permission === "viewContacts") {
      throw new DomainError("forbidden", "Contact information people share is only shown to organizers on the website.");
    }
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

/** A signed-in person (not a guest), acting on the website (not through an agent). */
export function requirePersonOnWeb(actor: Actor | null, message = "Do this on the website, signed in to your account."): Actor {
  const person = requireActor(actor);
  if (person.isGuest) throw new DomainError("unauthenticated", "Create a free account to do that.");
  if (person.via !== "web") throw new DomainError("forbidden", message);
  return person;
}

/** Site admins (SITE_ADMIN_EMAILS), on the website only. */
export function requireSiteAdmin(actor: Actor | null): Actor {
  const person = requirePersonOnWeb(actor);
  if (!person.isSiteAdmin) throw new DomainError("forbidden", "Only site admins can do that.");
  return person;
}
