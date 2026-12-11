// Shared enums and labels. Safe to import from client components (no server deps).

export const PROJECT_VISIBILITIES = ["public", "private"] as const;
export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];

export const PROJECT_STAGES = [
  "idea",
  "planning",
  "seeking_support",
  "in_progress",
  "completed",
  "paused",
] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PROJECT_CATEGORIES = [
  "public_space",
  "infrastructure",
  "small_business",
  "housing",
  "arts_culture",
  "food",
  "transportation",
  "environment",
  "other",
] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const MEMBER_ROLES = ["owner", "maintainer", "contributor"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const PROPOSAL_STATUSES = ["open", "merged", "rejected", "withdrawn"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const CONTENT_ORIGINS = ["human", "agent"] as const;
export type ContentOrigin = (typeof CONTENT_ORIGINS)[number];

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const POLICY_STATUSES = [
  "under_review",
  "proposed",
  "in_effect",
  "needs_change",
  "not_applicable",
] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export const PLEDGE_KINDS = ["money", "volunteer_hours", "in_kind"] as const;
export type PledgeKind = (typeof PLEDGE_KINDS)[number];

export const STAGE_LABELS: Record<ProjectStage, string> = {
  idea: "Idea",
  planning: "Planning",
  seeking_support: "Seeking support",
  in_progress: "In progress",
  completed: "Completed",
  paused: "Paused",
};

export const CATEGORY_LABELS: Record<ProjectCategory, string> = {
  public_space: "Public space",
  infrastructure: "Infrastructure",
  small_business: "Small business",
  housing: "Housing",
  arts_culture: "Arts & culture",
  food: "Food",
  transportation: "Transportation",
  environment: "Environment",
  other: "Other",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const POLICY_STATUS_LABELS: Record<PolicyStatus, string> = {
  under_review: "Researching",
  proposed: "Change proposed",
  in_effect: "In effect",
  needs_change: "Needs change",
  not_applicable: "Not applicable",
};

export const PLEDGE_KIND_LABELS: Record<PledgeKind, string> = {
  money: "Money",
  volunteer_hours: "Volunteer hours",
  in_kind: "In-kind support",
};

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  open: "Open",
  merged: "Merged",
  rejected: "Declined",
  withdrawn: "Withdrawn",
};

// ---------------------------------------------------------------------------
// Codified project details (taxonomy)
// ---------------------------------------------------------------------------

// Categories, stages, neighborhoods, and extra detail fields are rows in
// `taxonomy_terms`, so people can add new ones while creating a project. The
// lists above are the built-in terms every instance starts with.

export const TERM_KINDS = ["category", "stage", "neighborhood", "detail"] as const;
export type TermKind = (typeof TERM_KINDS)[number];

export const TERM_STATUSES = ["approved", "pending", "rejected"] as const;
export type TermStatus = (typeof TERM_STATUSES)[number];

export const TERM_KIND_LABELS: Record<TermKind, string> = {
  category: "Category",
  stage: "Stage",
  neighborhood: "Neighborhood",
  detail: "Detail field",
};

export const TERM_STATUS_LABELS: Record<TermStatus, string> = {
  approved: "On the list",
  pending: "Waiting for approval",
  rejected: "Off the list",
};

/** Stage colors borrow traffic-sign meanings; custom stages pick one of these. */
export const STAGE_TONES = ["neutral", "info", "support", "work", "done", "muted"] as const;
export type StageTone = (typeof STAGE_TONES)[number];

export const STAGE_TONE_LABELS: Record<StageTone, string> = {
  neutral: "White (an idea)",
  info: "Blue (planning)",
  support: "Yellow (needs help)",
  work: "Orange (work underway)",
  done: "Green (done)",
  muted: "Gray (on hold)",
};

/** The tone of each built-in stage. */
export const BUILTIN_STAGE_TONES: Record<ProjectStage, StageTone> = {
  idea: "neutral",
  planning: "info",
  seeking_support: "support",
  in_progress: "work",
  completed: "done",
  paused: "muted",
};

/** Icons a category can use (names map to Lucide icons in `components/badges.tsx`). */
export const CATEGORY_ICON_NAMES = [
  "trees",
  "construction",
  "store",
  "home",
  "palette",
  "utensils",
  "bus",
  "leaf",
  "shapes",
  "heart",
  "school",
  "bike",
  "droplets",
  "sun",
  "users",
  "landmark",
  "wifi",
  "baby",
  "book",
  "lightbulb",
] as const;
export type CategoryIconName = (typeof CATEGORY_ICON_NAMES)[number];

export const BUILTIN_CATEGORY_ICONS: Record<ProjectCategory, CategoryIconName> = {
  public_space: "trees",
  infrastructure: "construction",
  small_business: "store",
  housing: "home",
  arts_culture: "palette",
  food: "utensils",
  transportation: "bus",
  environment: "leaf",
  other: "shapes",
};

/** Kinds of values a detail field holds. */
export const DETAIL_FIELD_TYPES = ["text", "number", "date", "url", "select"] as const;
export type DetailFieldType = (typeof DETAIL_FIELD_TYPES)[number];

export const DETAIL_FIELD_TYPE_LABELS: Record<DetailFieldType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  url: "Link",
  select: "Choice from a list",
};

// ---------------------------------------------------------------------------
// AI agents
// ---------------------------------------------------------------------------

/**
 * How much AI agents may do on a project: through the MCP connector, and AI
 * crawlers and browsing agents that identify themselves.
 */
export const AGENT_ACCESS_LEVELS = ["contribute", "read", "none"] as const;
export type AgentAccess = (typeof AGENT_ACCESS_LEVELS)[number];

export const AGENT_ACCESS_LABELS: Record<AgentAccess, string> = {
  contribute: "Read and suggest",
  read: "Read only",
  none: "No AI agents",
};

export const AGENT_ACCESS_HINTS: Record<AgentAccess, string> = {
  contribute:
    "AI agents people connect can read the project and suggest changes, comments, and files. A person reviews everything they suggest.",
  read: "AI agents can read the project but can't comment, propose changes, or add files.",
  none: "AI agents can't see this project: it's hidden from the MCP connector, and AI crawlers that identify themselves are turned away.",
};

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------

export const ORG_ROLES = ["owner", "admin", "member"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export const ORG_ROLE_HINTS: Record<OrgRole, string> = {
  owner: "Everything an admin can do, plus deleting the organization and managing other owners.",
  admin: "Manages members, settings, and every project the organization owns.",
  member: "Sees the organization's private projects and can start projects for it.",
};

export const ORG_KINDS = [
  "neighborhood_association",
  "cdc",
  "nonprofit",
  "government",
  "business",
  "school",
  "faith",
  "other",
] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export const ORG_KIND_LABELS: Record<OrgKind, string> = {
  neighborhood_association: "Neighborhood association",
  cdc: "Community development corporation",
  nonprofit: "Nonprofit",
  government: "Government office",
  business: "Business",
  school: "School",
  faith: "Faith community",
  other: "Other group",
};

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Owner",
  maintainer: "Maintainer",
  contributor: "Contributor",
};

// ---------------------------------------------------------------------------
// Contact sharing
// ---------------------------------------------------------------------------

export const CONTACT_STATUSES = ["new", "contacted", "archived"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  new: "New",
  contacted: "Contacted",
  archived: "Archived",
};

export const CONTACT_INTERESTS = ["volunteer", "donate", "partner", "expertise", "updates", "other"] as const;
export type ContactInterest = (typeof CONTACT_INTERESTS)[number];

export const CONTACT_INTEREST_LABELS: Record<ContactInterest, string> = {
  volunteer: "Volunteer",
  donate: "Give money or materials",
  partner: "Partner with my organization",
  expertise: "Offer professional skills",
  updates: "Get updates",
  other: "Something else",
};

// ---------------------------------------------------------------------------
// Translations
// ---------------------------------------------------------------------------

export const TRANSLATION_STATUSES = ["pending", "ready", "failed"] as const;
export type TranslationStatus = (typeof TRANSLATION_STATUSES)[number];
