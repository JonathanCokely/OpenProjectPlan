import { fileTypeForExt, type FileTypeInfo } from "@/lib/files";

// Checks what a file really is from its first bytes, instead of trusting its
// name or the type the browser reported.

export class FileRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileRejectedError";
  }
}

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let index = start; index < Math.min(end, bytes.length); index++) out += String.fromCharCode(bytes[index]);
  return out;
}

function contains(bytes: Uint8Array, needle: string): boolean {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(needle, 0, "latin1");
}

/** The image format the bytes are in, or null if they aren't a supported image. */
export function sniffImage(bytes: Uint8Array): "jpg" | "png" | "gif" | "webp" | "avif" | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  const gif = ascii(bytes, 0, 6);
  if (gif === "GIF87a" || gif === "GIF89a") return "gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (brand === "avif" || brand === "avis") return "avif";
  }
  return null;
}

const isZip = (bytes: Uint8Array) => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);

const OOXML_MARKERS: Record<string, string> = { docx: "word/", xlsx: "xl/", pptx: "ppt/" };
const ODF_TYPES: Record<string, string> = {
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Confirms the bytes match the file type its name claims. Returns the type to
 * store it as: an image saved with the wrong extension (a PNG named .jpg, say)
 * is stored as what it really is. Throws FileRejectedError with a message a
 * person can act on.
 */
export function verifyFileContent(bytes: Uint8Array, declared: FileTypeInfo): FileTypeInfo {
  if (bytes.byteLength === 0) throw new FileRejectedError("The file is empty.");

  const image = sniffImage(bytes);
  if (declared.kind === "image") {
    if (!image) throw new FileRejectedError("That file doesn't look like a supported image. Upload a JPEG, PNG, WebP, GIF, or AVIF.");
    return fileTypeForExt(image)!;
  }
  if (image) return fileTypeForExt(image)!;

  switch (declared.ext) {
    case "pdf":
      if (!ascii(bytes, 0, 1024).includes("%PDF-")) throw new FileRejectedError("That file doesn't look like a PDF.");
      return declared;

    case "docx":
    case "xlsx":
    case "pptx":
      if (!isZip(bytes) || !contains(bytes, "[Content_Types].xml") || !contains(bytes, OOXML_MARKERS[declared.ext])) {
        throw new FileRejectedError(`That file doesn't look like a real .${declared.ext} file.`);
      }
      // Macros can't live in .docx/.xlsx/.pptx; a file that carries them is mislabeled.
      if (contains(bytes, "vbaProject.bin")) {
        throw new FileRejectedError("That file contains macros, which aren't allowed. Save it without macros and try again.");
      }
      return declared;

    case "odt":
    case "ods":
    case "odp":
      if (!isZip(bytes) || !ascii(bytes, 0, 200).includes(`mimetype${ODF_TYPES[declared.ext]}`)) {
        throw new FileRejectedError(`That file doesn't look like a real .${declared.ext} file.`);
      }
      return declared;

    case "txt":
    case "md":
    case "csv":
    case "json": {
      const text = decodeUtf8(bytes);
      if (text === null || text.includes("\u0000")) {
        throw new FileRejectedError("Text files need to be plain UTF-8 text. Save it as UTF-8 and try again.");
      }
      if (declared.ext === "json") {
        try {
          JSON.parse(text.replace(/^﻿/, ""));
        } catch {
          throw new FileRejectedError("That file isn't valid JSON.");
        }
      }
      return declared;
    }

    default:
      throw new FileRejectedError("That type of file isn't supported.");
  }
}

/**
 * The total size a ZIP archive (such as a .docx) would expand to, from its
 * central directory. Returns null when the archive can't be read or uses
 * ZIP64 sizes, so callers can skip work that would inflate it.
 */
export function zipExpandedSize(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const searchFrom = Math.max(0, bytes.byteLength - 22 - 0xffff);
  let end = -1;
  for (let index = bytes.byteLength - 22; index >= searchFrom; index--) {
    if (view.getUint32(index, true) === 0x06054b50) {
      end = index;
      break;
    }
  }
  if (end === -1) return null;
  const entries = view.getUint16(end + 10, true);
  const directoryOffset = view.getUint32(end + 16, true);
  if (directoryOffset === 0xffffffff || entries === 0xffff) return null;
  let position = directoryOffset;
  let total = 0;
  for (let entry = 0; entry < entries; entry++) {
    if (position + 46 > bytes.byteLength || view.getUint32(position, true) !== 0x02014b50) return null;
    const size = view.getUint32(position + 24, true);
    if (size === 0xffffffff) return null;
    total += size;
    position += 46 + view.getUint16(position + 28, true) + view.getUint16(position + 30, true) + view.getUint16(position + 32, true);
  }
  return total;
}
