import type { NextConfig } from "next";
import { LEGACY_EDITOR_REDIRECTS } from "./src/lib/studio/constants/editor-href.constant";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [...LEGACY_EDITOR_REDIRECTS, { source: "/series", destination: "/stories", permanent: false }];
  },
  async headers() {
    // Service worker không được cache để bản mới có hiệu lực ngay (khuyến nghị của hướng dẫn PWA Next.js).
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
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
