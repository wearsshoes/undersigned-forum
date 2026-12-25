// Rebuild a forum from its public record, or from a witness's copy of it, into an EMPTY database.
//   DATABASE_URL=postgres://... LOG_KEY=... OPERATOR_KEY=... bun tools/restore.ts https://undersigned.forum
//   (or, if the forum is gone: the address of a witness. The keys are the ones in keys/vercel.env)
//   --rehearse tries it out without the keys. The result reads fine but can't be carried on.
// Everything is checked before it's kept: each text against its post, and the whole against the fingerprint the forum signed.
// What a public copy can't bring back: the text of hidden posts, unsigned reacts, which posts a view receipt was for, and the usage counts.
import { b64u, bodyHash, canonical, hex, leafHash, unb64u, unhex, utf8, verify, type Body, type Splitter } from "@forum/core";
import { logKey, sql } from "../api/src/config"; import { addLeaves, LOG, range, VIEWS } from "../api/src/log"; import { schema } from "../api/src/schema"; import { read } from "../api/src/text"; import { recount } from "../api/src/app"; import { adopt, open, plain, settle, unsay } from "../api/src/names"; import { fold, nameHash } from "@forum/core"; import { work } from "../api/src/works";
const rehearse = process.argv.includes("--rehearse"), from = process.argv.slice(2).find((x) => !x.startsWith("--"))?.replace(/\/$/, ""); const stop = (why: string): never => { console.error(why); process.exit(1); };
if (!from) stop("usage: DATABASE_URL=postgres://... bun tools/restore.ts https://the-forum-or-a-witness");
const get = async (p: string): Promise<any> => { const r = await fetch(from + p, { headers: { accept: "application/json" } }); if (!r.ok) stop(`${from + p} answered ${r.status}`); return r.json(); };
await sql.unsafe(schema).simple(); if ((await sql`select 1 from log limit 1`).length) stop("that database already holds a forum. Restore only into an empty one");
const L = await get("/log"), cp = L.checkpoint; if (!cp) stop("there's no signed fingerprint there");
if (!rehearse && logKey.pub !== L.log_key) stop("LOG_KEY isn't the key this record is signed with, so the forum couldn't carry it on");
if (!(await verify(L.log_key, "checkpoint", { size: cp.size, root: cp.root, rsize: cp.rsize, rroot: cp.rroot, t: cp.t }, cp.sig))) stop("the fingerprint isn't signed by the log key");
const entries: string[] = []; while (entries.length < cp.size) { const { entries: e } = await get(`/log/entries?from=${entries.length}&n=2000`); if (!e.length) stop("the entries stop too soon"); entries.push(...e); } entries.length = cp.size;
const views: string[] = []; while (views.length < cp.rsize) { const { leaves } = await get(`/log/views?from=${views.length}&n=20000`); if (!leaves.length) stop("the views stop too soon"); views.push(...leaves); } views.length = cp.rsize;
const texts = new Map<number, { salt: Uint8Array; body: string }>(); for (let at = 0; ; ) { const { texts: t } = await get(`/text?from=${at}&n=1000`); if (!t.length) break; for (const x of t) if (x.id < cp.size) texts.set(x.id, { salt: unb64u(x.salt), body: x.body }); at = t.at(-1).id + 1; }

const names = new Map<number, { name: string; salt: Uint8Array }>(); { const has = (await fetch(`${from}/names?from=0&n=1`, { headers: { accept: "application/json" } })).ok; for (let at = 0; has; ) { const { names: t } = await get(`/names?from=${at}&n=1000`); if (!t?.length) break; for (const x of t) if (x.id < cp.size) names.set(x.id, { name: x.name, salt: unb64u(x.salt) }); at = t.at(-1).id + 1; } }

const nameless: number[] = [], unnamed = new Set<number>(); const lost: number[] = [], gone = new Set<number>(), removedBy = new Map<number, number>(), works = new Set<string>();
for (const e of entries) { const x = JSON.parse(e); if (x.kind === "redact") { gone.add(x.op.target); removedBy.set(x.op.target, x.id); } if (x.kind === "restore") { gone.delete(x.op.target); removedBy.delete(x.op.target); } }
await sql.begin(async (tx) => {
  let cuts: Splitter = "s1"; await open(tx); const E = entries.map((e) => JSON.parse(e)); for (const x of E) if (x.kind === "unname") unnamed.add(x.op.target);
  const latest = new Map<string, number>(), stale = new Set<number>(); // what an adjudicator said about themselves is kept only until they say something else, or leave
  for (const x of E) if (x.kind === "act" && (x.act.do === "about" || x.act.do === "remove")) { const k = x.act.do === "about" ? x.key : x.act.key, old = latest.get(k); if (old !== undefined) stale.add(old); latest.set(k, x.id); }
  /** The name that came with an entry, checked, or null if it was taken away or this copy never had it. */
  const nameOf = async (id: number, hash: string) => { const n = names.get(id); if (!n) { if (!unnamed.has(id) && !gone.has(id)) nameless.push(id); return null; } if (unnamed.has(id) || gone.has(id) || nameHash(n.salt, n.name) !== hash) throw new Error(`the name on entry ${id} ${unnamed.has(id) || gone.has(id) ? "should be gone" : "was altered"}`); await tx`insert into names (id, name, salt) values (${id}, ${n.name}, ${Buffer.from(n.salt)})`; return n.name; };
  const leaves = entries.map((e) => leafHash(utf8(e)));
  for (let i = 0; i < E.length; i += 1000) await tx`insert into log ${(tx as any)(E.slice(i, i + 1000).map((x, k) => ({ id: x.id, t: x.t, kind: x.kind, entry: entries[i + k], leaf: Buffer.from(leaves[i + k]!) })))}`;
  for (let i = 0; i < E.length; i += 5000) await addLeaves(tx, LOG, i, leaves.slice(i, i + 5000)); if (hex(await range(LOG, tx)(0, cp.size)) !== cp.root) throw new Error("the entries don't give the signed fingerprint");
  for (let i = 0; i < views.length; i += 5000) { const part = views.slice(i, i + 5000); await tx`insert into receipts ${(tx as any)(part.map((v, k) => ({ leaf: Buffer.from(unhex(v)), post: -1, idx: i + k })))}`; await addLeaves(tx, VIEWS, i, part.map((v) => leafHash(unhex(v)))); }
  if (cp.rsize && hex(await range(VIEWS, tx)(0, cp.rsize)) !== cp.rroot) throw new Error("the views don't give the signed fingerprint");
  await tx`insert into checkpoints ${(tx as any)({ size: cp.size, root: cp.root, rsize: cp.rsize, rroot: cp.rroot, t: cp.t, sig: cp.sig })}`;
  const by = new Map<string, { id: number; thread: number }>(), thread = new Map<number, number>();
  for (const x of E) {
    if (x.kind === "genesis") { cuts = x.splitter ?? "s1"; for (const f of x.founders ?? []) await tx`insert into adjudicators (key, name, founder, log, last) values (${f.key}, ${f.name}, true, ${x.id}, ${x.id})`; await adopt(tx); }
    if (x.kind === "username") { const n = await nameOf(x.id, x.username.name); if (n) await settle(tx, x.username.key, n, x.id, x.t, true); }
    if (x.kind === "link") await tx`insert into links (main, alias, log) values (${x.link.main}, ${x.link.alias}, ${x.id})`;
    if (x.kind === "rules") cuts = x.op.splitter;
    if (x.kind === "post") {
      const p = x.post, t = texts.get(x.id), rules = cuts, b = t && (JSON.parse(t.body) as Body); if (b && (gone.has(x.id) || bodyHash(t!.salt, b) !== p.body)) throw new Error(`the text of post ${x.id} ${gone.has(x.id) ? "should be gone" : "was altered"}`); if (!b && !gone.has(x.id)) lost.push(x.id);
      const prev = p.continues === undefined ? undefined : typeof p.continues === "string" ? by.get(`${p.key} ${p.continues}`)! : { id: p.continues, thread: thread.get(p.continues)! }; by.set(`${p.key} ${p.body}`, { id: x.id, thread: prev?.thread ?? x.id }); thread.set(x.id, prev?.thread ?? x.id);
      if (b) await tx`insert into bodies (id, salt, body) values (${x.id}, ${Buffer.from(t!.salt)}, ${canonical(b)})`;
      await tx`insert into posts (id, key, t, hash, parent, ps, continues, thread, replaces, seal, ends, splitter, state, redaction) values (${x.id}, ${p.key}, ${x.t}, ${p.body}, ${p.parent ?? null}, ${p.ps ?? null}, ${prev?.id ?? null}, ${prev?.thread ?? x.id}, ${p.replaces ?? null}, ${p.seal ?? null}, ${b ? read(b.text, rules).map((u) => u.end) : []}, ${rules}, ${b ? "public" : "redacted"}, ${removedBy.get(x.id) ?? null})`;
      if (p.pen !== undefined) { await tx`update posts set pen=${p.pen} where id=${x.id}`; await nameOf(x.id, p.pen); }
      const edges: any[] = [], add = (o: any) => edges.push({ src: x.id, dst: null, work: null, s: null, quote: null, ...o });
      for (const c of b ? (b.cites ?? []).map((c) => [c.to, c.s, c.quote] as const) : (p.cites ?? []).map((c: any) => [c[0], c[1], null])) { if (typeof c[0] === "string") { add({ work: c[0], kind: "cite", quote: c[2] }); works.add(c[0].split(":")[1]!); } else add({ dst: c[0], kind: "cite", s: c[1] ?? null, quote: c[2] }); }
      if (p.parent !== undefined) add({ dst: p.parent, kind: "reply", s: p.ps ?? null }); if (p.replaces !== undefined) add({ dst: p.replaces, kind: "replaces" }); for (const c of p.concedes ?? []) add(Array.isArray(c) ? { dst: c[0], s: c[1], kind: "concedes" } : { dst: c, kind: "concedes" });
      if (edges.length) await tx`insert into edges ${(tx as any)(edges)} on conflict do nothing`;
      await tx`insert into keys (key, posts, first_t) values (${p.key}, 1, ${x.t}) on conflict (key) do update set posts = keys.posts + 1`; if (b) await tx`insert into jobs (kind, post) values ('embed', ${x.id})`;
    }
    if (x.kind === "react") await tx`insert into reacts (post, react, s, key, log, t) values (${x.act.post}, ${x.act.react}, ${x.act.s ?? null}, ${x.key}, ${x.id}, ${x.t})`;
    if (x.kind === "claim") await tx`insert into claims (post, key, log) values (${x.claim.post}, ${x.claim.key}, ${x.id})`;
    if (x.kind === "concept") await tx`insert into jobs (kind, post) values ('concept', ${x.id})`;
    if (x.kind === "refusals") await tx`insert into refusals (day, by, n, log) values (${x.day}, ${x.by}, ${x.n}, ${x.id}) on conflict do nothing`;
    if (x.kind === "act") {
      const a = x.act; await tx`update adjudicators set last=${x.id} where key=${x.key}`;
      if (a.do === "add") await tx`insert into adjudicators (key, name, log, last) values (${a.key}, ${a.name}, ${x.id}, ${x.id})`; if (a.do === "add" && fold(a.name) && !(await tx`select 1 from usernames where key=${a.key} and current and fold=${fold(a.name)}`).length) await settle(tx, a.key, plain(a.name), x.id, x.t, false);
      if (a.do === "about") { await unsay(tx, x.key, x.id); if (a.text && !stale.has(x.id)) await nameOf(x.id, a.text); }
      if (a.do === "release") await tx`insert into releases (fold, key, log) values (${fold(a.name)}, ${a.key}, ${x.id}) on conflict (fold) do update set key=excluded.key, log=excluded.log`;
      if (a.do === "remove") { await unsay(tx, a.key); await tx`delete from list_items where owner=${a.key}`; await tx`delete from adjudicators where key=${a.key}`; }
      if (a.do === "preset") await tx`update adjudicators set preset=${tx.json(a.rules)}, preset_log=${x.id} where key=${x.key}`;
      if (a.do === "list") { if (a.remove?.length) await tx`delete from list_items where owner=${x.key} and list=${a.list} and post = any(${a.remove})`; for (const p of a.add ?? []) await tx`insert into list_items (owner, list, post, log) values (${x.key}, ${a.list}, ${p}, ${x.id}) on conflict do nothing`; }
    }
  }
  await recount(tx, thread.keys()); if (lost.length) throw new Error(`no text for ${lost.join(", ")}, and no removal on record. The copy isn't complete`);
}).catch((e) => stop(`Nothing was restored: ${e.message}`));
const untitled: string[] = []; for (const w of works) if (typeof (await work(w).catch(() => "")) === "string") untitled.push(w);
console.log(`Restored ${entries.length} entries, ${texts.size} texts, ${views.length} views, ${names.size} names, ${gone.size} removed posts left out.${nameless.length ? ` This copy has no name for entries ${nameless.slice(0, 20).join(", ")}, so those are left without one.` : ""} It matches the fingerprint signed at ${cp.t}.${untitled.length ? ` Couldn't look up the titles of ${untitled.join(", ")}.` : ""}\nNext: point the forum at this database and call /api/tick, which compares the sentences again.`); process.exit(0);
