// First entries of a new log: what the record means, then works and concepts, each signed by the operator.
import { createHash } from "node:crypto"; import { readFileSync } from "node:fs";
import { REACTS, sign, SPLITTER } from "@forum/core"; import { cfg, opKey, logKey, sql } from "../api/src/config"; import { append } from "../api/src/log"; import { addConcept } from "../api/src/worker";
const means = readFileSync("embed/means.json", "utf8"), M = JSON.parse(means);
if ((await sql`select 1 from log limit 1`).length) { console.log("log already started"); process.exit(0); }
// data/founders.json: [{"name":"...","key":"..."}, ...]. Without it, two throwaway founders are made for local use, private keys in data/.
import { existsSync, writeFileSync } from "node:fs"; import { newKey } from "@forum/core"; import { found } from "../api/src/adjudicate";
if (!existsSync("data/founders.json")) { const fs = []; for (const name of ["First", "Second"]) { const k = await newKey(true); writeFileSync(`data/founder-${name.toLowerCase()}-key.json`, JSON.stringify(await crypto.subtle.exportKey("jwk", k.priv)), { mode: 0o600 }); fs.push({ name, key: k.pub }); } writeFileSync("data/founders.json", JSON.stringify(fs)); }
const founders = JSON.parse(readFileSync("data/founders.json", "utf8"));
await found(founders, { name: "forum", splitter: SPLITTER, reacts: Object.keys(REACTS), embedding: { model: M.model, version: M.version, averages: createHash("sha256").update(means).digest("hex"), cutoff: cfg.cutoff }, log_key: logKey.pub, operator_key: opKey.pub });
const put = async (kind: string, o: object) => { const op = { type: kind, at: new Date().toISOString(), ...o }; return (await append(sql, kind, { op, sig: await sign(opKey, "op", op) })).id; };
for (const w of JSON.parse(readFileSync("embed/works.json", "utf8"))) { const log = await put("work", { work: w }); await sql`insert into works ${(sql as any)({ ...w, log })}`; }
let n = 0; for (const l of readFileSync("embed/concepts.txt", "utf8").split("\n").filter((x) => x.includes("|"))) { const [name, def] = l.split("|"); await addConcept(await put("concept", { name, def })); n++; }
console.log(`seeded: ${n} concepts`); process.exit(0);
