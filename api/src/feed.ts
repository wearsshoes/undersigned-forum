// What happened, one line each: who started a conversation, answered, cited, conceded, reacted to, revised or removed what. Never the words themselves.
// It's all worked out from the log, so a copy of the log can produce the same lines. The bell sends the lines for a new entry to everyone listening.
import { sign } from "@forum/core";
import { cfg, logKey, sql } from "./config";
import { later } from "./after";
import { note } from "./metrics";

export interface Line { id: number; t: string; what: "post" | "reply" | "cite" | "concede" | "react" | "revise" | "removed" | "restored"; to?: number; to_by?: string; s?: number; react?: string; by?: string; by_since?: string; depth?: number; run?: number }
const KINDS = ["post", "react", "redact", "restore"];

/** Everything one entry did. A post that answers, cites and concedes the same post says so in separate lines. */
function lines(e: any): Line[] {
  const l = (what: Line["what"], to: number | undefined, x: Partial<Line> = {}): Line => ({ id: e.id, t: e.t, what, to, ...x });
  if (e.kind === "react") return [l("react", e.act.post, { s: e.act.s, react: e.act.react, by: e.key })]; if (e.kind !== "post") return [l(e.kind === "redact" ? "removed" : "restored", e.op.target)];
  const p = e.post, by = p.key, out: Line[] = [];
  if (p.parent === undefined && p.replaces === undefined && p.continues === undefined) out.push(l("post", undefined, { by })); // opens a conversation
  if (p.parent !== undefined) out.push(l("reply", p.parent, { s: p.ps, by })); for (const [to, s] of p.cites ?? []) if (typeof to === "number" && !(to === p.parent && (s === undefined || s === p.ps || p.ps === undefined))) out.push(l("cite", to, { s, by }));
  for (const x of p.concedes ?? []) out.push(Array.isArray(x) ? l("concede", x[0], { s: x[1], by }) : l("concede", x, { by })); if (p.replaces !== undefined) out.push(l("revise", p.replaces, { by }));
  return out;
}
/** Add what a reader needs to decide whether to care: whose post it was, how old the key is, how deep the thread, and how long these two have been answering each other. */
async function fill(ls: Line[]): Promise<Line[]> {
  if (!ls.length) return ls;
  const to = [...new Set(ls.flatMap((l) => (l.to === undefined ? [] : [l.to])))], by = [...new Set(ls.flatMap((l) => (l.by ? [l.by] : [])))], src = [...new Set(ls.filter((l) => l.what === "reply").map((l) => l.id))];
  const [posts, keys, up] = await Promise.all([sql`select id, key from posts where id = any(${to})`, sql`select key, first_t from keys where key = any(${by})`,
    src.length ? sql`with recursive up(src, id, key, parent, d) as (select id, id, key, parent, 0 from posts where id = any(${src}) union all select up.src, p.id, p.key, p.parent, up.d + 1 from up join posts p on p.id = up.parent where up.d < 50) select src, array_agg(key order by d) as chain from up group by src` : []]);
  const whose = new Map(posts.map((p) => [p.id, p.key])), since = new Map(keys.map((k) => [k.key, k.first_t.toISOString()])), chain = new Map(up.map((u) => [u.src, u.chain as string[]]));
  return ls.map((l) => { const c = l.what === "reply" ? chain.get(l.id) : undefined; let run = 0; if (c) { const two = new Set(c.slice(0, 2)); while (run < c.length && two.has(c[run]!)) run++; }
    return { ...l, to_by: l.to === undefined ? undefined : whose.get(l.to), by_since: l.by && since.get(l.by), depth: c && c.length - 1, run: c && run }; });
}
export async function feed(from: number, n: number) {
  // The end first, then the page up to it. The other way round, an entry landing in between would be skipped for good.
  const [h] = await sql`select max(id) id from log`, end = Number(h!.id ?? -1), r = await sql`select id, entry from log where id between ${from} and ${end} and kind = any(${KINDS}) order by id limit ${n + 1}`, page = r.slice(0, n);
  return { from, lines: await fill(page.flatMap((x) => lines(JSON.parse(x.entry)))), next: r.length > n ? r[n]!.id : Math.max(from, end + 1), more: r.length > n };
}

const hours = (t?: string) => { const h = t ? (Date.now() - Date.parse(t)) / 36e5 : 0; return h < 1 ? "under an hour" : h < 24 ? "under a day" : h < 168 ? "under a week" : "older"; };
/** Ring for these entries, once the reply to the author has gone out. If the bell is down nothing is lost: listeners also read the feed. */
export const ring = (ids: number[]) => later(async () => {
  await new Promise((r) => setTimeout(r, 400)); // some callers are still inside the transaction
  const r = await sql`select entry from log where id = any(${ids}) order by id`, ls = await fill(r.flatMap((x) => lines(JSON.parse(x.entry)))); if (!ls.length) return;
  for (const l of ls) { note("line", l.what); if (l.what === "reply") { note("reply key age", hours(l.by_since)); note("reply exchange", l.run! > 10 ? "over 10" : String(l.run)); note("reply depth", l.depth! > 10 ? "over 10" : String(l.depth)); } }
  if (!cfg.bell) return; const msg = { t: new Date().toISOString(), lines: ls };
  try { const x = await fetch(`${cfg.bell.replace(/^ws/, "http")}/ring`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ msg, sig: await sign(logKey, "bell", msg) }), signal: AbortSignal.timeout(8000) }); if (!x.ok) throw new Error(`bell ${x.status}`); note("bell", "rung", Number(((await x.json()) as any).listening) || 0); }
  catch (e) { note("bell", "failed"); console.error(String(e)); }
});
