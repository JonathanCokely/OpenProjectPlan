// AWS Signature Version 4 presigned URLs (query-string auth) for S3-compatible
// storage: Cloudflare R2, Backblaze B2, Neon Object Storage, AWS S3, MinIO.
//
// Every storage call the app makes, including its own server-side reads and
// writes, goes through a presigned URL, so there is a single signing path to
// test (see tests/storage.test.ts, which checks AWS's published example).

const encoder = new TextEncoder();

export interface SigningCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  service?: string;
}

export interface PresignInput {
  method: "GET" | "PUT" | "HEAD" | "DELETE";
  protocol: "https:" | "http:";
  /** Host header value, including a non-default port. */
  host: string;
  /** Already-encoded canonical path, e.g. "/bucket/projects/abc/original.pdf". */
  path: string;
  /** Extra query parameters to sign, such as response-content-disposition. */
  query?: Record<string, string>;
  /** Headers the caller must send exactly (for example content-type and content-length on uploads). */
  headers?: Record<string, string>;
  /** Seconds the URL stays valid: 1 to 604800 (7 days). */
  expiresIn: number;
  now?: Date;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

async function hmac(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(value));
}

const UNRESERVED = /[A-Za-z0-9\-._~]/;

/** RFC 3986 percent-encoding as SigV4 requires: everything except A-Z a-z 0-9 - . _ ~ (and "/" in paths). */
export function uriEncode(value: string, { keepSlash = false } = {}): string {
  let out = "";
  for (const byte of encoder.encode(value)) {
    const char = String.fromCharCode(byte);
    if ((byte < 0x80 && UNRESERVED.test(char)) || (keepSlash && char === "/")) out += char;
    else out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

/** "2013-05-24T00:00:00.000Z" → "20130524T000000Z" */
function amzDate(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

export async function presignUrl(credentials: SigningCredentials, input: PresignInput): Promise<string> {
  if (!Number.isInteger(input.expiresIn) || input.expiresIn < 1 || input.expiresIn > 604_800) {
    throw new Error("expiresIn must be between 1 second and 7 days");
  }
  const service = credentials.service ?? "s3";
  const timestamp = amzDate(input.now ?? new Date());
  const day = timestamp.slice(0, 8);
  const scope = `${day}/${credentials.region}/${service}/aws4_request`;

  const headerEntries: Array<[string, string]> = [["host", input.host]];
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    headerEntries.push([name.toLowerCase(), value.trim().replace(/\s+/g, " ")]);
  }
  headerEntries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const signedHeaders = headerEntries.map(([name]) => name).join(";");
  const canonicalHeaders = headerEntries.map(([name, value]) => `${name}:${value}\n`).join("");

  const params: Record<string, string> = {
    ...input.query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${credentials.accessKeyId}/${scope}`,
    "X-Amz-Date": timestamp,
    "X-Amz-Expires": String(input.expiresIn),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.entries(params)
    .map(([key, value]) => [uriEncode(key), uriEncode(value)] as const)
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  const canonicalRequest = [input.method, input.path, canonicalQuery, canonicalHeaders, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", timestamp, scope, await sha256Hex(canonicalRequest)].join("\n");

  const dateKey = await hmac(encoder.encode(`AWS4${credentials.secretAccessKey}`), day);
  const regionKey = await hmac(dateKey, credentials.region);
  const serviceKey = await hmac(regionKey, service);
  const signingKey = await hmac(serviceKey, "aws4_request");
  const signature = toHex(await hmac(signingKey, stringToSign));

  return `${input.protocol}//${input.host}${input.path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
