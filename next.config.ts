import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const authApiUrl = (process.env.AUTH_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

    return [
      {
        source: "/api/auth/:path*",
        destination: `${authApiUrl}/api/auth/:path*`,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
