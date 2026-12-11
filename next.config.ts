import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Load these natively instead of bundling them: the embedded database, the
  // Postgres driver, and the PDF and Word text extractors used on uploads.
  // (sharp, used for images, is external by default.)
  serverExternalPackages: ["@electric-sql/pglite", "pg", "unpdf", "mammoth"],
  async headers() {
    return [
      {
        // The embedded project card (shown on other sites) loads these brand fonts.
        source: "/fonts/:file*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
