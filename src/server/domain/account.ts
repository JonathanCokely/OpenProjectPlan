import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { LOCALES } from "@/lib/i18n/locales";
import {
  account,
  comments,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  organizationMembers,
  organizations,
  pledges,
  projectContacts,
  projectFiles,
  projectMembers,
  projects,
  proposals,
  session,
  user,
  votes,
} from "../db/schema";
import { recordAudit } from "./audit";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requirePersonOnWeb } from "./permissions";

// The person's own account: profile, where they're signed in, the AI apps they've
// connected, a copy of their data, and closing the account. Email and password
// changes go through Better Auth (src/server/account.ts), which owns credentials.

export const profileInput = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  bio: z.string().trim().max(500).default(""),
  neighborhood: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => value || null),
  locale: z.enum(LOCALES).optional(),
});

export async function getAccount(ctx: Ctx, currentSessionToken?: string) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const [profile] = await ctx.db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      bio: user.bio,
      neighborhood: user.neighborhood,
      locale: user.locale,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, actor.userId));
  if (!profile) throw new DomainError("not_found", "Account not found.");

  const [sessions, apps, memberships, owned, hasPassword] = await Promise.all([
    ctx.db
      .select({ id: session.id, token: session.token, createdAt: session.createdAt, updatedAt: session.updatedAt, expiresAt: session.expiresAt, userAgent: session.userAgent, ipAddress: session.ipAddress })
      .from(session)
      .where(and(eq(session.userId, actor.userId), sql`${session.expiresAt} > now()`))
      .orderBy(desc(session.updatedAt)),
    listConnectedApps(ctx),
    ctx.db
      .select({ slug: organizations.slug, name: organizations.name, role: organizationMembers.role })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
      .where(eq(organizationMembers.userId, actor.userId))
      .orderBy(asc(organizations.name)),
    ctx.db
      .select({ slug: projects.slug, title: projects.title, organizationId: projects.organizationId })
      .from(projects)
      .where(eq(projects.ownerId, actor.userId))
      .orderBy(asc(projects.title)),
    ctx.db
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.userId, actor.userId), eq(account.providerId, "credential")))
      .limit(1),
  ]);
  return {
    profile,
    hasPassword: hasPassword.length > 0,
    sessions: sessions.map(({ token, ...rest }) => ({ ...rest, current: Boolean(currentSessionToken) && token === currentSessionToken })),
    apps,
    organizations: memberships,
    ownedProjects: owned,
  };
}

export async function updateProfile(ctx: Ctx, rawInput: Record<string, unknown>) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const input = parseInput(profileInput, rawInput);
  const [updated] = await ctx.db
    .update(user)
    .set({ name: input.name, bio: input.bio, neighborhood: input.neighborhood, ...(input.locale && { locale: input.locale }) })
    .where(eq(user.id, actor.userId))
    .returning({ name: user.name, locale: user.locale });
  return updated;
}

/** Remembers the person's language on their account (the cookie covers this device). */
export async function setPreferredLocale(ctx: Ctx, locale: string) {
  if (!ctx.actor || ctx.actor.isGuest || ctx.actor.via !== "web") return;
  const value = parseInput(z.enum(LOCALES), locale);
  await ctx.db.update(user).set({ locale: value }).where(eq(user.id, ctx.actor.userId));
}

/** Signs out one device. */
export async function revokeSession(ctx: Ctx, sessionId: string) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const removed = await ctx.db
    .delete(session)
    .where(and(eq(session.id, sessionId), eq(session.userId, actor.userId)))
    .returning({ id: session.id });
  if (removed.length === 0) throw new DomainError("not_found", "That session already ended.");
}

/** Signs out everywhere except this device. */
export async function revokeOtherSessions(ctx: Ctx, currentSessionToken: string) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const removed = await ctx.db
    .delete(session)
    .where(and(eq(session.userId, actor.userId), ne(session.token, currentSessionToken)))
    .returning({ id: session.id });
  return removed.length;
}

/** AI apps the person signed in to the MCP connector with. */
export async function listConnectedApps(ctx: Ctx) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const rows = await ctx.db
    .select({
      clientId: oauthConsent.clientId,
      name: oauthClient.name,
      uri: oauthClient.uri,
      scopes: oauthConsent.scopes,
      connectedAt: oauthConsent.createdAt,
      updatedAt: oauthConsent.updatedAt,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, actor.userId))
    .orderBy(desc(oauthConsent.updatedAt));
  return rows.map((row) => {
    let name = row.name ?? undefined;
    if (!name) {
      try {
        name = new URL(row.clientId).hostname;
      } catch {
        name = "AI app";
      }
    }
    return { ...row, name };
  });
}

/**
 * Disconnects an AI app: removes the consent and revokes its tokens. The MCP
 * endpoint also checks for the consent on every call, so access ends at once.
 */
export async function disconnectApp(ctx: Ctx, clientId: string) {
  const actor = requirePersonOnWeb(ctx.actor, "Manage your account on the website.");
  const now = new Date();
  await ctx.db.delete(oauthConsent).where(and(eq(oauthConsent.userId, actor.userId), eq(oauthConsent.clientId, clientId)));
  await ctx.db
    .update(oauthRefreshToken)
    .set({ revoked: now })
    .where(and(eq(oauthRefreshToken.userId, actor.userId), eq(oauthRefreshToken.clientId, clientId), isNull(oauthRefreshToken.revoked)));
  await ctx.db
    .update(oauthAccessToken)
    .set({ revoked: now })
    .where(and(eq(oauthAccessToken.userId, actor.userId), eq(oauthAccessToken.clientId, clientId), isNull(oauthAccessToken.revoked)));
}

/** True while the person has an active consent for this AI app (checked by the MCP endpoint). */
export async function hasActiveConsent(db: Ctx["db"], userId: string, clientId: string | undefined): Promise<boolean> {
  if (!clientId) return false;
  const [row] = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .limit(1);
  return Boolean(row);
}

/** A copy of what the person put into the site, as JSON. */
export async function exportMyData(ctx: Ctx) {
  const actor = requirePersonOnWeb(ctx.actor, "Download your data on the website.");
  const [profile] = await ctx.db
    .select({ name: user.name, email: user.email, bio: user.bio, neighborhood: user.neighborhood, locale: user.locale, createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, actor.userId));
  const [teams, orgs, authoredProposals, authoredComments, myPledges, myVotes, sharedContacts, files] = await Promise.all([
    ctx.db
      .select({ project: projects.title, slug: projects.slug, role: projectMembers.role, since: projectMembers.createdAt })
      .from(projectMembers)
      .innerJoin(projects, eq(projects.id, projectMembers.projectId))
      .where(eq(projectMembers.userId, actor.userId)),
    ctx.db
      .select({ organization: organizations.name, slug: organizations.slug, role: organizationMembers.role, since: organizationMembers.createdAt })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
      .where(eq(organizationMembers.userId, actor.userId)),
    ctx.db
      .select({ project: projects.title, number: proposals.number, title: proposals.title, description: proposals.description, status: proposals.status, createdAt: proposals.createdAt })
      .from(proposals)
      .innerJoin(projects, eq(projects.id, proposals.projectId))
      .where(eq(proposals.authorId, actor.userId)),
    ctx.db
      .select({ project: projects.title, body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .innerJoin(projects, eq(projects.id, comments.projectId))
      .where(eq(comments.authorId, actor.userId)),
    ctx.db
      .select({ project: projects.title, kind: pledges.kind, amountCents: pledges.amountCents, hours: pledges.hours, note: pledges.note, public: pledges.isPublic, createdAt: pledges.createdAt })
      .from(pledges)
      .innerJoin(projects, eq(projects.id, pledges.projectId))
      .where(eq(pledges.userId, actor.userId)),
    ctx.db
      .select({ project: projects.title, createdAt: votes.createdAt })
      .from(votes)
      .innerJoin(projects, eq(projects.id, votes.projectId))
      .where(eq(votes.userId, actor.userId)),
    ctx.db
      .select({ project: projects.title, name: projectContacts.name, email: projectContacts.email, phone: projectContacts.phone, message: projectContacts.message, createdAt: projectContacts.createdAt })
      .from(projectContacts)
      .innerJoin(projects, eq(projects.id, projectContacts.projectId))
      .where(eq(projectContacts.userId, actor.userId)),
    ctx.db
      .select({ project: projects.title, title: projectFiles.title, filename: projectFiles.filename, status: projectFiles.status, createdAt: projectFiles.createdAt })
      .from(projectFiles)
      .innerJoin(projects, eq(projects.id, projectFiles.projectId))
      .where(eq(projectFiles.uploaderId, actor.userId)),
  ]);
  const data = {
    format: "openprojectplan.account",
    exportedAt: new Date().toISOString(),
    profile,
    projectTeams: teams,
    organizations: orgs,
    proposals: authoredProposals,
    comments: authoredComments,
    pledges: myPledges.map((p) => ({ ...p, amountUsd: p.amountCents === null ? null : p.amountCents / 100, amountCents: undefined })),
    supported: myVotes,
    contactInfoShared: sharedContacts,
    files,
    connectedAiApps: await listConnectedApps(ctx),
  };
  return { filename: `openprojectplan-my-data-${new Date().toISOString().slice(0, 10)}.json`, data };
}

/** What stands in the way of closing the account. Empty when it can be closed. */
export async function accountClosureBlockers(ctx: Ctx) {
  const actor = requirePersonOnWeb(ctx.actor);
  const personalProjects = await ctx.db
    .select({ slug: projects.slug, title: projects.title })
    .from(projects)
    .where(and(eq(projects.ownerId, actor.userId), isNull(projects.organizationId)));
  const ownedOrgs = await ctx.db
    .select({ slug: organizations.slug, name: organizations.name, organizationId: organizations.id })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .where(and(eq(organizationMembers.userId, actor.userId), eq(organizationMembers.role, "owner")));
  const soleOwnerOf = [];
  for (const org of ownedOrgs) {
    const owners = await ctx.db
      .select({ userId: organizationMembers.userId })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.organizationId, org.organizationId), eq(organizationMembers.role, "owner")));
    if (owners.length <= 1) soleOwnerOf.push({ slug: org.slug, name: org.name });
  }
  return { personalProjects, soleOwnerOf };
}

/**
 * Closes the account. Sign-in, profile, contact details, pledges, and memberships are
 * removed; plans, proposals, and comments stay (they're part of the projects' history),
 * credited to "Former member".
 */
export async function deleteAccount(ctx: Ctx, confirmEmail: string) {
  const actor = requirePersonOnWeb(ctx.actor, "Close your account on the website.");
  const [me] = await ctx.db.select({ email: user.email }).from(user).where(eq(user.id, actor.userId));
  if (!me || confirmEmail.trim().toLowerCase() !== me.email.toLowerCase()) {
    throw new DomainError("invalid", "Type your email address exactly to close your account.");
  }
  const blockers = await accountClosureBlockers(ctx);
  if (blockers.personalProjects.length > 0) {
    throw new DomainError("invalid", "Transfer or delete the projects you own first.", blockers);
  }
  if (blockers.soleOwnerOf.length > 0) {
    throw new DomainError("invalid", "Make someone else an owner of your organizations first.", blockers);
  }
  const userId = actor.userId;
  await ctx.db.transaction(async (tx) => {
    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(account).where(eq(account.userId, userId));
    await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId));
    await tx.update(oauthRefreshToken).set({ revoked: new Date() }).where(eq(oauthRefreshToken.userId, userId));
    await tx.update(oauthAccessToken).set({ revoked: new Date() }).where(eq(oauthAccessToken.userId, userId));
    await tx.delete(organizationMembers).where(eq(organizationMembers.userId, userId));
    await tx.delete(projectMembers).where(and(eq(projectMembers.userId, userId), ne(projectMembers.role, "owner")));
    // Organization projects they owned stay with the organization, whose admins manage them.
    await tx.delete(projectMembers).where(
      and(
        eq(projectMembers.userId, userId),
        inArray(projectMembers.projectId, tx.select({ id: projects.id }).from(projects).where(and(eq(projects.ownerId, userId), sql`${projects.organizationId} is not null`))),
      ),
    );
    await tx.delete(pledges).where(eq(pledges.userId, userId));
    await tx.delete(projectContacts).where(eq(projectContacts.userId, userId));
    await tx
      .update(user)
      .set({
        name: "Former member",
        email: `closed-${userId}@closed.openprojectplan.invalid`,
        emailVerified: false,
        image: null,
        bio: null,
        neighborhood: null,
        locale: null,
      })
      .where(eq(user.id, userId));
  });
  await recordAudit(ctx.db, null, { action: "account.deleted", targetType: "user", targetId: userId });
}
