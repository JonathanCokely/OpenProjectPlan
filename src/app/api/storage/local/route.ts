import fs from "node:fs/promises";
import path from "node:path";
import { env } from "@/server/env";
import { localObjectPath, verifyLocalToken } from "@/server/storage/local";

// Upload and download endpoint for the local-disk storage driver (development,
// tests, and self-hosting). It accepts only links the app signed, with the same
// rules as a presigned S3 URL: matching headers, exact size, and an expiry.

// Only used by the local-disk driver; keep the build from tracing the whole project.
const rootDir = () => path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.storage.localDir);

function refuse(status: number, message: string) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function enabled(): string | null {
  return env.storage.driver === "local" && env.authSecret ? env.authSecret : null;
}

export async function PUT(request: Request) {
  const secret = enabled();
  if (!secret) return refuse(404, "Not found");
  const token = verifyLocalToken(secret, new URL(request.url).searchParams);
  if (!token || token.op !== "put" || token.len === undefined) return refuse(403, "This upload link is invalid or has expired.");

  const headers = request.headers;
  if (
    headers.get("content-type") !== token.ct ||
    headers.get("content-disposition") !== token.cd ||
    headers.get("cache-control") !== (token.cc ?? null)
  ) {
    return refuse(403, "The upload's headers don't match the link. Send the headers the app returned, exactly.");
  }
  const declared = headers.get("content-length");
  if (declared !== null && Number(declared) !== token.len) return refuse(400, "The file's size doesn't match the size given when the link was made.");

  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength !== token.len) return refuse(400, "The file's size doesn't match the size given when the link was made.");

  const file = localObjectPath(rootDir(), token.key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  return new Response(null, { status: 200 });
}

export async function GET(request: Request) {
  const secret = enabled();
  if (!secret) return refuse(404, "Not found");
  const token = verifyLocalToken(secret, new URL(request.url).searchParams);
  if (!token || token.op !== "get") return refuse(403, "This link is invalid or has expired.");

  let body: Buffer;
  try {
    body = await fs.readFile(localObjectPath(rootDir(), token.key));
  } catch {
    return refuse(404, "Not found");
  }

  const responseHeaders = new Headers({
    "Content-Type": token.ct,
    "Content-Disposition": token.cd,
    "Content-Length": String(body.byteLength),
    "Cache-Control": "private, max-age=600",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  // Files are served from the app's own origin here, so lock them down. PDFs are
  // left out because the browser's PDF viewer can't run inside a sandbox.
  if (!token.ct.startsWith("application/pdf")) {
    responseHeaders.set("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  }
  return new Response(new Uint8Array(body), { status: 200, headers: responseHeaders });
}
