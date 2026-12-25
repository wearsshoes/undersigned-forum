// Start a forum's log. Run by hand, once, against the database itself: the forum never starts or wipes a log on its own.
//   bun tools/found.ts                                        says what it would write, and stops
//   bun tools/found.ts --yes                                  writes it
//   DATABASE_URL='postgres://...' bun --env-file=keys/vercel.env tools/found.ts ...      for a forum that's online
// The founders come from FOUNDERS, or from data/founders.json (see tools/newkey.ts). On your own machine, two throwaway ones are made if there are none.
//   --test                   marks the log as a test. Only a log with that mark can ever be wiped
//   --wipe FINGERPRINT       replace a test log: the start of its first entry's fingerprint, 12 characters or more. A copy goes in data/ first
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { hex, newKey } from "@forum/core";
import { logKey, opKey, sql, type Tx } from "../api/src/config"; import { append, checkpoint } from "../api/src/log"; import { adopt, open, shut } from "../api/src/names"; import { schema } from "../api/src/schema"; import { declare } from "../api/src/setup"; import { forget } from "../api/src/text";
export interface Founding { name: string; founders: { name: string; key: string }[]; test?: boolean }
/** Counts what the host will bill us for this month, whatever log it was for. */
const KEEP = ["usage"];
const there = async (tx: Tx, table: string) => !!(await tx`select to_regclass(${"public." + table}) t`)[0]!.t;
/** The first entry of the log in this database, if it has one. */
export async function current(tx: Tx = sql) { if (!(await there(tx, "log"))) return; const [g] = await tx`select entry, leaf, (select count(*)::int from log) n, (select count(*)::int from log where kind='post') posts from log where id=0`; return g && { first: JSON.parse(g.entry), fp: hex(new Uint8Array(g.leaf)), entries: g.n as number, posts: g.posts as number }; }
/** The log says how it began in a few entries, one for each thing that changes on its own: what never does, who runs the forum, and then what the code runs by (see api/src/setup.ts). The newest of a kind holds. */
export async function write(tx: Tx, f: Founding) {
  await append(tx, "genesis", { name: f.name, log_key: logKey.pub, test: f.test || undefined });
  const e = await append(tx, "founders", { founders: f.founders, operator_key: opKey.pub }); for (const x of f.founders) await tx`insert into curators (key, name, founder, log, last) values (${x.key}, ${x.name}, true, ${e.id}, ${e.id})`;
  await adopt(tx); await declare(tx);
}
/** Everything in it that's public, for safekeeping. */
async function copy(tx: Tx) { return { entries: (await tx`select entry from log order by id`).map((r) => r.entry), texts: await tx`select id, encode(salt, 'base64') salt, body from bodies where state='public' order by id`, names: (await there(tx, "names")) ? await tx`select id, name, encode(salt, 'base64') salt from names order by id` : [], checkpoint: (await tx`select size, root, rsize, rroot, t, sig from checkpoints order by size desc, rsize desc limit 1`)[0] ?? null }; }
/** Start the log, all at once or not at all. With `wipe`, in place of a test log. */
export async function start(f: Founding, wipe?: { fp: string; save: (copy: object, fp: string) => void }) {
  if (!f.founders.length) throw new Error("name at least one founder"); if (new Set(f.founders.map((x) => x.key)).size < f.founders.length || f.founders.some((x) => !/^[A-Za-z0-9_-]{43}$/.test(x.key) || !x.name)) throw new Error("every founder needs a name and a key of their own");
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4711)`; const old = await current(tx); // nobody can post from here until it's done
    if (old && !wipe) throw new Error(`this database already has a log, ${old.fp}`); if (wipe && !old) throw new Error("there's no log here to wipe");
    if (old && wipe) {
      if (wipe.fp.length < 12 || !old.fp.startsWith(wipe.fp)) throw new Error(`that isn't the log in this database, which is ${old.fp}`);
      if (old.first.test !== true) throw new Error("that log isn't marked as a test, so it can't be wiped"); if (old.first.log_key !== logKey.pub) throw new Error("LOG_KEY isn't the key that log is signed with, so this may be the wrong forum's keys");
      if ((await there(tx, "reports")) && (await tx`select 1 from reports where closed is null limit 1`).length) throw new Error("there are open reports. Close them first with tools/reports.ts, because they go too");
      wipe.save(await copy(tx), old.fp); const ours = [...schema.matchAll(/create table if not exists (\w+)/g)].map((m) => m[1]!).filter((t) => !KEEP.includes(t)); await tx.unsafe(`drop table if exists ${ours.join(", ")} cascade`);
    }
    await tx.unsafe(schema).simple(); shut(); forget(); await open(tx); await write(tx, f);
  }).catch((e) => { shut(); forget(); throw e; });
  return checkpoint();
}

if (import.meta.main) {
  const args = process.argv.slice(2), has = (x: string) => args.includes(x), stop = (why: string): never => { console.error(why); process.exit(1); }, at = args.indexOf("--wipe"), wipe = at < 0 ? undefined : args[at + 1] ?? "", odd = args.find((x, i) => !["--yes", "--test", "--wipe"].includes(x) && (at < 0 || i !== at + 1)); if (odd) stop(`unknown: ${odd}`);
  const online = !!process.env.DATABASE_URL && !/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL); if (online && !(process.env.LOG_KEY && process.env.OPERATOR_KEY && process.env.FOUNDERS)) stop("LOG_KEY, OPERATOR_KEY and FOUNDERS have to be the forum's own: add --env-file=keys/vercel.env after bun");
  mkdirSync("data", { recursive: true });
  if (!process.env.FOUNDERS && !existsSync("data/founders.json")) { const fs = []; for (const name of ["First", "Second"]) { const k = await newKey(true); writeFileSync(`data/founder-${name.toLowerCase()}-key.json`, JSON.stringify(await crypto.subtle.exportKey("jwk", k.priv)), { mode: 0o600 }); fs.push({ name, key: k.pub }); } writeFileSync("data/founders.json", JSON.stringify(fs)); }
  const f: Founding = { name: "Undersigned", founders: JSON.parse(process.env.FOUNDERS ?? readFileSync("data/founders.json", "utf8")), test: has("--test") }, old = await current();
  console.log(old ? `In this database: ${old.first.name}, begun ${old.first.t}, ${old.entries} entries, ${old.posts} posts${old.first.test ? ", a test" : ""}\n  ${old.fp}` : "This database has no log.");
  if (old && wipe === undefined) { console.log("Nothing to do. To replace a test log, add --wipe and the start of its fingerprint."); process.exit(0); }
  console.log(`${old ? "It would be wiped for good, and replaced by" : "It would get"} a new log${f.test ? ", marked as a test" : ", which could never be wiped"}\n  founders: ${f.founders.map((x) => `${x.name} (${x.key.slice(0, 8)})`).join(", ")}\n  log key ${logKey.pub.slice(0, 8)}, operator key ${opKey.pub.slice(0, 8)}`);
  if (!has("--yes")) { console.log("Nothing has been changed. Add --yes to do it."); process.exit(0); }
  const cp = await start(f, wipe === undefined ? undefined : { fp: wipe, save: (x, fp) => { const to = `data/log-${fp.slice(0, 12)}.json`; writeFileSync(to, JSON.stringify(x, null, 1)); console.log(`A copy of the old log is in ${to}`); } }).catch((e) => stop(`Nothing was changed: ${e.message}`));
  const now = await current(); console.log(`Started. ${cp!.size} entries, first ${now!.fp}`); process.exit(0);
}
