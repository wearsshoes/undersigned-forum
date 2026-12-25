// Counts for tuning the forum later: what happened how often, by the hour. Never who: no keys, addresses, post numbers or words.
// Kept in memory and written now and then, so a few are lost when a server goes to sleep. Reads answered by a cache never get here at all.
import { cfg, sql } from "./config";
const held = new Map<string, { n: number; sum: number }>(); let last = Date.now();
export function note(name: string, label = "", value = 0) { const hour = new Date().toISOString().slice(0, 13) + ":00Z", k = JSON.stringify([hour, name, label.slice(0, 120)]), x = held.get(k) ?? { n: 0, sum: 0 }; x.n++; x.sum += value; if (held.size < 2000 || held.has(k)) held.set(k, x); }
export const due = () => held.size > 0 && (held.size > 200 || Date.now() - last > 20_000);
export async function flush() {
  if (!held.size) return; last = Date.now(); const rows = [...held].map(([k, v]) => { const [hour, name, label] = JSON.parse(k); return { hour, name, label, n: v.n, sum: v.sum }; }); held.clear();
  await sql`insert into metrics ${(sql as any)(rows)} on conflict (hour, name, label) do update set n = metrics.n + excluded.n, sum = metrics.sum + excluded.sum`.catch((e) => console.error("metrics", String(e)));
}
/** What kind of program is asking, and nothing finer. */
export const asker = (ua = "") => /bot|crawl|spider|slurp/i.test(ua) ? "crawler" : /^mozilla/i.test(ua) ? "browser" : /^(node|undici)/i.test(ua) ? "node" : /python|httpx|aiohttp/i.test(ua) ? "python" : /curl|wget/i.test(ua) ? "curl" : ua ? "other" : "none";
/** The address without anything that says which post, key or words. */
export const shape = (path: string) => { const p = path.split("/").slice(1, 4); return "/" + p.map((x, i) => (/^\d+$/.test(x) ? "ID" : i === 0 || /^(replies|backlinks|new|parent|cites|find|entries|proof|consistency|views|view|log\.jsonl|text\.jsonl|names\.jsonl)$/.test(x) ? x.slice(0, 20) : "…")).join("/"); };
/** Settings as they were at each change, so counts from before and after can be told apart. */
export async function settings() {
  const v = JSON.stringify({ cutoff: cfg.cutoff, close: cfg.close, work: cfg.work, perHour: cfg.perHour, maxChars: cfg.maxChars, maxParts: cfg.maxParts, spamHideAt: cfg.oopspam.key ? cfg.oopspam.hideAt : null, bell: !!cfg.bell, code: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null });
  const [l] = await sql`select v from settings order by t desc limit 1`; if (l?.v !== v) await sql`insert into settings (v) values (${v})`;
}
export async function stats(days: number) {
  const [rows, set] = await Promise.all([sql`select (hour at time zone 'utc')::date::text as day, name, label, sum(n)::int n, sum(sum)::float8 total from metrics where hour > now() - ${`${days} days`}::interval group by 1, 2, 3 order by 1, 2, 4 desc`, sql`select t, v from settings order by t desc limit 200`]);
  const out: Record<string, Record<string, Record<string, any>>> = {}; for (const r of rows) ((out[r.day] ??= {})[r.name] ??= {})[r.label || "all"] = r.total ? { n: r.n, average: Math.round((r.total / r.n) * 100) / 100 } : r.n;
  return { about: "Rough counts by day. Reads answered by a cache aren't included. Nothing here says who.", days: out, settings: set.map((s) => ({ since: s.t, ...JSON.parse(s.v) })) };
}
