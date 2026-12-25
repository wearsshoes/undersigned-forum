// Make the site's secrets on your own machine, in keys/vercel.env. Nothing is printed or sent. Import that file in Vercel under Environment Variables. FOUNDERS is only for tools/found.ts, and the site doesn't need it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { b64u, newKey, random } from "@forum/core";
mkdirSync("keys", { recursive: true, mode: 0o700 }); const f = "keys/vercel.env"; if (existsSync(f)) { console.log(`${f} exists; not touching it`); process.exit(1); }
if (!existsSync("data/founders.json")) { console.log('First: bun tools/newkey.ts "Name One" "Name Two"'); process.exit(1); }
const jwk = async () => JSON.stringify(await crypto.subtle.exportKey("jwk", (await newKey(true)).priv));
const v = { LOG_KEY: await jwk(), OPERATOR_KEY: await jwk(), CRON_SECRET: b64u(random(32)), FOUNDERS: JSON.stringify(JSON.parse(readFileSync("data/founders.json", "utf8"))) };
writeFileSync(f, Object.entries(v).map(([k, x]) => `${k}='${x}'`).join("\n") + "\n", { mode: 0o600 }); console.log(`Wrote ${f}. Keep an offline copy.`);
