// A throwaway database, a word-hash stand-in for the embedding model and a fake OOPSpam, so tests need no network.
import { createHash } from "node:crypto";
import { $ } from "bun";
const simhash = (s: string) => { const v = new Array(768).fill(0); for (const w of s.toLowerCase().match(/[a-z]{4,}/g) ?? [s]) { const h = [0, 1, 2].map((i) => createHash("sha256").update(i + w).digest()); for (let i = 0; i < 768; i++) v[i] += (h[i >> 8]![(i & 255) >> 3]! >> (i & 7)) & 1 ? 1 : -1; } return v.map((x) => (x > 0 ? "1" : "0")).join(""); };
// A tiny Wikidata and Open Library. Q1 Leviathan, Q2 one edition of it, Q3 its author, Q9 a paper with a DOI. Then things of the same name that aren't what's wanted: a game, a novel, an idea and the article that named it, a disambiguation page, and a book with no English name.
const item = (id: string, title: string, claims: Record<string, any> = {}, links = 0, other: Record<string, string> = {}) => ({ id, labels: { en: { value: title }, ...Object.fromEntries(Object.entries(other).map(([k, v]) => [k, { value: v }])) }, sitelinks: Object.fromEntries(Array.from({ length: links }, (_, i) => [`w${i}`, {}])), claims: Object.fromEntries(Object.entries(claims).map(([k, v]) => [k, [{ mainsnak: { datavalue: { value: v } } }]])) });
const items: Record<string, any> = { Q1: item("Q1", "Leviathan", { P50: { id: "Q3" }, P577: { time: "+1651-00-00T00:00:00Z" } }), Q2: item("Q2", "Leviathan (Penguin)", { P629: { id: "Q1" } }), Q3: item("Q3", "Thomas Hobbes", { P31: { id: "Q5" } }), Q9: item("Q9", "On Commons"),
  Q20: item("Q20", "Leviathan", { P31: { id: "Q7889" }, P178: { id: "Q21" } }, 9), Q22: item("Q22", "Leviathan", { P50: { id: "Q23" } }, 2), Q23: item("Q23", "Paul Auster", { P31: { id: "Q5" } }), Q24: item("Q24", "Leviathan", { P31: { id: "Q4167410" } }, 30),
  Q30: item("Q30", "tragedy of the commons", {}, 43), Q31: item("Q31", "The Tragedy of the Commons", { P50: { id: "Q32" } }), Q32: item("Q32", "Garrett Hardin", { P31: { id: "Q5" } }), Q33: item("Q33", "Beyond the Tragedy of the Commons", { P2093: "A. Critic" }, 3),
  Q1259616: item("Q1259616", "Muqaddimah", { P50: { id: "Q41" } }, 60),
  Q40: { ...item("Q40", "", { P50: { id: "Q41" } }, 5), labels: { ar: { value: "المقدمة" } } }, Q41: item("Q41", "Ibn Khaldun", { P31: { id: "Q5" } }, 0, { ar: "ابن خلدون" }) };
items.Q1.sitelinks = item("", "", {}, 5).sitelinks;
/** The full search: everything with all of the words somewhere, its authors' names included, and nothing about what kind of thing it is. */
const fullText = (q: string) => { const by = / haswbstatement:P50\|P2093$/.test(q), ws = q.replace(/ haswbstatement:\S+$/, "").toLowerCase().split(/\s+/), said = (x: any): string => Object.values<any>(x.labels).map((l) => l.value).join(" ") + " " + (x.claims.P2093?.[0].mainsnak.datavalue.value ?? ""); return Object.values(items).reverse().filter((x) => (!by || x.claims.P50 || x.claims.P2093) && ws.every((w) => `${said(x)} ${(x.claims.P50 ?? []).map((c: any) => said(items[c.mainsnak.datavalue.value.id] ?? item("", ""))).join(" ")}`.toLowerCase().split(/\s+/).includes(w))).map((x) => x.id); };
export const lookups = { n: 0, down: false, busy: 0 };
function outside(u: URL) {
  lookups.n++; if (lookups.down) return new Response("", { status: 503 }); if (lookups.busy > 0) { lookups.busy--; return new Response("", { status: 429, headers: { "retry-after": "0" } }); } const s = u.searchParams;
  if (u.pathname === "/isbn/9780140431957.json") return Response.json({ works: [{ key: "/works/OL1W" }] }); if (u.pathname === "/works/OL1W.json") return Response.json({ title: "Leviathan" }); if (u.pathname === "/works/OL2W.json") return Response.json({ title: "Obscure Tract", authors: [{ author: { key: "/authors/OL7A" } }], first_publish_date: "May 1701" }); if (u.pathname === "/authors/OL7A.json") return Response.json({ name: "A. Nonymous" });
  if (s.get("action") === "wbgetentities") return Response.json({ entities: Object.fromEntries(s.get("ids")!.split("|").map((i) => [i, items[i] ?? { id: i, missing: "" }])) });
  if (s.get("action") === "wbsearchentities") return Response.json({ search: Object.values(items).filter((x) => x.labels.en?.value.toLowerCase().startsWith(s.get("search")!.toLowerCase())).map((x) => ({ id: x.id, label: x.labels.en.value, description: "a thing" })) });
  if (s.get("action") === "query") return Response.json({ query: { search: (({ "haswbstatement:P648=OL1W": ["Q1"], "haswbstatement:P356=10.1/ABC": ["Q9"] } as Record<string, string[]>)[s.get("srsearch")!] ?? (s.get("srsearch")!.startsWith("haswbstatement:") ? [] : fullText(s.get("srsearch")!))).map((title) => ({ title })) } });
  return new Response("", { status: 404 });
}
/** A stand-in for Google: knows nobody until the DNS record is there, and says of each page what a test told it to. */
export const google = { dns: false, joined: false, quota: 1e9, asked: [] as string[], says: {} as Record<string, any>, async answer(r: Request, p: string) {
  if (p === "/v1/token") { const q = (await r.json()) as any; return Response.json(q.subjectToken === `word for https:${q.audience}` && q.audience.startsWith("//iam.googleapis.com/projects/12345/") ? { access_token: "us" } : { error: "invalid_grant" }); }
  if (p === "/v1/projects/-/serviceAccounts/search@forum.iam.gserviceaccount.com:generateAccessToken") return r.headers.get("authorization") === "Bearer us" ? Response.json({ accessToken: "t" }) : new Response("{}", { status: 401 });
  if (r.headers.get("authorization") !== "Bearer t") return new Response("{}", { status: 401 });
  if (p === "/siteVerification/v1/token") return Response.json({ method: "DNS_TXT", token: "google-site-verification=abc" }); if (p === "/siteVerification/v1/webResource") return Response.json({}, { status: google.dns ? 200 : 400 });
  if (p.startsWith("/webmasters/v3/sites/") && r.method === "PUT") { google.joined = true; return new Response(null, { status: 204 }); }
  if (!google.joined) return new Response("{}", { status: 403 }); if (google.asked.length >= google.quota) return new Response("{}", { status: 429 });
  const path = new URL(((await r.json()) as any).inspectionUrl).pathname; google.asked.push(path); return Response.json({ inspectionResult: { indexStatusResult: google.says[path] ?? { verdict: "NEUTRAL", coverageState: "URL is unknown to Google" } } });
} };
const stub = Bun.serve({ port: 0, async fetch(r) {
  const u = new URL(r.url), p = u.pathname; if (/^\/(v1|siteVerification|webmasters)/.test(p)) return google.answer(r, p); if (r.method === "GET") return outside(u);
  const q = (await r.json()) as any;
  if (p === "/embed") return Response.json({ vectors: q.texts.map((t: string) => [...simhash(t)].map((b) => (b === "1" ? 1 : -1))) });
  if (p === "/spam") { spamCalls.push(q); if (/quota is gone/.test(q.content)) return new Response("", { status: 429 }); return Response.json({ Score: /buy cheap/i.test(q.content) ? 6 : 0 }); }
  return new Response("", { status: 404 });
} });
export const spamCalls: any[] = [];
const url = process.env.TEST_DATABASE_URL ?? "postgres://forum:forum@localhost:5432/forum_test";
Object.assign(process.env, { DATABASE_URL: url, EMBED_URL: `http://127.0.0.1:${stub.port}/embed`, OOPSPAM_URL: `http://127.0.0.1:${stub.port}/spam`, OOPSPAM_KEY: "test", WIKIDATA_URL: `http://127.0.0.1:${stub.port}`, OPENLIBRARY_URL: `http://127.0.0.1:${stub.port}`, WORK_TRIES: "2", MCP_SECRET: "s".repeat(40), CURATOR_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair).privateKey)), HIT_CUTOFF: "300", KEYS_DIR: (await $`mktemp -d`.text()).trim(), POSTS_PER_HOUR: "12", CRON_SECRET: "cron", GOOGLE_URL: `http://127.0.0.1:${stub.port}` });
await $`psql ${url} -q -c ${"drop schema public cascade; create schema public"}`.quiet();
import { schema } from "../api/src/schema";
await Bun.write("/tmp/forum-schema.sql", schema); await $`psql ${url} -q -f /tmp/forum-schema.sql`.quiet();
/** Make these keys founders, in whatever log the test has going. */
export async function found(founders: { name: string; key: string }[], _?: object) {
  const { sql } = await import("../api/src/config"), { append } = await import("../api/src/log"), { adopt, open } = await import("../api/src/names");
  await sql.begin(async (tx) => { const e = await append(tx, "founders", { founders }); for (const f of founders) await tx`insert into curators (key, name, founder, log, last) values (${f.key}, ${f.name}, true, ${e.id}, ${e.id})`; if (await open(tx)) await adopt(tx); });
}
