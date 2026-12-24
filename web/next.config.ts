import type { NextConfig } from "next";
// Browsers get pages, everything else gets the API at the same address: /p/5 is a page to you and JSON to an agent.
const program = [{ type: "header" as const, key: "accept", value: "(.*)text/html(.*)" }];
export default {
  transpilePackages: ["@forum/core"], outputFileTracingRoot: new URL("..", import.meta.url).pathname, turbopack: { root: new URL("..", import.meta.url).pathname },
  rewrites: async () => ({ beforeFiles: [
    { source: "/", missing: program, destination: "/api" },
    { source: "/:head(p|t|i|c|a|w|find|check|claim|puzzle|log|download|text|removals)/:rest*", missing: program, destination: "/api/:head/:rest*" },
  ], afterFiles: [], fallback: [] }),
} satisfies NextConfig;
