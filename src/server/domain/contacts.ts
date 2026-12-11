import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { CONTACT_INTERESTS, CONTACT_STATUSES, type ContactStatus } from "@/lib/constants";
import { projectContacts, projects, user } from "../db/schema";
import { audit, toCsv } from "./audit";
import type { Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { requirePermission, requirePersonOnWeb } from "./permissions";
import { loadProject, maintainedProjectIds, touchProject } from "./projects";

// Visitors and members share their contact information with a project's organizers
// ("I can help on Saturdays: 816-555-0100"). Only owners, maintainers, and the owning
// organization's admins see it, on the website. AI agents can neither send nor read it.

/** Sends from one network address, across all projects, per hour. */
const SENDS_PER_SOURCE_PER_HOUR = 6;
/** Sends from one account or guest session to one project, per day. */
const SENDS_PER_PERSON_PER_PROJECT_PER_DAY = 3;

const interests = z.preprocess(
  (value) => (Array.isArray(value) ? value : typeof value === "string" && value ? [value] : []),
  z.array(z.enum(CONTACT_INTERESTS)).max(CONTACT_INTERESTS.length),
);

export const contactInput = z
  .object({
    name: z.string().trim().min(1, "Tell the organizers your name").max(120),
    email: z
      .string()
      .trim()
      .email("Enter an email address like name@example.org")
      .max(200)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    phone: z
      .string()
      .trim()
      .max(40)
      .regex(/^[0-9+().\-\s]*$/, "Use digits, spaces, and + ( ) - only")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    message: z.string().trim().max(2_000).default(""),
    interests,
    preferredLanguage: z.string().trim().max(40).optional(),
    neighborhood: z.string().trim().max(120).optional(),
    consent: z.preprocess((value) => value === true || value === "on" || value === "true", z.boolean()),
    /** A field people never see. Bots fill it in. */
    website: z.string().max(500).optional(),
  })
  .refine((value) => Boolean(value.email || value.phone), { message: "Leave an email address or a phone number", path: ["email"] })
  .refine((value) => value.consent, { message: "Check the box to share your contact information", path: ["consent"] });

export type ContactInput = z.input<typeof contactInput>;

export async function submitContact(ctx: Ctx, slug: string, rawInput: ContactInput | Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  if (ctx.actor?.via === "mcp" || ctx.request?.aiAgent) {
    throw new DomainError("forbidden", "Only people can share contact information, not AI agents.");
  }
  requirePermission("engage", ctx.actor, access);
  if (!project.contactEnabled) throw new DomainError("forbidden", "This project isn't collecting contact information right now.");
  const input = parseInput(contactInput, rawInput);
  // Pretend success for bots, so they learn nothing.
  if (input.website) return { id: null };

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if (ctx.request?.sourceHash) {
    const [{ total }] = await ctx.db
      .select({ total: count() })
      .from(projectContacts)
      .where(and(eq(projectContacts.sourceHash, ctx.request.sourceHash), gte(projectContacts.createdAt, hourAgo)));
    if (total >= SENDS_PER_SOURCE_PER_HOUR) {
      throw new DomainError("rate_limited", "That's a lot of messages at once. Please wait an hour and try again.");
    }
  }
  if (ctx.actor) {
    const [{ total }] = await ctx.db
      .select({ total: count() })
      .from(projectContacts)
      .where(and(eq(projectContacts.projectId, project.id), eq(projectContacts.userId, ctx.actor.userId), gte(projectContacts.createdAt, dayAgo)));
    if (total >= SENDS_PER_PERSON_PER_PROJECT_PER_DAY) {
      throw new DomainError("rate_limited", "The organizers already have your information. They'll be in touch.");
    }
  }

  const [contact] = await ctx.db
    .insert(projectContacts)
    .values({
      projectId: project.id,
      userId: ctx.actor?.userId ?? null,
      name: input.name,
      email: input.email?.toLowerCase() ?? null,
      phone: input.phone ?? null,
      message: input.message,
      interests: input.interests,
      preferredLanguage: input.preferredLanguage || null,
      neighborhood: input.neighborhood || null,
      sourceHash: ctx.request?.sourceHash ?? null,
    })
    .returning({ id: projectContacts.id });
  await touchProject(ctx.db, project.id);
  return contact;
}

export type ContactRow = typeof projectContacts.$inferSelect & { handledByName: string | null };

/** The organizers' inbox. */
export async function listContacts(ctx: Ctx, slug: string, filters: { status?: ContactStatus | "all" } = {}) {
  const loaded = await loadProject(ctx, slug);
  requirePermission("viewContacts", ctx.actor, loaded.access);
  const status = filters.status && filters.status !== "all" ? filters.status : undefined;
  const rows = await ctx.db
    .select({ contact: projectContacts, handledByName: user.name })
    .from(projectContacts)
    .leftJoin(user, eq(user.id, projectContacts.handledById))
    .where(and(eq(projectContacts.projectId, loaded.project.id), status ? eq(projectContacts.status, status) : undefined))
    .orderBy(desc(projectContacts.createdAt))
    .limit(1000);
  const counts = await ctx.db
    .select({ status: projectContacts.status, total: count() })
    .from(projectContacts)
    .where(eq(projectContacts.projectId, loaded.project.id))
    .groupBy(projectContacts.status);
  const byStatus = Object.fromEntries(CONTACT_STATUSES.map((s) => [s, counts.find((c) => c.status === s)?.total ?? 0])) as Record<ContactStatus, number>;
  return {
    ...loaded,
    contacts: rows.map((row): ContactRow => ({ ...row.contact, handledByName: row.handledByName })),
    counts: byStatus,
  };
}

export async function countNewContacts(ctx: Ctx, projectId: string): Promise<number> {
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(projectContacts)
    .where(and(eq(projectContacts.projectId, projectId), eq(projectContacts.status, "new")));
  return total;
}

/** New contacts waiting in each project the person maintains (for the dashboard). */
export async function listNewContactsByProject(ctx: Ctx) {
  const actor = requirePersonOnWeb(ctx.actor);
  return ctx.db
    .select({ slug: projects.slug, title: projects.title, total: count() })
    .from(projectContacts)
    .innerJoin(projects, eq(projects.id, projectContacts.projectId))
    .where(and(eq(projectContacts.status, "new"), sql`${projectContacts.projectId} in ${maintainedProjectIds(actor.userId)}`))
    .groupBy(projects.slug, projects.title)
    .orderBy(desc(count()));
}

export const contactUpdateInput = z.object({
  status: z.enum(CONTACT_STATUSES).optional(),
  note: z.string().trim().max(2_000).optional(),
});

export async function updateContact(ctx: Ctx, slug: string, contactId: string, rawInput: Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("viewContacts", ctx.actor, access);
  const input = parseInput(contactUpdateInput, rawInput);
  const [current] = await ctx.db
    .select()
    .from(projectContacts)
    .where(and(eq(projectContacts.id, contactId), eq(projectContacts.projectId, project.id)));
  if (!current) throw new DomainError("not_found", "That message was deleted.");
  const [updated] = await ctx.db
    .update(projectContacts)
    .set({
      ...(input.status !== undefined && { status: input.status, handledById: ctx.actor!.userId, handledAt: new Date() }),
      ...(input.note !== undefined && { note: input.note }),
    })
    .where(eq(projectContacts.id, current.id))
    .returning();
  if (input.status && input.status !== current.status) {
    await audit(ctx, {
      action: "contact.status_changed",
      projectId: project.id,
      projectTitle: project.title,
      organizationId: project.organizationId,
      targetType: "contact",
      targetId: current.id,
      metadata: { from: current.status, to: input.status },
    });
  }
  return updated;
}

/** The team can delete a contact entirely (for example when someone asks to be forgotten). */
export async function deleteContact(ctx: Ctx, slug: string, contactId: string) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("viewContacts", ctx.actor, access);
  const deleted = await ctx.db
    .delete(projectContacts)
    .where(and(eq(projectContacts.id, contactId), eq(projectContacts.projectId, project.id)))
    .returning({ id: projectContacts.id });
  if (deleted.length === 0) throw new DomainError("not_found", "That message was deleted.");
}

/** Everything in the inbox as CSV (for a spreadsheet or mail merge). Logged. */
export async function exportContactsCsv(ctx: Ctx, slug: string): Promise<{ filename: string; csv: string }> {
  const { project, contacts } = await listContacts(ctx, slug, { status: "all" });
  await audit(ctx, {
    action: "contacts.exported",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    metadata: { count: contacts.length },
  });
  const csv = toCsv(
    contacts.map((c) => ({
      shared_on: c.createdAt,
      name: c.name,
      email: c.email,
      phone: c.phone,
      interests: c.interests.join("; "),
      message: c.message,
      preferred_language: c.preferredLanguage,
      neighborhood: c.neighborhood,
      status: c.status,
      organizer_note: c.note,
    })),
    ["shared_on", "name", "email", "phone", "interests", "message", "preferred_language", "neighborhood", "status", "organizer_note"],
  );
  return { filename: `${project.slug}-contacts.csv`, csv };
}

/** Removes contact details a person shared, across projects (when they delete their account). */
export async function forgetContactsFrom(ctx: Ctx, userId: string) {
  await ctx.db.delete(projectContacts).where(eq(projectContacts.userId, userId));
}
