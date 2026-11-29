import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import {
  CONTENT_ORIGINS,
  MEMBER_ROLES,
  PLEDGE_KINDS,
  POLICY_STATUSES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  PROJECT_VISIBILITIES,
  PROPOSAL_STATUSES,
  TASK_STATUSES,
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
export const projectStage = pgEnum("project_stage", PROJECT_STAGES);
export const projectCategory = pgEnum("project_category", PROJECT_CATEGORIES);
export const memberRole = pgEnum("member_role", MEMBER_ROLES);
export const proposalStatus = pgEnum("proposal_status", PROPOSAL_STATUSES);
export const contentOrigin = pgEnum("content_origin", CONTENT_ORIGINS);
export const taskStatus = pgEnum("task_status", TASK_STATUSES);
export const policyStatus = pgEnum("policy_status", POLICY_STATUSES);
export const pledgeKind = pgEnum("pledge_kind", PLEDGE_KINDS);
export const fileStatus = pgEnum("file_status", FILE_STATUSES);
export const fileAccess = pgEnum("file_access", FILE_ACCESS_LEVELS);
export const fileCategory = pgEnum("file_category", FILE_CATEGORIES);

/** A project ("repository"): the public plan plus everything gathered around it. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    visibility: projectVisibility("visibility").notNull().default("public"),
    stage: projectStage("stage").notNull().default("idea"),
    category: projectCategory("category").notNull().default("other"),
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
    proposalSeq: integer("proposal_seq").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_listing_idx").on(t.visibility, t.updatedAt)],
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
