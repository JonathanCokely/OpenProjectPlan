import { presignUrl, uriEncode, type SigningCredentials } from "./sigv4";
import {
  DOWNLOAD_URL_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  isValidObjectKey,
  type ObjectHeaders,
  type Storage,
  type UploadTarget,
} from "./types";

export interface S3Config {
  /** e.g. https://<account-id>.r2.cloudflarestorage.com */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

const REQUEST_TIMEOUT_MS = 60_000;

/**
 * S3-compatible storage (Cloudflare R2 by default). The bucket stays private;
 * every request, the app's own included, uses a presigned URL.
 */
export function createS3Storage(config: S3Config): Storage {
  const endpoint = new URL(config.endpoint);
  const protocol = endpoint.protocol === "http:" ? "http:" : "https:";
  const basePath = endpoint.pathname.replace(/\/+$/, "");
  const credentials: SigningCredentials = {
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
  };

  function location(key: string) {
    if (!isValidObjectKey(key)) throw new Error(`Invalid object key: ${key}`);
    const encodedKey = uriEncode(key, { keepSlash: true });
    return config.forcePathStyle
      ? { host: endpoint.host, path: `${basePath}/${uriEncode(config.bucket)}/${encodedKey}` }
      : { host: `${config.bucket}.${endpoint.host}`, path: `${basePath}/${encodedKey}` };
  }

  function sign(
    method: "GET" | "PUT" | "HEAD" | "DELETE",
    key: string,
    extra: { query?: Record<string, string>; headers?: Record<string, string>; expiresIn?: number } = {},
  ) {
    return presignUrl(credentials, { method, protocol, ...location(key), expiresIn: extra.expiresIn ?? 300, query: extra.query, headers: extra.headers });
  }

  async function expectOk(response: Response, action: string, allowNotFound = false) {
    if (response.ok || (allowNotFound && response.status === 404)) return;
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`Storage ${action} failed with ${response.status}${detail ? `: ${detail}` : ""}`);
  }

  function objectHeaders(headers: ObjectHeaders, contentLength: number): Record<string, string> {
    return {
      "cache-control": headers.cacheControl,
      "content-disposition": headers.contentDisposition,
      "content-length": String(contentLength),
      "content-type": headers.contentType,
    };
  }

  return {
    driver: "s3",

    async createUploadUrl(key, options): Promise<UploadTarget> {
      const expiresIn = options.expiresIn ?? UPLOAD_URL_TTL_SECONDS;
      const url = await sign("PUT", key, { expiresIn, headers: objectHeaders(options, options.contentLength) });
      return {
        url,
        method: "PUT",
        // Browsers set Content-Length themselves; it is signed, so it must match the declared size.
        headers: {
          "Content-Type": options.contentType,
          "Content-Disposition": options.contentDisposition,
          "Cache-Control": options.cacheControl,
        },
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      };
    },

    async createDownloadUrl(key, options) {
      return sign("GET", key, {
        expiresIn: options.expiresIn ?? DOWNLOAD_URL_TTL_SECONDS,
        // The stored object already carries these headers; the overrides cover
        // services that honor them, such as an explicit "download" request.
        query: {
          "response-content-disposition": options.contentDisposition,
          "response-content-type": options.contentType,
        },
      });
    },

    async head(key) {
      const response = await fetch(await sign("HEAD", key), { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (response.status === 404) return null;
      await expectOk(response, "HEAD");
      return { size: Number(response.headers.get("content-length") ?? 0) };
    },

    async get(key, options = {}) {
      const response = await fetch(await sign("GET", key), { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (response.status === 404) return null;
      await expectOk(response, "GET");
      const declared = Number(response.headers.get("content-length") ?? 0);
      if (options.maxBytes !== undefined && declared > options.maxBytes) {
        await response.body?.cancel();
        throw new Error("Stored object is larger than allowed");
      }
      const body = new Uint8Array(await response.arrayBuffer());
      if (options.maxBytes !== undefined && body.byteLength > options.maxBytes) throw new Error("Stored object is larger than allowed");
      return body;
    },

    async put(key, body, headers) {
      const url = await sign("PUT", key, { headers: objectHeaders(headers, body.byteLength) });
      const response = await fetch(url, {
        method: "PUT",
        body: body as BodyInit,
        headers: {
          "Cache-Control": headers.cacheControl,
          "Content-Disposition": headers.contentDisposition,
          "Content-Type": headers.contentType,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      await expectOk(response, "PUT");
    },

    async delete(key) {
      const response = await fetch(await sign("DELETE", key), { method: "DELETE", cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      await expectOk(response, "DELETE", true);
    },
  };
}
