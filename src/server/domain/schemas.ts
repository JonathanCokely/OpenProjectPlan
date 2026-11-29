import { z } from "zod";
import {
  PLEDGE_KINDS,
  POLICY_STATUSES,
  PROJECT_CATEGORIES,
  PROJECT_STAGES,
  PROJECT_VISIBILITIES,
  TASK_STATUSES,
} from "@/lib/constants";
import { FILE_ACCESS_LEVELS, FILE_CATEGORIES } from "@/lib/files";

// Input schemas shared by Server Actions, MCP tools, and tests.

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .optional()
  .or(z.literal("").transform(() => undefined));

export const sectionInput = z.object({
  id: z.string().max(64).optional(),
  title: z.string().trim().min(1, "Every section needs a title").max(160),
  body: z.string().max(50_000),
});
export const sectionsInput = z.array(sectionInput).min(1, "A plan needs at least one section").max(60);

export const projectFields = {
  title: z.string().trim().min(3, "Use at least 3 characters").max(120),
  summary: z.string().trim().max(500).default(""),
  visibility: z.enum(PROJECT_VISIBILITIES).default("public"),
  stage: z.enum(PROJECT_STAGES).default("idea"),
  category: z.enum(PROJECT_CATEGORIES).default("other"),
  neighborhood: optionalText(120),
  city: optionalText(120),
  address: optionalText(200),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  /** Whole dollars, as people type them. */
  fundingGoal: z.coerce.number().min(0).max(10_000_000_000).optional(),
};

export const createProjectInput = z.object(projectFields);
export type CreateProjectInput = z.input<typeof createProjectInput>;

export const updateProjectInput = z.object(projectFields).partial();
export type UpdateProjectInput = z.input<typeof updateProjectInput>;

export const saveRevisionInput = z.object({
  sections: sectionsInput,
  message: z.string().trim().max(300).default(""),
  baseRevisionId: z.string().min(1),
});

export const sectionPatchInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    sectionId: z.string().min(1),
    title: z.string().trim().min(1).max(160).optional(),
    body: z.string().max(50_000).optional(),
  }),
  z.object({
    action: z.literal("add"),
    title: z.string().trim().min(1).max(160),
    body: z.string().max(50_000),
    afterSectionId: z.string().optional(),
  }),
  z.object({ action: z.literal("remove"), sectionId: z.string().min(1) }),
]);

export const createProposalInput = z
  .object({
    title: z.string().trim().min(3, "Give the proposal a short title").max(160),
    description: z.string().trim().max(10_000).default(""),
    /** The full proposed plan (what the web editor sends)... */
    sections: sectionsInput.optional(),
    /** ...or a list of edits against the base revision (what agents send). */
    patches: z.array(sectionPatchInput).min(1).max(60).optional(),
    /** Revision the proposal starts from. Defaults to the current plan. */
    baseRevisionId: z.string().optional(),
  })
  .refine((value) => Boolean(value.sections) !== Boolean(value.patches), {
    message: "Send either sections or patches",
  });
export type CreateProposalInput = z.input<typeof createProposalInput>;

export const reviewNoteInput = z.string().trim().max(5_000).optional();

export const commentInput = z.object({
  body: z.string().trim().min(1, "Write something first").max(5_000),
  proposalNumber: z.coerce.number().int().positive().optional(),
});

export const pledgeInput = z
  .object({
    kind: z.enum(PLEDGE_KINDS).default("money"),
    /** Whole dollars for money pledges. */
    amount: z.coerce.number().positive().max(100_000_000).optional(),
    hours: z.coerce.number().int().positive().max(10_000).optional(),
    note: z.string().trim().max(1_000).default(""),
    displayName: optionalText(80),
    isPublic: z.coerce.boolean().default(true),
  })
  .refine((p) => p.kind !== "money" || p.amount !== undefined, { message: "Enter an amount", path: ["amount"] })
  .refine((p) => p.kind !== "volunteer_hours" || p.hours !== undefined, { message: "Enter hours", path: ["hours"] })
  .refine((p) => p.kind !== "in_kind" || p.note.length > 0, { message: "Describe what you can offer", path: ["note"] });

export const milestoneInput = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2_000).default(""),
  targetDate: dateString,
});

export const taskInput = z.object({
  title: z.string().trim().min(2).max(200),
  milestoneId: optionalText(64),
  dueDate: dateString,
});

export const taskStatusInput = z.enum(TASK_STATUSES);

export const policyItemInput = z.object({
  title: z.string().trim().min(2).max(200),
  jurisdiction: z.string().trim().max(160).default(""),
  status: z.enum(POLICY_STATUSES).default("under_review"),
  url: z
    .string()
    .trim()
    .url("Use a full link, starting with https://")
    .max(500)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  impact: z.string().trim().max(2_000).default(""),
});

export const policyStatusInput = z.enum(POLICY_STATUSES);

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

const fileTitle = z.string().trim().min(1, "Give the file a title").max(160);
const fileDescription = z.string().trim().max(2_000);

const newFileFields = {
  filename: z.string().trim().min(1, "The file needs a name").max(200),
  title: fileTitle.optional().or(z.literal("").transform(() => undefined)),
  description: fileDescription.default(""),
  category: z.enum(FILE_CATEGORIES).optional(),
  access: z.enum(FILE_ACCESS_LEVELS).default("public"),
};

/** Asking for an upload link: what's coming and how big it is. */
export const startUploadInput = z.object({
  ...newFileFields,
  sizeBytes: z.coerce.number().int().positive("The file is empty."),
});
export type StartUploadInput = z.input<typeof startUploadInput>;

/** A file sent in one request (AI agents' documents and small files). */
export const fileContentInput = z.object({
  ...newFileFields,
  data: z.custom<Uint8Array>((value) => value instanceof Uint8Array, "The file's contents are missing."),
});
export type FileContentInput = z.input<typeof fileContentInput>;

export const updateFileInput = z
  .object({
    title: fileTitle,
    description: fileDescription,
    category: z.enum(FILE_CATEGORIES),
    access: z.enum(FILE_ACCESS_LEVELS),
  })
  .partial();
export type UpdateFileInput = z.input<typeof updateFileInput>;
