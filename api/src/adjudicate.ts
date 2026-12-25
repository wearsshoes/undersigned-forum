import { badRule, badUsername, canonical, fold, hex, LIST, NAME, verify, type Rule } from "@forum/core";
import { sql, type Tx } from "./config";
import { append } from "./log";
import { adopt, badSaid, heldBack, NOTYET, open, plain, refusal, saltOf, say, settle, unsay } from "./names";

export interface View { name: string; rules: Rule[]; labels: string[]; key?: string; pinned?: { list: string; from?: string; read: string; about?: number }[] }
const NONE: View = { name: "none", rules: [], labels: [] };
/** By key, by name, or by a name they used to have, so old links and saved choices keep working. */
export const judge = async (q: string) => { const [a] = await sql`select name, key, preset, last from adjudicators where key=${q} or lower(name)=lower(${q})`; return a ?? ((await open()) ? (await sql`select a.name, a.key, a.preset, a.last from usernames u join adjudicators a on a.key=u.key where u.fold=${fold(q)} and u.name is not null`)[0] : undefined); };
/** null means the reader has to choose. A forum with no adjudicators yet has nothing to choose from. */
export async function viewOf(q?: string): Promise<View | null> {
  if (q === "none") return NONE;
  if (!q) return (await sql`select 1 from adjudicators limit 1`).length ? null : NONE;
  const a = await judge(q); if (!a) return null;
  const all = (a.preset ?? []) as Rule[], rules = all.filter((r) => r.rule !== "pin"), pins = all.flatMap((r) => (r.rule === "pin" ? [r] : [])); // only the rules that decide what shows
  const names = pins.some((r) => r.of) ? new Map((await sql`select key, name from adjudicators`).map((x) => [x.key as string, x.name as string])) : undefined;
  const pinned = pins.flatMap((r) => { const from = r.of && r.of !== a.key ? names!.get(r.of) : a.name; return from ? [{ list: r.list, from: from === a.name ? undefined : from, read: `/a/${encodeURIComponent(from)}/${r.list}?view=${encodeURIComponent(a.name)}`, about: r.about }] : []; });
  return { name: a.name, key: a.key, rules, pinned: pinned.length ? pinned : undefined, labels: rules.map((r) => r.rule === "citations_match" ? "doesn't match what it cites" : r.rule === "reacts" ? `fewer than ${r.min} ${r.min === 1 ? "react" : "reacts"}` : r.rule === "on_list" ? `not on the list "${r.list}"` : `on the list "${r.list}"`) };
}
export async function choices(url: string) {
  const at = (v: string) => { const u = new URL(url); u.searchParams.set("view", v); return u.pathname + decodeURIComponent(u.search); };
  return [...(await sql`select name, preset from adjudicators order by random()`).map((a) => ({ view: a.name, rules: a.preset ?? [], url: at(a.name) })), { view: "none", url: at("none") }];
}
/** One column per rule for post p: 'ok', 'no', or 'wait' when the comparison hasn't run. */
export const flags = (v: View) => v.rules.reduce((acc: any, r, i) => sql`${acc}, ${
  r.rule === "citations_match" ? sql`(select case when count(*) filter (where e2.matched = false) > 0 then 'no' when count(*) filter (where e2.matched is null) > 0 then 'wait' else 'ok' end
      from edges e2 join posts d on d.id=e2.dst and d.state <> 'redacted' where e2.src=p.id and e2.kind in ('reply','cite'))`
  : r.rule === "reacts" ? sql`(select case when count(*) >= ${r.min} then 'ok' else 'no' end from reacts r2 where r2.post=p.id and r2.log is not null ${r.by_author ? sql`` : sql`and r2.key <> p.key`})`
  : sql`(select case when ${(r as { rule: string }).rule === "on_list"} <> exists (select 1 from list_items l where l.owner=${r.of ?? v.key!} and l.list=${r.list} and l.post=p.id) then 'no' else 'ok' end)`} as ${sql(`f${i}`)}`, sql``);

export async function found(founders: { name: string; key: string }[], rest: object) {
  await sql.begin(async (tx) => { const e = await append(tx, "genesis", { ...rest, founders }); for (const f of founders) await tx`insert into adjudicators (key, name, founder, log, last) values (${f.key}, ${f.name}, true, ${e.id}, ${e.id})`; if (await open(tx)) await adopt(tx); });
}
const leafOf = async (tx: Tx, id: number) => { const [r] = await tx`select leaf from log where id=${id}`; return r ? hex(new Uint8Array(r.leaf)) : null; };

export async function applyAct(q: any): Promise<string | { entry: number }> {
  const a = q?.act; if (!a || typeof q.key !== "string" || typeof q.sig !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(q.sig)) return "send {act, key, sig}";
  if (!(await verify(q.key, "act", a, q.sig))) return "that signature doesn't check out";
  return sql.begin(async (tx): Promise<string | { entry: number }> => {
    const [me] = await tx`select * from adjudicators where key=${q.key} for update`; if (!me) return "that key isn't an adjudicator";
    if (!Number.isSafeInteger(a.head?.id) || a.head.id < me.last || (await leafOf(tx, a.head.id)) !== a.head.fp || Object.keys(a.head).length !== 2) return "act.head must be a log entry no older than your last act. GET /a";
    const known: Record<string, string[]> = { about: ["text"], release: ["key", "name", "why"], add: ["key", "name"], remove: ["key"], preset: ["rules"], list: ["list", "add", "remove", "at"] };
    if (!known[a.do]) return "act.do must be about, add, remove, release, preset or list";
    for (const k of Object.keys(a)) if (!["do", "head", ...known[a.do]!].includes(k)) return `unknown field act.${k}`;
    const log = async () => { const e = await append(tx, "act", { act: a, key: q.key, sig: q.sig }); await tx`update adjudicators set last=${e.id} where key=${q.key}`; return e.id; };
    if (a.do === "about") { // the words are kept apart, like names, and go when they say something else or leave
      if (!(await open(tx))) return NOTYET; const bad = await badSaid(tx, q.key, a.text, q.about, q.salt); if (bad) return bad;
      const id = await log(); await unsay(tx, q.key, id); if (a.text) await say(tx, id, canonical(q.about), saltOf(q.salt)!); return { entry: id };
    }
    if (a.do === "add") {
      if (!me.founder) return "only founders can add adjudicators";
      if (!/^[A-Za-z0-9_-]{43}$/.test(a.key) || !NAME.test(a.name) || ["none", "listed"].includes(a.name.toLowerCase())) return "add needs a key and a plain name of up to 40 characters";
      if ((await tx`select 1 from adjudicators where key=${a.key} or lower(name)=lower(${a.name})`).length) return "that key or name is taken";
      const f = fold(a.name), named = f && (await open(tx)), t = new Date().toISOString();
      if (named) { const [u] = await tx`select fold, name from usernames where key=${a.key} and current and own`; if (u && u.fold !== f) return `that key already has a username, ${u.name}. Add it under that`; const no = await refusal(tx, a.key, f); if (no) return no; }
      const id = await log(); if (named && !(await tx`select 1 from usernames where key=${a.key} and current and fold=${f}`).length) await settle(tx, a.key, plain(a.name), id, t, false); await tx`insert into adjudicators (key, name, log, last) values (${a.key}, ${a.name}, ${id}, ${id})`; return { entry: id };
    }
    if (a.do === "remove") { // what they did stays in the log. Their view and lists stop being offered
      if (!me.founder) return "only founders can remove adjudicators";
      const [x] = await tx`select founder from adjudicators where key=${String(a.key)}`; if (!x) return "that key isn't an adjudicator"; if (x.founder) return "founders can't be removed";
      const id = await log(); await unsay(tx, a.key); await tx`delete from list_items where owner=${a.key}`; await tx`delete from adjudicators where key=${a.key}`; return { entry: id };
    }
    if (a.do === "release") { // for now, founders decide when somebody has shown that a reserved name is theirs. The reason stays on the record
      if (!me.founder) return "only founders can release a reserved name"; const bad = badUsername(a.name); if (bad) return bad; const f = fold(a.name);
      if (!/^[A-Za-z0-9_-]{43}$/.test(a.key) || typeof a.why !== "string" || a.why.trim().length < 8 || a.why.length > 300) return "release needs a key, a name, and why: what showed that it's theirs, in 8 to 300 characters. It stays on the record";
      if (!(await open(tx))) return NOTYET; if (!heldBack(f)) return "that name isn't reserved, so anyone can take it"; if ((await tx`select 1 from usernames where fold=${f}`).length) return "somebody has that name";
      const id = await log(); await tx`insert into releases (fold, key, log) values (${f}, ${a.key}, ${id}) on conflict (fold) do update set key=excluded.key, log=excluded.log`; return { entry: id };
    }
    if (a.do === "preset") {
      if (!Array.isArray(a.rules) || a.rules.length > 8) return "rules is a list of up to 8";
      for (const r of a.rules) { const bad = badRule(r); if (bad) return bad; if ("about" in r && r.about !== undefined && (r.about > a.head.id || !(await tx`select 1 from posts where id=${r.about}`).length)) return `there's no post ${r.about} to say what "${r.list}" is about`; }
      const id = await log(); await tx`update adjudicators set preset=${tx.json(a.rules)}, preset_log=${id} where key=${q.key}`; return { entry: id };
    }
    const add = a.add ?? [], rm = a.remove ?? [], ids = [...add, ...rm];
    if (!LIST.test(a.list) || !Array.isArray(add) || !Array.isArray(rm) || !ids.length || ids.length > 500 || new Set(ids).size !== ids.length || !ids.every((x: unknown) => Number.isSafeInteger(x))) return "list needs a name, and up to 500 different post ids to add or remove";
    const at: Record<string, string> = {}; for (const p of await tx`select l.id, l.leaf from log l join posts p on p.id=l.id where l.id = any(${ids})`) at[p.id] = hex(new Uint8Array(p.leaf));
    if (Object.keys(at).length !== ids.length) return "one of those isn't a post";
    if (canonical(at) !== canonical(a.at ?? {})) return "act.at must give the fingerprint of every post listed";
    const id = await log();
    if (rm.length) await tx`delete from list_items where owner=${q.key} and list=${a.list} and post = any(${rm})`;
    for (const p of add) await tx`insert into list_items (owner, list, post, log) values (${q.key}, ${a.list}, ${p}, ${id}) on conflict do nothing`;
    return { entry: id };
  });
}
