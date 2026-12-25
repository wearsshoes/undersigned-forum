// The witness: a second copy of the record, kept by somebody other than the forum's own server, and a check that the forum never rewrites it.
// A Cloudflare Worker with one Durable Object. Every 15 minutes it reads what's new, checks it against the signed fingerprint and against everything it saw before, and only then keeps it.
// It serves the same addresses as the forum (/log, /log/entries, /log/views, /text, /names), so tools/audit.py and tools/restore.ts work on either.
// It forgets the text of removed posts, and names that were taken away, like any mirror should. Anyone can run one: set FORUM and LOG_KEY. RETIRE makes it let go of a test log. The more there are, run by different people, the more it's worth.
const JSON_ = { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" }, json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: JSON_ });
const canon = (x) => x === null || typeof x !== "object" ? JSON.stringify(x) : Array.isArray(x) ? `[${x.map(canon).join(",")}]` : `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`;
const utf8 = (s) => new TextEncoder().encode(s), unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), b64 = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join(""), unhex = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const sha = async (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return new Uint8Array(await crypto.subtle.digest("SHA-256", o)); };
const leaf = (d) => sha(Uint8Array.of(0), d), node = (a, b) => sha(Uint8Array.of(1), unhex(a), unhex(b)).then(hex);
/** A tree as its complete subtrees, largest first: enough to add to it and to work out its root, whatever its size. */
const grow = async (tree, h) => { let l = 0; for (h = hex(h); tree.length && tree.at(-1)[0] === l; l++) h = await node(tree.pop()[1], h); tree.push([l, h]); };
const rootOf = async (tree) => { if (!tree.length) return ""; let r = tree.at(-1)[1]; for (let i = tree.length - 2; i >= 0; i--) r = await node(tree[i][1], r); return r; };
const EMPTY = { size: 0, rsize: 0, log: [], views: [], cp: null }, PAGES = 12;

const TABLES = ["entries", "views", "texts", "wanted", "names", "wanted_names", "alarms"];

export class Witness {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.q = (s, ...a) => ctx.storage.sql.exec(s, ...a).toArray();
    this.q("create table if not exists entries (id integer primary key, entry text not null)"); this.q("create table if not exists views (idx integer primary key, leaf text not null)");
    this.q("create table if not exists texts (id integer primary key, salt text not null, body text not null)"); this.q("create table if not exists wanted (id integer primary key)");
    this.q("create table if not exists names (id integer primary key, name text not null, salt text not null)"); this.q("create table if not exists wanted_names (id integer primary key)");
    this.q("create table if not exists alarms (t text primary key, why text not null, claimed text)"); this.q("create table if not exists kv (k text primary key, v text not null)");
  }
  get(k, d) { const r = this.q("select v from kv where k=?", k)[0]; return r ? JSON.parse(r.v) : d; }
  put(k, v) { this.q("insert into kv values (?, ?) on conflict (k) do update set v=excluded.v", k, JSON.stringify(v)); }
  async read(p) { const r = await fetch(this.env.FORUM + p, { headers: { accept: "application/json" } }); if (!r.ok) throw new Error(`${p.split("?")[0]} answered ${r.status}`); return r.json(); }
  /** Never keep what doesn't check out: go back to the last state that did, and say so for good. */
  alarm(why, claimed) { const s = this.get("good", EMPTY); this.q("delete from entries where id >= ?", s.size); this.q("delete from views where idx >= ?", s.rsize); this.put("now", s); this.put("target", null); if (this.q("select why from alarms order by t desc limit 1")[0]?.why !== why) this.q("insert or ignore into alarms values (?, ?, ?)", new Date().toISOString(), why, JSON.stringify(claimed ?? null)); this.put("ok", false); return { ok: false, why }; }
  /** For a test log that has been wiped. RETIRE is set by hand, by whoever runs this witness, to the fingerprint of that log's first entry. Only a copy of that very log is let go, and the forum has no say in it. */
  async retire() {
    const old = this.env.RETIRE && this.q("select entry from entries where id=0")[0]; if (!old || hex(await leaf(utf8(old.entry))) !== this.env.RETIRE) return;
    for (const t of TABLES) this.q(`delete from ${t}`); this.q("delete from kv where k <> 'key'");
  }
  async look() {
    await this.retire();
    const good = this.get("good", EMPTY); let s = this.get("now", EMPTY), cp = this.get("target", null), pages = 0;
    if (!cp) {
      const L = await this.read("/log"); cp = L.checkpoint; if (!cp) return { ok: true, why: "nothing there yet" };
      const { size, root, rsize, rroot, t } = cp; cp = { size, root, rsize, rroot, t, sig: cp.sig };
      if (L.log_key !== this.env.LOG_KEY) return this.alarm("the forum shows a different log key", cp);
      const key = await crypto.subtle.importKey("raw", unb64(this.env.LOG_KEY), { name: "Ed25519" }, false, ["verify"]);
      if (!(await crypto.subtle.verify("Ed25519", key, unb64(cp.sig), utf8(`forum-checkpoint-v1\n${canon({ size, root, rsize, rroot, t })}`)))) return this.alarm("the fingerprint isn't signed by the forum's log key", cp);
      if (size < good.size || rsize < good.rsize) { if (good.cp && t > good.cp.t) return this.alarm("the record got shorter", cp); return { ok: true, why: "an older answer than last time" }; }
      this.put("operator_key", L.operator_key); this.put("target", cp);
    }
    for (; s.size < cp.size && pages < PAGES; pages++) {
      const { entries } = await this.read(`/log/entries?from=${s.size}&n=500`); if (!entries?.length) throw new Error("no entries came");
      for (const e of entries.slice(0, cp.size - s.size)) {
        const x = JSON.parse(e); if (x.id !== s.size) return this.alarm(`entry ${s.size} is missing or out of place`, cp);
        await grow(s.log, await leaf(utf8(e))); this.q("insert or replace into entries values (?, ?)", x.id, e); s.size++;
        if (x.kind === "post") this.q("insert or ignore into wanted values (?)", x.id); if (x.kind === "restore") this.q("insert or ignore into wanted values (?)", x.op.target);
        if ((x.kind === "post" && x.post.pen) || x.kind === "username" || (x.kind === "act" && x.act.do === "about" && x.act.text)) this.q("insert or ignore into wanted_names values (?)", x.id); if (x.kind === "restore") this.q("insert or ignore into wanted_names select id from entries where id=? and entry like '%\"pen\":%'", x.op.target);
      }
      this.put("now", s);
    }
    for (; s.rsize < cp.rsize && pages < PAGES; pages++) {
      const { leaves } = await this.read(`/log/views?from=${s.rsize}&n=2000`); if (!leaves?.length) throw new Error("no views came");
      for (const v of leaves.slice(0, cp.rsize - s.rsize)) { await grow(s.views, await leaf(unhex(v))); this.q("insert or replace into views values (?, ?)", s.rsize++, v); }
      this.put("now", s);
    }
    if (s.size < cp.size || s.rsize < cp.rsize) return { ok: true, why: "still catching up", size: s.size, of: cp.size };
    if ((await rootOf(s.log)) !== cp.root) return this.alarm("HISTORY WAS REWRITTEN: the record no longer gives the fingerprint the forum signed", cp);
    if (cp.rsize && (await rootOf(s.views)) !== cp.rroot) return this.alarm("the views were rewritten", cp);
    s.cp = cp; this.put("good", s); this.put("now", s); this.put("target", null); this.put("ok", true); this.put("seen", new Date().toISOString());
    // Removals first, so nothing that was taken down outlives this visit. A removed post that was put back is asked for again.
    // What a curator said about themselves goes when they say something else, or leave.
    for (const r of this.q("select entry from entries where id >= ? and entry like '%\"kind\":\"act\"%' and (entry like '%\"do\":\"about\"%' or entry like '%\"do\":\"remove\"%') order by id", this.get("swept", 0))) {
      const x = JSON.parse(r.entry); if (x.kind !== "act" || !["about", "remove"].includes(x.act.do)) continue; const key = x.act.do === "about" ? x.key : x.act.key;
      for (const o of this.q("select id, entry from entries where id < ? and entry like '%\"do\":\"about\"%'", x.id)) if (JSON.parse(o.entry).key === key) for (const t of ["names", "wanted_names"]) this.q(`delete from ${t} where id=?`, o.id);
    }
    const gone = new Map(); for (const r of this.q("select entry from entries where id >= ? and (entry like '%\"kind\":\"redact\"%' or entry like '%\"kind\":\"restore\"%' or entry like '%\"kind\":\"unname\"%') order by id", this.get("swept", 0))) { const x = JSON.parse(r.entry); if (x.kind === "redact" || x.kind === "restore") gone.set(x.op.target, x.kind === "redact"); if (x.kind === "unname") for (const t of ["names", "wanted_names"]) this.q(`delete from ${t} where id=?`, x.op.target); }
    for (const [id, yes] of gone) if (yes) { this.q("delete from texts where id=?", id); this.q("delete from wanted where id=?", id); for (const t of ["names", "wanted_names"]) this.q(`delete from ${t} where id=?`, id); } this.put("swept", s.size);
    for (; pages < PAGES * 2; pages++) {
      const w = this.q("select id from wanted order by id limit 1")[0]; if (!w) break;
      const { texts } = await this.read(`/text?from=${w.id}&n=200&at=${s.size}`), last = texts.length === 200 ? texts.at(-1).id : s.size - 1;
      for (const x of texts) {
        if (!this.q("select 1 from wanted where id=?", x.id).length) continue; const e = JSON.parse(this.q("select entry from entries where id=?", x.id)[0].entry);
        if (hex(await sha(unb64(x.salt), utf8(x.body))) !== e.post.body) return this.alarm(`the text of post ${x.id} was altered`, cp);
        this.q("insert or replace into texts values (?, ?, ?)", x.id, x.salt, x.body);
      }
      this.q("delete from wanted where id between ? and ?", w.id, last); // what didn't come was removed since, and the next visit will see that on the record
    }
    for (; pages < PAGES * 2; pages++) {
      const w = this.q("select id from wanted_names order by id limit 1")[0]; if (!w) break;
      const { names } = await this.read(`/names?from=${w.id}&n=500&at=${s.size}`), last = names.length === 500 ? names.at(-1).id : s.size - 1;
      for (const x of names) {
        if (!this.q("select 1 from wanted_names where id=?", x.id).length) continue; const e = JSON.parse(this.q("select entry from entries where id=?", x.id)[0].entry);
        if (hex(await sha(unb64(x.salt), utf8(`forum-name-v1\n${x.name}`))) !== (e.post?.pen ?? e.username?.name ?? e.act?.text)) return this.alarm(`the name on entry ${x.id} was altered`, cp);
        this.q("insert or replace into names values (?, ?, ?)", x.id, x.name, x.salt);
      }
      this.q("delete from wanted_names where id between ? and ?", w.id, last);
    }
    return { ok: true, size: s.size };
  }
  async key() { let k = this.get("key", null); if (!k) { const g = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]); k = await crypto.subtle.exportKey("jwk", g.privateKey); this.put("key", k); } return { pub: k.x, priv: await crypto.subtle.importKey("jwk", { kty: k.kty, crv: k.crv, x: k.x, d: k.d }, { name: "Ed25519" }, false, ["sign"]) }; }
  async fetch(req) {
    const u = new URL(req.url), n = (k, d, max) => Math.min(max, Math.max(1, Math.trunc(Number(u.searchParams.get(k))) || d)), from = Math.max(0, Math.trunc(Number(u.searchParams.get("from"))) || 0), good = this.get("good", EMPTY);
    if (u.pathname === "/look") { // two visits at once would trip over each other
      if (this.busy) return json({ ok: true, why: "already looking" }); this.busy = true;
      try { const r = await this.look(); this.put("failed", null); return json(r); } catch (e) { this.put("failed", { t: new Date().toISOString(), why: String(e.message ?? e) }); return json({ ok: false, why: String(e.message ?? e) }); } finally { this.busy = false; }
    }
    if (u.pathname === "/log") return json({ log_key: this.env.LOG_KEY, operator_key: this.get("operator_key"), checkpoint: good.cp, from: "a witness's copy" });
    if (u.pathname === "/log/entries") return json({ from, entries: this.q("select entry from entries where id >= ? and id < ? order by id limit ?", from, good.size, n("n", 500, 2000)).map((r) => r.entry) });
    if (u.pathname === "/log/views") return json({ from, leaves: this.q("select leaf from views where idx >= ? and idx < ? order by idx limit ?", from, good.rsize, n("n", 5000, 20000)).map((r) => r.leaf) });
    if (u.pathname === "/text") return json({ from, texts: this.q("select id, salt, body from texts where id >= ? order by id limit ?", from, n("n", 200, 1000)) });
    if (u.pathname === "/names") return json({ from, names: this.q("select id, name, salt from names where id >= ? order by id limit ?", from, n("n", 500, 2000)) });
    if (u.pathname !== "/") return json({ ok: false, why: "nothing here. Try / , /log, /log/entries, /log/views, /text or /names" }, 404);
    const k = await this.key(), x = good.cp && { forum: this.env.FORUM, checkpoint: good.cp, seen: this.get("seen") }, count = (t) => this.q(`select count(*) n from ${t}`)[0].n;
    return json({ about: `A witness for ${this.env.FORUM}. It keeps its own copy of the record and checks that nothing in it is ever changed.`, ok: this.get("ok", null), ...x, sig: x ? b64(new Uint8Array(await crypto.subtle.sign("Ed25519", k.priv, utf8(`forum-witness-v1\n${canon(x)}`)))) : undefined, witness_key: k.pub, texts: count("texts"), alarms: this.q("select t, why, claimed from alarms order by t").map((a) => ({ ...a, claimed: JSON.parse(a.claimed) })), last_failure: this.get("failed", null) ?? undefined, copy: ["/log", "/log/entries", "/log/views", "/text", "/names"] });
  }
}
const one = (env) => env.WITNESS.get(env.WITNESS.idFromName("witness"));
export default {
  fetch: (req, env) => req.method !== "GET" || new URL(req.url).pathname === "/look" ? json({ ok: false, why: "this only answers questions" }, 405) : one(env).fetch(req),
  scheduled: (_, env, ctx) => ctx.waitUntil(one(env).fetch("https://witness/look")),
};
