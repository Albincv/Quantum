import type { NextConfig } from "next";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:4000";

// `npm run build:static` builds the site as plain files in out/ for
// Cloudflare, where a small Worker (cloudflare/worker.js) forwards /api to
// the API. Every other command (dev, build, start) works as before, with
// Next forwarding /api itself; a static export can do neither that nor
// image resizing, so both are switched off only for it.
const STATIC_EXPORT =
  process.env.npm_lifecycle_event === "build:static" || process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  // Dev only: also allow opening the dev server from a phone or another
  // computer on the home network (the "Network" address Next prints).
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.*.*", "10.*.*.*"],
  experimental: {
    turbopackPluginRuntimeStrategy: "forceWorkerThreads",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(STATIC_EXPORT
    ? { output: "export" as const, images: { unoptimized: true } }
    : {
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `${BACKEND_URL}/api/:path*`,
            },
          ];
        },
      }),
};

export default nextConfig;
