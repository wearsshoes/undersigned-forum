// Upkeep, run by the daily job: make tables, and put on the record any rules this code runs by that the record doesn't say yet.
// It never starts a log and never wipes one. That's tools/found.ts, run by hand.
import { REACTS, sign, SPLITTER } from "@forum/core";
import { cfg, opKey, sql, type Tx } from "./config";
import { append } from "./log";
import { matching } from "./matching";
import { settings } from "./metrics";
import { adopt, open, RESERVED } from "./names";
import { fill } from "./seek";
import { schema } from "./schema";
/** What this code runs by. Each kind has an entry of its own, signed by the operator, and the newest of a kind holds from there on. */
const RUNS_BY = { rules: { splitter: SPLITTER, markup: "markdown", reacts: Object.keys(REACTS) }, matching: matching.method(), reserved: RESERVED };
const same = (a: any, b: any) => Object.keys(b).every((k) => JSON.stringify(a?.[k]) === JSON.stringify(b[k]));
/** Write down whatever the record doesn't say yet, or says differently. Does nothing when it's up to date. */
export async function declare(tx: Tx) {
  await tx`select pg_advisory_xact_lock(4711)`;
  for (const [type, now] of Object.entries(RUNS_BY)) {
    const [l] = await tx`select entry from log where kind=${type} order by id desc limit 1`; if (l && same(JSON.parse(l.entry).op, now)) continue;
    const op = { at: new Date().toISOString(), type, ...now }; await append(tx, type, { op, sig: await sign(opKey, "op", op) });
  }
}
/** True if there's a log to look after. */
export async function setup() {
  await sql.unsafe(schema).simple(); await open(); await settings();
  if (!(await sql`select 1 from log limit 1`).length) return false;
  // Matches kept from before the closer cutoff. Derived data, so it can simply be trimmed.
  await sql`update edges set hits=(select coalesce(jsonb_agg(h), '[]'::jsonb) from jsonb_array_elements(hits) h where (h->>2)::int < ${cfg.close}) where exists (select 1 from jsonb_array_elements(hits) h where (h->>2)::int >= ${cfg.close})`;
  // Posts from before places existed, oldest first because each hangs from an older one. The lock keeps new ones out until it's done.
  if ((await sql`select 1 from posts p where not exists (select 1 from places where post=p.id) limit 1`).length) await sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(4711)`; await tx`select place_all()`; });
  await sql.begin(async (tx) => { await adopt(tx); await declare(tx); }); await fill(); return true;
}
