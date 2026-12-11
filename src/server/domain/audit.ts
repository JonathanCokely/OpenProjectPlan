import { and, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db";
import { auditEvents, user } from "../db/schema";
import type { Actor, Ctx } from "./context";

export type AuditEvent = typeof auditEvents.$inferSelect & { targetName?: string | null };

const targetUser = alias(user, "audit_target_user");

/**
 * Everything the activity log records. Names are `<subject>.<what happened>`;
 * `components/audit-log.tsx` turns each into a sentence.
 */
export const AUDIT_ACTIONS = [
  "project.created",
  "project.updated",
  "project.visibility_changed",
  "project.agent_access_changed",
  "project.embed_changed",
  "project.transferred",
  "project.deleted",
  "project.exported",
  "project.translation_requested",
  "plan.saved",
  "proposal.merged",
  "proposal.declined",
  "file.published",
  "file.declined",
  "file.deleted",
  "member.added",
  "member.role_changed",
  "member.removed",
  "invitation.created",
  "invitation.revoked",
  "contact.status_changed",
  "contacts.exported",
  "organization.created",
  "organization.updated",
  "organization.deleted",
  "organization.exported",
  "org_member.added",
  "org_member.role_changed",
  "org_member.removed",
  "term.created",
  "term.approved",
  "term.declined",
  "term.updated",
  "term.merged",
  "account.deleted",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditInput = {
  action: AuditAction;
  projectId?: string | null;
  projectTitle?: string | null;
  organizationId?: string | null;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
};

/** Records one event. Never throws: a failed log write must not undo the change it describes. */
export async function recordAudit(db: Database, actor: Actor | null, input: AuditInput): Promise<void> {
  try {
    await db.insert(auditEvents).values({
      action: input.action,
      actorId: actor?.userId ?? null,
      actorName: actor ? (actor.isGuest ? "Guest" : actor.name) : "",
      via: actor ? actor.via : "system",
      agentClient: actor?.via === "mcp" ? (actor.clientName ?? actor.clientId ?? null) : null,
      projectId: input.projectId ?? null,
      projectTitle: input.projectTitle ?? null,
      organizationId: input.organizationId ?? null,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      metadata: input.metadata ?? {},
    });
  } catch (error) {
    console.error("[audit] could not record", input.action, error);
  }
}

export const audit = (ctx: Ctx, input: AuditInput) => recordAudit(ctx.db, ctx.actor, input);

export type AuditScope = { projectId: string } | { organizationId: string; includeProjects?: boolean } | { all: true };

/**
 * Events for a project, an organization (optionally with its projects' events), or
 * the whole site. Pages call this after their own permission check. `before` pages
 * back through history (pass the last event's createdAt).
 */
export async function listAuditEvents(db: Database, scope: AuditScope, options: { limit?: number; before?: Date } = {}) {
  const conditions: SQL[] = [];
  if ("projectId" in scope) conditions.push(eq(auditEvents.projectId, scope.projectId));
  else if ("organizationId" in scope) {
    conditions.push(
      scope.includeProjects
        ? or(
            eq(auditEvents.organizationId, scope.organizationId),
            sql`${auditEvents.projectId} in (select id from projects where organization_id = ${scope.organizationId})`,
          )!
        : eq(auditEvents.organizationId, scope.organizationId),
    );
  }
  if (options.before) conditions.push(lt(auditEvents.createdAt, options.before));
  const rows = await db
    .select({ event: auditEvents, targetName: targetUser.name })
    .from(auditEvents)
    .leftJoin(targetUser, and(eq(auditEvents.targetType, "user"), eq(targetUser.id, auditEvents.targetId)))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(auditEvents.createdAt))
    .limit(Math.min(options.limit ?? 100, 5000));
  return rows.map((row): AuditEvent => ({ ...row.event, targetName: row.targetName }));
}

/** CSV with a header row, quoted per RFC 4180. Cells that start like formulas are defused for spreadsheets. */
export function toCsv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  const cell = (value: unknown) => {
    let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns.join(","), ...rows.map((row) => columns.map((column) => cell(row[column])).join(","))].join("\r\n") + "\r\n";
}

export function auditCsv(events: AuditEvent[]): string {
  return toCsv(
    events.map((event) => ({
      time: event.createdAt,
      action: event.action,
      actor: event.actorName,
      via: event.via,
      agent: event.agentClient,
      project: event.projectTitle,
      target_type: event.targetType,
      target_id: event.targetId,
      target_name: event.targetName,
      details: event.metadata,
    })),
    ["time", "action", "actor", "via", "agent", "project", "target_type", "target_id", "target_name", "details"],
  );
}
