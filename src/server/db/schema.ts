import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import {
  AGENT_ACCESS_LEVELS,
  CONTACT_STATUSES,
  CONTENT_ORIGINS,
  MEMBER_ROLES,
  ORG_ROLES,
  PLEDGE_KINDS,
  POLICY_STATUSES,
  PROJECT_VISIBILITIES,
  PROPOSAL_STATUSES,
  TASK_STATUSES,
  TERM_KINDS,
  TERM_STATUSES,
  TRANSLATION_STATUSES,
} from "../../lib/constants";
import { FILE_ACCESS_LEVELS, FILE_CATEGORIES, FILE_STATUSES } from "../../lib/files";
import type { PlanSection } from "../../lib/sections";
import { user } from "./auth-schema";

// Better Auth's tables (user, session, account, oauth clients, jwks, ...).
export * from "./auth-schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const projectVisibility = pgEnum("project_visibility", PROJECT_VISIBILITIES);
export const memberRole = pgEnum("member_role", MEMBER_ROLES);
export const proposalStatus = pgEnum("proposal_status", PROPOSAL_STATUSES);
export const contentOrigin = pgEnum("content_origin", CONTENT_ORIGINS);
export const taskStatus = pgEnum("task_status", TASK_STATUSES);
export const policyStatus = pgEnum("policy_status", POLICY_STATUSES);
export const pledgeKind = pgEnum("pledge_kind", PLEDGE_KINDS);
export const fileStatus = pgEnum("file_status", FILE_STATUSES);
export const fileAccess = pgEnum("file_access", FILE_ACCESS_LEVELS);
export const fileCategory = pgEnum("file_category", FILE_CATEGORIES);
export const agentAccess = pgEnum("agent_access", AGENT_ACCESS_LEVELS);
export const orgRole = pgEnum("org_role", ORG_ROLES);
export const termKind = pgEnum("term_kind", TERM_KINDS);
export const termStatus = pgEnum("term_status", TERM_STATUSES);
export const contactStatus = pgEnum("contact_status", CONTACT_STATUSES);
export const translationStatus = pgEnum("translation_status", TRANSLATION_STATUSES);

/** A neighborhood association, CDC, nonprofit, city office, or business that runs projects together. */
export const organizations = pgTable("organizations", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** One of ORG_KINDS. */
  kind: text("kind").notNull().default("other"),
  description: text("description").notNull().default(""),
  website: text("website"),
  contactEmail: text("contact_email"),
  neighborhood: text("neighborhood"),
  /** Policies applied to projects started under the organization. */
  defaultVisibility: projectVisibility("default_visibility").notNull().default("public"),
  defaultAgentAccess: agentAccess("default_agent_access").notNull().default("contribute"),
  membersCanCreateProjects: boolean("members_can_create_projects").notNull().default(true),
  createdById: text("created_by_id")
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const organizationMembers = pgTable(
  "organization_members",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: orgRole("role").notNull().default("member"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] }), index("organization_members_user_idx").on(t.userId)],
);

/** A project ("repository"): the public plan plus everything gathered around it. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    visibility: projectVisibility("visibility").notNull().default("public"),
    /** A stage term's key (built-in: PROJECT_STAGES). */
    stage: text("stage").notNull().default("idea"),
    /** A category term's key (built-in: PROJECT_CATEGORIES). */
    category: text("category").notNull().default("other"),
    /** A neighborhood's name, as its term is labeled. */
    neighborhood: text("neighborhood"),
    city: text("city"),
    address: text("address"),
    // Plain coordinates for now; a PostGIS geography column arrives with map search.
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    fundingGoalCents: bigint("funding_goal_cents", { mode: "number" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id),
    /** Set when an organization owns the project; its admins manage it too. */
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
    /** The language the plan is written in. The AI translation cache fills in the others. */
    language: text("language").notNull().default("en"),
    autoTranslate: boolean("auto_translate").notNull().default(true),
    agentAccess: agentAccess("agent_access").notNull().default("contribute"),
    /** Whether visitors can share their contact information with the organizers. */
    contactEnabled: boolean("contact_enabled").notNull().default(true),
    /** Shown above the contact form, e.g. "We need volunteers with trucks on Saturdays." */
    contactPrompt: text("contact_prompt").notNull().default(""),
    /** Values for detail fields (taxonomy terms of kind `detail`), keyed by the field's key. */
    details: jsonb("details").$type<Record<string, string>>().notNull().default({}),
    /** Whether other websites may show this (public) project in an embedded card. */
    embedEnabled: boolean("embed_enabled").notNull().default(true),
    /** Sites allowed to embed it ("example.org", "*.example.org"). Empty: any site. */
    embedDomains: jsonb("embed_domains").$type<string[]>().notNull().default([]),
    proposalSeq: integer("proposal_seq").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_listing_idx").on(t.visibility, t.updatedAt), index("projects_organization_idx").on(t.organizationId)],
);

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("project_members_user_idx").on(t.userId)],
);

/** A versioned document. Every project has one `plan` document today. */
export const documents = pgTable(
  "documents",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("plan"),
    title: text("title").notNull(),
    headRevisionId: text("head_revision_id"),
    revisionSeq: integer("revision_seq").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("documents_project_kind_idx").on(t.projectId, t.kind)],
);

/** An immutable snapshot of a document: ordered Markdown sections with stable ids. */
export const revisions = pgTable(
  "revisions",
  {
    id: id(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    parentId: text("parent_id"),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    message: text("message").notNull().default(""),
    sections: jsonb("sections").$type<PlanSection[]>().notNull(),
    proposalId: text("proposal_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("revisions_document_number_idx").on(t.documentId, t.number)],
);

/** A proposed amendment (the "pull request"): a full proposed snapshot plus the revision it started from. */
export const proposals = pgTable(
  "proposals",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    origin: contentOrigin("origin").notNull().default("human"),
    agentClient: text("agent_client"),
    baseRevisionId: text("base_revision_id")
      .notNull()
      .references(() => revisions.id),
    sections: jsonb("sections").$type<PlanSection[]>().notNull(),
    status: proposalStatus("status").notNull().default("open"),
    reviewerId: text("reviewer_id").references(() => user.id),
    reviewNote: text("review_note"),
    mergedRevisionId: text("merged_revision_id"),
    modifiedOnMerge: boolean("modified_on_merge").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("proposals_project_number_idx").on(t.projectId, t.number),
    index("proposals_project_status_idx").on(t.projectId, t.status),
    index("proposals_author_idx").on(t.authorId),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    proposalId: text("proposal_id").references(() => proposals.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    origin: contentOrigin("origin").notNull().default("human"),
    agentClient: text("agent_client"),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("comments_project_idx").on(t.projectId, t.createdAt), index("comments_proposal_idx").on(t.proposalId)],
);

export const votes = pgTable(
  "votes",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
);

/** Non-binding pledges of money, time, or in-kind help. No money moves through the app yet. */
export const pledges = pgTable(
  "pledges",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: pledgeKind("kind").notNull().default("money"),
    amountCents: bigint("amount_cents", { mode: "number" }),
    hours: integer("hours"),
    note: text("note").notNull().default(""),
    displayName: text("display_name"),
    isPublic: boolean("is_public").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("pledges_project_idx").on(t.projectId)],
);

export const milestones = pgTable(
  "milestones",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    targetDate: text("target_date"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("milestones_project_idx").on(t.projectId, t.position)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    status: taskStatus("status").notNull().default("todo"),
    dueDate: text("due_date"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("tasks_project_idx").on(t.projectId, t.position)],
);

/** Laws, ordinances, permits, and policy decisions that affect a project. */
export const policyItems = pgTable(
  "policy_items",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    jurisdiction: text("jurisdiction").notNull().default(""),
    status: policyStatus("status").notNull().default("under_review"),
    url: text("url"),
    impact: text("impact").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("policy_items_project_idx").on(t.projectId)],
);

/**
 * Supporting documents and images. The bytes live in object storage (Cloudflare
 * R2 in production); this row holds what's needed to check access, show, and
 * search them. Files from neighbors and AI agents wait for a maintainer
 * (`pending`) before they're shared (`active`).
 */
export const projectFiles = pgTable(
  "project_files",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => user.id),
    origin: contentOrigin("origin").notNull().default("human"),
    agentClient: text("agent_client"),
    status: fileStatus("status").notNull().default("uploading"),
    access: fileAccess("access").notNull().default("public"),
    category: fileCategory("category").notNull().default("other"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    /** The name people download it as. */
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256"),
    storageKey: text("storage_key").notNull(),
    /** Images only: a small grid thumbnail and a screen-sized preview, both WebP. */
    thumbnailKey: text("thumbnail_key"),
    previewKey: text("preview_key"),
    width: integer("width"),
    height: integer("height"),
    pageCount: integer("page_count"),
    /** Text pulled from PDFs, Word, and text files, for search, previews, and AI agents. */
    extractedText: text("extracted_text"),
    reviewedById: text("reviewed_by_id").references(() => user.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("project_files_project_idx").on(t.projectId, t.status, t.createdAt),
    index("project_files_uploader_idx").on(t.uploaderId, t.createdAt),
  ],
);

/**
 * Invitation links. One table for both kinds: joining an organization (role is an
 * ORG_ROLE) or joining a project's team (role is a MEMBER_ROLE). Only a hash of the
 * token is stored; the link is shown once, when it's made.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** When set, only someone signed in with this email can accept. */
    email: text("email"),
    note: text("note").notNull().default(""),
    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedById: text("accepted_by_id").references(() => user.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("invitations_organization_idx").on(t.organizationId),
    index("invitations_project_idx").on(t.projectId),
    check("invitations_one_target", sql`(${t.organizationId} is null) <> (${t.projectId} is null)`),
  ],
);

/**
 * Who changed what, when. Written by the domain layer for anything an owner,
 * organization admin, or auditor would want to trace. Never edited.
 */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: id(),
    /** Dotted name, e.g. `project.visibility_changed`. */
    action: text("action").notNull(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    /** The actor's name when it happened, so the log reads the same after renames. */
    actorName: text("actor_name").notNull().default(""),
    /** `web`, `mcp` (an AI agent acting for the actor), or `system`. */
    via: text("via").notNull().default("web"),
    agentClient: text("agent_client"),
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    projectTitle: text("project_title"),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_events_project_idx").on(t.projectId, t.createdAt),
    index("audit_events_organization_idx").on(t.organizationId, t.createdAt),
    index("audit_events_actor_idx").on(t.actorId, t.createdAt),
    index("audit_events_created_idx").on(t.createdAt),
  ],
);

/**
 * Contact information a visitor or member chose to share with a project's organizers.
 * Only owners and maintainers see it, and never through AI agents.
 */
export const projectContacts = pgTable(
  "project_contacts",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** The account (or guest session) that sent it, if any. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    message: text("message").notNull().default(""),
    interests: text("interests").array().notNull().default(sql`'{}'::text[]`),
    preferredLanguage: text("preferred_language"),
    neighborhood: text("neighborhood"),
    status: contactStatus("status").notNull().default("new"),
    /** Organizers' private notes. */
    note: text("note").notNull().default(""),
    /** Keyed hash of the sender's network address, for rate limits. Never the address itself. */
    sourceHash: text("source_hash"),
    handledById: text("handled_by_id").references(() => user.id, { onDelete: "set null" }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("project_contacts_project_idx").on(t.projectId, t.status, t.createdAt),
    index("project_contacts_source_idx").on(t.sourceHash, t.createdAt),
    index("project_contacts_user_idx").on(t.userId),
  ],
);

/**
 * Codified project details: categories, stages, neighborhoods, and detail fields
 * (Council district, Parcel ID, ...). Built-in terms ship with the app; people add
 * new ones while creating a project, and they join everyone's lists once a site
 * admin (or, for an organization's own terms, an organization admin) approves them.
 */
export const taxonomyTerms = pgTable(
  "taxonomy_terms",
  {
    id: id(),
    kind: termKind("kind").notNull(),
    /** Stable identifier stored on projects (categories, stages, detail fields). */
    key: text("key").notNull(),
    label: text("label").notNull(),
    /** The label in other languages, e.g. { "es": "Parque" }. */
    labels: jsonb("labels").$type<Record<string, string>>().notNull().default({}),
    description: text("description").notNull().default(""),
    /** Set for an organization's own terms; null for terms everyone uses. */
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    status: termStatus("status").notNull().default("pending"),
    /** Stages: one of STAGE_TONES. */
    tone: text("tone"),
    /** Categories: one of CATEGORY_ICON_NAMES. */
    icon: text("icon"),
    /** Detail fields: one of DETAIL_FIELD_TYPES, and the choices for `select`. */
    fieldType: text("field_type"),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    position: integer("position").notNull().default(100),
    builtIn: boolean("built_in").notNull().default(false),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    reviewedById: text("reviewed_by_id").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("taxonomy_terms_scope_key").on(t.kind, t.organizationId, t.key).nullsNotDistinct(),
    index("taxonomy_terms_kind_idx").on(t.kind, t.status, t.position),
  ],
);

/**
 * Machine translations of a project's text, made by an AI agent whenever the plan or
 * project changes. Each item (title, summary, a section's title or body, a roadmap
 * entry) is stored with a hash of the text it was translated from, so only changed
 * items are translated again and stale ones are never shown as current.
 */
export const contentTranslations = pgTable(
  "content_translations",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    sourceLocale: text("source_locale").notNull(),
    items: jsonb("items").$type<Record<string, { hash: string; text: string }>>().notNull().default({}),
    status: translationStatus("status").notNull().default("pending"),
    model: text("model"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set while a job is translating, so two jobs don't do the same work. */
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("content_translations_project_locale_idx").on(t.projectId, t.locale),
    index("content_translations_status_idx").on(t.status, t.requestedAt),
  ],
);

/**
 * How often a project's embedded card was shown, and clicked through, on each site, per
 * day. Only the site's host name is kept (from the Referer), never anything about viewers.
 */
export const embedStats = pgTable(
  "embed_stats",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    /** The embedding site's host, or "" when the browser didn't say. */
    host: text("host").notNull().default(""),
    views: integer("views").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.day, t.host] })],
);
