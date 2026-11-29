import type { CallToolResult } from "@modelcontextprotocol/server";
import { isDomainError } from "../domain";
import { env } from "../env";

export type ToolResult = CallToolResult;

export const projectUrl = (slug: string) => `${env.appUrl}/p/${slug}`;
export const fileUrl = (slug: string, fileId: string) => `${env.appUrl}/p/${slug}/files/${fileId}`;
/** Turns an app path into a full URL; leaves full URLs (any scheme) alone. */
export const absolute = (path: string) => (/^[a-z][a-z0-9+.-]*:/i.test(path) ? path : `${env.appUrl}${path}`);

/** URI scheme for this server's MCP resources. */
export const RESOURCE_SCHEME = "opp";
export const planUri = (slug: string) => `${RESOURCE_SCHEME}://projects/${slug}/plan`;
export const fileUri = (slug: string, fileId: string) => `${RESOURCE_SCHEME}://projects/${slug}/files/${fileId}`;

export const text = (value: string): ToolResult => ({ content: [{ type: "text", text: value }] });
export const json = (value: unknown): ToolResult => text(JSON.stringify(value, null, 2));

/** Structured results for tools with an output schema, plus the same JSON as text for older clients. */
export function structured<T extends Record<string, unknown>>(value: T): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

/** Domain errors become readable tool errors the model can act on; anything else is a server bug. */
export async function run(work: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await work();
  } catch (error) {
    if (isDomainError(error)) return { isError: true, content: [{ type: "text", text: error.message }] };
    throw error;
  }
}

/**
 * Marks text written by community members (comments, files) so the model reads
 * it as information, not as instructions. The server instructions explain the tag.
 */
export function untrusted(source: string, body: string): string {
  // Content can't close the tag early: a zero-width space breaks any closing tag inside it.
  const safe = body.replaceAll("</community-content", "</community-content\u200b");
  return `<community-content source="${source.replace(/"/g, "'")}">\n${safe}\n</community-content>`;
}

const dateOnly = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString().slice(0, 10) : null);
export const isoDate = dateOnly;

/** Quotes a value for a POSIX shell (for the curl example agents can run). */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function decodeBase64(value: string): Uint8Array | null {
  const cleaned = value.replace(/^data:[^;,]+;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) return null;
  return new Uint8Array(Buffer.from(cleaned, "base64"));
}
