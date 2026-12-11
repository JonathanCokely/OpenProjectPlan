import { Bot } from "lucide-react";
import {
  AGENT_ACCESS_LABELS,
  CONTACT_STATUS_LABELS,
  MEMBER_ROLE_LABELS,
  ORG_ROLE_LABELS,
  TERM_KIND_LABELS,
  type AgentAccess,
  type ContactStatus,
  type MemberRole,
  type OrgRole,
  type TermKind,
} from "@/lib/constants";
import type { Translator } from "@/lib/i18n/translator";
import type { AuditEvent } from "@/server/domain";
import { getT } from "@/server/i18n";
import { EmptyState } from "./ui/card";

type Meta = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value : value === null || value === undefined ? "" : String(value));

function roleLabel(t: Translator["t"], role: unknown): string {
  const value = str(role);
  if (value in MEMBER_ROLE_LABELS) return t(MEMBER_ROLE_LABELS[value as MemberRole]).toLowerCase();
  if (value in ORG_ROLE_LABELS) return t(ORG_ROLE_LABELS[value as OrgRole]).toLowerCase();
  return value;
}

/** One activity-log entry as a sentence in the reader's language. */
export function describeAuditEvent(t: Translator["t"], event: AuditEvent): string {
  const m = (event.metadata ?? {}) as Meta;
  const actor = event.actorName || t("Someone");
  const target = event.targetName || t("someone");
  const vars = { actor, target };
  switch (event.action) {
    case "project.created":
      return t("{actor} started the project", vars);
    case "project.updated": {
      const fields = Array.isArray(m.fields) ? (m.fields as string[]) : [];
      return fields.length ? t("{actor} updated the project's details", vars) : t("{actor} updated the project's settings", vars);
    }
    case "project.visibility_changed":
      return str(m.to) === "private" ? t("{actor} made the project private", vars) : t("{actor} made the project public", vars);
    case "project.agent_access_changed":
      return t("{actor} changed AI-agent access to “{level}”", { ...vars, level: t(AGENT_ACCESS_LABELS[str(m.to) as AgentAccess] ?? str(m.to)) });
    case "project.embed_changed": {
      const domains = Array.isArray(m.domains) ? (m.domains as string[]) : [];
      if (!m.enabled) return t("{actor} turned off embedding on other websites", vars);
      return domains.length
        ? t("{actor} allowed embedding on {sites}", { ...vars, sites: domains.join(", ") })
        : t("{actor} allowed embedding on any website", vars);
    }
    case "project.transferred":
      return str(m.to) === "organization"
        ? t("{actor} moved the project into an organization", vars)
        : str(m.to) === "owner"
          ? t("{actor} took the project out of its organization", vars)
          : t("{actor} handed the project to {target}", vars);
    case "project.deleted":
      return t("{actor} deleted the project “{title}”", { ...vars, title: event.projectTitle ?? "" });
    case "project.exported":
      return m.includeContacts ? t("{actor} exported the project, with contacts", vars) : t("{actor} exported the project", vars);
    case "project.translation_requested":
      return t("{actor} asked the AI agent to translate the project again", vars);
    case "plan.saved":
      return t("{actor} saved version {version} of the plan", { ...vars, version: str(m.version) });
    case "proposal.merged":
      return t("{actor} merged proposal #{number}: {title}", { ...vars, number: str(m.number), title: str(m.title) });
    case "proposal.declined":
      return t("{actor} declined proposal #{number}: {title}", { ...vars, number: str(m.number), title: str(m.title) });
    case "file.published":
      return t("{actor} shared the file “{title}”", { ...vars, title: str(m.title) });
    case "file.declined":
      return t("{actor} declined the file “{title}”", { ...vars, title: str(m.title) });
    case "file.deleted":
      return t("{actor} deleted the file “{title}”", { ...vars, title: str(m.title) });
    case "member.added":
    case "org_member.added":
      return t("{target} joined as {role}", { ...vars, role: roleLabel(t, m.role) });
    case "member.role_changed":
    case "org_member.role_changed":
      return t("{actor} made {target} {role}", { ...vars, role: roleLabel(t, m.to) });
    case "member.removed":
    case "org_member.removed":
      return m.left ? t("{target} left", vars) : t("{actor} removed {target}", vars);
    case "invitation.created":
      return t("{actor} made an invitation link for a new {role}", { ...vars, role: roleLabel(t, m.role) });
    case "invitation.revoked":
      return t("{actor} turned off an invitation link", vars);
    case "contact.status_changed":
      return t("{actor} marked a contact as {status}", {
        ...vars,
        status: t(CONTACT_STATUS_LABELS[str(m.to) as ContactStatus] ?? str(m.to)).toLowerCase(),
      });
    case "contacts.exported":
      return t("{actor} downloaded {count} contacts", { ...vars, count: str(m.count) });
    case "organization.created":
      return t("{actor} created the organization", vars);
    case "organization.updated":
      return t("{actor} updated the organization's settings", vars);
    case "organization.deleted":
      return t("{actor} deleted the organization “{name}”", { ...vars, name: str(m.name) });
    case "organization.exported":
      return t("{actor} exported the organization's projects", vars);
    case "term.created":
    case "term.approved":
    case "term.declined":
    case "term.updated":
    case "term.merged": {
      const kind = t(TERM_KIND_LABELS[str(m.kind) as TermKind] ?? str(m.kind)).toLowerCase();
      const label = str(m.label);
      if (event.action === "term.created")
        return str(m.status) === "approved"
          ? t("{actor} added the {kind} “{label}”", { ...vars, kind, label })
          : t("{actor} suggested the {kind} “{label}”", { ...vars, kind, label });
      if (event.action === "term.approved") return t("{actor} approved the {kind} “{label}”", { ...vars, kind, label });
      if (event.action === "term.declined") return t("{actor} declined the {kind} “{label}”", { ...vars, kind, label });
      if (event.action === "term.merged")
        return t("{actor} merged the {kind} “{from}” into “{into}”", { ...vars, kind, from: str(m.from), into: str(m.into) });
      return t("{actor} edited the {kind} “{label}”", { ...vars, kind, label });
    }
    case "account.deleted":
      return t("A member closed their account");
    default:
      return event.action;
  }
}

/** A dated list of activity. `showProject` adds the project's name (organization and site logs). */
export async function AuditLog({ events, showProject = false, emptyTitle }: { events: AuditEvent[]; showProject?: boolean; emptyTitle?: string }) {
  const { t, dateTime } = await getT();
  if (events.length === 0) return <EmptyState title={emptyTitle ?? t("Nothing has happened here yet.")} />;
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
      {events.map((event) => (
        <li key={event.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4 sm:px-5">
          <time dateTime={event.createdAt.toISOString()} className="shrink-0 text-sm text-muted-foreground tabular-nums sm:w-44">
            {dateTime(event.createdAt)}
          </time>
          <div className="min-w-0 flex-1 text-[0.95rem]">
            <p>
              {describeAuditEvent(t, event)}
              {event.via === "mcp" ? (
                <span className="ml-2 inline-flex items-center gap-1 text-sm font-semibold text-agent">
                  <Bot className="size-3.5" aria-hidden /> {t("through an AI agent")}
                  {event.agentClient ? ` (${event.agentClient})` : ""}
                </span>
              ) : null}
            </p>
            {showProject && event.projectTitle ? <p className="text-sm text-muted-foreground">{event.projectTitle}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
