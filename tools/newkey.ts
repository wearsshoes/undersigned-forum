// Make the founding adjudicators' keys on your own machine:  bun tools/newkey.ts "Name One" "Name Two"
// Private keys go in keys/ and are never printed or sent. data/founders.json gets the public halves, which tools/seed.ts reads.
import { existsSync, mkdirSync, writeFileSync } from "node:fs"; import { newKey } from "@forum/core";
const names = process.argv.slice(2); if (!names.length) { console.log('usage: bun tools/newkey.ts "Name One" "Name Two"'); process.exit(1); }
mkdirSync("keys", { recursive: true, mode: 0o700 }); mkdirSync("data", { recursive: true }); const out = [];
for (const name of names) { const f = `keys/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`; if (existsSync(f)) { console.log(`${f} exists; not touching it`); process.exit(1); } const k = await newKey(true); writeFileSync(f, JSON.stringify(await crypto.subtle.exportKey("jwk", k.priv)), { mode: 0o600 }); out.push({ name, key: k.pub }); console.log(`${name}: private key in ${f}`); }
writeFileSync("data/founders.json", JSON.stringify(out, null, 1)); console.log("Back up keys/ somewhere offline. Nobody can replace a lost key.");
