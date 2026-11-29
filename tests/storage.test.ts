import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { fileTypeForName, formatBytes, suggestCategory, titleFromFilename } from "@/lib/files";
import { FileRejectedError, sniffImage, verifyFileContent, zipExpandedSize } from "@/server/files/detect";
import { cleanText, processFile } from "@/server/files/process";
import { localObjectPath, localTokenQuery, verifyLocalToken } from "@/server/storage/local";
import { createS3Storage } from "@/server/storage/s3";
import { presignUrl, uriEncode } from "@/server/storage/sigv4";
import { contentDisposition, isValidObjectKey } from "@/server/storage/types";
import { docxWithText, jpegWithLocation, pdfWithText, png, zip } from "./fixtures";

describe("SigV4 presigned URLs", () => {
  it("matches AWS's published example for a presigned GET", async () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = await presignUrl(
      { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" },
      {
        method: "GET",
        protocol: "https:",
        host: "examplebucket.s3.amazonaws.com",
        path: "/test.txt",
        expiresIn: 86400,
        now: new Date("2013-05-24T00:00:00Z"),
      },
    );
    expect(url).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("encodes like SigV4 expects", () => {
    expect(uriEncode("a b/c~d*e")).toBe("a%20b%2Fc~d%2Ae");
    expect(uriEncode("a b/c", { keepSlash: true })).toBe("a%20b/c");
    expect(uriEncode("café")).toBe("caf%C3%A9");
  });

  it("signs upload headers into R2 upload links and keeps the bucket path-style", async () => {
    const storage = createS3Storage({
      endpoint: "https://abc123.r2.cloudflarestorage.com",
      region: "auto",
      bucket: "openprojectplan-files",
      accessKeyId: "key",
      secretAccessKey: "secret",
      forcePathStyle: true,
    });
    const target = await storage.createUploadUrl("projects/p1/f1/original.pdf", {
      contentType: "application/pdf",
      contentDisposition: contentDisposition("inline", "Site plan.pdf"),
      cacheControl: "private, max-age=3600",
      contentLength: 1234,
    });
    const url = new URL(target.url);
    expect(url.host).toBe("abc123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/openprojectplan-files/projects/p1/f1/original.pdf");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("cache-control;content-disposition;content-length;content-type;host");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(target.headers["Content-Type"]).toBe("application/pdf");
    await expect(storage.createUploadUrl("../escape", { contentType: "x", contentDisposition: "x", cacheControl: "x", contentLength: 1 })).rejects.toThrow();
  });

  it("refuses expiries outside 1 second to 7 days", async () => {
    const credentials = { accessKeyId: "a", secretAccessKey: "b", region: "auto" };
    const input = { method: "GET" as const, protocol: "https:" as const, host: "h", path: "/k" };
    await expect(presignUrl(credentials, { ...input, expiresIn: 0 })).rejects.toThrow();
    await expect(presignUrl(credentials, { ...input, expiresIn: 604_801 })).rejects.toThrow();
  });
});

describe("local storage links", () => {
  const secret = "test-secret";
  const fields = { op: "put" as const, key: "projects/p/f/original.pdf", exp: Math.floor(Date.now() / 1000) + 60, ct: "application/pdf", cd: "inline", cc: "private", len: 10 };

  it("verifies its own signature", () => {
    expect(verifyLocalToken(secret, localTokenQuery(secret, fields))).toMatchObject({ key: fields.key, len: 10 });
  });

  it("rejects tampered, expired, and foreign links", () => {
    const tampered = localTokenQuery(secret, fields);
    tampered.set("len", "999999");
    expect(verifyLocalToken(secret, tampered)).toBeNull();
    const expired = localTokenQuery(secret, { ...fields, exp: Math.floor(Date.now() / 1000) - 1 });
    expect(verifyLocalToken(secret, expired)).toBeNull();
    expect(verifyLocalToken("another-secret", localTokenQuery(secret, fields))).toBeNull();
    const escaping = localTokenQuery(secret, { ...fields, key: "../../etc/passwd" });
    expect(verifyLocalToken(secret, escaping)).toBeNull();
  });

  it("keeps object paths inside the storage folder", () => {
    expect(localObjectPath("/tmp/uploads", "projects/a/b.pdf")).toBe("/tmp/uploads/projects/a/b.pdf");
    expect(() => localObjectPath("/tmp/uploads", "../secrets")).toThrow();
    expect(isValidObjectKey("Projects/A")).toBe(false);
    expect(isValidObjectKey("projects//a")).toBe(false);
  });
});

describe("file names and labels", () => {
  it("builds Content-Disposition values that are safe for any filename", () => {
    expect(contentDisposition("attachment", 'Budget "final"; v2.xlsx')).toBe(
      `attachment; filename="Budget final v2.xlsx"; filename*=UTF-8''Budget%20%22final%22%3B%20v2.xlsx`,
    );
    expect(contentDisposition("inline", "Café plan.pdf")).toContain("filename*=UTF-8''Caf%C3%A9%20plan.pdf");
  });

  it("knows supported types and suggests titles and categories", () => {
    expect(fileTypeForName("plan.PDF")?.mime).toBe("application/pdf");
    expect(fileTypeForName("page.html")).toBeNull();
    expect(fileTypeForName("logo.svg")).toBeNull();
    expect(fileTypeForName("macro.docm")).toBeNull();
    expect(titleFromFilename("site_plan-v2.pdf")).toBe("Site plan v2");
    expect(suggestCategory("Letter of support - Scarritt.pdf")).toBe("support_letter");
    expect(suggestCategory("IMG_2041.jpg")).toBe("photo");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
  });
});

describe("checking what a file really is", () => {
  it("recognizes images by their bytes and corrects a wrong extension", async () => {
    const bytes = await png();
    expect(sniffImage(bytes)).toBe("png");
    expect(verifyFileContent(bytes, fileTypeForName("photo.jpg")!).ext).toBe("png");
  });

  it("rejects files that aren't what their name says", () => {
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
    expect(() => verifyFileContent(exe, fileTypeForName("plan.pdf")!)).toThrow(FileRejectedError);
    expect(() => verifyFileContent(exe, fileTypeForName("photo.png")!)).toThrow(FileRejectedError);
    expect(() => verifyFileContent(zip({ "a.txt": "x" }), fileTypeForName("plan.docx")!)).toThrow(FileRejectedError);
    expect(() => verifyFileContent(new Uint8Array([0xff, 0xfe, 0x00]), fileTypeForName("notes.txt")!)).toThrow(FileRejectedError);
    expect(() => verifyFileContent(new TextEncoder().encode("{oops"), fileTypeForName("data.json")!)).toThrow(FileRejectedError);
    expect(() => verifyFileContent(new Uint8Array(), fileTypeForName("notes.txt")!)).toThrow(FileRejectedError);
  });

  it("rejects Office files that carry macros", () => {
    const withMacros = docxWithText("Hello", { "word/vbaProject.bin": "binary" });
    expect(() => verifyFileContent(withMacros, fileTypeForName("letter.docx")!)).toThrow(/macros/);
  });
});

describe("processing uploads", () => {
  it("strips photo metadata, applies orientation, and makes a thumbnail", async () => {
    const original = await jpegWithLocation(1200, 800, 6);
    const before = await sharp(original).metadata();
    expect(before.exif).toBeDefined();

    const processed = await processFile(original, fileTypeForName("walk.jpg")!);
    const after = await sharp(Buffer.from(processed.body)).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.orientation ?? 1).toBe(1);
    // Orientation 6 means "rotate 90°", so the stored copy is upright: portrait.
    expect(processed.width).toBe(800);
    expect(processed.height).toBe(1200);
    expect(processed.rewritten).toBe(true);

    const thumb = await sharp(Buffer.from(processed.thumbnail!)).metadata();
    expect(thumb.format).toBe("webp");
    expect(Math.max(thumb.width!, thumb.height!)).toBe(640);
    // The screen-sized preview never enlarges a smaller image.
    const preview = await sharp(Buffer.from(processed.preview!)).metadata();
    expect(Math.max(preview.width!, preview.height!)).toBe(1200);
    expect(processed.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("pulls text out of PDFs, Word files, and text files", async () => {
    const pdf = await processFile(pdfWithText("Pocket park budget: $23,000"), fileTypeForName("budget.pdf")!);
    expect(pdf.text).toContain("Pocket park budget");
    expect(pdf.pageCount).toBe(1);
    expect(pdf.rewritten).toBe(false);

    const docx = await processFile(docxWithText("Letter of support from the neighborhood association"), fileTypeForName("letter.docx")!);
    expect(docx.text).toContain("Letter of support");

    const md = await processFile(new TextEncoder().encode("﻿# Notes\r\n\r\nMet with the land bank."), fileTypeForName("notes.md")!);
    expect(md.text).toBe("# Notes\n\nMet with the land bank.");
  });

  it("doesn't inflate Word files that would expand to an enormous size", async () => {
    const docx = docxWithText("Hello from a normal letter");
    const normalSize = zipExpandedSize(docx)!;
    expect(normalSize).toBeGreaterThan(100);
    expect(normalSize).toBeLessThan(10_000);
    expect(zipExpandedSize(docx.slice(0, docx.length - 30))).toBeNull();

    // Claim that word/document.xml expands to 3 GB, the way a zip bomb does.
    const bomb = docx.slice();
    const view = new DataView(bomb.buffer);
    for (let index = 0; index < bomb.length - 4; index++) {
      if (view.getUint32(index, true) === 0x02014b50 && new TextDecoder().decode(bomb.slice(index + 46, index + 63)) === "word/document.xml") {
        view.setUint32(index + 24, 3_000_000_000, true);
      }
    }
    expect(zipExpandedSize(bomb)!).toBeGreaterThan(2_000_000_000);
    const processed = await processFile(bomb, fileTypeForName("bomb.docx")!);
    expect(processed.text).toBeNull();
  });

  it("keeps extracted text safe for Postgres and bounded", () => {
    expect(cleanText("a\u0000b")).toBe("ab");
    expect(cleanText("   ")).toBeNull();
    expect(cleanText("x".repeat(300_000))!.length).toBe(200_000);
  });
});
