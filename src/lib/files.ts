// File types, categories, and labels for project files. Safe to import from
// client components (no server dependencies).

export const FILE_CATEGORIES = [
  "rendering",
  "photo",
  "site_plan",
  "budget",
  "permit",
  "support_letter",
  "study",
  "meeting_notes",
  "funding_application",
  "other",
] as const;
export type FileCategory = (typeof FILE_CATEGORIES)[number];

export const FILE_CATEGORY_LABELS: Record<FileCategory, string> = {
  rendering: "Rendering or drawing",
  photo: "Photo",
  site_plan: "Site plan or map",
  budget: "Budget or financials",
  permit: "Permit, law, or policy",
  support_letter: "Letter of support",
  study: "Study or report",
  meeting_notes: "Meeting notes",
  funding_application: "Funding application",
  other: "Other",
};

/**
 * `uploading`: an upload link was issued but the upload isn't finished.
 * `pending`: uploaded by a neighbor or an AI agent, waiting for a maintainer.
 * `active`: shared on the project.
 */
export const FILE_STATUSES = ["uploading", "pending", "active"] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

/** `public` follows the project (anyone who can see it); `members` is project members only. */
export const FILE_ACCESS_LEVELS = ["public", "members"] as const;
export type FileAccess = (typeof FILE_ACCESS_LEVELS)[number];

export type FileKind = "image" | "pdf" | "document" | "spreadsheet" | "presentation" | "text" | "data";

export interface FileTypeInfo {
  ext: string;
  /** The type the upload is signed with and recorded as. */
  mime: string;
  /** The type the stored copy is served with (adds a charset to text). */
  servedType: string;
  kind: FileKind;
  label: string;
  /** Opens in the browser; everything else downloads. */
  inline: boolean;
}

const OOXML = "application/vnd.openxmlformats-officedocument";
const ODF = "application/vnd.oasis.opendocument";

/**
 * Everything the app accepts. Deliberately left out: HTML and SVG (they can run
 * scripts), legacy and macro-enabled Office files (.doc, .xls, .docm), archives,
 * and executables.
 */
export const FILE_TYPES: readonly FileTypeInfo[] = [
  { ext: "jpg", mime: "image/jpeg", servedType: "image/jpeg", kind: "image", label: "JPEG image", inline: true },
  { ext: "jpeg", mime: "image/jpeg", servedType: "image/jpeg", kind: "image", label: "JPEG image", inline: true },
  { ext: "png", mime: "image/png", servedType: "image/png", kind: "image", label: "PNG image", inline: true },
  { ext: "webp", mime: "image/webp", servedType: "image/webp", kind: "image", label: "WebP image", inline: true },
  { ext: "gif", mime: "image/gif", servedType: "image/gif", kind: "image", label: "GIF image", inline: true },
  { ext: "avif", mime: "image/avif", servedType: "image/avif", kind: "image", label: "AVIF image", inline: true },
  { ext: "pdf", mime: "application/pdf", servedType: "application/pdf", kind: "pdf", label: "PDF", inline: true },
  { ext: "docx", mime: `${OOXML}.wordprocessingml.document`, servedType: `${OOXML}.wordprocessingml.document`, kind: "document", label: "Word document", inline: false },
  { ext: "xlsx", mime: `${OOXML}.spreadsheetml.sheet`, servedType: `${OOXML}.spreadsheetml.sheet`, kind: "spreadsheet", label: "Excel spreadsheet", inline: false },
  { ext: "pptx", mime: `${OOXML}.presentationml.presentation`, servedType: `${OOXML}.presentationml.presentation`, kind: "presentation", label: "PowerPoint presentation", inline: false },
  { ext: "odt", mime: `${ODF}.text`, servedType: `${ODF}.text`, kind: "document", label: "OpenDocument text", inline: false },
  { ext: "ods", mime: `${ODF}.spreadsheet`, servedType: `${ODF}.spreadsheet`, kind: "spreadsheet", label: "OpenDocument spreadsheet", inline: false },
  { ext: "odp", mime: `${ODF}.presentation`, servedType: `${ODF}.presentation`, kind: "presentation", label: "OpenDocument presentation", inline: false },
  { ext: "txt", mime: "text/plain", servedType: "text/plain; charset=utf-8", kind: "text", label: "Text file", inline: true },
  { ext: "md", mime: "text/markdown", servedType: "text/plain; charset=utf-8", kind: "text", label: "Markdown document", inline: true },
  { ext: "csv", mime: "text/csv", servedType: "text/csv; charset=utf-8", kind: "data", label: "CSV data", inline: false },
  { ext: "json", mime: "application/json", servedType: "application/json; charset=utf-8", kind: "data", label: "JSON data", inline: true },
];

const TYPES_BY_EXT = new Map(FILE_TYPES.map((type) => [type.ext, type]));

export function fileExtension(filename: string): string {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(filename.trim());
  return match ? match[1].toLowerCase() : "";
}

export function fileTypeForName(filename: string): FileTypeInfo | null {
  return TYPES_BY_EXT.get(fileExtension(filename)) ?? null;
}

export function fileTypeForExt(ext: string): FileTypeInfo | null {
  return TYPES_BY_EXT.get(ext.toLowerCase()) ?? null;
}

/** Value for `<input type="file" accept>`: extensions plus types, so phones offer the camera and photo library. */
export const FILE_ACCEPT = [
  ...FILE_TYPES.map((type) => `.${type.ext}`),
  ...new Set(FILE_TYPES.map((type) => type.mime)),
].join(",");

export const SUPPORTED_TYPES_SENTENCE =
  "Photos and images (JPEG, PNG, WebP, GIF), PDFs, Word, Excel, PowerPoint, OpenDocument, and text, Markdown, CSV, or JSON files";

export function formatBytes(bytes: number | null | undefined): string {
  const value = bytes ?? 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** "site_plan_v2-final.pdf" → "Site plan v2 final" */
export function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.[A-Za-z0-9]{1,8}$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!base) return "Untitled file";
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 160);
}

/** A first guess at the category, which the person can change before uploading. */
export function suggestCategory(filename: string): FileCategory {
  const name = filename.toLowerCase();
  const type = fileTypeForName(filename);
  if (/render|drawing|sketch|elevation|concept/.test(name)) return "rendering";
  if (/site.?plan|map|survey|parcel|plat/.test(name)) return "site_plan";
  if (/budget|financ|pro.?forma|cost|estimate|invoice/.test(name)) return "budget";
  if (/permit|ordinance|zoning|code|resolution|policy/.test(name)) return "permit";
  if (/letter|support|endorse/.test(name)) return "support_letter";
  if (/minutes|meeting|notes|agenda/.test(name)) return "meeting_notes";
  if (/grant|application|proposal|funding|loi/.test(name)) return "funding_application";
  if (/study|report|survey|analysis|assessment/.test(name)) return "study";
  if (type?.kind === "image") return "photo";
  if (type?.kind === "spreadsheet" || type?.kind === "data") return "budget";
  return "other";
}

/** Order images appear in galleries: renderings first, then plans, then photos. */
export const GALLERY_CATEGORY_ORDER: FileCategory[] = ["rendering", "site_plan", "photo"];
