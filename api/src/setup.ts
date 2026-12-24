// First run: make the tables and write the first log entries. Does nothing once the log has started.
import { createHash } from "node:crypto";
import { REACTS, sign, SPLITTER } from "@forum/core";
import calibration from "../../embed/calibration.json" with { type: "json" };
import works from "../../embed/works.json" with { type: "json" };
import { found } from "./adjudicate";
import { cfg, logKey, opKey, sql } from "./config";
import { append } from "./log";
import { schema } from "./schema";
export async function setup(founders: { name: string; key: string }[]) {
  await sql.unsafe(schema).simple();
  if ((await sql`select 1 from log limit 1`).length) return false;
  if (!founders.length) throw new Error("name the founding adjudicators in FOUNDERS before the first run");
  await found(founders, { name: "Integration", test: cfg.testing || undefined, splitter: SPLITTER, reacts: Object.keys(REACTS), embedding: { model: calibration.model, version: calibration.version, prefix: "task: sentence similarity | query: ", calibration: createHash("sha256").update(JSON.stringify(calibration)).digest("hex"), cutoff: cfg.cutoff }, log_key: logKey.pub, operator_key: opKey.pub });
  for (const w of works) { const op = { type: "work", at: new Date().toISOString(), work: w }, e = await append(sql, "work", { op, sig: await sign(opKey, "op", op) }); await sql`insert into works ${(sql as any)({ ...w, log: e.id })} on conflict do nothing`; }
  return true;
}
