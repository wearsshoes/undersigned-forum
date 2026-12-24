import type { NextConfig } from "next";
const api = process.env.API_URL ?? "http://localhost:8800";
// The browser talks to the API directly in production (NEXT_PUBLIC_API_URL); this rewrite is for local use.
export default { transpilePackages: ["@forum/core"], rewrites: async () => [{ source: "/api/:path*", destination: `${api}/:path*` }] } satisfies NextConfig;
