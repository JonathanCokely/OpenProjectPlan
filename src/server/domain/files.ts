import { and, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import {
  FILE_CATEGORY_LABELS,
  GALLERY_CATEGORY_ORDER,
  fileExtension,
  fileTypeForName,
  formatBytes,
  suggestCategory,
  titleFromFilename,
  type FileAccess,
  type FileCategory,
  type FileKind,
  type FileStatus,
  type FileTypeInfo,
} from "@/lib/files";
import type { Database } from "../db";
import { projectFiles, projects, user } from "../db/schema";
import { env } from "../env";
import { FileRejectedError } from "../files/detect";
import { processFile, type ProcessedFile } from "../files/process";
import { getStorage } from "../storage";
import { DOWNLOAD_URL_TTL_SECONDS, contentDisposition, type ObjectHeaders, type Storage, type UploadTarget } from "../storage/types";
import type { Actor, Ctx } from "./context";
import { DomainError, parseInput } from "./errors";
import { can, canViewFile, permissionsFor, requireActor, requirePermission, type ProjectAccess } from "./permissions";
import { audit } from "./audit";
import { accessFor, loadProject, maintainedProjectIds, touchProject, type LoadedProject, type Project } from "./projects";
import { fileContentInput, startUploadInput, updateFileInput, type FileContentInput, type StartUploadInput, type UpdateFileInput } from "./schemas";

// Supporting documents and images. The bytes live in private object storage;
// everything here checks permissions first and hands out short-lived links.

export type ProjectFileRow = typeof projectFiles.$inferSelect;

/** Uploads one person can start per hour, across all projects. */
const UPLOADS_PER_HOUR = 60;
/** Files one person can have waiting for review on one project. */
const MAX_PENDING_PER_PERSON = 25;
/** Unfinished uploads older than this are removed. Upload links last 15 minutes. */
const ABANDONED_AFTER_MINUTES = 60;

export interface FileView {
  id: string;
  title: string;
  description: string;
  category: FileCategory;
  categoryLabel: string;
  access: FileAccess;
  status: FileStatus;
  origin: "human" | "agent";
  agentClient: string | null;
  filename: string;
  contentType: string;
  kind: FileKind;
  typeLabel: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  pageCount: number | null;
  hasThumbnail: boolean;
  hasText: boolean;
  uploaderId: string;
  uploaderName: string;
  createdAt: Date;
  reviewedAt: Date | null;
  /** Opens or downloads the file (checks permissions, then redirects to a signed link). */
  url: string;
  /** Images: a small tile (640px) and a screen-sized preview (1600px). */
  thumbnailUrl: string | null;
  previewUrl: string | null;
  /** The file's page in the app. */
  pageUrl: string;
}

const fileColumns = {
  id: projectFiles.id,
  projectId: projectFiles.projectId,
  title: projectFiles.title,
  description: projectFiles.description,
  category: projectFiles.category,
  access: projectFiles.access,
  status: projectFiles.status,
  origin: projectFiles.origin,
  agentClient: projectFiles.agentClient,
  filename: projectFiles.filename,
  contentType: projectFiles.contentType,
  sizeBytes: projectFiles.sizeBytes,
  width: projectFiles.width,
  height: projectFiles.height,
  pageCount: projectFiles.pageCount,
  thumbnailKey: projectFiles.thumbnailKey,
  previewKey: projectFiles.previewKey,
  hasText: sql<boolean>`${projectFiles.extractedText} is not null`.mapWith(Boolean),
  uploaderId: projectFiles.uploaderId,
  uploaderName: user.name,
  uploaderIsGuest: user.isAnonymous,
  createdAt: projectFiles.createdAt,
  reviewedAt: projectFiles.reviewedAt,
};
type FileRow = {
  id: string;
  projectId: string;
  title: string;
  description: string;
  category: FileCategory;
  access: FileAccess;
  status: FileStatus;
  origin: "human" | "agent";
  agentClient: string | null;
  filename: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  pageCount: number | null;
  thumbnailKey: string | null;
  previewKey: string | null;
  hasText: boolean;
  uploaderId: string;
  uploaderName: string;
  uploaderIsGuest: boolean | null;
  createdAt: Date;
  reviewedAt: Date | null;
};

function typeFor(filename: string): FileTypeInfo | null {
  return fileTypeForName(filename);
}

function toView(row: FileRow, slug: string): FileView {
  const type = typeFor(row.filename);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    categoryLabel: FILE_CATEGORY_LABELS[row.category],
    access: row.access,
    status: row.status,
    origin: row.origin,
    agentClient: row.agentClient,
    filename: row.filename,
    contentType: row.contentType,
    kind: type?.kind ?? "document",
    typeLabel: type?.label ?? "File",
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    pageCount: row.pageCount,
    hasThumbnail: Boolean(row.thumbnailKey),
    hasText: row.hasText,
    uploaderId: row.uploaderId,
    uploaderName: row.uploaderName,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
    url: `/files/${row.id}`,
    thumbnailUrl: row.thumbnailKey ? `/files/${row.id}?variant=thumbnail` : null,
    previewUrl: row.previewKey ? `/files/${row.id}?variant=preview` : row.thumbnailKey ? `/files/${row.id}?variant=thumbnail` : null,
    pageUrl: `/p/${slug}/files/${row.id}`,
  };
}

function storageFor(ctx: Ctx): Storage {
  const storage = ctx.storage !== undefined ? ctx.storage : getStorage();
  if (!storage) throw new DomainError("unavailable", "File uploads aren't set up on this site yet.");
  return storage;
}

/**
 * Object keys: `projects/<project>/<file>/<name>.<ext>`, so a stored object
 * carries a readable name, with image variants beside it. Variant names start
 * with an underscore, which a name never does, so they can't collide.
 */
function originalKey(projectId: string, fileId: string, filename: string, ext: string): string {
  const stem = filename
    .replace(/\.[A-Za-z0-9]{1,8}$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `projects/${projectId}/${fileId}/${stem || "file"}.${ext}`;
}
const variantKey = (projectId: string, fileId: string, variant: "thumbnail" | "preview") => `projects/${projectId}/${fileId}/_${variant}.webp`;
/**
 * Where browser and agent uploads land before they're checked. The checked
 * file is written to its own key, which no upload link can reach, so a link
 * that's still valid can't swap a file after it was checked or approved.
 */
const stagingKey = (projectId: string, fileId: string) => `projects/${projectId}/${fileId}/_upload`;

/** Drops folders and control characters; keeps the extension. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const ext = fileExtension(cleaned);
  const stem = ext ? cleaned.slice(0, -(ext.length + 1)) : cleaned;
  const shortStem = stem.slice(0, 120).trim() || "file";
  return ext ? `${shortStem}.${ext}` : shortStem;
}

function withExtension(filename: string, ext: string): string {
  const current = fileExtension(filename);
  if (current === ext) return filename;
  return `${current ? filename.slice(0, -(current.length + 1)) : filename}.${ext}`;
}

function headersFor(info: FileTypeInfo, filename: string): ObjectHeaders {
  return {
    contentType: info.servedType,
    contentDisposition: contentDisposition(info.inline ? "inline" : "attachment", filename),
    cacheControl: "private, max-age=3600",
  };
}

function variantHeaders(filename: string, variant: "thumbnail" | "preview"): ObjectHeaders {
  return {
    contentType: "image/webp",
    contentDisposition: contentDisposition("inline", withExtension(filename, "webp").replace(/\.webp$/, `-${variant}.webp`)),
    cacheControl: "private, max-age=3600",
  };
}

function unsupportedType(): DomainError {
  return new DomainError(
    "invalid",
    "That type of file isn't supported. Upload a photo or image, a PDF, a Word, Excel, or PowerPoint file, or a text, Markdown, CSV, or JSON file.",
  );
}

function agentLabel(actor: Actor): string | null {
  return actor.via === "mcp" ? (actor.clientName ?? actor.clientId ?? "AI agent") : null;
}

/** Bytes a project's shared files use, and bytes waiting (uploading or in review), in total and for one person. */
async function spaceUsed(db: Database, projectId: string, userId?: string) {
  const [usage] = await db
    .select({
      shared: sql<number>`coalesce(sum(${projectFiles.sizeBytes}) filter (where ${projectFiles.status} = 'active'), 0)`.mapWith(Number),
      waiting: sql<number>`coalesce(sum(${projectFiles.sizeBytes}) filter (where ${projectFiles.status} <> 'active'), 0)`.mapWith(Number),
      ownWaiting: userId
        ? sql<number>`coalesce(sum(${projectFiles.sizeBytes}) filter (where ${projectFiles.status} <> 'active' and ${projectFiles.uploaderId} = ${userId}), 0)`.mapWith(Number)
        : sql<number>`0`.mapWith(Number),
    })
    .from(projectFiles)
    .where(eq(projectFiles.projectId, projectId));
  return usage;
}

const outOfSpace = () =>
  new DomainError(
    "invalid",
    `This project has used its ${formatBytes(env.uploads.projectQuotaBytes)} of file space. Remove files it no longer needs to make room.`,
  );

/**
 * Size, space, and pace limits. The project's space counts shared files plus
 * your own unfinished or unreviewed ones, so nobody else's abandoned uploads
 * can block you. Suggestions waiting for review have their own, smaller cap.
 */
async function checkLimits(db: Database, project: Project, actor: Actor, sizeBytes: number, publishes: boolean) {
  const maxBytes = env.uploads.maxFileBytes;
  if (sizeBytes > maxBytes) {
    throw new DomainError("invalid", `Files can be up to ${formatBytes(maxBytes)}. This one is ${formatBytes(sizeBytes)}.`);
  }
  const quota = env.uploads.projectQuotaBytes;
  const usage = await spaceUsed(db, project.id, actor.userId);
  if (usage.shared + usage.ownWaiting + sizeBytes > quota) throw outOfSpace();
  if (!publishes && usage.waiting + sizeBytes > quota / 2) {
    throw new DomainError("invalid", "This project has a lot of files waiting for review. Please try again once its maintainers catch up.");
  }
  const [recent] = await db
    .select({ total: count() })
    .from(projectFiles)
    .where(and(eq(projectFiles.uploaderId, actor.userId), gte(projectFiles.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
  if (recent.total >= UPLOADS_PER_HOUR) {
    throw new DomainError("invalid", "You've added a lot of files in the last hour. Please try again a little later.");
  }
  if (!publishes) {
    const [waiting] = await db
      .select({ total: count() })
      .from(projectFiles)
      .where(
        and(
          eq(projectFiles.projectId, project.id),
          eq(projectFiles.uploaderId, actor.userId),
          inArray(projectFiles.status, ["uploading", "pending"]),
        ),
      );
    if (waiting.total >= MAX_PENDING_PER_PERSON) {
      throw new DomainError(
        "invalid",
        `You have ${waiting.total} files waiting for review on this project. Once a maintainer reviews them, you can add more.`,
      );
    }
  }
}

async function selectFile(db: Database, where: SQL) {
  const [row] = await db
    .select({ ...fileColumns, storageKey: projectFiles.storageKey })
    .from(projectFiles)
    .innerJoin(user, eq(user.id, projectFiles.uploaderId))
    .where(where)
    .limit(1);
  return row;
}

/** Writes the processed file (and its thumbnail) to storage. */
async function storeProcessed(
  storage: Storage,
  project: Project,
  fileId: string,
  filename: string,
  processed: ProcessedFile,
  uploadedKey?: string,
) {
  const finalName = withExtension(filename, processed.info.ext);
  const key = originalKey(project.id, fileId, finalName, processed.info.ext);
  if (!uploadedKey || processed.rewritten || key !== uploadedKey) {
    await storage.put(key, processed.body, headersFor(processed.info, finalName));
  }
  if (uploadedKey && key !== uploadedKey) await storage.delete(uploadedKey);
  let thumbnailKey: string | null = null;
  let previewKey: string | null = null;
  if (processed.thumbnail) {
    thumbnailKey = variantKey(project.id, fileId, "thumbnail");
    await storage.put(thumbnailKey, processed.thumbnail, variantHeaders(finalName, "thumbnail"));
  }
  if (processed.preview) {
    previewKey = variantKey(project.id, fileId, "preview");
    await storage.put(previewKey, processed.preview, variantHeaders(finalName, "preview"));
  }
  return { key, thumbnailKey, previewKey, filename: finalName };
}

async function removeObjects(storage: Storage, row: { storageKey: string; thumbnailKey: string | null; previewKey: string | null }) {
  await storage.delete(row.storageKey);
  if (row.thumbnailKey) await storage.delete(row.thumbnailKey);
  if (row.previewKey) await storage.delete(row.previewKey);
}

// ---------------------------------------------------------------------------
// Adding files
// ---------------------------------------------------------------------------

/**
 * Step 1 of an upload from the browser (or an agent with a large file): checks
 * everything that can be checked up front and returns a short-lived link the
 * bytes go to directly, so large files never pass through the app server.
 */
export async function startFileUpload(
  ctx: Ctx,
  slug: string,
  rawInput: StartUploadInput | Record<string, unknown>,
): Promise<{ file: FileView; upload: UploadTarget; reviewRequired: boolean }> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("uploadFile", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const storage = storageFor(ctx);
  const input = parseInput(startUploadInput, rawInput);
  const filename = sanitizeFilename(input.filename);
  const type = typeFor(filename);
  if (!type) throw unsupportedType();
  const publishes = can.publishFile(actor, access);
  await checkLimits(ctx.db, project, actor, input.sizeBytes, publishes);
  await cleanupAbandonedUploads(ctx.db, storage, { projectId: project.id, limit: 10 }).catch(() => 0);

  const id = crypto.randomUUID();
  const storageKey = stagingKey(project.id, id);
  await ctx.db.insert(projectFiles).values({
    id,
    projectId: project.id,
    uploaderId: actor.userId,
    origin: actor.via === "mcp" ? "agent" : "human",
    agentClient: agentLabel(actor),
    status: "uploading",
    access: input.access,
    category: input.category ?? suggestCategory(filename),
    title: input.title ?? titleFromFilename(filename),
    description: input.description,
    filename,
    contentType: type.mime,
    sizeBytes: input.sizeBytes,
    storageKey,
  });
  const upload = await storage.createUploadUrl(storageKey, { ...headersFor(type, filename), contentLength: input.sizeBytes });
  const row = await selectFile(ctx.db, eq(projectFiles.id, id));
  return { file: toView(row, project.slug), upload, reviewRequired: !publishes };
}

/**
 * Step 2: after the bytes arrive, confirm what the file really is, strip image
 * metadata, make a thumbnail, pull out text, and share it (maintainers) or
 * queue it for review (everyone else, and every AI agent).
 */
export async function completeFileUpload(ctx: Ctx, slug: string, fileId: string): Promise<FileView> {
  const { project, access } = await loadProject(ctx, slug);
  const actor = requireActor(ctx.actor);
  const storage = storageFor(ctx);
  const row = await selectFile(ctx.db, and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, project.id))!);
  if (!row || row.uploaderId !== actor.userId) throw new DomainError("not_found", "Upload not found.");
  if (row.status !== "uploading") return toView(row, project.slug);

  // If the same upload is finished twice at once (a double click, an agent
  // retrying), the second call returns what the first one did.
  const finishedElsewhere = async () => {
    const current = await selectFile(ctx.db, eq(projectFiles.id, row.id));
    return current && current.status !== "uploading" ? toView(current, project.slug) : null;
  };
  const reject = async (error: DomainError): Promise<FileView> => {
    const removed = await ctx.db
      .delete(projectFiles)
      .where(and(eq(projectFiles.id, row.id), eq(projectFiles.status, "uploading")))
      .returning({ id: projectFiles.id });
    if (removed.length === 0) {
      const done = await finishedElsewhere();
      if (done) return done;
    }
    await storage.delete(row.storageKey).catch(() => {});
    throw error;
  };

  const stored = await storage.head(row.storageKey);
  if (!stored) return reject(new DomainError("invalid", "The file didn't arrive. Please try uploading it again."));
  if (stored.size !== row.sizeBytes) return reject(new DomainError("invalid", "The file's size changed during the upload. Please try again."));
  const type = typeFor(row.filename);
  const bytes = await storage.get(row.storageKey, { maxBytes: env.uploads.maxFileBytes });
  if (!type || !bytes) return reject(unsupportedType());

  let processed: ProcessedFile;
  try {
    processed = await processFile(bytes, type);
  } catch (error) {
    if (error instanceof FileRejectedError) return reject(new DomainError("invalid", error.message));
    throw error;
  }

  const saved = await storeProcessed(storage, project, row.id, row.filename, processed, row.storageKey);
  const publishes = can.publishFile(actor, access);
  const updated = await ctx.db
    .update(projectFiles)
    .set({
      status: publishes ? "active" : "pending",
      filename: saved.filename,
      contentType: processed.info.mime,
      sizeBytes: processed.body.byteLength,
      sha256: processed.sha256,
      storageKey: saved.key,
      thumbnailKey: saved.thumbnailKey,
      previewKey: saved.previewKey,
      width: processed.width,
      height: processed.height,
      pageCount: processed.pageCount,
      extractedText: processed.text,
      reviewedById: publishes ? actor.userId : null,
      reviewedAt: publishes ? new Date() : null,
    })
    .where(and(eq(projectFiles.id, row.id), eq(projectFiles.status, "uploading")))
    .returning({ id: projectFiles.id });
  if (updated.length === 0) {
    const done = await finishedElsewhere();
    if (done) return done;
    throw new DomainError("not_found", "Upload not found.");
  }
  await touchProject(ctx.db, project.id);
  return toView(await selectFile(ctx.db, eq(projectFiles.id, row.id)), project.slug);
}

/**
 * Adds a file whose bytes arrive with the request: documents AI agents write
 * (reports, funding requests) and small files they upload.
 */
export async function uploadFileContent(ctx: Ctx, slug: string, rawInput: FileContentInput): Promise<FileView> {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("uploadFile", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const storage = storageFor(ctx);
  const input = parseInput(fileContentInput, rawInput);
  const filename = sanitizeFilename(input.filename);
  const type = typeFor(filename);
  if (!type) throw unsupportedType();
  const publishes = can.publishFile(actor, access);
  await checkLimits(ctx.db, project, actor, input.data.byteLength, publishes);

  let processed: ProcessedFile;
  try {
    processed = await processFile(input.data, type);
  } catch (error) {
    if (error instanceof FileRejectedError) throw new DomainError("invalid", error.message);
    throw error;
  }

  const id = crypto.randomUUID();
  const saved = await storeProcessed(storage, project, id, filename, processed);
  try {
    await ctx.db.insert(projectFiles).values({
      id,
      projectId: project.id,
      uploaderId: actor.userId,
      origin: actor.via === "mcp" ? "agent" : "human",
      agentClient: agentLabel(actor),
      status: publishes ? "active" : "pending",
      access: input.access,
      category: input.category ?? suggestCategory(filename),
      title: input.title ?? titleFromFilename(filename),
      description: input.description,
      filename: saved.filename,
      contentType: processed.info.mime,
      sizeBytes: processed.body.byteLength,
      sha256: processed.sha256,
      storageKey: saved.key,
      thumbnailKey: saved.thumbnailKey,
      previewKey: saved.previewKey,
      width: processed.width,
      height: processed.height,
      pageCount: processed.pageCount,
      extractedText: processed.text,
      reviewedById: publishes ? actor.userId : null,
      reviewedAt: publishes ? new Date() : null,
    });
  } catch (error) {
    await removeObjects(storage, { storageKey: saved.key, thumbnailKey: saved.thumbnailKey, previewKey: saved.previewKey }).catch(() => {});
    throw error;
  }
  await touchProject(ctx.db, project.id);
  return toView(await selectFile(ctx.db, eq(projectFiles.id, id)), project.slug);
}

// ---------------------------------------------------------------------------
// Reviewing, editing, and removing
// ---------------------------------------------------------------------------

async function findInProject(ctx: Ctx, project: Project, fileId: string) {
  const row = await selectFile(ctx.db, and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, project.id))!);
  if (!row) throw new DomainError("not_found", "File not found.");
  return row;
}

/** A maintainer shares a suggested file, or declines it (which deletes it). */
export async function reviewFile(ctx: Ctx, slug: string, fileId: string, decision: "approve" | "decline") {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("publishFile", ctx.actor, access);
  const actor = requireActor(ctx.actor);
  const row = await findInProject(ctx, project, fileId);
  if (row.status !== "pending") throw new DomainError("conflict", "This file isn't waiting for review.");

  if (decision === "decline") {
    const storage = storageFor(ctx);
    const removed = await ctx.db
      .delete(projectFiles)
      .where(and(eq(projectFiles.id, row.id), eq(projectFiles.status, "pending")))
      .returning({ id: projectFiles.id });
    if (removed.length === 0) throw new DomainError("conflict", "Someone reviewed this file first.");
    await removeObjects(storage, row).catch((error) => console.error("Couldn't delete a declined file's objects", row.id, error));
    await audit(ctx, {
      action: "file.declined",
      projectId: project.id,
      projectTitle: project.title,
      organizationId: project.organizationId,
      targetType: "file",
      targetId: row.id,
      metadata: { title: row.title, origin: row.origin },
    });
    return { declined: true as const };
  }
  const usage = await spaceUsed(ctx.db, project.id);
  if (usage.shared + row.sizeBytes > env.uploads.projectQuotaBytes) throw outOfSpace();
  const updated = await ctx.db
    .update(projectFiles)
    .set({ status: "active", reviewedById: actor.userId, reviewedAt: new Date() })
    .where(and(eq(projectFiles.id, row.id), eq(projectFiles.status, "pending")))
    .returning({ id: projectFiles.id });
  if (updated.length === 0) throw new DomainError("conflict", "Someone reviewed this file first.");
  await touchProject(ctx.db, project.id);
  await audit(ctx, {
    action: "file.published",
    projectId: project.id,
    projectTitle: project.title,
    organizationId: project.organizationId,
    targetType: "file",
    targetId: row.id,
    metadata: { title: row.title, origin: row.origin },
  });
  return { declined: false as const, file: toView(await selectFile(ctx.db, eq(projectFiles.id, row.id)), project.slug) };
}

export async function updateFileDetails(ctx: Ctx, slug: string, fileId: string, rawInput: UpdateFileInput | Record<string, unknown>) {
  const { project, access } = await loadProject(ctx, slug);
  requirePermission("publishFile", ctx.actor, access);
  const input = parseInput(updateFileInput, rawInput);
  const row = await findInProject(ctx, project, fileId);
  await ctx.db
    .update(projectFiles)
    .set({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.category !== undefined && { category: input.category }),
      ...(input.access !== undefined && { access: input.access }),
    })
    .where(eq(projectFiles.id, row.id));
  return toView(await selectFile(ctx.db, eq(projectFiles.id, row.id)), project.slug);
}

/**
 * Maintainers can delete any file. The person who added a file can withdraw it
 * (or cancel an upload) until it's shared.
 */
export async function deleteFile(ctx: Ctx, slug: string, fileId: string) {
  const { project, access } = await loadProject(ctx, slug);
  const actor = requireActor(ctx.actor);
  const row = await findInProject(ctx, project, fileId);
  const ownUnshared = row.uploaderId === actor.userId && row.status !== "active" && !actor.isGuest;
  if (!ownUnshared) requirePermission("publishFile", ctx.actor, access);
  await removeObjects(storageFor(ctx), row);
  await ctx.db.delete(projectFiles).where(eq(projectFiles.id, row.id));
  if (row.status === "active") {
    await audit(ctx, {
      action: "file.deleted",
      projectId: project.id,
      projectTitle: project.title,
      organizationId: project.organizationId,
      targetType: "file",
      targetId: row.id,
      metadata: { title: row.title },
    });
  }
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

function textFilter(query: string | undefined): SQL | undefined {
  const value = query?.trim();
  if (!value) return undefined;
  const like = `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return or(
    ilike(projectFiles.title, like),
    ilike(projectFiles.description, like),
    ilike(projectFiles.filename, like),
    ilike(projectFiles.extractedText, like),
  );
}

export async function listVisibleFiles(ctx: Ctx, loaded: LoadedProject, filters: { category?: FileCategory; query?: string; limit?: number } = {}) {
  const conditions: SQL[] = [eq(projectFiles.projectId, loaded.project.id), inArray(projectFiles.status, ["active", "pending"])];
  if (filters.category) conditions.push(eq(projectFiles.category, filters.category));
  const search = textFilter(filters.query);
  if (search) conditions.push(search);
  const rows = await ctx.db
    .select(fileColumns)
    .from(projectFiles)
    .innerJoin(user, eq(user.id, projectFiles.uploaderId))
    .where(and(...conditions))
    .orderBy(desc(projectFiles.createdAt))
    .limit(Math.min(filters.limit ?? 500, 500));
  return rows.filter((row) => canViewFile(ctx.actor, loaded.access, row)).map((row) => toView(row, loaded.project.slug));
}

export async function getFileUsage(db: Database, projectId: string) {
  const usage = await spaceUsed(db, projectId);
  return {
    usedBytes: usage.shared,
    waitingBytes: usage.waiting,
    quotaBytes: env.uploads.projectQuotaBytes,
    maxFileBytes: env.uploads.maxFileBytes,
  };
}

/** The Files tab: shared files, the review queue (for maintainers, or your own suggestions), and storage use. */
export async function listProjectFiles(ctx: Ctx, slug: string, filters: { category?: FileCategory; query?: string } = {}) {
  const loaded = await loadProject(ctx, slug);
  const files = await listVisibleFiles(ctx, loaded, filters);
  const storage = ctx.storage !== undefined ? ctx.storage : getStorage();
  return {
    ...loaded,
    permissions: permissionsFor(ctx.actor, loaded.access),
    files: files.filter((file) => file.status === "active"),
    pending: files.filter((file) => file.status === "pending"),
    usage: await getFileUsage(ctx.db, loaded.project.id),
    uploadsEnabled: Boolean(storage),
  };
}

/** What the overview page and get_project show: a gallery, the latest documents, and counts. */
export async function getFilesSummary(ctx: Ctx, loaded: LoadedProject) {
  const files = await listVisibleFiles(ctx, loaded);
  const shared = files.filter((file) => file.status === "active");
  const rank = (category: FileCategory) => {
    const index = GALLERY_CATEGORY_ORDER.indexOf(category);
    return index === -1 ? GALLERY_CATEGORY_ORDER.length : index;
  };
  const images = shared
    .filter((file) => file.kind === "image" && file.hasThumbnail)
    .sort((a, b) => rank(a.category) - rank(b.category) || b.createdAt.getTime() - a.createdAt.getTime());
  const documents = shared.filter((file) => file.kind !== "image");
  const byCategory: Partial<Record<FileCategory, number>> = {};
  for (const file of shared) byCategory[file.category] = (byCategory[file.category] ?? 0) + 1;
  return {
    total: shared.length,
    images: images.slice(0, 7),
    imageCount: images.length,
    documents: documents.slice(0, 6),
    documentCount: documents.length,
    byCategory,
    pendingCount: files.filter((file) => file.status === "pending").length,
  };
}

export type FilesSummary = Awaited<ReturnType<typeof getFilesSummary>>;

/** One file's page, with its text when it has any. */
export async function getProjectFile(ctx: Ctx, slug: string, fileId: string) {
  const loaded = await loadProject(ctx, slug);
  const [row] = await ctx.db
    .select({ ...fileColumns, extractedText: projectFiles.extractedText, reviewerName: sql<string | null>`(select name from "user" where id = ${projectFiles.reviewedById})` })
    .from(projectFiles)
    .innerJoin(user, eq(user.id, projectFiles.uploaderId))
    .where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, loaded.project.id), inArray(projectFiles.status, ["active", "pending"])))
    .limit(1);
  if (!row || !canViewFile(ctx.actor, loaded.access, row)) throw new DomainError("not_found", "File not found.");
  const permissions = permissionsFor(ctx.actor, loaded.access);
  const isUploader = ctx.actor?.userId === row.uploaderId && !ctx.actor.isGuest;
  return {
    ...loaded,
    file: toView(row, loaded.project.slug),
    text: row.extractedText,
    reviewerName: row.reviewerName,
    permissions: {
      canEdit: permissions.canPublishFiles,
      canReview: permissions.canPublishFiles && row.status === "pending",
      canDelete: permissions.canPublishFiles || (isUploader && row.status !== "active"),
    },
  };
}

/**
 * A short-lived link to a file, after checking the person may see it. Used by
 * the /files/[id] route, so links in pages never expire.
 */
export async function getFileDownloadUrl(
  ctx: Ctx,
  fileId: string,
  options: { variant?: "original" | "thumbnail" | "preview"; download?: boolean } = {},
) {
  const [row] = await ctx.db
    .select({
      file: projectFiles,
      projectVisibility: projects.visibility,
      organizationId: projects.organizationId,
      agentAccess: projects.agentAccess,
    })
    .from(projectFiles)
    .innerJoin(projects, eq(projects.id, projectFiles.projectId))
    .where(eq(projectFiles.id, fileId))
    .limit(1);
  if (!row) throw new DomainError("not_found", "File not found.");
  const access: ProjectAccess = await accessFor(ctx, {
    id: row.file.projectId,
    visibility: row.projectVisibility,
    organizationId: row.organizationId,
    agentAccess: row.agentAccess,
  });
  if (!canViewFile(ctx.actor, access, row.file)) throw new DomainError("not_found", "File not found.");
  if (row.file.status === "uploading") throw new DomainError("not_found", "File not found.");

  const variant = options.variant === "thumbnail" || options.variant === "preview" ? options.variant : null;
  // Images made before previews existed fall back to their thumbnail.
  const key = variant === "preview" ? (row.file.previewKey ?? row.file.thumbnailKey) : variant === "thumbnail" ? row.file.thumbnailKey : row.file.storageKey;
  if (!key) throw new DomainError("not_found", "This file has no preview.");
  const type = typeFor(row.file.filename);
  const inline = !options.download && (variant !== null || Boolean(type?.inline));
  const url = await storageFor(ctx).createDownloadUrl(key, {
    contentType: variant ? "image/webp" : (type?.servedType ?? "application/octet-stream"),
    contentDisposition: variant
      ? variantHeaders(row.file.filename, variant).contentDisposition
      : contentDisposition(inline ? "inline" : "attachment", row.file.filename),
    expiresIn: DOWNLOAD_URL_TTL_SECONDS,
  });
  return { url, expiresAt: new Date(Date.now() + DOWNLOAD_URL_TTL_SECONDS * 1000) };
}

export type AgentFileContent =
  | { kind: "text"; file: FileView; text: string; offset: number; nextOffset: number | null; totalChars: number }
  | { kind: "image"; file: FileView; data: string; mimeType: string }
  | { kind: "binary"; file: FileView; downloadUrl: string; expiresAt: Date };

/**
 * A file's contents for an AI agent: its text (in pages of characters), a
 * preview image a model can look at, or a short-lived download link.
 */
export async function readFileContent(
  ctx: Ctx,
  slug: string,
  fileId: string,
  options: { offset?: number; maxChars?: number } = {},
): Promise<AgentFileContent> {
  const { file, text, project } = await getProjectFile(ctx, slug, fileId);
  if (text) {
    const offset = Math.max(0, Math.min(options.offset ?? 0, text.length));
    const maxChars = Math.max(500, Math.min(options.maxChars ?? 15_000, 50_000));
    const chunk = text.slice(offset, offset + maxChars);
    const next = offset + chunk.length;
    return { kind: "text", file, text: chunk, offset, nextOffset: next < text.length ? next : null, totalChars: text.length };
  }
  const storage = storageFor(ctx);
  if (file.kind === "image" && file.hasThumbnail) {
    const [row] = await ctx.db
      .select({ previewKey: projectFiles.previewKey, thumbnailKey: projectFiles.thumbnailKey })
      .from(projectFiles)
      .where(and(eq(projectFiles.id, file.id), eq(projectFiles.projectId, project.id)));
    const key = row?.previewKey ?? row?.thumbnailKey;
    const bytes = key ? await storage.get(key, { maxBytes: 5 * 1024 * 1024 }) : null;
    if (bytes) return { kind: "image", file, data: Buffer.from(bytes).toString("base64"), mimeType: "image/webp" };
  }
  const { url, expiresAt } = await getFileDownloadUrl(ctx, file.id, { download: true });
  return { kind: "binary", file, downloadUrl: url, expiresAt };
}

// ---------------------------------------------------------------------------
// Housekeeping
// ---------------------------------------------------------------------------

/**
 * Removes uploads that were started but never finished (and their bytes, if
 * any arrived). With `sweepUploadLinks`, it also clears the landing spot of
 * every upload finished in the last two days, in case a still-valid upload
 * link was used again after the file was checked.
 */
export async function cleanupAbandonedUploads(
  db: Database,
  storage: Storage,
  options: { projectId?: string; olderThanMinutes?: number; limit?: number; sweepUploadLinks?: boolean } = {},
): Promise<number> {
  if (options.sweepUploadLinks) {
    const recent = await db
      .select({ id: projectFiles.id, projectId: projectFiles.projectId })
      .from(projectFiles)
      .where(and(inArray(projectFiles.status, ["pending", "active"]), gte(projectFiles.createdAt, new Date(Date.now() - 2 * 24 * 60 * 60 * 1000))))
      .limit(5_000);
    for (const file of recent) await storage.delete(stagingKey(file.projectId, file.id)).catch(() => {});
  }
  const cutoff = new Date(Date.now() - (options.olderThanMinutes ?? ABANDONED_AFTER_MINUTES) * 60 * 1000);
  const conditions: SQL[] = [eq(projectFiles.status, "uploading"), lt(projectFiles.createdAt, cutoff)];
  if (options.projectId) conditions.push(eq(projectFiles.projectId, options.projectId));
  const rows = await db
    .select({ id: projectFiles.id, storageKey: projectFiles.storageKey })
    .from(projectFiles)
    .where(and(...conditions))
    .limit(options.limit ?? 50);
  for (const row of rows) {
    await storage.delete(row.storageKey).catch(() => {});
    await db.delete(projectFiles).where(eq(projectFiles.id, row.id));
  }
  return rows.length;
}

/** Files waiting for this person's review, across the projects they maintain. */
export async function listFilesToReview(ctx: Ctx) {
  const actor = requireActor(ctx.actor);
  return ctx.db
    .select({
      id: projectFiles.id,
      title: projectFiles.title,
      origin: projectFiles.origin,
      agentClient: projectFiles.agentClient,
      createdAt: projectFiles.createdAt,
      uploaderName: user.name,
      projectSlug: projects.slug,
      projectTitle: projects.title,
    })
    .from(projectFiles)
    .innerJoin(projects, eq(projects.id, projectFiles.projectId))
    .innerJoin(user, eq(user.id, projectFiles.uploaderId))
    .where(
      and(
        eq(projectFiles.status, "pending"),
        sql`${projectFiles.projectId} in ${maintainedProjectIds(actor.userId)}`,
      ),
    )
    .orderBy(desc(projectFiles.createdAt))
    .limit(50);
}
