// Writes into each cached page which scripts may run there: ours, by their fingerprints. Why: lib/csp.mjs
// Next calls this at the end of a build. It has to happen there, because Vercel's own step comes next and takes the pages as it finds them.
import { createHash } from "node:crypto"; import { readdirSync, readFileSync, writeFileSync } from "node:fs"; import { createRequire } from "node:module"; import { join } from "node:path"; import { policy } from "./lib/csp.mjs";
const load = createRequire(import.meta.url), theirs = process.env.NEXT_ADAPTER_PATH ? load(process.env.NEXT_ADAPTER_PATH) : {}, host = theirs.default ?? theirs, TOP = '<head><meta charSet="utf-8"/>', MARK = '<meta http-equiv="Content-Security-Policy"';
const stop = (/** @type {string} */ why) => { throw new Error(`The pages aren't safe to publish: ${why}`); };
/** @param {string} f */
function lock(f) {
  const page = readFileSync(f, "utf8"); if (page.includes(MARK)) return; if (page.split(TOP).length !== 2) stop(`${f} has no single place to say which scripts may run`);
  const prints = [...page.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/application\/(ld\+)?json/.test(m[1])).map((m) => `'sha256-${createHash("sha256").update(m[2]).digest("base64")}'`);
  writeFileSync(f, page.replace(TOP, () => `${TOP}${MARK} content="${policy([...new Set(prints)].join(" "))}"/>`));
}
export default {
  ...host, name: "lock-pages",
  async onBuildComplete(/** @type {any} */ build) {
    const at = join(build.distDir, "server"), files = readdirSync(at, { recursive: true }).map(String).filter((f) => f.endsWith(".html")); for (const f of files) lock(join(at, f));
    // Every page that isn't in the cache has to go through proxy.ts, or it would have no rules at all
    const cached = new Set(files.filter((f) => f.includes("/$/")).map((f) => f.split("/$").pop()?.replace(/(\/index)?\.html$/, "") || "/"));
    const pages = Object.entries(JSON.parse(readFileSync(join(build.distDir, "app-path-routes-manifest.json"), "utf8"))).filter(([k]) => k.endsWith("/page")).map(([, r]) => String(r)), listed = new Set(/source: "\/\(([^)]+)\)/.exec(readFileSync(new URL("./proxy.ts", import.meta.url), "utf8"))?.[1].split("|"));
    const loose = pages.filter((r) => !cached.has(r) && !listed.has(r.split("/")[1])); if (loose.length) stop(`${loose.join(", ")} must be in the list in proxy.ts`);
    console.log(`Locked ${files.length} cached pages (${[...cached].join(" ")}). ${pages.filter((r) => !cached.has(r)).length} more are made on request`);
    await host.onBuildComplete?.(build);
  },
};
