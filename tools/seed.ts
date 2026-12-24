// Start a local log. Founders come from data/founders.json (see tools/newkey.ts); without it, two throwaway ones are made.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { newKey } from "@forum/core"; import { setup } from "../api/src/setup";
mkdirSync("data", { recursive: true });
if (!existsSync("data/founders.json")) { const fs = []; for (const name of ["First", "Second"]) { const k = await newKey(true); writeFileSync(`data/founder-${name.toLowerCase()}-key.json`, JSON.stringify(await crypto.subtle.exportKey("jwk", k.priv)), { mode: 0o600 }); fs.push({ name, key: k.pub }); } writeFileSync("data/founders.json", JSON.stringify(fs)); }
console.log((await setup(JSON.parse(readFileSync("data/founders.json", "utf8")))) ? "log started" : "log already started"); process.exit(0);
