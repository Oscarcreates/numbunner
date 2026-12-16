import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // Local only: lets the Expo web preview (localhost:8081) call the app API. Phones don't need CORS.
  ...(process.env.NODE_ENV === "development"
    ? {
        async headers() {
          return [
            {
              source: "/api/m/:path*",
              headers: [
                { key: "Access-Control-Allow-Origin", value: "http://localhost:8081" },
                { key: "Access-Control-Allow-Headers", value: "Authorization, Content-Type, Accept" },
                { key: "Access-Control-Allow-Methods", value: "GET, POST, DELETE, OPTIONS" },
              ],
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
