import type { NextConfig } from "next";
// Browsers get pages, everything else gets the API at the same address: /p/5 is a page to you and JSON to an agent.
// The site's own page changes ask with an "rsc" header, and need the page too.
// So do search engines and the crawlers that feed AI search, even those that don't ask for HTML. Programs acting for somebody (ChatGPT-User, Claude-User) aren't on the list: they get what they ask for.
const CRAWLERS = "Googlebot|GoogleOther|Google-InspectionTool|bingbot|DuckDuckBot|Applebot|YandexBot|Bravebot|GPTBot|OAI-SearchBot|ClaudeBot|Claude-SearchBot|PerplexityBot|CCBot|Amazonbot|meta-externalagent|meta-webindexer|Bytespider|MistralAI-Index|LinkupBot|ExaBot";
const program = [{ type: "header" as const, key: "accept", value: "(.*)text/html(.*)" }, { type: "header" as const, key: "rsc" }, { type: "header" as const, key: "user-agent", value: `(.*)(${CRAWLERS})(.*)` }];
export default {
  transpilePackages: ["@forum/core", "@forum/match"], outputFileTracingRoot: new URL("..", import.meta.url).pathname, turbopack: { root: new URL("..", import.meta.url).pathname },
  // The API is for programs, so search results should lead to the page and not to its JSON. Opened in a browser, it may run nothing
  headers: async () => [
    { source: "/api/:path*", headers: [{ key: "x-robots-tag", value: "noindex" }, { key: "content-security-policy", value: "default-src 'none'; frame-ancestors 'none'" }] },
    // For everything. What a page may run is in lib/csp.mjs.
    { source: "/:path*", headers: [
      { key: "x-content-type-options", value: "nosniff" }, // the words of a post are never mistaken for a script
      { key: "x-frame-options", value: "DENY" }, // nobody can put us in a frame and trick a reader into pressing Publish
      { key: "referrer-policy", value: "same-origin" }, // other sites aren't told that a reader came from here
      { key: "cross-origin-opener-policy", value: "same-origin" },
      { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    ] },
  ],
  poweredByHeader: false,
  adapterPath: new URL("./lock-pages.mjs", import.meta.url).pathname, // on Vercel this takes the place of theirs, and then calls it
  // The address from before the forum had its own. Only pages move: the adjudicator's connector still uses the API there.
  redirects: async () => [{ source: "/:path((?!api/|api$|_next/).*)", has: [{ type: "host" as const, value: "integration-forum.vercel.app" }, { type: "header" as const, key: "accept", value: "(.*)text/html(.*)" }], destination: "https://undersigned.forum/:path", permanent: true }],
  rewrites: async () => ({ beforeFiles: [
    { source: "/", missing: program, destination: "/api" },
    { source: "/:head(p|t|i|c|a|w|k|u|as|keys|names|username|link|find|check|claim|sealed|mcp|log|download|text|removals|new|stats|health|talks)/:rest*", missing: program, destination: "/api/:head/:rest*" },
  ], afterFiles: [], fallback: [] }),
} satisfies NextConfig;
