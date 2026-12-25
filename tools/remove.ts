// For whoever runs the forum: take a post's text away, or put it back. The removal itself is signed and stays on the record, with your reason.
//   API=https://your-forum bun tools/remove.ts 12 "why, in words anyone may read"             hide it. The text is kept privately and can be put back
//   API=https://your-forum bun tools/remove.ts 12 "why" --destroy                             delete the text for good, from the live database
//   API=https://your-forum bun tools/remove.ts 12 "why" --by "Court of X, order 123"          if somebody ordered it. Otherwise it says "the operator"
//   API=https://your-forum bun tools/remove.ts 12 --restore                                   put a hidden post back
//   API=https://your-forum bun tools/remove.ts 12 "why" --name                                take only the pen name off post 12, for good. For a username, give the log entry it was taken in
// Signs with OPERATOR_KEY from keys/vercel.env. Shows you the post first and asks.
import { readFileSync } from "node:fs"; import { b64u, sign, unb64u } from "@forum/core";
const a = process.argv.slice(2), has = (f: string) => { const i = a.indexOf(f); if (i < 0) return false; a.splice(i, 1); return true; }, i = a.indexOf("--by"), by = i < 0 ? "the operator" : a.splice(i, 2)[1]!, destroy = has("--destroy"), restore = has("--restore"), name = has("--name"), yes = has("--yes");
const target = Number(a[0]), grounds = a[1]?.trim(), api = process.env.API?.replace(/\/(api)?\/?$/, "");
if (!api || !Number.isSafeInteger(target) || (!restore && !grounds)) { console.log('usage: API=https://your-forum bun tools/remove.ts POST "public reason" [--destroy | --name] [--by "who ordered it"]   or   POST --restore'); process.exit(1); }
const line = /^OPERATOR_KEY=(.*)$/m.exec(readFileSync(process.env.KEYS ?? "keys/vercel.env", "utf8")); if (!line) { console.log("no OPERATOR_KEY in keys/vercel.env"); process.exit(1); }
const jwk = JSON.parse(line[1]!.trim().replace(/^(['"])(.*)\1$/, "$2").replace(/\\"/g, '"')), key = { pub: b64u(unb64u(jwk.x)), priv: await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]) };
const ask = async (path: string) => (await (await fetch(`${api}/api${path}${path.includes("?") ? "&" : "?"}now=${Date.now()}`)).json()) as any, send = async (op: object) => (await (await fetch(`${api}/api/op`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, sig: await sign(key, "op", op) }) })).json()) as any;
if (name) {
  const n = (await ask(`/names?from=${target}&n=1`)).names?.[0]; if (n?.id !== target) { console.log("There's no name on that entry."); process.exit(1); }
  if (!yes && prompt(`Take away the name "${n.name}" for good? It can't be undone, and if it's a username nobody can take it again. The public record will say: "${grounds}"  Type yes:`)?.trim() !== "yes") { console.log("Left alone."); process.exit(1); }
  const r = await send({ at: new Date().toISOString(), type: "unname", target, grounds, by }); console.log(r.ok ? `Done, log entry ${r.entry}.${r.also_on ? ` The same name is also on ${r.also_on.join(", ")}: run this for each.` : ""}` : `Not done: ${r.why}`); process.exit(r.ok ? 0 : 1);
}
const p = await ask(`/p/${target}`); if (p.ok === false) { console.log(p.why); process.exit(1); }
console.log(p.redacted ? `Post ${target} has been removed (${p.redacted.action}: ${p.redacted.grounds}).` : `Post ${target}, by ${p.by.slice(0, 8)}:\n\n${p.title ? `${p.title}\n\n` : ""}${Object.values(p.s).join("").slice(0, 600)}\n`);
if (restore ? !p.redacted : p.redacted) { console.log(restore ? "It hasn't been removed." : "Nothing to do."); process.exit(1); }
if (!yes) { const say = restore ? "Put it back?" : destroy ? `DELETE this text for good? It can't be undone. The public record will say: "${grounds}"` : `Hide this post? The public record will say: "${grounds}"`; if (prompt(`${say} Type yes:`)?.trim() !== "yes") { console.log("Left alone."); process.exit(1); } }
const op = restore ? { at: new Date().toISOString(), type: "restore", target } : { at: new Date().toISOString(), type: "redact", target, action: destroy ? "destroy" : "hide", grounds, by };
const r = await send(op);
if (!r.ok) { console.log(`Not done: ${r.why}`); process.exit(1); }
console.log(`Done, log entry ${r.entry}.${r.still_quoted_in?.length ? ` These posts still quote it, so look at them too: ${r.still_quoted_in.join(", ")}` : ""}${restore ? "" : " Copies kept by search engines and other sites aren't ours to remove; ask them if it matters."}`);
