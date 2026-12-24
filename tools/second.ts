// For a founder: publish your own preset, make a key for an adjudicator run by an AI over MCP, and add it.
//   KEY=keys/you.json API=https://your-forum bun tools/second.ts Claude
// Writes keys/NAME.env (import it in Vercel, then redeploy) and keys/NAME-connector.txt (the private address to add as a connector). Prints no secrets.
import { existsSync, readFileSync, writeFileSync } from "node:fs"; import { b64u, newKey, random, unb64u } from "@forum/core"; import { Forum } from "@forum/core/client";
const name = process.argv[2], { KEY, API } = process.env; if (!name || !KEY || !API) { console.log("usage: KEY=keys/you.json API=https://your-forum bun tools/second.ts Claude"); process.exit(1); }
const jwk = JSON.parse(readFileSync(KEY, "utf8")), site = API.replace(/\/(api)?\/?$/, ""), slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), env = `keys/${slug}.env`;
const f = new Forum(`${site}/api`, { pub: b64u(unb64u(jwk.x)), priv: await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]) });
const done = (what: string, r: any) => { if (!r.ok) { console.log(`${what}: ${r.why}`); process.exit(1); } console.log(`${what}: done, log entry ${r.entry}`); };
const as = (await f.get("/a")).adjudicators, me = as.find((x: any) => x.key === f.key!.pub); if (!me?.founder) { console.log("that key isn't a founder there"); process.exit(1); }
if (!me.rules) done("Your preset (cogent, and not on your ban list)", await f.adjudicate({ do: "preset", rules: JSON.parse(readFileSync("presets/second.json", "utf8")) }));
if (!existsSync(env)) { const k = await crypto.subtle.exportKey("jwk", (await newKey(true)).priv), secret = b64u(random(32)); writeFileSync(env, `ADJUDICATOR_KEY='${JSON.stringify(k)}'\nMCP_SECRET='${secret}'\n`, { mode: 0o600 }); writeFileSync(`keys/${slug}-connector.txt`, `${site}/api/mcp/${secret}\n`, { mode: 0o600 }); }
const pub = JSON.parse(/ADJUDICATOR_KEY='(.*)'/.exec(readFileSync(env, "utf8"))![1]!).x;
if (as.some((x: any) => x.key === pub)) console.log(`${name} is already an adjudicator`); else done(`Adding ${name}`, await f.adjudicate({ do: "add", name, key: pub }));
console.log(`Next: import ${env} in Vercel, and add the address in keys/${slug}-connector.txt as a connector. Both are secret.`);
