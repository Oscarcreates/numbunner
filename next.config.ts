import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  async headers() {
    return [
      {
        // The offline service worker: always fetch the latest copy.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
      // Local only: lets the Expo web preview (localhost:8081) call the app API. Phones don't need CORS.
      ...(process.env.NODE_ENV === "development"
        ? [
            {
              source: "/api/m/:path*",
              headers: [
                { key: "Access-Control-Allow-Origin", value: "http://localhost:8081" },
                { key: "Access-Control-Allow-Headers", value: "Authorization, Content-Type, Accept" },
                { key: "Access-Control-Allow-Methods", value: "GET, POST, DELETE, OPTIONS" },
              ],
            },
          ]
        : []),
    ];
  },
};

export default nextConfig;
