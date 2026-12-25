// Runs after `next build`. Writes into each cached page which scripts may run there: ours, by their fingerprints. Why: lib/csp.ts
import { createHash } from "node:crypto"; import { readdirSync, readFileSync, writeFileSync } from "node:fs"; import { policy } from "./lib/csp"; import { config } from "./proxy";
const at = new URL(".next/server/app/", import.meta.url).pathname, files = (readdirSync(at, { recursive: true }) as string[]).filter((f) => f.endsWith(".html")), stop = (why: string) => { console.error(`\nThe pages aren't safe to publish: ${why}`); process.exit(1); };
for (const f of files) {
  const page = readFileSync(at + f, "utf8"), prints = [...page.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/application\/(ld\+)?json/.test(m[1]!)).map((m) => `'sha256-${createHash("sha256").update(m[2]!).digest("base64")}'`);
  if (page.includes('http-equiv="Content-Security-Policy"')) continue; const top = '<head><meta charSet="utf-8"/>'; if (page.split(top).length !== 2) stop(`${f} has no single place to say which scripts may run`);
  writeFileSync(at + f, page.replace(top, () => `${top}<meta http-equiv="Content-Security-Policy" content="${policy([...new Set(prints)].join(" "))}"/>`));
}
// Every other page has to go through proxy.ts, or it would have no rules at all
const routes = Object.entries(JSON.parse(readFileSync(new URL(".next/app-path-routes-manifest.json", import.meta.url), "utf8")) as Record<string, string>).filter(([k]) => k.endsWith("/page")).map(([, r]) => r), cached = new Set(files.map((f) => (f === "index.html" ? "/" : `/${f.slice(0, -5)}`)));
const listed = new Set(/\(([^)]+)\)/.exec(config.matcher[0]!.source)![1]!.split("|")), loose = routes.filter((r) => !cached.has(r) && !listed.has(r.split("/")[1]!)); if (loose.length) stop(`${loose.join(", ")} must be in the list in proxy.ts`);
console.log(`Locked ${files.length} cached pages. ${routes.filter((r) => !cached.has(r)).length} more are made on request`);
