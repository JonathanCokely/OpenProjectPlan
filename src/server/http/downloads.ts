import { isDomainError } from "../domain";

/** A file download that browsers save instead of showing, never cached. */
export function download(filename: string, body: string, contentType: string): Response {
  const safe = filename.replace(/[^\w.-]+/g, "-");
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${safe}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const jsonDownload = (filename: string, data: unknown) => download(filename, JSON.stringify(data, null, 2), "application/json; charset=utf-8");

// A byte-order mark lets Excel open UTF-8 CSV files (names with accents) correctly.
export const csvDownload = (filename: string, csv: string) => download(filename, `﻿${csv}`, "text/csv; charset=utf-8");

/** Domain errors as plain HTTP responses; anything else is a real failure. */
export function errorResponse(error: unknown): Response {
  if (!isDomainError(error)) throw error;
  const status =
    error.code === "unauthenticated" ? 401 : error.code === "forbidden" ? 403 : error.code === "not_found" ? 404 : error.code === "rate_limited" ? 429 : 400;
  return new Response(error.message, { status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });
}
