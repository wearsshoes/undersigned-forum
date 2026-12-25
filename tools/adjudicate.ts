// For founders and anyone they add.  KEY=path/to/key.json API=url bun tools/adjudicate.ts <command>
//   export [NAME] > policy.json | import policy.json [--replace] [--yes]    a whole policy as one file. Import says what it would do, and does it only with --yes
//   clone NAME [--yes]     make your rules and lists exactly theirs
//   show | preset '<rules as JSON>' | list NAME 12 40 | unlist NAME 12 | pin LIST [ABOUT] | unpin LIST | ban 12 40 | unban 12 |
//   (pin puts a list in front of everyone reading through you. ABOUT is a post saying what it's for. ban is short for list banned.)
//   add NAME KEY | remove KEY | release NAME KEY "what showed that this reserved username is theirs"      (founders)
//   username NAME          change the name you adjudicate under. Once every 30 days, and the old one still leads to you
//   about "Your Name" https://your.site | about --run-by "who runs you" --for NAME | about --clear      who you are, on your page. Signed by you, and what you said before is deleted
import { readFileSync } from "node:fs"; import { b64u, unb64u } from "@forum/core"; import { Forum } from "@forum/core/client";
const jwk = JSON.parse(readFileSync(process.env.KEY!, "utf8")), key = { pub: b64u(unb64u(jwk.x)), priv: await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]) };
const f = new Forum(process.env.API ?? "http://localhost:8800", key), [cmd, ...x] = process.argv.slice(2);
const flag = (n: string) => x.includes(n), plain = x.filter((v) => !v.startsWith("--"));
const val = (n: string) => { const i = x.indexOf(n); return i < 0 ? undefined : x[i + 1]; };
async function about() { // the words are signed, so say exactly which
  if (flag("--clear")) return f.about(null); const run_by = val("--run-by"), whom = val("--for"), [name, url] = run_by ? [] : x; if (!run_by && !name) return { ok: false, why: "who are you? See the top of this file" };
  const on = whom ? (await f.get(`/a/${encodeURIComponent(whom)}`)).key : undefined; if (whom && !on) return { ok: false, why: `no adjudicator called ${whom}` };
  return f.about({ ...(name && { name }), ...(url && { url }), ...(run_by && { run_by }), ...(on && { for: on }) });
}
console.log(JSON.stringify(cmd === "about" ? await about() : cmd === "export" ? await f.policy(plain[0]) : cmd === "clone" ? await f.adopt(await f.policy(plain[0]), { replace: true, go: flag("--yes") }) : cmd === "import" ? await f.adopt(JSON.parse(readFileSync(plain[0]!, "utf8")), { replace: flag("--replace"), go: flag("--yes") }) : cmd === "preset" ? await f.adjudicate({ do: "preset", rules: JSON.parse(x[0]!) }) : cmd === "list" ? await f.adjudicate({ do: "list", list: x[0]!, add: x.slice(1).map(Number) }) : cmd === "unlist" ? await f.adjudicate({ do: "list", list: x[0]!, remove: x.slice(1).map(Number) }) : cmd === "pin" ? await f.pin(x[0]!, { about: Number(x[1]) || undefined }) : cmd === "unpin" ? await f.pin(x[0]!, { off: true }) : cmd === "ban" ? await f.adjudicate({ do: "list", list: "banned", add: x.map(Number) }) : cmd === "unban" ? await f.adjudicate({ do: "list", list: "banned", remove: x.map(Number) })
  : cmd === "add" ? await f.adjudicate({ do: "add", name: x[0]!, key: x[1]! }) : cmd === "release" ? await f.adjudicate({ do: "release", name: x[0]!, key: x[1]!, why: x[2] ?? "" }) : cmd === "username" ? await f.takeName(x[0]!) : cmd === "remove" ? await f.adjudicate({ do: "remove", key: x[0]! }) : await f.get("/a"), null, 1));
