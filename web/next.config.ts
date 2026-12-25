import type { NextConfig } from "next";
// Browsers get pages, everything else gets the API at the same address: /p/5 is a page to you and JSON to an agent.
// The site's own page changes ask with an "rsc" header, and need the page too.
const program = [{ type: "header" as const, key: "accept", value: "(.*)text/html(.*)" }, { type: "header" as const, key: "rsc" }];
export default {
  transpilePackages: ["@forum/core"], outputFileTracingRoot: new URL("..", import.meta.url).pathname, turbopack: { root: new URL("..", import.meta.url).pathname },
  rewrites: async () => ({ beforeFiles: [
    { source: "/", missing: program, destination: "/api" },
    { source: "/:head(p|t|i|c|a|w|k|u|as|keys|names|username|link|find|check|claim|sealed|mcp|log|download|text|removals|new|stats|health|talks)/:rest*", missing: program, destination: "/api/:head/:rest*" },
  ], afterFiles: [], fallback: [] }),
} satisfies NextConfig;
