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
