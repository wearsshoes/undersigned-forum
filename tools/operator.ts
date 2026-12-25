// The operator's side of the tools: signs with OPERATOR_KEY from keys/vercel.env and sends to the forum in API.
import { readFileSync } from "node:fs"; import { b64u, sign, unb64u } from "@forum/core";
export const api = process.env.API?.replace(/\/(api)?\/?$/, "");
const line = () => { const l = /^OPERATOR_KEY=(.*)$/m.exec(readFileSync(process.env.KEYS ?? "keys/vercel.env", "utf8")); if (!l) { console.log("no OPERATOR_KEY in keys/vercel.env"); process.exit(1); } return l[1]!; };
export async function send(op: object): Promise<any> {
  const jwk = JSON.parse(line().trim().replace(/^(['"])(.*)\1$/, "$2").replace(/\\"/g, '"')), key = { pub: b64u(unb64u(jwk.x)), priv: await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]) }, x = { at: new Date().toISOString(), ...op };
  return (await fetch(`${api}/api/op`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: x, sig: await sign(key, "op", x) }) })).json();
}
