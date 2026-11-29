import { createHash } from "node:crypto";
import type { FileTypeInfo } from "@/lib/files";
import { FileRejectedError, verifyFileContent, zipExpandedSize } from "./detect";

/** Longest text kept for search, previews, and AI agents. */
export const MAX_EXTRACTED_CHARS = 200_000;
/** Grid tiles and lists. */
const THUMBNAIL_SIZE = 640;
/** The overview's lead image, the file page, and what AI agents look at. */
const PREVIEW_SIZE = 1600;
const MAX_IMAGE_PIXELS = 100_000_000;
/** Text extraction is skipped (the file is still kept) beyond these limits. */
const MAX_PDF_PAGES = 1_500;
const MAX_EXPANDED_DOCX_BYTES = 100 * 1024 * 1024;
const EXTRACTION_TIMEOUT_MS = 20_000;

/** Resolves to null if the work takes too long; the upload goes ahead without text. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export interface ProcessedFile {
  /** The file's real type, which can differ from its extension (a PNG named .jpg). */
  info: FileTypeInfo;
  /** Bytes to store. Images are re-encoded without their metadata. */
  body: Uint8Array;
  /** The stored copy differs from what was uploaded, so it must be written again. */
  rewritten: boolean;
  thumbnail: Uint8Array | null;
  preview: Uint8Array | null;
  width: number | null;
  height: number | null;
  pageCount: number | null;
  /** Text for search, previews, and AI agents (PDF, Word, and text files). */
  text: string | null;
  sha256: string;
}

export function cleanText(text: string): string | null {
  const cleaned = text
    .replace(/\u0000/g, "") // Postgres text can't hold NUL characters
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_EXTRACTED_CHARS ? cleaned.slice(0, MAX_EXTRACTED_CHARS) : cleaned;
}

/**
 * Re-encodes an image so nothing but the picture is kept. Phone photos carry
 * EXIF metadata, often including the GPS location of the person's home; the
 * stored copy has none. Orientation is applied first, so photos stay upright.
 */
async function processImage(bytes: Uint8Array, info: FileTypeInfo) {
  const sharp = (await import("sharp")).default;
  const animated = info.ext === "gif" || info.ext === "webp";
  const options = { failOn: "error" as const, limitInputPixels: MAX_IMAGE_PIXELS, animated };

  let metadata;
  try {
    metadata = await sharp(bytes, options).metadata();
  } catch {
    throw new FileRejectedError("That image couldn't be read. It may be damaged; try saving it again.");
  }
  const pages = metadata.pages ?? 1;

  let image = sharp(bytes, options);
  if (pages === 1) image = image.rotate();
  switch (info.ext) {
    case "png":
      image = image.png({ compressionLevel: 9 });
      break;
    case "webp":
      image = image.webp({ quality: 90 });
      break;
    case "gif":
      image = image.gif();
      break;
    case "avif":
      image = image.avif({ quality: 70 });
      break;
    default:
      image = image.jpeg({ quality: 90, mozjpeg: true });
  }

  try {
    const { data, info: output } = await image.toBuffer({ resolveWithObject: true });
    const resized = (size: number, quality: number) =>
      sharp(data, { failOn: "error", limitInputPixels: MAX_IMAGE_PIXELS })
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
    const [thumbnail, preview] = await Promise.all([resized(THUMBNAIL_SIZE, 75), resized(PREVIEW_SIZE, 80)]);
    return {
      body: new Uint8Array(data),
      thumbnail: new Uint8Array(thumbnail),
      preview: new Uint8Array(preview),
      width: output.width,
      height: pages > 1 ? (metadata.pageHeight ?? output.height) : output.height,
    };
  } catch {
    throw new FileRejectedError("That image couldn't be processed. It may be damaged; try saving it again.");
  }
}

async function extractPdfText(bytes: Uint8Array): Promise<{ text: string | null; pageCount: number | null }> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  // PDF.js may take ownership of the buffer it's given, so hand it a copy.
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  try {
    if (pdf.numPages > MAX_PDF_PAGES) return { text: null, pageCount: pdf.numPages };
    const extracted = await withTimeout(extractText(pdf, { mergePages: true }), EXTRACTION_TIMEOUT_MS);
    return { text: extracted ? cleanText(extracted.text) : null, pageCount: pdf.numPages };
  } finally {
    // Frees the document and its worker-side resources.
    await pdf.loadingTask.destroy().catch(() => {});
  }
}

async function extractDocxText(bytes: Uint8Array): Promise<string | null> {
  // A small .docx can be a "zip bomb" that expands to gigabytes; check before inflating it.
  const expanded = zipExpandedSize(bytes);
  if (expanded === null || expanded > MAX_EXPANDED_DOCX_BYTES) return null;
  const mammoth = (await import("mammoth")).default;
  const result = await withTimeout(mammoth.extractRawText({ buffer: Buffer.from(bytes) }), EXTRACTION_TIMEOUT_MS);
  return result ? cleanText(result.value) : null;
}

/**
 * Checks and prepares an uploaded file: confirms its type from its bytes,
 * strips image metadata and makes a thumbnail, and pulls out text where it can.
 * Throws FileRejectedError when the file should not be kept.
 */
export async function processFile(bytes: Uint8Array, declared: FileTypeInfo): Promise<ProcessedFile> {
  const info = verifyFileContent(bytes, declared);
  let body = bytes;
  let rewritten = info.ext !== declared.ext;
  let thumbnail: Uint8Array | null = null;
  let preview: Uint8Array | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let pageCount: number | null = null;
  let text: string | null = null;

  if (info.kind === "image") {
    const image = await processImage(bytes, info);
    body = image.body;
    thumbnail = image.thumbnail;
    preview = image.preview;
    width = image.width;
    height = image.height;
    rewritten = true;
  } else if (info.kind === "pdf") {
    try {
      ({ text, pageCount } = await extractPdfText(bytes));
    } catch {
      // Encrypted or unusual PDFs are still kept; they just aren't searchable.
      text = null;
    }
  } else if (info.ext === "docx") {
    try {
      text = await extractDocxText(bytes);
    } catch {
      text = null;
    }
  } else if (info.kind === "text" || info.kind === "data") {
    text = cleanText(new TextDecoder("utf-8").decode(bytes).replace(/^﻿/, ""));
  }

  return {
    info,
    body,
    rewritten,
    thumbnail,
    preview,
    width,
    height,
    pageCount,
    text,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
}
