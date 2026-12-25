import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { etag } from "hono/etag";
import { cors } from "hono/cors";
import { b64u, badAuthor, badLang, badPen, badUsername, bodyHash, canonical, citeTargets, codeFor, consistencyProof, hex, inclusionProof, leafHash, partOf, random, REACTS, receiptLeaf, refsOf, sealFor, sign, signedPath, squash, unb64u, UNDECLARED, unhex, utf8, verify, type Body, type Envelope, type Named } from "@forum/core";
import { cfg, logKey, opKey, sql, type Tx } from "./config";
import { later } from "./after";
import { append, checkpoint, LOG, range, VIEWS } from "./log";
import { RENAMED } from "./schema"; import { matching, nearest } from "./matching";
import { fault, MAX_TITLE, titleFault } from "@forum/core/markdown";
import { feed, ring } from "./feed";
import { asker, due, flush, note, note as count, shape, stats } from "./metrics";
import { cut, first, heard, rules, opening, opens, own, pointAt, read, spoken, titled } from "./text";
import { applyAct, choices, flags, judge, viewOf, type View } from "./curate";
import { abouts, badHead, badSigned, faces, holder, keepPen, link, NOTYET as NAMELESS, open as named, profile, refusal, signature, take, unname } from "./names";
import { passages } from "./passages";
import { listed, newest, within } from "./search";
import { books, drop, people, ready as indexReady, seek } from "./seek";
import { screen } from "./spam";
import { around, details, grow, ready, roots, type Branch } from "./talks";
import { find as findWork, Unreachable, work, WORK_ID } from "./works";
import * as puzzle from "./puzzle";
import * as reports from "./reports";
import { FORMS, render, type Entry, type Feed, type Form } from "./syndicate";
import { GUIDE } from "./guide";

type Ctx = Context<{ Variables: { own: boolean } }>;
export const app = new Hono<{ Variables: { own: boolean } }>();
app.use("*", cors({ origin: "*", allowHeaders: ["content-type", "x-forum-key", "x-forum-time", "x-forum-sig"] }));
app.use("*", bodyLimit({ maxSize: 1 << 20, onError: (c) => c.json({ ok: false, why: "that request is over 1 MB" }, 413) }));
/** Anything that's the same for everyone can be answered from a cache near the reader for half a minute, without reaching us. */
const SHARED = "public, max-age=0, s-maxage=30, stale-while-revalidate=30";
app.use("*", async (c, next) => {
  await next(); if (c.res.headers.has("cache-control")) return;
  const shared = c.req.method === "GET" && c.res.status === 200 && !c.get("own"); c.header("cache-control", shared ? SHARED : "no-store"); c.header("vary", "accept"); // the same address is a page to a browser
});
app.use("*", async (c, next) => {
  await next(); const p = shape(c.req.path); if (c.res.status !== 404) note("request", `${c.req.method} ${p}`); note("asker", asker(c.req.header("user-agent"))); if (c.res.status >= 500) note("broken", p);
  if (due()) later(flush);
});
/** Count calls, roughly: each copy of the server reports every 25. Search goes first when the month's allowance runs low, everything when it's nearly gone. */
let since = 0, used = 0, month = "";
app.use("*", async (c, next) => {
  const now = new Date().toISOString().slice(0, 7); if (now !== month) { month = now; used = 0; }
  if (++since >= 25) { const n = since; since = 0; const [u] = await sql`insert into usage values (${now}, ${n}) on conflict (month) do update set calls = usage.calls + ${n} returning calls`.catch(() => []); used = u?.calls ?? used; }
  const at = used / cfg.callsPerMonth, p = c.req.path;
  if (at >= 1 && p !== "/tick") return c.json({ ok: false, why: "the forum has used up its hosting allowance until the first of next month" }, 503);
  if (at >= 0.7 && (p === "/find" || p === "/search")) return c.json({ ok: false, why: "search is off until the first of next month, to keep reading and posting open" }, 503);
  return next();
});
/** Once in each copy of the server: see RENAMED in schema.ts. If it fails, the next request tries again. */
let renamed: Promise<unknown> | undefined;
app.use("*", async (_, next) => { await (renamed ??= sql.unsafe(RENAMED).simple().catch((e) => { renamed = undefined; throw e; })); return next(); });
app.onError((e, c) => { console.error(e); return c.json({ ok: false, why: "something broke on our side" }, 500); });

// ---------- helpers ----------
const refuse = (c: Ctx, why: string, extra: object = {}) => (c.set("own", true), c.json({ ok: false, why, ...extra })); // never cached, because it may be out of date in a second.  200 on purpose: agents' tools often hide error pages
const reject = (c: Ctx, why: string, code: 400 | 401 | 409 | 422 | 429 = 422) => c.json({ ok: false, why }, code);
const int = (x: string | undefined, d: number, max: number) => { const n = Number(x); return x === "all" ? max : Number.isInteger(n) && n > 0 ? Math.min(n, max) : d; };
const idOf = (x: string) => (/^\d{1,12}$/.test(x) ? Number(x) : null);
const ranges = (x?: string) => { // "3-6,8" -> [3,4,5,6,8]
  if (!x) return null; const out = new Set<number>();
  for (const p of x.split(",")) { const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(p.trim()); if (!m) continue; for (let i = +m[1]!; i <= Math.min(+(m[2] ?? m[1]!), +m[1]! + 200); i++) out.add(i); }
  return out.size ? [...out] : null;
};
const WORK = /^w:(Q\d{1,12}|OL\d{1,12}W)(?::([a-z0-9.-]{1,16}))?$/;
const isKey = (k: unknown): k is string => typeof k === "string" && /^[A-Za-z0-9_-]{43}$/.test(k);
const isSig = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{86}$/.test(x); // strict: a loose decoder would let text into the permanent log
const isHash = (h: unknown): h is string => typeof h === "string" && /^[0-9a-f]{64}$/.test(h);

/** Optional signed GET. Returns the key, "" if unsigned, or null if the signature is bad. */
async function reader(c: Ctx): Promise<string | null> {
  const key = c.req.header("x-forum-key"); if (!key) return ""; c.set("own", true);
  const t = c.req.header("x-forum-time") ?? "", u = new URL(c.req.url);
  if (Math.abs(Date.now() - Date.parse(t)) > 300_000 || Number.isNaN(Date.parse(t))) return null;
  return (await verify(key, "get", { path: signedPath(u.pathname + u.search), t }, c.req.header("x-forum-sig") ?? "")) ? key : null;
}
type Post = Record<string, any>;
const post = async (id: number): Promise<Post | undefined> => (await sql`select * from posts where id=${id}`)[0];
/** A post's fingerprint is its leaf in the log: id, time, author and content. Forks agree on it up to the split and never after. */
const fpOf = async (id: number, tx: Tx = sql) => hex(new Uint8Array((await tx`select leaf from log where id=${id}`)[0]!.leaf));
const bodyOf = async (id: number): Promise<{ body: Body; salt: Uint8Array } | null> => {
  const [r] = await sql`select body, salt from bodies where id=${id} and state='public'`;
  return r ? { body: JSON.parse(r.body), salt: new Uint8Array(r.salt) } : null;
};
const numbered = (s: string[]) => Object.fromEntries(s.map((x, i) => [i + 1, x]));

/** What others grant about this post: all of it, or sentence by sentence. Only what their latest version says; the log keeps the rest. */
const concessions = (rows: [number, number | null][] | null) => { const whole = (rows ?? []).filter((r) => r[1] === null).map((r) => r[0]), part: Record<number, number[]> = {}; for (const [id, s] of rows ?? []) if (s !== null) (part[s] ??= []).push(id); return { conceded_by: whole.length ? whole : undefined, conceded_s: Object.keys(part).length ? part : undefined }; };

/** What a post cites: posts by number, then books. From its own text, where every quote is, even two from one chapter. */
const citesOf = (b: Body, known: Iterable<any> = []) => { const w = new Map([...known].map((x) => [x.id, x])), rank = (t: number | string) => (typeof t === "number" ? t : Infinity); return b.cites?.length ? [...b.cites].sort((x, y) => (rank(x.to) === rank(y.to) ? 0 : rank(x.to) - rank(y.to)) || (typeof x.to === "string" && typeof y.to === "string" ? (x.to < y.to ? -1 : x.to > y.to ? 1 : 0) : (x.s ?? 0) - (y.s ?? 0))).map((c) => { const k = typeof c.to === "string" ? w.get(c.to.split(":")[1]) : undefined; return { to: c.to, s: c.s, title: k?.title as string | undefined, author: (k?.author ?? undefined) as string | undefined, quote: c.quote }; }) : undefined; };
/** One post, the same for every reader. Every reading of a post goes through here. */
async function serve(p: Post) {
  const [b, extra, known] = await Promise.all([
    bodyOf(p.id),
    sql`select (select min(id) from posts where continues=${p.id} and key=${p.key}) as next, (select max(id) from posts where replaces=${p.id}) as newer,
        (select count(*) from posts where thread=${p.thread}) as parts, (select count(*) from posts where thread=${p.thread} and id<=${p.id}) as part,
        (select json_agg(json_build_array(src, s) order by src, s) from edges e join posts q on q.id=e.src and q.state='public' where dst=${p.id} and kind='concedes' and not exists (select 1 from posts n where n.replaces=e.src and n.state='public')) as conceded_by,
        (select json_agg(case when s is null then to_json(dst) else json_build_array(dst, s) end order by dst, s) from edges where src=${p.id} and kind='concedes') as concedes,
        (select key from claims where post=${p.id}) as claimed,
        (select json_agg(x) from (select a.name as from, l.list, l.log as by_entry, (select (r->>'about')::bigint from jsonb_array_elements(coalesce(a.preset, '[]')) r where r->>'list'=l.list and coalesce(r->>'of', a.key)=a.key and r ? 'about' limit 1) as about from list_items l join curators a on a.key=l.owner where l.post=${p.id} order by l.log limit 50) x) as lists,
        (select entry from log where id=${p.redaction ?? -1}) as redaction`,
    sql`select distinct w.id, w.title, w.author from edges join works w on w.id = split_part(work, ':', 2) where src=${p.id} and kind='cite'`,
  ]);
  const x = extra[0]!;
  if (!b) {
    const r = x.redaction ? JSON.parse(x.redaction) : null;
    return { id: p.id, fp: await fpOf(p.id), t: p.t, redacted: r ? { by_entry: r.id, action: r.op.action, grounds: r.op.grounds, issued_by: r.op.by } : true, hash: p.hash, replies: p.replies, cited_by: p.cited };
  }
  // Every version by the same author, oldest first. A reply always answers one exact version, so each keeps its own count.
  const versions = p.replaces || x.newer ? await sql`with recursive v(id) as (select ${p.id}::bigint union select q.id from posts q, v where q.replaces=v.id or q.id=(select replaces from posts where id=v.id)) select id, t, replies, state from posts where id in (select id from v) order by id` : [];
  const code = codeFor(p.id, b.salt, p.hash);
  const parts = Number(x.parts), { claimed_username, ...signed } = await signature(p as any, x.claimed);
  return {
    id: p.id, fp: await fpOf(p.id), t: p.t, by: p.key, ...signed, author: b.body.author ?? UNDECLARED, claimed_by: x.claimed ?? undefined, claimed_username, title: b.body.title, lang: b.body.lang, s: numbered(cut(b.body.text, p.ends)),
    markup: p.splitter !== "s1" ? "markdown" : undefined, parent: p.parent ?? undefined, parent_s: p.ps ?? undefined,
    cites: citesOf(b.body, known),
    thread: parts > 1 ? { root: p.thread, part: Number(x.part), of: parts, next: x.next ? Number(x.next) : undefined } : undefined,
    replaces: p.replaces ?? undefined, replaced_by: x.newer ? Number(x.newer) : undefined, versions: versions.length ? versions.map((v) => ({ id: v.id, t: v.t, replies: v.replies, removed: v.state === "redacted" || undefined })) : undefined, ...concessions(x.conceded_by), concedes: x.concedes ?? undefined, point: b.body.point ? pointAt(heard(JSON.stringify(b.body), p as any), b.body.text, b.body.point) || undefined : undefined,
    replies: p.replies, cited_by: p.cited, on_lists: (x.lists as any[] | null)?.map(({ about, ...l }) => (about ? { ...l, about } : l)),
    code, react: `/p/${p.id}/replies?r=${code}:REACT[:sentence[:KEY:SIG]]`,
  };
}

/**
 * r=CODE:react[:sentence[:KEY:SIG]], comma separated. May ride on any request.
 * Any react opens the replies. It's counted and recorded only when signed by a key that has posted, because keys are free and posts aren't.
 */
async function applyReacts(c: Ctx): Promise<{ ok: Set<number>; note?: string }> {
  const ok = new Set<number>(); let note: string | undefined;
  for (const item of (c.req.query("r") ?? "").split(",").filter(Boolean).slice(0, 10)) {
    const [code = "", react, s, by, sig] = item.split(":"), id = idOf(code.split(".")[0] ?? ""), p = id === null ? undefined : await post(id), b = p && (await bodyOf(p.id));
    if (!p || !b || code !== codeFor(p.id, b.salt, p.hash)) { note = `${code} isn't a post's code. GET /p/ID gives you the code`; continue; }
    if (!react) { note = `add a react: r=${code}:none is fine`; continue; }
    if (!(react in REACTS)) { note = `no react called "${react}". Choose one of: ${Object.keys(REACTS).join(", ")}`; continue; }
    const n = s && /^\d{1,3}$/.test(s) && +s >= 1 && +s <= p.ends.length ? +s : undefined;
    if (react === "deny" && !n) { note = `say which sentence is the premise you deny, like r=${code}:deny:1`; continue; }
    if (by !== undefined) {
      c.set("own", true);
      if (!isKey(by) || !isSig(sig) || !(await verify(by, "react", { post: p.id, at: await fpOf(p.id), react, s: n }, sig))) { note = "that react's signature doesn't check out"; continue; }
      if (!(await sql`select 1 from keys where key=${by} and posts > 0`).length) note = "your react opened the replies but isn't counted, because that key hasn't posted yet";
      else if (react !== "none") { let entry: number | undefined; await sql.begin(async (tx) => { // one per key and post, for good
        const [ins] = await tx`insert into reacts (post, react, s, key) values (${p.id}, ${react}, ${n ?? null}, ${by}) on conflict do nothing returning id`;
        if (!ins) return;
        const e = await append(tx, "react", { act: { post: p.id, at: await fpOf(p.id, tx), react, s: n }, key: by, sig });
        await tx`update reacts set log=${e.id} where id=${ins.id}`; entry = e.id;
      }); if (entry !== undefined) ring([entry]); }
    }
    ok.add(p.id); count(by === undefined ? "react, unsigned" : "react, signed", react);
  }
  return { ok, note };
}
/** Someone who signs the request and has a counted react on this post doesn't need a code. */
const reacted = async (id: number, who: string, ok: Set<number>) => ok.has(id) || (!!who && (await sql`select 1 from reacts where post=${id} and key=${who}`).length > 0);
const gate = (c: Ctx, p: Post, note?: string) => refuse(c, note ?? "react to this post first, then you can see what others said", {
  replies: p.replies, cited_by: p.cited, do: `GET /p/${p.id} and take its code, then ${new URL(c.req.url).pathname}?r=CODE:REACT`, reacts: REACTS });

async function start(c: Ctx, id: string) { // answers can only be cached if nothing here depends on who asks
  const who = await reader(c); if (who === null) return { err: reject(c, "that signature doesn't check out", 401) };
  const n = idOf(id), p = n === null ? undefined : await post(n), r = await applyReacts(c);
  if (!p) return { err: refuse(c, `no post ${id}`) };
  return { who, p, ...r };
}

// ---------- reading ----------
app.get("/", (c) => c.text(GUIDE));
app.get("/p/:id", async (c) => {
  const s = await start(c, c.req.param("id")); if (s.err) return s.err;
  const want = (c.req.query("with") ?? "").split(",").filter(Boolean).map((x) => x.split(":")), withs: Record<string, unknown> = {};
  const out = await serve(s.p); let receipt: string | undefined;
  if (c.req.query("receipt") === "1") { // proof of this reading, for whoever wants it. Kept for good, so only for keys that have posted
    if (!s.who || !(await sql`select 1 from keys where key=${s.who} and posts > 0`).length) return refuse(c, "receipts are for signed requests from keys that have posted");
    receipt = `${s.p.id}.${b64u(random(16))}`; await sql`insert into receipts (leaf, post, key) values (${Buffer.from(unhex(receiptLeaf(receipt, s.p.hash, s.who)))}, ${s.p.id}, ${s.who})`;
  }
  for (const [k, n] of want) {
    if (k === "parent" && s.p.parent) { const q = await post(s.p.parent); if (q) withs.parent = await serve(q); }
    if (k === "cites") {
      const ids = (await sql`select distinct dst from edges where src=${s.p.id} and kind='cite' and dst is not null order by dst limit ${int(n, 3, 5)}`).map((r) => r.dst);
      withs.cites = await Promise.all(ids.map(async (i) => serve((await post(i))!)));
    }
    if (k === "replies" || k === "backlinks") withs[k!] = { ok: false, why: "react first", do: `/p/${s.p.id}/${k}?r=CODE:REACT` };
  }
  return c.json({ ...out, receipt, with: want.length ? withs : undefined, note: s.note });
});
app.get("/p/:id/parent", async (c) => {
  const s = await start(c, c.req.param("id")); if (s.err) return s.err;
  const q = s.p.parent ? await post(s.p.parent) : null; return q ? c.json(await serve(q)) : refuse(c, "this post isn't a reply");
});
app.get("/p/:id/cites", async (c) => {
  const s = await start(c, c.req.param("id")); if (s.err) return s.err;
  const b = await bodyOf(s.p.id); return c.json({ of: s.p.id, cites: (b && citesOf(b.body)?.slice(0, int(c.req.query("n"), 10, 100))) ?? [] });
});

const level = (x: string) => x.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
const trim = (x: string, n = 140) => { const y = squash(x); return y.length > n ? y.slice(0, n - 1).replace(/[\s,;:]+\S*$/, "") + "…" : y; };
const order = (sort: string) => sort === "new" ? sql`p.id desc` : sort === "random" ? sql`p.r, p.id` : sql`p.cited desc, p.r, p.id`;
/** Random order starts at the seed's place on the 0..1 line, and goes round. */
const spot = (pg: { seed: string }) => parseInt(pg.seed, 16) / 0x1000000;
const page = (c: Ctx) => {
  if (!c.req.query("next")) note("order", ({ new: "new", cited: "cited", random: "random", active: "active" } as Record<string, string>)[c.req.query("sort") ?? ""] ?? "not given"); if (c.req.query("hits")) note("sentence filter"); const sort = ["cited", "random"].includes(c.req.query("sort") ?? "") ? c.req.query("sort")! : "new", [seed, off] = (c.req.query("next") ?? "").split(".");
  return { sort, n: int(c.req.query("n"), 5, 50), seed: seed && /^[0-9a-f]{6}$/.test(seed) ? seed : hex(random(3)), off: Math.min(Number(off) || 0, 1e6) };
};
const more = (c: Ctx, seed: string, off: number | null) => { if (off === null) return undefined; const u = new URL(c.req.url); const r = u.searchParams.get("r")?.split(",").map((x) => x.split(":").slice(0, 2).join(":")).join(","); if (r) u.searchParams.set("r", r); u.searchParams.set("next", `${seed}.${off}`); return u.pathname + decodeURIComponent(u.search); };
const without = (c: Ctx) => { const u = new URL(c.req.url); u.searchParams.delete("next"); u.searchParams.set("view", "none"); return u.pathname + decodeURIComponent(u.search); };

/**
 * Walk a list in order, keeping what the chosen preset lets through and counting what it leaves out and why.
 * Looks at 2,000 posts at most per request, then says where it stopped.
 */
async function sift(c: Ctx, view: View, pg: ReturnType<typeof page>, fetch: (extra: any, limit: number, off: number) => Promise<any>) {
  const kept: any[] = [], out: Record<string, number> = {}; let off = pg.off, seen = 0, end = false;
  while (seen < 2000 && !end && kept.length < pg.n) {
    const size = view.rules.length ? 250 : pg.n + 1, rows = await fetch(flags(view), size, off); end = rows.length < size;
    for (const r of rows) { if (kept.length === pg.n) { end = false; break; } off++; seen++; const why = view.rules.findIndex((_, i) => r[`f${i}`] !== "ok"); if (why < 0) kept.push(r); else { const k = r[`f${why}`] === "wait" ? "not compared yet" : view.labels[why]!; out[k] = (out[k] ?? 0) + 1; } }
  }
  const left = Object.values(out).reduce((x, y) => x + y, 0);
  return { kept, next: end ? null : off, info: view.name === "none" ? { view: "none" } : { view: view.name, pinned: pg.off ? undefined : view.pinned, ...(c.req.query("count") === "1" ? { looked_at: seen, left_out: left ? out : 0 } : {}) } };
}

async function inbound(c: Ctx, kind: "reply" | "cite") {
  const s = await start(c, c.req.param("id")!); if (s.err) return s.err;
  if (!(await reacted(s.p.id, s.who, s.ok))) return gate(c, s.p, s.note);
  const pg = page(c), hits = ranges(c.req.query("hits"));
  const view = await viewOf(c.req.query("view")); note("view", view ? view.name : "not chosen"); if (!view) return refuse(c, "choose whose view to use, or none", { choices: await choices(c.req.url) });
  const { kept, next, info } = await sift(c, view, pg, (extra, limit, off) => sql`select p.*, e.hits, b.body ${extra} from posts p join (select src, (array_agg(hits))[1] hits from edges where dst=${s.p.id} and kind=${kind} group by src) e on e.src=p.id left join bodies b on b.id=p.id and b.state='public'
    where p.state='public' ${hits ? sql`and exists (select 1 from jsonb_array_elements(e.hits) h where (h->>1)::int = any(${hits}))` : sql``}
    order by ${pg.sort === "random" ? sql`p.r < ${spot(pg)},` : sql``} ${order(pg.sort)} limit ${limit} offset ${off}`);
  const re = await sql`select react, count(*)::int n from reacts where post=${s.p.id} and log is not null group by react order by 2 desc, 1`;
  const dst = await sql`select body from bodies where id=${s.p.id} and state='public'`, theirs = dst[0] ? heard(dst[0].body, s.p as any).flatMap((u, i) => (own(u) ? [i + 1] : [])) : [];
  const face = await faces(kept.filter((r) => r.body) as any), items = kept.map((r) => {
    const us = r.body ? heard(r.body, r as any) : [], said = r.body ? (JSON.parse(r.body) as Body) : undefined, n = said?.point ? pointAt(us, said.text, said.point) : 0;
    const base = { id: r.id, by: r.key, ...face(r as any), title: said?.title, lang: said?.lang, replies: r.replies, cited_by: r.cited, point: n ? { s: n, text: trim(us[n - 1]!.text, 240) } : undefined };
    if (!r.hits || !r.body) return { ...base, hits: null, start: r.body ? trim(opening(us)) : undefined, note: "not compared yet" };
    const h: Record<number, number> = {}, points = (r.hits as number[][]).filter((x) => x[0] === 0).map((x) => x[1]); for (const [a, b] of r.hits as number[][]) if (a) h[a] ??= b!;
    const adds = us.filter((u, i) => own(u) && !(i + 1 in h)).map((u) => u.text), hit = new Set((r.hits as number[][]).map((x) => x[1]));
    return { ...base, points_at: points.length ? points : undefined, hits: h, skips: theirs.filter((i) => !hit.has(i)), adds: [...adds.filter((x) => x.split(/\s+/).length > 7), ...adds.filter((x) => x.split(/\s+/).length <= 7)].slice(0, 2).map((x) => trim(x)), more_adds: Math.max(0, adds.length - 2) || undefined };
  });
  return c.json({ of: s.p.id, ...info, everything: view.name === "none" ? undefined : without(c), sort: pg.sort, reacts: Object.fromEntries(re.map((r) => [r.react, r.n])), note: s.note, [kind === "reply" ? "replies" : "backlinks"]: items, next: more(c, pg.seed, next) });
}
app.get("/p/:id/replies", (c) => inbound(c, "reply"));
app.get("/p/:id/backlinks", (c) => inbound(c, "cite"));

/** What do the posts that engage these sentences bring in that this post doesn't have? */
app.get("/p/:id/new", async (c) => {
  const s = await start(c, c.req.param("id")); if (s.err) return s.err;
  if (!(await reacted(s.p.id, s.who, s.ok))) return gate(c, s.p, s.note);
  const hits = ranges(c.req.query("hits")), n = int(c.req.query("n"), 10, 50);
  const src = sql`(select distinct e.src from edges e join posts q on q.id=e.src and q.state='public' where e.dst=${s.p.id} and e.kind in ('reply','cite') ${hits ? sql`and exists (select 1 from jsonb_array_elements(e.hits) h where (h->>1)::int = any(${hits}))` : sql``})`;
  const [m] = await sql`select count(*)::int n from ${src} x`;
  const ks = await sql`select c.id, c.name, count(distinct p.key)::int authors, count(distinct p.id)::int posts, bool_or(t.n = 0) as thesis,
      (array_agg(distinct p.id))[1:3] as some from tags t join concepts c on c.id=t.concept join posts p on p.id=t.post
    where t.post in ${src} and t.concept not in (select concept from tags where post=${s.p.id}) group by 1, 2 order by 3 desc, thesis desc, 4 desc, 2 limit ${n}`;
  const un = await sql`select st.post, st.n from sents st where st.post in ${src} and not exists (select 1 from tags t where t.post=st.post and t.n=st.n)
      and not exists (select 1 from edges e, jsonb_array_elements(e.hits) h where e.src=st.post and e.dst=${s.p.id} and (h->>0)::int=st.n) order by md5(st.post::text || st.n) limit 5`;
  const unnamed = (await Promise.all(un.map(async (u) => { const b = await bodyOf(u.post), q = await post(u.post); return b && q ? { id: u.post, s: u.n, text: trim(heard(JSON.stringify(b.body), q as any)[u.n - 1]!.text, 200) } : null; }))).filter(Boolean);
  return c.json({ of: s.p.id, hits: hits ?? "any", matched: m!.n, keywords: ks.map((k) => ({ concept: k.id, name: k.name, authors: k.authors, posts: k.posts, as: k.thesis ? "thesis" : "aside", some: k.some.map(Number) })), unnamed });
});

/** A thread is a list of posts, so each part has its own code. */
app.get("/t/:id", async (c) => {
  const s = await start(c, c.req.param("id")); if (s.err) return s.err;
  const from = int(c.req.query("from"), 1, 1e4), n = int(c.req.query("n"), 10, 10);
  const rows = await sql`select * from posts where thread=${s.p.thread} order by id limit ${n + 1} offset ${from - 1}`;
  return c.json({ thread: s.p.thread, parts: await Promise.all(rows.slice(0, n).map((p) => serve(p))), next: rows.length > n ? `/t/${s.p.thread}?from=${from + n}` : undefined });
});

const brief = (r: any, face: object) => ({ id: r.id as number, by: r.key, ...face, title: titled(r.body), lang: spoken(r.body), start: trim(heard(r.body, r).map((u) => u.text).join(" "), 80), about: r.about?.slice(0, 3) ?? undefined, reply_to: r.parent ?? undefined, replies: r.replies, cited_by: r.cited });
/** Ways in. Lists give ids and something to choose by, never whole posts. */
async function list(c: Ctx, where: any, head: object = {}) {
  const pg = page(c);
  const view = await viewOf(c.req.query("view")); note("view", view ? view.name : "not chosen"); if (!view) return refuse(c, "choose whose view to use, or none", { ...head, choices: await choices(c.req.url) });
  const from = sql`from posts p join bodies b on b.id=p.id and b.state='public' where p.state='public' and ${where}`, read = (extra: any, which: any, limit: number, off: number) => sql`select p.*, b.body, (select json_agg(c.name order by t.d) from tags t join concepts c on c.id=t.concept where t.post=p.id and t.n=0) about ${extra}
    ${from} ${which} order by ${order(pg.sort)} limit ${limit} offset ${off}`;
  const { kept, next, info } = await sift(c, view, pg, (extra, limit, off) => pg.sort !== "random" ? read(extra, sql``, limit, off) : around((which, n, skip) => read(extra, sql`and ${which}`, n, skip), async (which) => (await sql`select count(*)::int n ${from} and ${which}`)[0]!.n, sql`p.r`, spot(pg), limit, off));
  const face = await faces(kept as any); return c.json({ ...head, ...info, everything: view.name === "none" ? undefined : without(c), sort: pg.sort, posts: kept.map((r) => brief(r, face(r))), next: more(c, pg.seed, next) });
}
app.get("/i", (c) => list(c, c.req.query("roots") === "1" ? sql`p.parent is null and p.id=p.thread` : sql`p.id=p.thread`));
/** Conversations: posts that answer nothing, each with the replies under it, in reading order. Opening words only, as in every list. */
async function tell(bs: Branch[], view: View, url: (id: number, before: number | true) => string, says = 0) {
  const quote = (r: any) => { const n = r.said === r.parent ? r.said_s : r.ps; return n && r.up_body ? trim(heard(r.up_body, { ends: r.up_ends, splitter: r.up_splitter })[n - 1]?.text ?? "", 160) || undefined : undefined; };
  const rows = await details(bs, says > 0), at = new Map(rows.map((r) => [r.node as number, r])), face = await faces(rows.filter((r) => r.id && r.body) as any);
  return bs.map((b) => {
    const posts: object[] = [], shown = (x: Branch["head"]) => x.face ?? x.newest ?? x.id, by = new Map(b.nodes.map((x) => [x.id, x])), top = at.get(b.head.id)!;
    const tell = (x: Branch["head"], depth: number) => {
      const r = at.get(x.id)!, up = x.up === null ? undefined : shown(by.get(x.up)!), left = b.more.get(x.id), vs = r.versions as number[];
      posts.push({ id: shown(x), depth, ...(x.face && r.body ? { by: r.key, ...face(r as any), title: titled(r.body), lang: spoken(r.body), start: trim(first(r.body, r as any), 80), about: r.about?.slice(0, 3) ?? undefined, ...(says && { t: r.t, says: opens(r.body, r as any, says).map((x) => trim(x, 600)), on: quote(r), concedes: r.concedes ?? undefined }) } : x.why ? { left_out: x.why } : { removed: true }),
        reply_to: r.parent ?? undefined, reply_to_s: (r.said === r.parent ? r.said_s ?? undefined : r.ps ?? undefined), under: up !== undefined && up !== r.parent ? up : undefined,
        replies: x.kids, cited_by: x.cited, more_parts: r.parts || undefined, versions: vs.length > 1 ? vs : undefined, more: left, next: left ? url(x.id, b.next.get(x.id)!) : undefined });
      for (const k of b.nodes) if (k.up === x.id) tell(k, depth + 1);
    };
    tell(b.head, 0); return { id: shown(b.head), in: top.root === b.head.id ? undefined : top.root as number, total: top.root === b.head.id ? top.n as number : undefined, latest: top.last as number ?? undefined, posts };
  });
}
const NOTYET = "conversations are being put in order after an update. Try again in a minute, or read the plain list";
const below = (view: View, each: number, says = 0) => (id: number, before: number | true) => `/talks/${id}?view=${encodeURIComponent(view.name)}${each > 1 && each < 30 ? `&each=${each}` : ""}${says ? `&says=${says}` : ""}${before === true ? "" : `&before=${before}`}`;
app.get("/talks", async (c) => {
  const pg = { ...page(c), n: int(c.req.query("n"), 10, 10) }, q = c.req.query("sort") ?? "", sort = ["new", "cited", "random"].includes(q) ? q : "active", each = int(c.req.query("each"), 30, 30), says = int(c.req.query("says"), 0, 400);
  const view = await viewOf(c.req.query("view")); if (!view) return refuse(c, "choose whose view to use, or none", { choices: await choices(c.req.url) }); if (!(await ready())) return refuse(c, NOTYET, { do: `/i?view=${view.name}` });
  const kept: Branch[] = [], out: Record<string, number> = {}; let off = pg.off, end = false, looked = 0, tried = 0;
  while (kept.length < pg.n && !end && tried < 100) { // a view can turn down whole conversations. Look at 100 at most, then say where it stopped
    const size = view.rules.length ? pg.n * 2 : pg.n, rows = await roots(sort, spot(pg), size + 1, off); end = rows.length <= size;
    for (const b of await grow(rows.slice(0, size).map((r) => r.post), view, each)) {
      if (kept.length === pg.n) { end = false; break; } off++; tried++; looked += b.looked; for (const [k, v] of Object.entries(b.out)) out[k] = (out[k] ?? 0) + v; if (b.head.keep) kept.push(b);
    }
  }
  const count = view.name !== "none" && c.req.query("count") === "1" ? { looked_at: looked, left_out: Object.keys(out).length ? out : 0 } : {};
  return c.json({ view: view.name, pinned: pg.off ? undefined : view.pinned, ...count, everything: view.name === "none" ? undefined : without(c), sort, talks: kept.length ? await tell(kept, view, below(view, each, says), says) : [], next: more(c, pg.seed, end ? null : off) });
});
/** One post and what's under it. `before` goes on to older replies. */
app.get("/talks/:id", async (c) => {
  const id = idOf(c.req.param("id")), each = int(c.req.query("each"), 30, 30), says = int(c.req.query("says"), 0, 400), before = idOf(c.req.query("before") ?? "") ?? undefined;
  const view = await viewOf(c.req.query("view")); if (!view) return refuse(c, "choose whose view to use, or none", { choices: await choices(c.req.url) }); if (!(await ready())) return refuse(c, NOTYET);
  const [x] = id === null ? [] : await sql`select node from places where post=${id}`; if (!x) return refuse(c, `no post ${c.req.param("id")}`);
  const [b] = await grow([x.node], view, each, before), count = view.name !== "none" && c.req.query("count") === "1" ? { looked_at: b!.looked, left_out: Object.keys(b!.out).length ? b!.out : 0 } : {};
  return c.json({ view: view.name, ...count, everything: view.name === "none" ? undefined : without(c), ...(await tell([b!], view, below(view, each, says), says))[0] });
});
app.get("/c", async (c) => c.json({ concepts: await sql`select c.id, c.name, c.def, (select count(*)::int from tags t join posts p on p.id=t.post and p.state='public' where t.concept=c.id and t.n=0) posts from concepts c order by 4 desc, 2` }));
app.get("/c/:id", async (c) => {
  const id = idOf(c.req.param("id")), [k] = id === null ? [] : await sql`select id, name, def, link from concepts where id=${id}`;
  return k ? list(c, sql`exists (select 1 from tags t where t.post=p.id and t.concept=${id} and t.n=0)`, { concept: k }) : refuse(c, "no such concept. GET /c for the list");
});
app.get("/w", async (c) => c.json({ works: await sql`select w.id, w.title, w.author, w.year, count(distinct e.src)::int cited_by from works w join edges e on split_part(e.work, ':', 2) = w.id join posts p on p.id=e.src and p.state='public' group by 1 order by 5 desc, 2 limit 200`, more: "any work can be cited, not only these: GET /w/find?q=TITLE, ?isbn= or ?doi=" }));
app.get("/w/find", async (c) => {
  const q = squash(c.req.query("q") ?? "").slice(0, 200), isbn = c.req.query("isbn")?.slice(0, 30), doi = c.req.query("doi")?.slice(0, 200); if (!q && !isbn && !doi) return refuse(c, "give a title, an ISBN or a DOI: /w/find?q=...");
  try { const works = await findWork({ q, isbn, doi }); if (works.length) c.header("cache-control", "public, max-age=0, s-maxage=86400"); return works.length ? c.json({ works }) : refuse(c, "nothing found. Try the title, or add the work to Wikidata, which anyone can do"); } catch (e) { if (e instanceof Unreachable) return refuse(c, e.message); throw e; }
});
/** The posts that cite a book, or part of one, put together by the words they quote. `view` as everywhere, or `listed`: what search engines may list, which is what somebody sees who hasn't chosen. */
const MOST = 500;
async function quoted(c: Ctx, w: any, part: string | undefined, labels: string[]) {
  const q = c.req.query("view"), open = !q || q === "listed", view = open ? null : await viewOf(q); if (!open && !view) return refuse(c, "choose whose view to use, or none", { work: w, part, choices: await choices(c.req.url) });
  const through = async (where: any): Promise<number[]> => open ? (await listed(where, MOST)).map((p) => p.id)
    : (await sql`select p.id ${flags(view!)} from posts p where p.state='public' and ${where} order by p.id desc limit ${view!.rules.length ? 2000 : MOST}`).filter((r) => view!.rules.every((_, i) => r[`f${i}`] === "ok")).slice(0, MOST).map((r) => r.id as number);
  const citing = sql`p.id in (select src from edges where kind='cite' and work = any(${labels}))`, first = await through(citing);
  // A newer version that gets through takes the place of the older one, even if it no longer cites the book
  const later = first.length ? (await sql`with recursive v(id) as (select id from posts where replaces = any(${first}) union select p.id from v join posts p on p.replaces=v.id) select id from v`).map((r) => r.id as number).filter((x) => !first.includes(x)) : [], now = new Set(await newest([...first, ...(later.length ? await through(sql`p.id = any(${later})`) : [])])), ids = first.filter((x) => now.has(x));
  const [rows, may, [all]] = await Promise.all([sql`select p.*, b.body from posts p join bodies b on b.id=p.id and b.state='public' where p.id = any(${ids}) and p.state='public' order by p.id desc`, open ? new Set(ids) : listed(sql`p.id = any(${ids})`, MOST).then((x) => new Set(x.map((p) => p.id))), sql`select count(*)::int n from posts p where p.state='public' and ${citing}`]), face = await faces(rows as any), ours = new Set(labels);
  const quotes = rows.flatMap((r) => ((JSON.parse(r.body) as Body).cites ?? []).filter((x) => typeof x.to === "string" && ours.has(x.to)).map((x) => { const l = (x.to as string).split(":")[2]; return { post: r.id as number, part: l ? partOf(l) : undefined, quote: squash(x.quote) }; })), got = passages(quotes, (p) => (may.has(p) ? 1 : 0));
  const parts = new Map<string, Set<number>>(); for (const x of quotes) if (x.part) for (const k of within(x.part)) if (k !== part) (parts.get(k) ?? parts.set(k, new Set()).get(k)!).add(x.post);
  return c.json({ work: w, part, view: open ? "listed" : view!.name, everything: view?.name === "none" ? undefined : without(c), cited_by: all!.n, only_newest: first.length === MOST ? MOST : undefined, note: "nobody checks a quote from a book, so these are what posts say it says",
    parts: parts.size ? [...parts].map(([part, s]) => ({ part, posts: s.size })).sort((a, b) => a.part.localeCompare(b.part, "en", { numeric: true })) : undefined, passages: got.passages, rest: got.rest, posts: rows.map((r) => ({ ...brief(r, face(r as any)), listed: may.has(r.id) })) });
}
app.get("/w/:id/:part?", async (c) => {
  const { id, part: asked } = c.req.param() as { id: string; part?: string }, [w] = WORK_ID.test(id) ? await sql`select id, title, author, year from works where id=${id}` : [], part = asked && partOf(asked);
  if (!w) return refuse(c, "nobody has cited that work. GET /w for those that are, or /w/find?q=TITLE"); // chapters go by what they mean, not how they're spelled, and 3 has 3.26 in it
  const labels = (await sql`select distinct work from edges where work is not null and split_part(work, ':', 2)=${id}`).map((r) => r.work as string).filter((x) => { const l = x.split(":")[2]; return !part || (!!l && within(partOf(l)).includes(part)); });
  return c.req.query("passages") === "1" ? quoted(c, w, part, labels) : list(c, sql`p.id in (select src from edges where work = any(${labels}))`, { work: w, part });
});
/** What's public about a key: its username if it has one, the keys it says are its own, and its posts. Claimed posts count as its own. */
async function person(c: Ctx, key: string, head: object = {}) {
  const who = await profile(key); if (!who) return refuse(c, "that key hasn't posted anything");
  return list(c, sql`p.id=p.thread and (p.key=${key} or p.id in (select post from claims where key=${key}))`, { ...head, ...who });
}
app.get("/k/:key", async (c) => { const k = c.req.param("key"); return isKey(k) ? person(c, k) : refuse(c, "a key is 43 characters: /k/KEY"); });
app.get("/u/:name", async (c) => {
  const q = c.req.param("name").replace(/^@/, "").toLowerCase(), h = await holder(q); if (h) return person(c, h.key, h.current ? {} : { asked_for: h.name });
  const bad = badUsername(q); if (bad) return refuse(c, bad, { free: false }); if (!(await named())) return refuse(c, NAMELESS); const no = await refusal(sql, undefined, q.replace(/[^a-z0-9]/g, "")); return refuse(c, no ?? "nobody has that username yet", { free: !no });
});
/** Posts signed with a pen name, whoever wrote them. Counts keys and never people: one person can hold them all. */
app.get("/as/:name", async (c) => {
  const q = squash(c.req.param("name").normalize("NFC")), bad = badPen(q); if (bad) return refuse(c, bad); if (!(await named())) return refuse(c, NAMELESS);
  const [n] = await sql`select count(*)::int posts, count(distinct p.key)::int keys from names n join posts p on p.id=n.id and p.state='public' where lower(n.name)=lower(${q})`;
  return n!.posts ? list(c, sql`p.id in (select id from names where lower(name)=lower(${q}))`, { pen: q, keys: n!.keys, signed: n!.posts }) : refuse(c, "nobody has signed a post that way");
});
/** Posts that have these words or say something close, with the sentence that shows it, and the names and books they fit. */
app.get("/search", async (c) => {
  const q = squash(c.req.query("q") ?? "").slice(0, 400); if (!/[\p{L}\p{N}]/u.test(q)) return refuse(c, "give some words, or a whole sentence: /search?q=...");
  const view = await viewOf(c.req.query("view")); note("view", view ? view.name : "not chosen"); if (!view) return refuse(c, "choose whose view to use, or none", { choices: await choices(c.req.url) });
  const pg = page(c), top = pg.off === 0, how = { typing: c.req.query("typing") === "1", quick: c.req.query("quick") === "1" }, [{ rows, more: rest }, who, works] = await Promise.all([seek(q, view, pg.n, pg.off, how), top ? people(q, view) : [], top ? books(q, view) : []]), face = await faces(rows as any);
  if (top && !how.quick) note("search", rows.length || who.length || works.length ? "found" : "nothing");
  return c.json({ q, view: view.name, everything: view.name === "none" ? undefined : without(c), people: who.length ? who : undefined, works: works.length ? works : undefined,
    posts: rows.map((r) => ({ ...brief(r, face(r as any)), replaced_by: r.newer ? Number(r.newer) : undefined, match: r.match && { ...r.match, text: trim(r.match.text, 280) } })), next: more(c, pg.seed, rest ? pg.off + pg.n : null) });
});
/** The nearest sentences, however far away they are. */
app.get("/find", async (c) => {
  const q = squash(c.req.query("q") ?? "").slice(0, 400); if (q.length < 3) return refuse(c, "give a sentence to look for: /find?q=...");
  const [bits] = (await matching.embed([q])).sents, rows = await nearest(bits!, int(c.req.query("n"), 5, 20));
  return c.json({ q, near: rows.map((r) => ({ id: r.post, title: titled(r.body), lang: spoken(r.body), s: r.n, bits_apart: r.d, text: trim(heard(r.body, r as any)[r.n - 1]!.text) })) });
});

// ---------- writing ----------
/** The closest sentence here to each of yours, closest first, leaving out what isn't close. It doesn't say whether anybody has made the point: a program can't tell, and it gets worse at guessing as the forum grows. The work pays for one check and then one post of the same text. */
app.post("/check", async (c) => {
  const q = (await c.req.json().catch(() => null)) as any;
  if (!isKey(q?.key) || typeof q.text !== "string") return reject(c, "send {key, text, work}", 400);
  if (q.text.length > cfg.maxChars) return reject(c, `that's ${q.text.length} characters; the limit is ${cfg.maxChars}`);
  const by = await rules(), md = by !== "s1", sents = read(q.text, by), mine = sents.flatMap((u, i) => (own(u) ? [{ n: i + 1, text: u.text }] : [])); if (!mine.length) return reject(c, "there's nothing of your own in it"); const bad = md && fault(q.text); if (bad) return reject(c, bad);
  const paid = await puzzle.pay(q.work, q.key, q.text, sents.length, "check"); if ("why" in paid) return refuse(c, paid.why, { work: paid.work });
  const e = await matching.embed(mine.map((u) => u.text));
  const near = [];
  for (const [i, bits] of e.sents.entries()) {
    const [r] = await nearest(bits, 1);
    if (r && matching.close(r.d)) near.push({ yours: mine[i]!.n, id: r.post, title: titled(r.body), lang: spoken(r.body), s: r.n, bits_apart: r.d, text: trim(heard(r.body, r as any)[r.n - 1]!.text, 200) });
  }
  note("check, sentences with something close", "", near.length / mine.length); return c.json({ sentences: mine.length, near: near.sort((x, y) => x.bits_apart - y.bits_apart) });
});

interface Sub { post: Envelope; sig: string; salt: string; body: Body; pen?: Named }
class Bad extends Error { constructor(m: string, public code: 409 | 422 | 429 = 422) { super(m); } }
function need(ok: unknown, why: string, code?: 409 | 422 | 429): asserts ok { if (!ok) throw new Bad(why, code); }

/** Replies and citing keys that a reader could actually see. */
export async function recount(tx: Tx, ids: Iterable<number>) {
  for (const id of new Set(ids)) await tx`update posts set replies = (select count(*) from posts q where q.parent=${id} and q.state='public'),
    cited = (select count(distinct q.key) from edges x join posts q on q.id=x.src and q.state='public' where x.dst=${id} and x.kind='cite' and q.key <> posts.key) where id=${id}`;
}
export const targets = async (tx: Tx, id: number) => (await tx`select distinct dst from edges where src=${id} and dst is not null`).map((r) => r.dst as number);

const once = async (tx: Tx, body: string) => { const [r] = await tx`select id from posts where hash=${body} limit 1`; need(!r, `that exact post is already here, as post ${r?.id}`, 409); };
/** Everything that can be wrong with a post. Writes nothing. `before` is the previous part when a thread arrives at once. */
async function examine(tx: Tx, s: Sub, before?: { id: number; key: string; hash: string; thread: number }) {
  const e = s?.post, b = s?.body;
  need(e && b && typeof b.text === "string" && typeof s.salt === "string", "send {post, sig, salt, body}");
  need(e.v === 1 && e.type === "post" && isKey(e.key), "post.v must be 1, post.type \"post\", post.key a base64url Ed25519 key");
  const known = new Set(["v", "type", "key", "body", "parent", "ps", "cites", "continues", "replaces", "concedes", "head", "at", "seal", "pen"]);
  for (const k of Object.keys(e)) need(known.has(k), `unknown field post.${k}`);
  for (const k of Object.keys(b)) need(["title", "text", "cites", "seen", "point", "author", "lang"].includes(k), `unknown field body.${k}`);
  need(squash(b.text).length >= 2, "the post is empty"); need(b.text.length <= cfg.maxChars, `that's ${b.text.length} characters; the limit is ${cfg.maxChars}. Split it into a thread with POST /t`);
  need(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(b.text), "control and text-direction characters aren't allowed");
  const by = await rules(tx), bad = by !== "s1" && fault(b.text), us = read(b.text, by); need(!bad, bad || ""); need(us.some((u) => /[\p{L}\p{N}]/u.test(u.text)), "the post is empty");
  const off = b.title === undefined ? undefined : typeof b.title === "string" ? titleFault(b.title) : "title must be text"; need(!off, off || "");
  need(b.point === undefined || (typeof b.point === "string" && squash(b.point).length >= 2 && b.point.length <= 600 && pointAt(us, b.text, b.point)), "point must be words from one sentence of your own text, not a quotation");
  const tongue = b.lang === undefined ? null : badLang(b.lang); need(!tongue, tongue || "");
  const who = b.author === undefined ? null : badAuthor(b.author), pen = badSigned(e.pen, s.pen); need(!who, who || ""); need(!pen, pen || ""); need(e.pen === undefined || (await named(tx)), NAMELESS);
  let salt: Uint8Array; try { salt = unb64u(s.salt); } catch { throw new Bad("salt must be base64url"); }
  need(salt.length >= 16 && salt.length <= 64 && new Set(salt).size > 4, "salt must be 16 to 64 random bytes");
  need(bodyHash(salt, b) === e.body, "post.body doesn't match sha256(salt || canonical body)");
  need(b.seen === undefined || (Array.isArray(b.seen) && b.seen.length <= 50 && b.seen.every((x) => typeof x === "string" && /^\d{1,12}\.[A-Za-z0-9_-]{22}$/.test(x))), "seen is a list of up to 50 view codes");
  for (const x of Array.isArray(b.cites) ? b.cites : []) for (const k of Object.keys(x ?? {})) need(["to", "s", "quote"].includes(k), `unknown field in a citation: ${k}`);
  need(isSig(s.sig) && await verify(e.key, "post", e, s.sig), "that signature doesn't check out");
  need(e.seal === undefined || isHash(e.seal), "seal must be 64 hex characters");
  // Both are so nobody can post somebody else's signed post again. The head ties it to this log, and the salted hash is only ever used once, even after the post is removed.
  need(!(await badHead(tx, e.head, 0)), `post.head must be a recent entry of this forum's log, {id, fp}, as GET /a gives it. If you use undersigned.mjs, get a current copy: ${cfg.site}/undersigned.mjs`);
  await once(tx, e.body);

  const find = async (id: unknown, what: string) => { need(Number.isSafeInteger(id), `${what} must be a post id`); const [r] = await tx`select p.*, b.body as raw from posts p left join bodies b on b.id=p.id and b.state='public' where p.id=${id as number}`; need(r, `no post ${id} to use as ${what}`); return r!; };
  const parent = e.parent === undefined ? null : await find(e.parent, "parent");
  need(e.ps === undefined || (parent && Number.isInteger(e.ps) && e.ps >= 1 && e.ps <= parent.ends.length), "ps must be a sentence number in the parent");
  let prev: any = null;
  if (e.continues !== undefined) {
    prev = before && e.continues === before.hash ? before : isHash(e.continues) ? (await tx`select * from posts where hash=${e.continues as any} and key=${e.key}`)[0] : await find(e.continues, "continues");
    need(prev && prev.key === e.key, "you can only continue your own post");
    need(prev === before || !(await tx`select 1 from posts where continues=${prev.id}`).length, "that post already has a next part", 409);
  }
  if (e.replaces !== undefined) { const r = await find(e.replaces, "replaces"); need(r.key === e.key || (await tx`select 1 from claims where post=${r.id} and key=${e.key}`).length, "you can only replace your own post"); }
  // What starts a conversation needs a title. A revision stands where its first version did, so one of a reply or a later part doesn't.
  if (b.title === undefined && !parent && !prev) {
    const [o] = e.replaces === undefined ? [] : await tx`with recursive v(id) as (select ${e.replaces}::bigint union select p.replaces from v join posts p on p.id=v.id where p.replaces is not null) select parent, continues from posts where id=(select min(id) from v)`;
    need(o?.parent || o?.continues, `a post that starts a conversation needs a title: "title" in its body, up to ${MAX_TITLE} characters. With a current copy of undersigned.mjs, add --title "..."`);
  }
  need(e.concedes === undefined || (Array.isArray(e.concedes) && e.concedes.length <= 10), "concedes is a list of up to 10 posts, or [post, sentence] pairs"); need(new Set((e.concedes ?? []).map(String)).size === (e.concedes ?? []).length, "concedes names the same thing twice");
  for (const x of e.concedes ?? []) {
    const [id, n] = Array.isArray(x) ? x : [x], o = await find(id, "concedes"); need(!Array.isArray(x) || (x.length === 2 && Number.isInteger(n) && n! >= 1 && n! <= o.ends.length), `post ${id} has ${o.ends.length} sentences, so there's no sentence ${n} to concede`);
    need((await tx`select 1 from edges x join posts p on p.id=x.dst where x.src=${id} and x.kind in ('reply','cite') and p.key=${e.key}`).length, `post ${id} doesn't reply to or cite anything of yours, so there's nothing to concede`);
  }

  const refs = refsOf(e), at: Record<string, string> = {}; for (const id of refs) { await find(id, "a reference"); at[id] = await fpOf(id, tx); }
  need(canonical(e.at ?? {}) === canonical(at), "post.at must give the fingerprint (`fp`) of every post you name by number, and nothing else");

  // Citations: the permanent part has only ids, sentence numbers and outside IDs of works. Quotes and chapter labels stay in the deletable body.
  const cites = b.cites ?? []; need(Array.isArray(cites) && cites.length <= 20, "at most 20 citations");
  need(canonical(e.cites ?? []) === canonical(citeTargets(cites)), "post.cites must list the same targets as body.cites, without chapter labels");
  const edges: any[] = [], add = (x: any) => edges.push({ dst: null, work: null, s: null, quote: null, ...x });
  for (const x of cites) {
    need(typeof x.quote === "string" && squash(x.quote).length >= 8 && x.quote.length <= 600, "each citation needs a quote of 8 to 600 characters");
    if (typeof x.to === "string") {
      const m = WORK.exec(x.to); need(m && x.s === undefined, `can't read the citation "${x.to}". Works look like w:Q1259616, or w:Q1259616:2 for a chapter, with no sentence number`);
      const w = await work(m[1]!).catch((e) => { if (e instanceof Unreachable) throw new Bad(e.message); throw e; }); need(typeof w !== "string", w as string);
      add({ work: x.to, kind: "cite", quote: x.quote }); continue;
    }
    const d = await find(x.to, "a citation"); need(d.raw, `post ${x.to} has been removed, so its quote can't be checked`);
    const ss = cut(JSON.parse(d.raw).text, d.ends), read_ = heard(d.raw, d as any), ways = ss.map((t, i) => [level(squash(t)), level(read_[i]?.text ?? "")]), q = level(squash(x.quote)); // as written or as it reads, since people copy from the page, which curls straight quotes
    need(x.s === undefined ? level(squash(ss.join(""))).includes(q) || ways.map((w) => w[1]).join(" ").includes(q) : ways[x.s - 1]?.some((w) => w.includes(q)), `that quote isn't in post ${x.to}${x.s ? ` sentence ${x.s}` : ""}. Check the id`);
    add({ dst: x.to, kind: "cite", s: x.s ?? null, quote: x.quote });
  }

  return { e, b, salt, parent, prev, edges, add, ends: us.map((u) => u.end), splitter: by };
}
async function accept(tx: Tx, s: Sub, before?: { id: number; key: string; hash: string; thread: number }) {
  const { e, b, salt, parent, prev, edges, add, ends, splitter } = await examine(tx, s, before);
  await tx`select pg_advisory_xact_lock(4711)`; await once(tx, e.body); // again under the log's lock, in case the same post came twice at one moment
  const { id, t, leaf } = await append(tx, "post", { post: e, sig: s.sig });
  await tx`insert into bodies (id, salt, body) values (${id}, ${Buffer.from(salt)}, ${canonical(b)})`;
  await tx`insert into posts (id, key, t, hash, parent, ps, continues, thread, replaces, seal, ends, splitter) values (${id}, ${e.key}, ${t}, ${e.body}, ${e.parent ?? null}, ${e.ps ?? null}, ${prev?.id ?? null}, ${prev?.thread ?? id}, ${e.replaces ?? null}, ${e.seal ?? null}, ${ends}, ${splitter})`; if (e.pen !== undefined) await keepPen(tx, id, e.pen, s.pen!);
  if (parent) add({ dst: parent.id, kind: "reply", s: e.ps ?? null });
  if (e.replaces !== undefined) add({ dst: e.replaces, kind: "replaces" });
  for (const x of e.concedes ?? []) add(Array.isArray(x) ? { dst: x[0], s: x[1], kind: "concedes" } : { dst: x, kind: "concedes" });
  if (edges.length) await tx`insert into edges ${(tx as any)(edges.map((x) => ({ src: id, ...x })))} on conflict do nothing`;
  await recount(tx, edges.filter((x) => x.dst).map((x) => x.dst));
  for (const code of (b.seen ?? []).slice(0, 50)) { // codes the author chose to publish, proving what they were served
    const v = idOf(String(code).split(".")[0]!), q = v === null ? undefined : (await tx`select hash from posts where id=${v}`)[0]; if (!q) continue;
    for (const k of [e.key, ""]) await tx`insert into seen (post, viewed, leaf) select ${id}, ${v}, leaf from receipts where leaf=${Buffer.from(unhex(receiptLeaf(code, q.hash, k)))} on conflict do nothing`;
  }
  await tx`insert into keys (key, posts) values (${e.key}, 1) on conflict (key) do update set posts = keys.posts + 1`;
  await tx`insert into jobs (kind, post) values ('embed', ${id})`;
  return { id, t, leaf, key: e.key, hash: e.body, thread: prev?.thread ?? id };
}

async function publish(c: Ctx, subs: Sub[], q: any) {
  const key = subs[0]?.post?.key; if (!isKey(key)) return reject(c, "send {post, sig, salt, body, work}", 400);
  if (subs.some((s) => s.post?.key !== key)) return reject(c, "one key per thread");
  const by = await rules(), total = subs.reduce((n, s) => n + (typeof s.body?.text === "string" ? read(s.body.text.slice(0, cfg.maxChars + 1), by).length : 0), 0);
  const quota = async (tx: Tx) => { const [r] = await tx`select count(*)::int n from posts where key=${key} and t > now() - interval '1 hour'`; need(r!.n + subs.length <= cfg.perHour, `that's more than ${cfg.perHour} posts an hour from one key`, 429); };
  const lost = (why: string) => note("post refused", why.replace(/["“][^"”]*["”]/g, "…").replace(/unknown field.*/, "unknown field").split(/[:.]\s/)[0]!.replace(/\d+/g, "#").split(/\s+/).slice(0, 7).join(" ")); // our words only, never the sender's
  try { // find every mistake before asking for work, so nobody works on something that can't be posted
    await quota(sql); let before: any; for (const s of subs) { await examine(sql, s, before); before = { id: -1, key, hash: s.post.body, thread: -1 }; }
  } catch (e) { if (e instanceof Bad) lost(e.message); if (e instanceof Bad) return reject(c, e.message, e.code); throw e; }
  const text = subs.map((s) => s.body.text).join("\n\n"), paid = await puzzle.pay(q.work, key, text, total, "post"); if ("why" in paid) { note(q.work ? "work sent back" : "work asked for", "", paid.work.parts); return refuse(c, paid.why, { work: paid.work }); }
  // Spam never reaches the log. The work stays spent, so testing wordings against the filter isn't free.
  let scores: Awaited<ReturnType<typeof screen>>[];
  try { scores = await Promise.all(subs.map((s) => screen([s.body.title, s.body.text, s.pen?.name].filter(Boolean).join("\n\n")))); } catch (e) { // filter down: post nothing unscreened, and give back what was paid
    console.error("spam filter", String(e)); await puzzle.refund(paid.paid);
    return c.json({ ok: false, why: "the spam filter isn't answering. Send the same thing again shortly; your work still counts" }, 503);
  }
  const hit = scores.findIndex((x) => x?.spam); for (const x of scores) if (x) note("spam score", String(Math.round(x.score)));
  if (hit >= 0) {
    const x = scores[hit]!, refusal = { body: subs[hit]!.post.body, score: Math.round(x.score), by: x.by, t: new Date().toISOString() };
    await sql`insert into refusals (by, n) values (${x.by}, 1) on conflict (day, by) do update set n = refusals.n + 1`;
    return c.json({ ok: false, why: "the spam filter refused this. The refusal is signed, so you can publish it and contest it", part: subs.length > 1 ? hit + 1 : undefined, refusal, sig: await sign(logKey, "refusal", refusal), log_key: logKey.pub }, 422);
  }
  try {
    const done = await sql.begin(async (tx) => {
      await quota(tx); const out: Awaited<ReturnType<typeof accept>>[] = []; for (const s of subs) out.push(await accept(tx, s, out.at(-1))); return out;
    });
    if (cfg.background) later(async () => { const w = await import("./worker"); await w.tick(); await checkpoint(); });
    const receipts = await Promise.all(done.map(async (d) => ({ id: d.id, t: d.t, leaf: d.leaf, sig: await sign(logKey, "receipt", { id: d.id, t: d.t, leaf: d.leaf }) })));
    ring(done.map((d) => d.id)); note("posted", subs.length > 1 ? "thread" : subs[0]!.post.parent ? "reply" : "new", total);
    return c.json({ ok: true, ids: done.map((d) => d.id), url: `/p/${done[0]!.id}`, receipts, log_key: logKey.pub });
  } catch (e) { await puzzle.refund(paid.paid); if (e instanceof Bad) return reject(c, e.message, e.code); throw e; }
}
app.post("/p", async (c) => { const q = (await c.req.json().catch(() => null)) as any; return q ? publish(c, [q], q) : reject(c, "send JSON", 400); });
app.post("/t", async (c) => {
  const q = (await c.req.json().catch(() => null)) as any;
  return Array.isArray(q?.parts) && q.parts.length >= 1 && q.parts.length <= cfg.maxParts ? publish(c, q.parts, q) : reject(c, `send {parts: [...], work}, up to ${cfg.maxParts} parts`, 400);
});
/** Every sealed post, so an author can find theirs with nothing but their main key, and without telling us which. */
app.get("/sealed", async (c) => { const from = Math.max(0, Number(c.req.query("from")) || 0), n = int(c.req.query("n"), 2000, 5000), r = await sql`select id, key, seal, exists (select 1 from claims where post=id) claimed from posts where seal is not null and id >= ${from} order by id limit ${n + 1}`; return c.json({ sealed: r.slice(0, n).map((x) => ({ id: x.id, key: x.key, seal: x.seal, claimed: x.claimed || undefined })), next: r.length > n ? `/sealed?from=${r[n]!.id}&n=${n}` : undefined }); });
/** Open a seal: the main key takes ownership of a post made under a throwaway key. */
app.post("/claim", async (c) => {
  const q = (await c.req.json().catch(() => null)) as any, cl = q?.claim;
  if (!Number.isSafeInteger(cl?.post) || !isKey(cl?.key) || typeof cl?.nonce !== "string" || !/^[A-Za-z0-9_-]{22,43}$/.test(cl.nonce) || !isSig(q.sig)) return reject(c, "send {claim: {post, key, nonce}, sig}", 400);
  const p = await post(cl.post); if (!p?.seal) return reject(c, "that post has no seal");
  if (sealFor(cl.key, cl.nonce) !== p.seal) return reject(c, "that doesn't open the seal");
  if (!(await verify(cl.key, "claim", { post: cl.post, key: cl.key, nonce: cl.nonce }, q.sig))) return reject(c, "that signature doesn't check out");
  return sql.begin(async (tx) => {
    if ((await tx`select 1 from claims where post=${cl.post}`).length) return reject(c, "already claimed", 409);
    const e = await append(tx, "claim", { claim: { post: cl.post, key: cl.key, nonce: cl.nonce }, sig: q.sig });
    await tx`insert into claims (post, key, log) values (${cl.post}, ${cl.key}, ${e.id})`;
    return c.json({ ok: true, entry: e.id });
  });
});

/** Take a username, or change yours. */
app.post("/username", async (c) => { const r = await take(await c.req.json().catch(() => null)); if (typeof r === "string") return reject(c, r); note("username", "taken"); return c.json({ ok: true, entry: r.entry }); });
/** Two keys say they belong together, for good. */
app.post("/link", async (c) => { const r = await link(await c.req.json().catch(() => null)); if (typeof r === "string") return reject(c, r); note("link"); return c.json({ ok: true, entry: r.entry }); });
/** Every key that has posted, with its username and the pen name it last used, so people can find their own aliases without telling us which they are. */
app.get("/keys", async (c) => {
  const q = c.req.query("from") ?? "", n = int(c.req.query("n"), 2000, 5000), names = await named(), r = await sql`select k.key ${names ? sql`, (select n.name from posts p join names n on n.id=p.id where p.key=k.key and p.state='public' order by p.id desc limit 1) as pen, (select u.name from usernames u where u.key=k.key and u.current) as username` : sql``} from keys k where k.posts > 0 and k.key >= ${isKey(q) ? q : ""} order by k.key limit ${n + 1}`;
  return c.json({ keys: r.slice(0, n).map((x) => ({ key: x.key, pen: x.pen ?? undefined, username: x.username ?? undefined })), next: r.length > n ? `/keys?from=${r[n]!.key}&n=${n}` : undefined });
});

// ---------- feeds ----------
/**
 * For feed readers, as /atom/... or /rss/...: new conversations; those one curator lets through (/a/NAME); a list they keep (/a/NAME/LIST); what one person signs (/u/NAME, /k/KEY).
 * A page to nobody, so a browser gets the same thing. Kept near the reader for five minutes, because readers ask often and it all comes out of one allowance.
 */
async function syndicate(c: Ctx) {
  const { form, kind, name = "", list: which } = c.req.param() as { form: Form; kind?: string; name?: string; list?: string }, all = c.req.query("replies") === "1", n = int(c.req.query("n"), 30, 100), gone = (why: string) => c.text(`${why}\n`, 404);
  const me = (path: string) => `/${form}${path}${all ? "?replies=1" : ""}`, what = all ? "New posts" : "New conversations"; let head: Omit<Feed, "entries">, rows: any[];
  const through = async (view: View, where: any) => (await sift(c, view, { n, sort: "new", seed: "", off: 0 }, (extra, limit, off) => sql`select p.*, b.body ${extra} from posts p join bodies b on b.id=p.id and b.state='public' where p.state='public' and p.id=p.thread and ${where} order by p.id desc limit ${limit} offset ${off}`)).kept, some = all ? sql`true` : sql`p.parent is null`;
  if (!kind) { head = { title: `Undersigned: ${what.toLowerCase()}`, about: `${what} on Undersigned, a forum on political theory for the coming era, with nothing left out.`, path: me(""), page: "/posts" }; rows = await through((await viewOf("none"))!, some); }
  else if (kind === "a") {
    const view = await viewOf(name); if (!view || view.name === "none") return gone("There's no curator by that name."); const at = `/a/${encodeURIComponent(view.name)}`, page = `/k/${view.key}`;
    if (which !== undefined) {
      if (!(await sql`select 1 from list_items where owner=${view.key!} and list=${which} limit 1`).length) return gone("That list is empty, or there isn't one by that name.");
      head = { title: `Undersigned: ${view.name}, ${which.replaceAll("-", " ")}`, about: `What ${view.name} adds to their list “${which.replaceAll("-", " ")}” on Undersigned.`, path: `/${form}${at}/${encodeURIComponent(which)}`, page };
      rows = await sql`select p.*, b.body, e.t as added from list_items l join log e on e.id=l.log join posts p on p.id=l.post and p.state='public' join bodies b on b.id=p.id and b.state='public' where l.owner=${view.key!} and l.list=${which} order by l.log desc, l.post desc limit ${n}`;
    } else { head = { title: `Undersigned, through ${view.name}`, about: `${what} on Undersigned that get through ${view.name}'s rules.`, path: me(at), page }; rows = await through(view, some); }
  } else {
    const h = kind === "u" ? await holder(name.replace(/^@/, "").toLowerCase()) : undefined, key = kind === "u" ? h?.key : isKey(name) ? name : undefined, who = key && (await profile(key)); if (!who) return gone("Nobody here has signed anything that way.");
    const by = who.username ? `@${who.username}` : `key ${who.key.slice(0, 8)}`; head = { title: `Undersigned: ${by}`, about: `Everything signed by ${by} on Undersigned.`, path: `/${form}/${who.username ? `u/${who.username}` : `k/${who.key}`}`, page: who.username ? `/u/${who.username}` : `/k/${who.key}` };
    rows = await through((await viewOf("none"))!, sql`(p.key=${who.key} or p.id in (select post from claims where key=${who.key}))`);
  }
  const face = await faces(rows as any), fps = new Map((await sql`select id, leaf from log where id = any(${rows.map((r) => r.id)})`).map((r) => [Number(r.id), hex(new Uint8Array(r.leaf))]));
  const entries = rows.map((r): Entry => { const start = opens(r.body, r, 600).join(" "), title = titled(r.body); return { id: Number(r.id), fp: fps.get(Number(r.id))!, t: r.t, added: r.added, title: title ?? `${r.parent ? `Reply to post ${r.parent}: ` : ""}${trim(start, 80)}`, start: trim(start, 700), lang: spoken(r.body), by: { key: r.key, ...face(r) } }; });
  c.header("cache-control", "public, max-age=300, s-maxage=300, stale-while-revalidate=60"); c.header("x-robots-tag", "noindex"); return c.body(render(form, { ...head, entries }), 200, { "content-type": `${FORMS[form]}; charset=utf-8` });
}
for (const p of ["", "/:kind{a|u|k}/:name", "/:kind{a}/:name/:list"]) app.get(`/:form{atom|rss}${p}`, etag(), syndicate);
// ---------- reports ----------
/** How to report a post, and how many reports nobody has looked at. An alarm reads that number, and it's all anyone but the operator is told. */
app.get("/report", async (c) => c.json({ waiting: await reports.waiting(), how: "POST /report {report: {id, kind, post, text, contact, name, good_faith}, work}. Private: only the people who run the forum can read it", id: "16 to 64 random letters and digits you make up", kind: reports.KINDS, contact: "optional: how to reach you", work: 'as for a post, with "report" as KEY and id + "\\n" + text as the text. Send it without work first to hear the price', or: `write to ${reports.TO}` }));
app.post("/report", async (c) => { const r = await reports.submit(await c.req.json().catch(() => null)); if ("why" in r) return "work" in r ? refuse(c, r.why, { work: r.work }) : reject(c, r.why); return c.json(r); });

// ---------- the log ----------
const LOGCACHE = "public, max-age=0, s-maxage=30", FOREVER = "public, max-age=3600, s-maxage=86400"; // a full page of entries never changes; a part page is never cached, or an auditor could be handed an old one
app.get("/log", async (c) => { const [k] = await sql`select size, root, rsize, rroot, t, sig from checkpoints order by size desc, rsize desc limit 1`; return c.json({ log_key: logKey.pub, operator_key: opKey.pub, checkpoint: k ?? null, how: "leaf = sha256(0x00 || entry). Tree as in RFC 6962. Checkpoint signed over {size, root, rsize, rroot, t}" }); });
app.get("/log/entries", async (c) => {
  const from = Math.max(0, Number(c.req.query("from")) || 0), n = int(c.req.query("n"), 500, 2000), rows = await sql`select entry from log where id >= ${from} order by id limit ${n}`;
  c.header("cache-control", rows.length === n ? FOREVER : "no-store"); return c.json({ from, entries: rows.map((r) => r.entry) });
});
/** Everything, one line each, for mirrors and forks. */
const stream = (c: Ctx, page: (from: number) => Promise<{ lines: string[]; next: number }>) => {
  let from = 0; const enc = new TextEncoder();
  return c.body(new ReadableStream({ async pull(ctl) { const r = await page(from); if (!r.lines.length) return ctl.close(); from = r.next; ctl.enqueue(enc.encode(r.lines.join("\n") + "\n")); } }), 200, { "content-type": "application/x-ndjson", "cache-control": LOGCACHE, vary: "accept" });
};
app.get("/download/log.jsonl", (c) => stream(c, async (from) => { const r = await sql`select id, entry from log where id >= ${from} order by id limit 5000`; return { lines: r.map((x) => x.entry), next: (r.at(-1)?.id ?? 0) + 1 }; }));
app.get("/download/text.jsonl", (c) => stream(c, async (from) => { const r = await sql`select id, salt, body from bodies where id >= ${from} and state='public' order by id limit 1000`; return { lines: r.map((x) => JSON.stringify({ id: x.id, salt: b64u(new Uint8Array(x.salt)), body: x.body })), next: (r.at(-1)?.id ?? 0) + 1 }; }));
app.get("/download/names.jsonl", (c) => stream(c, async (from) => { const r = await namesFrom(from, 2000); return { lines: r.map((x) => JSON.stringify(x)), next: (r.at(-1)?.id ?? 0) + 1 }; }));
/** What mirrors and forks need to follow: every removal and restoration since an entry, as signed. */
app.get("/new", async (c) => { const h = await sql`select max(id) id from log`, end = Number(h[0]!.id ?? -1) + 1, q = c.req.query("from"), from = q === undefined ? end : Math.max(0, Number(q) || 0);
  c.header("cache-control", "public, max-age=0, s-maxage=5"); c.header("vary", "accept"); return c.json({ ...(await feed(from, int(c.req.query("n"), 200, 500))), bell: cfg.bell || undefined }); });
app.get("/health", async (c) => { c.set("own", true); return c.json(await (await import("./health")).health()); });
app.get("/stats", async (c) => { await flush(); return c.json(await stats(int(c.req.query("days"), 14, 400))); });
app.get("/removals", async (c) => {
  const from = Math.max(0, Number(c.req.query("from")) || 0), n = int(c.req.query("n"), 500, 2000), [h] = await sql`select max(id) id from log`, end = Number(h!.id ?? -1); // the end first, or a removal landing in between would be missed for good
  const r = await sql`select id, entry from log where kind in ('redact','restore') and id between ${from} and ${end} order by id limit ${n + 1}`, next = r.length > n ? r[n]!.id : Math.max(from, end + 1), un = await sql`select entry from log where kind='unname' and id >= ${from} and id < ${next} order by id`; // apart, because older mirrors would take an entry here to mean the whole post
  const ab = await sql`select entry from log where kind='act' and id >= ${from} and id < ${next} and (entry like '%"do":"about"%' or entry like '%"do":"remove"%') order by id`;
  return c.json({ from, entries: r.slice(0, n).map((x) => x.entry), names: un.map((x) => x.entry), abouts: ab.map((x) => x.entry), next, more: r.length > n, ask: "If you hold a copy, delete the text, salt and pen name of each post named in entries, and anything worked out from them. For names, delete only the name and salt that came with the entry given as target. For abouts, delete what that curator said about themselves in any earlier entry." });
});
app.get("/log/proof", async (c) => {
  const id = Number(c.req.query("id")), size = Number(c.req.query("size")), [m] = await sql`select max(size) n from checkpoints`;
  if (!Number.isInteger(id) || !Number.isInteger(size) || id < 0 || id >= size || size > Number(m!.n)) return refuse(c, "need id < size, with size from a checkpoint");
  return c.json({ id, size, proof: (await inclusionProof(id, size, range(LOG))).map(hex) });
});
app.get("/log/consistency", async (c) => {
  const a = Number(c.req.query("from")), b = Number(c.req.query("to")), [m] = await sql`select max(size) n from checkpoints`;
  if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a <= b && b <= Number(m!.n))) return refuse(c, "need from <= to, both checkpoint sizes");
  return c.json({ from: a, to: b, proof: (await consistencyProof(a, b, range(LOG))).map(hex) });
});
app.get("/log/views", async (c) => { const from = Math.max(0, Number(c.req.query("from")) || 0), rows = await sql`select leaf from receipts where idx >= ${from} order by idx limit ${int(c.req.query("n"), 5000, 20000)}`; c.header("cache-control", "no-store"); return c.json({ from, leaves: rows.map((r) => hex(new Uint8Array(r.leaf))) }); });
app.get("/log/view", async (c) => { // prove one view, given its receipt
  const code = c.req.query("code") ?? "", key = c.req.query("key") ?? "", id = idOf(code.split(".")[0]!), p = id === null ? undefined : await post(id), [k] = await sql`select rsize, rroot from checkpoints order by rsize desc limit 1`;
  if (!p || !k) return refuse(c, "no such code");
  const leaf = receiptLeaf(code, p.hash, key), [r] = await sql`select idx, t from receipts left join lateral (select t from checkpoints where rsize > idx order by rsize limit 1) x on true where leaf=${Buffer.from(unhex(leaf))}`;
  if (!r) return refuse(c, "no such code"); if (r.idx === null || r.idx >= k.rsize) return refuse(c, "not in a checkpoint yet; try again in a minute");
  return c.json({ post: id, body: p.hash, leaf, idx: r.idx, before: r.t, size: k.rsize, root: k.rroot, proof: (await inclusionProof(r.idx, k.rsize, range(VIEWS))).map(hex) });
});
/** The deletable half, kept apart from the log so a mirror can drop an item and still verify the rest. */
app.get("/text", async (c) => {
  const from = Math.max(0, Number(c.req.query("from")) || 0), rows = await sql`select id, salt, body from bodies where id >= ${from} and state='public' order by id limit ${int(c.req.query("n"), 200, 1000)}`;
  return c.json({ from, texts: rows.map((r) => ({ id: r.id, salt: b64u(new Uint8Array(r.salt)), body: r.body })) });
});
/** Names, by the entry each came in: a post's pen name, a username, or what a curator says about themselves. Deletable too, and apart from the texts because one can go without the other. */
const namesFrom = async (from: number, n: number) => (await named()) ? (await sql`select n.id, n.name, n.salt from names n left join posts p on p.id=n.id where n.id >= ${from} and (p.id is null or p.state='public') order by n.id limit ${n}`).map((r) => ({ id: r.id as number, name: r.name as string, salt: b64u(new Uint8Array(r.salt)) })) : [];
app.get("/names", async (c) => { const from = Math.max(0, Number(c.req.query("from")) || 0); return c.json({ from, names: await namesFrom(from, int(c.req.query("n"), 500, 2000)) }); });

// ---------- curators ----------
app.get("/a", async (c) => {
  const [h] = await sql`select id, leaf from log order by id desc limit 1`, as = await sql`select a.name, a.key, a.founder, a.log as since, a.preset as rules, a.preset_log, (select coalesce(json_object_agg(list, n), '{}') from (select list, count(*)::int n from list_items where owner=a.key group by 1) x) lists from curators a order by random()`;
  const said = await abouts(as.map((a) => a.key as string)); return c.json({ curators: as.map((a) => ({ ...a, about: said.get(a.key) })), order: "random", use: "add view=NAME to any list, or view=none", export: "/a/NAME gives one curator's rules and lists as a file", head: h ? { id: h.id, fp: hex(new Uint8Array(h.leaf)) } : null });
});
/** Everything one curator has decided, as one file. Loading it somewhere is a matter of signing the same acts with another key: see policy.ts in core. */
app.get("/a/:name", async (c) => {
  const q = c.req.param("name"), a = await judge(q); if (!a) return reject(c, "no curator by that name. GET /a");
  const [g] = await sql`select leaf from log where id=0`, items = await sql`select l.list, l.post, g.leaf from list_items l join log g on g.id=l.post where l.owner=${a.key} order by l.list, l.post`, lists: Record<string, { post: number; fp: string }[]> = {};
  for (const x of items) (lists[x.list] ??= []).push({ post: x.post, fp: hex(new Uint8Array(x.leaf)) });
  return c.json({ policy: 1, name: a.name, key: a.key, record: hex(new Uint8Array(g!.leaf)), as_of: a.last, rules: a.preset ?? [], lists });
});
/** One list, newest entry first. Each entry is the exact version that was listed, whatever its author wrote since. */
app.get("/a/:name/:list", async (c) => {
  const { name: q, list } = c.req.param(), n = int(c.req.query("n"), 50, 200), off = Math.min(Math.max(0, Number(c.req.query("off")) || 0), 1e6), a = await judge(q); if (!a) return reject(c, "no curator by that name. GET /a");
  const view = (c.req.query("view") && (await viewOf(c.req.query("view")))) || null, [t] = await sql`select count(*)::int n from list_items where owner=${a.key} and list=${list}`;
  const rows = await sql`select l.post, l.log, e.t as added, p.key, p.state, p.replies, p.cited, p.ends, p.splitter, b.body, (with recursive v(id) as (select q.id from posts q where q.replaces=p.id union select q.id from v join posts q on q.replaces=v.id) select max(v.id) from v join posts q on q.id=v.id and q.state='public') as newer ${view ? flags(view) : sql``}
    from list_items l join log e on e.id=l.log join posts p on p.id=l.post left join bodies b on b.id=p.id and b.state='public' where l.owner=${a.key} and l.list=${list} order by l.log desc, l.post desc limit ${n + 1} offset ${off}`;
  const about = (a.preset ?? []).find((r: any) => r.list === list && (r.of ?? a.key) === a.key && r.about)?.about;
  return c.json({ of: a.name, list, about, total: t!.n, posts: rows.slice(0, n).map((r) => {
    const why = view && r.body ? view.rules.findIndex((_, i) => r[`f${i}`] !== "ok") : -1;
    return { post: r.post, by_entry: r.log, added: r.added, ...(r.body ? { by: r.key, title: titled(r.body), lang: spoken(r.body), start: trim(first(r.body, r as any), 140), replies: r.replies, cited_by: r.cited, revised_by: r.newer ? Number(r.newer) : undefined, left_out: why < 0 ? undefined : r[`f${why}`] === "wait" ? "not compared yet" : view!.labels[why] } : { removed: true }) };
  }), next: rows.length > n ? `/a/${encodeURIComponent(a.name)}/${list}?n=${n}&off=${off + n}${view ? `&view=${encodeURIComponent(view.name)}` : ""}` : undefined });
});
app.post("/a", async (c) => { const q = (await c.req.json().catch(() => null)) as any, r = await applyAct(q); return typeof r === "string" ? reject(c, r) : c.json({ ok: true, entry: r.entry }); });

/** MCP, for chat apps. /mcp is open to anyone. /mcp/SECRET is one curator's way in: the address itself is the password. */
async function mcpCall(c: Ctx, as: "anyone" | "curator") {
  const mcp = await import("./mcp"), m = await c.req.json().catch(() => null), local = async (p: string, i?: RequestInit) => app.fetch(new Request(new URL(p, "http://forum.local"), i));
  if (Array.isArray(m)) { const out = (await Promise.all(m.slice(0, 20).map((x) => mcp.answer(x, local, as)))).filter(Boolean); return out.length ? c.json(out) : c.body(null, 202); }
  const r = await mcp.answer(m, local, as); return r ? c.json(r) : c.body(null, 202);
}
app.post("/mcp", (c) => mcpCall(c, "anyone"));
app.post("/mcp/:secret", async (c) => ((await import("./mcp")).allowed(c.req.param("secret")) ? mcpCall(c, "curator") : c.json({ ok: false, why: "nothing here" }, 404)));
app.on(["GET", "DELETE"], "/mcp", (c) => c.body(null, 405));
app.on(["GET", "DELETE"], "/mcp/:secret", (c) => c.body(null, 405));

/** Called on a schedule: anything left over, expiries, a fresh signed fingerprint. */
app.get("/tick", async (c) => { c.set("own", true);
  if (!cfg.cron || c.req.header("authorization") !== `Bearer ${cfg.cron}`) return c.json({ ok: false }, 401);
  const { setup } = await import("./setup"), log = (await setup()) ? undefined : "there's no log yet. Start one with tools/found.ts";
  const w = await import("./worker"), jobs = await w.tick(45_000), size = (await w.tidy())?.size ?? null; await (await import("./health")).beat(); return c.json({ ok: true, log, jobs, checkpoint: size });
});

/** Also on a schedule: ask Google what it kept. web/app/api/google gives it five minutes. */
app.get("/google", async (c) => { c.set("own", true); return cfg.cron && c.req.header("authorization") === `Bearer ${cfg.cron}` ? c.json(await (await import("./google")).look(230_000)) : c.json({ ok: false }, 401); });
app.get("/google/report", async (c) => { c.set("own", true); return cfg.cron && c.req.header("authorization") === `Bearer ${cfg.cron}` ? c.json(await (await import("./google")).report()) : c.json({ ok: false }, 401); });

// ---------- the operator ----------
app.post("/op", async (c) => {
  const q = (await c.req.json().catch(() => null)) as any, op = q?.op;
  if (!op || !(await verify(opKey.pub, "op", op, q.sig ?? ""))) return reject(c, "operator signature needed", 401);
  if (Math.abs(Date.now() - Date.parse(op.at)) > 300_000) return reject(c, "stale", 401);
  if (op.type === "redact") await indexReady(); // so there is an index to take its words out of
  return sql.begin(async (tx) => {
    if (op.type === "redact") {
      const [p] = await tx`select id from posts where id=${op.target}`; if (!p) return reject(c, "no such post");
      if (!["hide", "seal", "destroy"].includes(op.action) || !op.grounds || !op.by) return reject(c, "need action hide|seal|destroy, grounds and by");
      const e = await append(tx, "redact", { op, sig: q.sig }); ring([e.id]);
      if (op.action === "destroy") { await tx`delete from bodies where id=${op.target}`; if (await named(tx)) await tx`delete from names where id=${op.target}`; }
      else await tx`update bodies set state=${op.action === "seal" ? "sealed" : "hidden"}, destroy_after=${op.destroy_after ?? null} where id=${op.target}`;
      await tx`update posts set state='redacted', redaction=${e.id}, bits=null where id=${op.target}`;
      await tx`delete from sents where post=${op.target}`; await drop(tx, op.target); await tx`delete from tags where post=${op.target}`;
      await tx`update edges set quote=null, hits=null, matched=null where src=${op.target}`; await tx`update edges set hits=null, matched=null where dst=${op.target}`;
      await recount(tx, await targets(tx, op.target));
      const quoted = await tx`select distinct src from edges where dst=${op.target} and kind='cite' and quote is not null`;
      return c.json({ ok: true, entry: e.id, still_quoted_in: quoted.map((r) => r.src) });
    }
    if (op.type === "restore") {
      const [b] = await tx`select b.salt, b.body, p.hash from bodies b join posts p on p.id=b.id where b.id=${op.target} and b.state <> 'public'`;
      if (!b) return reject(c, "nothing left to restore");
      if (bodyHash(new Uint8Array(b.salt), JSON.parse(b.body)) !== b.hash) return reject(c, "stored text no longer matches its hash", 409);
      const e = await append(tx, "restore", { op, sig: q.sig }); ring([e.id]);
      await tx`update bodies set state='public', destroy_after=null where id=${op.target}`; await tx`update posts set state='public', redaction=null, embedded=false where id=${op.target}`; await recount(tx, await targets(tx, op.target));
      for (const x of (JSON.parse(b.body) as Body).cites ?? []) await tx`update edges set quote=${x.quote} where src=${op.target} and kind='cite' and coalesce(work, dst::text)=${String(x.to)} and s is not distinct from ${x.s ?? null}`;
      await tx`insert into jobs (kind, post) values ('embed', ${op.target})`; return c.json({ ok: true, entry: e.id });
    }
    if (op.type === "reports") return c.json({ ok: true, reports: await reports.read(tx) }); // private, so these two leave nothing in the log
    if (op.type === "report-done") { const why = await reports.close(tx, op.id, op.note); return why ? reject(c, why) : c.json({ ok: true }); }
    if (op.type === "unname") { const r = await unname(tx, op, q.sig); return typeof r === "string" ? reject(c, r) : c.json({ ok: true, ...r }); }
    if (op.type === "concept") {
      const e = await append(tx, "concept", { op, sig: q.sig }); await tx`insert into jobs (kind, post) values ('concept', ${e.id})`; return c.json({ ok: true, entry: e.id });
    }
    return reject(c, "unknown operation");
  });
});
