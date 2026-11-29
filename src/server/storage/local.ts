import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DOWNLOAD_URL_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  isValidObjectKey,
  type Storage,
  type UploadTarget,
} from "./types";

/**
 * Stores files in a folder on this machine. Used for local development and
 * tests, and for self-hosting on a server with a persistent disk.
 *
 * It mimics presigned URLs: uploads and downloads go through
 * /api/storage/local with an HMAC-signed, expiring query string, so the
 * browser code is identical to the cloud path.
 */

export interface LocalStorageConfig {
  rootDir: string;
  secret: string;
}

export type LocalTokenFields = {
  op: "put" | "get";
  key: string;
  exp: number;
  ct: string;
  cd: string;
  cc?: string;
  len?: number;
};

function signingKey(secret: string): Buffer {
  return createHmac("sha256", secret).update("openprojectplan:local-storage:v1").digest();
}

function canonical(fields: LocalTokenFields): string {
  return [fields.op, fields.key, fields.exp, fields.ct, fields.cd, fields.cc ?? "", fields.len ?? ""].join("\n");
}

export function signLocalToken(secret: string, fields: LocalTokenFields): string {
  return createHmac("sha256", signingKey(secret)).update(canonical(fields)).digest("base64url");
}

export function localTokenQuery(secret: string, fields: LocalTokenFields): URLSearchParams {
  const params = new URLSearchParams({ op: fields.op, key: fields.key, exp: String(fields.exp), ct: fields.ct, cd: fields.cd });
  if (fields.cc !== undefined) params.set("cc", fields.cc);
  if (fields.len !== undefined) params.set("len", String(fields.len));
  params.set("sig", signLocalToken(secret, fields));
  return params;
}

/** Reads and verifies a signed query string. Returns null when it is missing, tampered with, or expired. */
export function verifyLocalToken(secret: string, params: URLSearchParams, now = Date.now()): LocalTokenFields | null {
  const op = params.get("op");
  const key = params.get("key");
  const exp = Number(params.get("exp"));
  const ct = params.get("ct");
  const cd = params.get("cd");
  const sig = params.get("sig");
  if ((op !== "put" && op !== "get") || !key || !ct || !cd || !sig || !Number.isInteger(exp)) return null;
  if (!isValidObjectKey(key)) return null;
  const lenRaw = params.get("len");
  const fields: LocalTokenFields = {
    op,
    key,
    exp,
    ct,
    cd,
    cc: params.get("cc") ?? undefined,
    len: lenRaw === null ? undefined : Number(lenRaw),
  };
  if (fields.len !== undefined && (!Number.isInteger(fields.len) || fields.len < 0)) return null;
  const expected = Buffer.from(signLocalToken(secret, fields));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (exp * 1000 < now) return null;
  return fields;
}

export function localObjectPath(rootDir: string, key: string): string {
  if (!isValidObjectKey(key)) throw new Error(`Invalid object key: ${key}`);
  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Object key escapes the storage folder");
  return resolved;
}

export function createLocalStorage(config: LocalStorageConfig): Storage {
  // Relative links work from any address the dev server is reached at (localhost,
  // 127.0.0.1, or a phone on the same network). MCP tools make them absolute for agents.
  const endpoint = "/api/storage/local";
  const expiry = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

  return {
    driver: "local",

    async createUploadUrl(key, options): Promise<UploadTarget> {
      const expiresIn = options.expiresIn ?? UPLOAD_URL_TTL_SECONDS;
      const query = localTokenQuery(config.secret, {
        op: "put",
        key,
        exp: expiry(expiresIn),
        ct: options.contentType,
        cd: options.contentDisposition,
        cc: options.cacheControl,
        len: options.contentLength,
      });
      return {
        url: `${endpoint}?${query}`,
        method: "PUT",
        headers: {
          "Content-Type": options.contentType,
          "Content-Disposition": options.contentDisposition,
          "Cache-Control": options.cacheControl,
        },
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      };
    },

    async createDownloadUrl(key, options) {
      const query = localTokenQuery(config.secret, {
        op: "get",
        key,
        exp: expiry(options.expiresIn ?? DOWNLOAD_URL_TTL_SECONDS),
        ct: options.contentType,
        cd: options.contentDisposition,
      });
      return `${endpoint}?${query}`;
    },

    async head(key) {
      try {
        const stat = await fs.stat(localObjectPath(config.rootDir, key));
        return stat.isFile() ? { size: stat.size } : null;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },

    async get(key, options = {}) {
      const file = localObjectPath(config.rootDir, key);
      try {
        const stat = await fs.stat(file);
        if (options.maxBytes !== undefined && stat.size > options.maxBytes) throw new Error("Stored object is larger than allowed");
        return new Uint8Array(await fs.readFile(file));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },

    // Headers travel in the signed download link instead of being stored.
    async put(key, body) {
      const file = localObjectPath(config.rootDir, key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, body);
    },

    async delete(key) {
      await fs.rm(localObjectPath(config.rootDir, key), { force: true });
    },
  };
}
