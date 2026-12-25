// Usernames, pen names and linked keys. Names are kept apart from the log, which holds only their salted hashes, so a name can be taken away and leave the rest standing.
import { PEOPLE } from "./people"; import { badAbout, badPen, canonical, badUsername, fold, hex, likeUsername, nameHash, sign, unb64u, verify, type About, type Linking, type Named, type Taking } from "@forum/core";
import { createHash } from "node:crypto";
import reserved from "./data/reserved.json" with { type: "json" };
import { opKey, sql, type Tx } from "./config";
import { append } from "./log";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");

/** Are the tables there? Not between a deploy and the setup that follows it. Until then posts read and write as they always did, only without names. */
let on = false;
export const open = async (tx: Tx = sql) => on ||= (await tx`select to_regclass('public.usernames') t`)[0]!.t !== null;
export const shut = () => { on = false; };
export const NOTYET = "names aren't open yet after an update. Try again later";
const DAYS = 30; // between changes of username, so one key can't collect names

// ---------- names nobody can simply take ----------
const never = new Set(reserved.never), pen = new Set(reserved.pen), held = new Set(reserved.held), model = new RegExp(`^(${reserved.models.join("|")})\\d+[a-z]?$`);
export const RESERVED = { hash: digest(JSON.stringify(reserved)), count: never.size + pen.size + held.size };
export const heldBack = (f: string): string | null => never.has(f) ? "that's one of the forum's own words, so nobody can have it as a username"
  : pen.has(f) || model.test(f) ? "that name is kept for everyone, so nobody can have it as a username. You can still sign posts with it, as a pen name"
  : held.has(f) ? "that name is held for the well-known person or company it belongs to. If that's you, show your key on a site or account known to be yours and write to reports@undersigned.forum. Anyone can use it as a pen name" : null;

// ---------- looking up ----------
/** Every key publicly linked to this one, itself included. */
export const group = async (key: string, tx: Tx = sql): Promise<string[]> => (await open(tx)) ? (await tx`with recursive g(key) as (select ${key}::text union select case when l.main = g.key then l.alias else l.main end from g join links l on g.key in (l.main, l.alias)) select key from g limit 200`).map((r) => r.key) : [key];
/** Pen names and usernames for a list of posts. */
export async function faces(ps: { id: number; key: string }[]): Promise<(p: { id: number; key: string }) => { pen?: string; username?: string }> {
  if (!ps.length || !(await open())) return () => ({});
  const [n, u] = await Promise.all([sql`select id, name from names where id = any(${ps.map((p) => p.id)})`, sql`select key, name from usernames where current and key = any(${[...new Set(ps.map((p) => p.key))]})`]);
  const pens = new Map(n.map((r) => [r.id as number, r.name as string])), users = new Map(u.map((r) => [r.key as string, r.name as string])); return (p) => ({ pen: pens.get(p.id), username: users.get(p.key) });
}
/** How one post is signed. If its pen name is also somebody's username and nothing ties the two, say that much. Never that it isn't them: they may be posting in secret. */
export async function signature(p: { id: number; key: string; pen?: string | null }, claimed?: string | null) {
  if (!(await open())) return {}; const f = (await faces([p, ...(claimed ? [{ id: -1, key: claimed }] : [])])), { pen, username } = f(p), like = pen ? likeUsername(pen) : "";
  const [h] = like.length >= 3 ? await sql`select name, key from usernames where fold=${like} and name is not null` : [], tied = h && (h.key === claimed || (await group(p.key)).includes(h.key));
  return { pen, pen_removed: p.pen && !pen ? true : undefined, username, claimed_username: claimed ? f({ id: -1, key: claimed }).username : undefined, no_proven_link_to: h && !tied ? h.name as string : undefined };
}
export const holder = async (name: string, tx: Tx = sql) => (await open(tx)) ? (await tx`select fold, name, key, current, t from usernames where fold=${fold(name)} and name is not null`)[0] : undefined;
/** What's public about a key, whether or not it has a name. */
export async function profile(key: string) {
  const [[k], names, [a], links] = await Promise.all([sql`select first_t, posts from keys where key=${key}`, (await open()) ? sql`select name, current from usernames where key=${key} and name is not null order by log` : [], sql`select name from adjudicators where key=${key}`, group(key)]);
  if (!k && !names.length && !a) return null; const others = links.filter((x) => x !== key), who = await faces(others.map((x) => ({ id: -1, key: x })));
  return { key, username: names.find((n) => n.current)?.name as string | undefined, was: names.some((n) => !n.current) ? names.filter((n) => !n.current).map((n) => n.name as string) : undefined, since: k?.first_t as Date | undefined, wrote: (k?.posts as number | undefined) ?? 0, adjudicator: a?.name as string | undefined, about: (await abouts([key])).get(key), linked: others.length ? others.map((x) => ({ key: x, username: who({ id: -1, key: x }).username })) : undefined };
}

// ---------- taking a name ----------
const lock = (tx: Tx) => tx`select pg_advisory_xact_lock(4711)`; // the log's own lock: nobody else can take the name in between
const isKey = (k: unknown): k is string => typeof k === "string" && /^[A-Za-z0-9_-]{43}$/.test(k), isSig = (k: unknown): k is string => typeof k === "string" && /^[A-Za-z0-9_-]{86}$/.test(k), isHash = (h: unknown) => typeof h === "string" && /^[0-9a-f]{64}$/.test(h);
export function saltOf(s: unknown): Uint8Array | null { try { const b = unb64u(s as string); return b.length >= 16 && b.length <= 64 && new Set(b).size > 4 ? b : null; } catch { return null; } }
/** Only the forum can work this out, so a name that was taken away can be refused from then on without anyone learning what it was. */
const mark = async (f: string) => `!${digest(await sign(opKey, "blocked-name", f))}`;
/** A recent entry, no older than the last thing of this kind the key did. */
async function badHead(tx: Tx, head: any, last: number) {
  const shape = head && Object.keys(head).length === 2 && Number.isSafeInteger(head.id) && isHash(head.fp), [r] = shape ? await tx`select leaf from log where id=${head.id}` : [];
  return !r || head.id < last || hex(new Uint8Array(r.leaf)) !== head.fp ? "head must be the latest log entry: GET /a gives it" : null;
}
/** Why this key can't have this name, or null. */
export async function refusal(tx: Tx, key: string | undefined, f: string): Promise<string | null> {
  const [x] = await tx`select key, name from usernames where fold in (${f}, ${await mark(f)})`;
  if (x) return x.key === key && x.name ? null : "that username is taken. Usernames are never given to anyone else, even when their owner stops using them";
  return (await tx`select 1 from releases where fold=${f} and key=${key ?? ""}`).length ? null : heldBack(f);
}
export async function take(q: any): Promise<string | { entry: number }> {
  const u = q?.username as Taking | undefined; if (!u || !isKey(u.key) || !isHash(u.name) || !isSig(q.sig) || Object.keys(u).some((k) => !["key", "name", "head"].includes(k))) return "send {username: {key, name, head}, sig, name, salt}, where username.name is sha256(salt || \"forum-name-v1\\n\" || name)";
  const bad = badUsername(q.name); if (bad) return bad; const salt = saltOf(q.salt); if (!salt) return "salt must be 16 to 64 random bytes";
  if (nameHash(salt, q.name) !== u.name) return "username.name doesn't match the name and salt"; if (!(await verify(u.key, "username", u, q.sig))) return "that signature doesn't check out"; if (!(await open())) return NOTYET;
  return sql.begin(async (tx): Promise<string | { entry: number }> => {
    await lock(tx); const f = fold(q.name), [me] = await tx`select max(log) filter (where own) as last, max(t) filter (where own and name is not null) as t from usernames where key=${u.key}`, [now] = await tx`select fold, name from usernames where key=${u.key} and current`, head = await badHead(tx, u.head, me?.last ?? 0);
    if (head) return head; const judge = (await tx`select 1 from adjudicators where key=${u.key}`).length > 0; if (!judge && !(await tx`select 1 from keys where key=${u.key} and posts > 0`).length) return "post something first, then take a username";
    if (now?.name === q.name) return "that's already your username"; const no = await refusal(tx, u.key, f); if (no) return no;
    if (me?.t && Date.now() - me.t.getTime() < DAYS * 864e5) return `a username can be changed once every ${DAYS} days`;
    const e = await append(tx, "username", { username: u, sig: q.sig }); await tx`insert into names (id, name, salt) values (${e.id}, ${q.name}, ${Buffer.from(salt)})`; await settle(tx, u.key, q.name, e.id, e.t, true); return { entry: e.id };
  });
}
/** Give a key its current name. Also used when rebuilding from the log. */
export async function settle(tx: Tx, key: string, name: string, log: number, t: string, own: boolean) {
  const f = fold(name); if (!f) return; await tx`update usernames set current=false where key=${key} and current`;
  await tx`insert into usernames (fold, name, key, log, t, current, own) values (${f}, ${name}, ${key}, ${log}, ${t}, true, ${own}) on conflict (fold) do update set name=excluded.name, log=excluded.log, t=excluded.t, current=true, own=excluded.own where usernames.key=${key}`;
  if (own) await tx`update adjudicators set name=${name} where key=${key}`;
}
/** An adjudicator's name is their username. One given by a founder may have capitals and spaces, which its username form does without. */
export const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^[-_]+|[-_]+$/g, "");
/** Names from before there were usernames, or given by a founder. */
export async function adopt(tx: Tx) {
  for (const a of await tx`select a.name, a.key, a.log, l.t from adjudicators a join log l on l.id=a.log where not exists (select 1 from usernames u where u.key=a.key and u.current)`) if (!(await tx`select 1 from usernames where fold=${fold(a.name)}`).length) await settle(tx, a.key, plain(a.name), a.log, a.t, false);
}

// ---------- who an adjudicator says they are ----------
/** Kept with the names, by the entry it came in. `meta` holds which entry is each adjudicator's latest. */
const slot = (key: string) => `about:${key}`;
async function said(keys: string[]) {
  const m = new Map<string, About>(), rows = keys.length ? await sql`select k, v from meta where k = any(${keys.map(slot)})` : [], ids = rows.map((r) => Number(r.v)), text = ids.length && (await open()) ? new Map((await sql`select id, name from names where id = any(${ids})`).map((n) => [Number(n.id), n.name as string])) : undefined;
  for (const r of rows) { const t = text?.get(Number(r.v)); if (t) m.set(r.k.slice(6), JSON.parse(t)); } for (const k of keys) if (PEOPLE[k] && !rows.some((r) => r.k === slot(k))) m.set(k, PEOPLE[k]!); return m;
}
/** As it's served: `for` is the other adjudicator's name and key. */
export async function abouts(keys: string[]) {
  const mine = await said(keys), fors = [...new Set([...mine.values()].flatMap((a) => a.for ?? []))], them = await said(fors), as = new Map((fors.length ? await sql`select key, name from adjudicators where key = any(${fors})` : []).map((a) => [a.key as string, a.name as string]));
  return new Map([...mine].map(([k, a]) => [k, { name: a.name, url: a.url, run_by: a.run_by, on_behalf_of: a.for && as.has(a.for) ? { name: them.get(a.for)?.name ?? as.get(a.for)!, key: a.for } : undefined }]));
}
/** What's wrong with it, or null. The act signs its hash. */
export async function badSaid(tx: Tx, key: string, hash: unknown, a: unknown, salt: unknown): Promise<string | null> {
  if (hash === undefined) return a === undefined && salt === undefined ? null : "act.text must be the hash of about"; const bad = badAbout(a); if (bad) return bad; const s = saltOf(salt); if (!s) return "salt must be 16 to 64 random bytes";
  if (nameHash(s, canonical(a)) !== hash) return "act.text doesn't match sha256(salt || \"forum-name-v1\\n\" || about as canonical JSON)"; const f = (a as About).for;
  return f && (f === key || !(await tx`select 1 from adjudicators where key=${f}`).length) ? "about.for must be another adjudicator's key" : null;
}
/** Take away what a key said before, and note the entry that did. No entry: they've stopped being an adjudicator. */
export async function unsay(tx: Tx, key: string, entry?: number) {
  const [old] = await tx`select v from meta where k=${slot(key)}`; if (old) await tx`delete from names where id=${Number(old.v)}`;
  if (entry === undefined) await tx`delete from meta where k=${slot(key)}`; else await tx`insert into meta (k, v) values (${slot(key)}, ${tx.json(entry)}) on conflict (k) do update set v=excluded.v`;
}
export const say = async (tx: Tx, entry: number, text: string, salt: Uint8Array) => { await tx`insert into names (id, name, salt) values (${entry}, ${text}, ${Buffer.from(salt)})`; };

// ---------- linking ----------
export async function link(q: any): Promise<string | { entry: number }> {
  const l = q?.link as Linking | undefined; if (!l || !isKey(l.main) || !isKey(l.alias) || l.main === l.alias || !isSig(q.sigs?.main) || !isSig(q.sigs?.alias) || Object.keys(l).some((k) => !["main", "alias", "head"].includes(k)) || Object.keys(q.sigs).length !== 2) return "send {link: {main, alias, head}, sigs: {main, alias}}, signed by both keys";
  if (!(await verify(l.main, "link", l, q.sigs.main)) || !(await verify(l.alias, "link", l, q.sigs.alias))) return "both keys have to sign it, and one of those signatures doesn't check out"; if (!(await open())) return NOTYET;
  return sql.begin(async (tx): Promise<string | { entry: number }> => {
    await lock(tx); const head = await badHead(tx, l.head, 0); if (head) return head; if ((await tx`select 1 from keys where key in (${l.main}, ${l.alias}) and posts > 0`).length < 2) return "both keys must have posted";
    if ((await tx`select 1 from links where main in (${l.main}, ${l.alias}) and alias in (${l.main}, ${l.alias})`).length) return "those two are linked already";
    const e = await append(tx, "link", { link: l, sigs: { main: q.sigs.main, alias: q.sigs.alias } }); await tx`insert into links (main, alias, log) values (${l.main}, ${l.alias}, ${e.id})`; return { entry: e.id };
  });
}

// ---------- pen names ----------
/** What's wrong with the name that came with a post, or null. The post signs its hash. */
export function badSigned(hash: unknown, named: unknown): string | null {
  if (hash === undefined && named === undefined) return null; const n = named as Named | undefined;
  if (!isHash(hash) || !n || typeof n !== "object" || Object.keys(n).some((k) => !["name", "salt"].includes(k))) return "a pen name needs both halves: post.pen, its hash, and pen: {name, salt} beside the body";
  const bad = badPen(n.name); if (bad) return bad; const salt = saltOf(n.salt); if (!salt) return "pen.salt must be 16 to 64 random bytes, its own and not the post's";
  return nameHash(salt, n.name) === hash ? null : "post.pen doesn't match sha256(pen.salt || \"forum-name-v1\\n\" || pen.name)";
}
export const keepPen = async (tx: Tx, id: number, hash: string, n: Named) => { await tx`insert into names (id, name, salt) values (${id}, ${n.name}, ${Buffer.from(unb64u(n.salt))})`; await tx`update posts set pen=${hash} where id=${id}`; };

/** The operator takes a name away: a post's pen name, a username, or what an adjudicator said about themselves, by the entry it came in. The post, or the key's posts, stay. */
export async function unname(tx: Tx, op: any, sig: string): Promise<string | { entry: number; also_on?: number[] }> {
  if (!op.grounds || !op.by || !Number.isSafeInteger(op.target)) return "need target, grounds and by"; if (!(await open(tx))) return NOTYET; await lock(tx);
  const [n] = await tx`select name from names where id=${op.target}`; if (!n) return "there's no name on that entry"; const post = (await tx`select 1 from posts where id=${op.target}`).length > 0, [u] = await tx`select u.fold, u.key from usernames u join log l on l.id=${op.target} and l.kind='username' where u.fold=${fold(n.name)}`;
  if (u && (await tx`select 1 from adjudicators where key=${u.key} and name=${n.name}`).length) return "that's an adjudicator's name. Take them off the list of adjudicators first";
  const e = await append(tx, "unname", { op, sig }); await tx`delete from names where id=${op.target}`;
  if (u) await tx`update usernames set fold=${await mark(u.fold)}, name=null, current=false where fold=${u.fold}`;
  const also = post ? [] : await tx`select n.id from names n where n.name=${n.name} and not exists (select 1 from posts p where p.id=n.id)`; return { entry: e.id, also_on: also.length ? also.map((x) => x.id as number) : undefined };
}
