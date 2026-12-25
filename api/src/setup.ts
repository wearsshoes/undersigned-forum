// First run: make the tables and write the first log entries. Does nothing once the log has started.
import { createHash } from "node:crypto";
import { hex, REACTS, sign, SPLITTER } from "@forum/core";
import calibration from "../../embed/calibration.json" with { type: "json" };
import { found } from "./adjudicate";
import { cfg, logKey, opKey, sql } from "./config";
import { append } from "./log";
import { settings } from "./metrics";
import { adopt, open, RESERVED } from "./names";
import { fill } from "./seek";
import { rules } from "./text";
import { schema } from "./schema";
/** Test logs we've said goodbye to, by the fingerprint of their first entry. Only a log on this list is ever wiped. */
const RETIRED = ["318763a7f5647e3be15d980c03a632cc6ecb00e28fe76e251d40dc04ee6ed99c"];
async function retire() {
  if (!(await sql`select to_regclass('public.log') t`)[0]!.t) return; const [g] = await sql`select leaf from log where id=0`;
  if (!g || !cfg.testing || !RETIRED.includes(hex(new Uint8Array(g.leaf)))) return;
  const ours = [...schema.matchAll(/create table if not exists (\w+)/g)].map((m) => m[1]!); await sql.unsafe(`drop table if exists ${ours.join(", ")} cascade`);
}
/** Put the list of reserved usernames on the record, by its fingerprint, whenever it changes. */
async function reserve() {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4711)`; const [l] = await tx`select entry from log where kind='reserved' order by id desc limit 1`; if (l && JSON.parse(l.entry).op.hash === RESERVED.hash) return;
    const op = { at: new Date().toISOString(), type: "reserved", ...RESERVED }; await append(tx, "reserved", { op, sig: await sign(opKey, "op", op) });
  });
}
export async function setup(founders: { name: string; key: string }[]) {
  await retire(); await sql.unsafe(schema).simple(); await open(); await settings();
  // Matches kept from before the closer cutoff. Derived data, so it can simply be trimmed.
  await sql`update edges set hits=(select coalesce(jsonb_agg(h), '[]'::jsonb) from jsonb_array_elements(hits) h where (h->>2)::int < ${cfg.close}) where exists (select 1 from jsonb_array_elements(hits) h where (h->>2)::int >= ${cfg.close})`;
  // Posts from before places existed, oldest first because each hangs from an older one. The lock keeps new ones out until it's done.
  if ((await sql`select 1 from posts p where not exists (select 1 from places where post=p.id) limit 1`).length) await sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(4711)`; await tx`select place_all()`; });
  if ((await sql`select 1 from log limit 1`).length) {
    // A log that began under older rules: put the new ones on the record. They hold from the next entry on, and earlier posts keep their sentences.
    if ((await rules()) !== SPLITTER) await sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(4711)`; if ((await rules(tx)) === SPLITTER) return; const op = { at: new Date().toISOString(), type: "rules", splitter: SPLITTER, markup: "markdown" }; await append(tx, "rules", { op, sig: await sign(opKey, "op", op) }); });
    await sql.begin((tx) => adopt(tx)); await reserve(); await fill(); return false;
  }
  if (!founders.length) throw new Error("name the founding adjudicators in FOUNDERS before the first run");
  await found(founders, { name: "Undersigned", test: cfg.testing || undefined, splitter: SPLITTER, markup: "markdown", reacts: Object.keys(REACTS), embedding: { model: calibration.model, version: calibration.version, prefix: "task: sentence similarity | query: ", calibration: createHash("sha256").update(JSON.stringify(calibration)).digest("hex"), cutoff: cfg.cutoff }, log_key: logKey.pub, operator_key: opKey.pub }); await reserve();
  return true;
}
