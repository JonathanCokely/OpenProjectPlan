import path from "node:path";
import { env } from "../env";
import { createLocalStorage } from "./local";
import { createS3Storage } from "./s3";
import type { Storage } from "./types";

export * from "./types";

export type StorageStatus =
  | { configured: true; driver: Storage["driver"] }
  | { configured: false; reason: string };

const globalStore = globalThis as unknown as { __oppStorage?: { storage: Storage | null; status: StorageStatus } };

function build(): { storage: Storage | null; status: StorageStatus } {
  const { driver, s3, localDir } = env.storage;
  if (driver === "s3") {
    const missing = [
      !s3.endpoint && "S3_ENDPOINT (or R2_ACCOUNT_ID)",
      !s3.bucket && "S3_BUCKET",
      !s3.accessKeyId && "S3_ACCESS_KEY_ID",
      !s3.secretAccessKey && "S3_SECRET_ACCESS_KEY",
    ].filter(Boolean);
    if (missing.length > 0) {
      const reason = `File storage is missing settings: ${missing.join(", ")}.`;
      console.error(reason);
      return { storage: null, status: { configured: false, reason } };
    }
    const storage = createS3Storage({
      endpoint: s3.endpoint!,
      region: s3.region,
      bucket: s3.bucket!,
      accessKeyId: s3.accessKeyId!,
      secretAccessKey: s3.secretAccessKey!,
      forcePathStyle: s3.forcePathStyle,
    });
    return { storage, status: { configured: true, driver: "s3" } };
  }
  if (driver === "local") {
    if (!env.authSecret) {
      return { storage: null, status: { configured: false, reason: "BETTER_AUTH_SECRET is required to sign file links." } };
    }
    const storage = createLocalStorage({
      rootDir: path.resolve(/*turbopackIgnore: true*/ process.cwd(), localDir),
      secret: env.authSecret,
    });
    return { storage, status: { configured: true, driver: "local" } };
  }
  return { storage: null, status: { configured: false, reason: "File uploads aren't set up on this site yet." } };
}

function resolve() {
  globalStore.__oppStorage ??= build();
  return globalStore.__oppStorage;
}

/** The configured storage, or null when uploads are turned off. */
export function getStorage(): Storage | null {
  return resolve().storage;
}

export function getStorageStatus(): StorageStatus {
  return resolve().status;
}
