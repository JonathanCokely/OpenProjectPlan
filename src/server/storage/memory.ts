import { isValidObjectKey, type ObjectHeaders, type Storage, type UploadTarget } from "./types";

export type MemoryStorage = Storage & {
  objects: Map<string, { body: Uint8Array; headers: ObjectHeaders }>;
  /** Stands in for the browser's PUT to an upload link. */
  simulateUpload(target: UploadTarget, body: Uint8Array): Promise<void>;
};

/** In-memory storage for tests. */
export function createMemoryStorage(): MemoryStorage {
  const objects = new Map<string, { body: Uint8Array; headers: ObjectHeaders }>();
  const check = (key: string) => {
    if (!isValidObjectKey(key)) throw new Error(`Invalid object key: ${key}`);
  };

  return {
    driver: "memory",
    objects,

    async createUploadUrl(key, options) {
      check(key);
      return {
        url: `memory://upload/${key}?len=${options.contentLength}`,
        method: "PUT",
        headers: {
          "Content-Type": options.contentType,
          "Content-Disposition": options.contentDisposition,
          "Cache-Control": options.cacheControl,
        },
        expiresAt: new Date(Date.now() + 60_000),
      };
    },

    async createDownloadUrl(key) {
      check(key);
      return `memory://download/${key}`;
    },

    async head(key) {
      const object = objects.get(key);
      return object ? { size: object.body.byteLength } : null;
    },

    async get(key, options = {}) {
      const object = objects.get(key);
      if (!object) return null;
      if (options.maxBytes !== undefined && object.body.byteLength > options.maxBytes) throw new Error("Stored object is larger than allowed");
      return object.body;
    },

    async put(key, body, headers) {
      check(key);
      objects.set(key, { body, headers });
    },

    async delete(key) {
      objects.delete(key);
    },

    async simulateUpload(target, body) {
      const url = new URL(target.url);
      const key = url.pathname.replace(/^\/+/, "");
      objects.set(key, {
        body,
        headers: {
          contentType: target.headers["Content-Type"],
          contentDisposition: target.headers["Content-Disposition"],
          cacheControl: target.headers["Cache-Control"],
        },
      });
    },
  };
}
