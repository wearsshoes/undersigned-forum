// A throwaway database, a word-hash stand-in for the embedding model and a fake OOPSpam, so tests need no network.
import { createHash } from "node:crypto";
import { $ } from "bun";
const simhash = (s: string) => { const v = new Array(768).fill(0); for (const w of s.toLowerCase().match(/[a-z]{4,}/g) ?? [s]) { const h = [0, 1, 2].map((i) => createHash("sha256").update(i + w).digest()); for (let i = 0; i < 768; i++) v[i] += (h[i >> 8]![(i & 255) >> 3]! >> (i & 7)) & 1 ? 1 : -1; } return v.map((x) => (x > 0 ? "1" : "0")).join(""); };
// A tiny Wikidata and Open Library. Q1 Leviathan, Q2 one edition of it, Q3 its author, Q9 a paper with a DOI.
const item = (id: string, title: string, claims: Record<string, any> = {}) => ({ id, labels: { en: { value: title } }, claims: Object.fromEntries(Object.entries(claims).map(([k, v]) => [k, [{ mainsnak: { datavalue: { value: v } } }]])) });
const items: Record<string, any> = { Q1: item("Q1", "Leviathan", { P50: { id: "Q3" }, P577: { time: "+1651-00-00T00:00:00Z" } }), Q2: item("Q2", "Leviathan (Penguin)", { P629: { id: "Q1" } }), Q3: item("Q3", "Thomas Hobbes", { P31: { id: "Q5" } }), Q9: item("Q9", "On Commons") };
export const lookups = { n: 0, down: false };
function outside(u: URL) {
  lookups.n++; if (lookups.down) return new Response("", { status: 503 }); const s = u.searchParams;
  if (u.pathname === "/isbn/9780140431957.json") return Response.json({ works: [{ key: "/works/OL1W" }] }); if (u.pathname === "/works/OL1W.json") return Response.json({ title: "Leviathan" }); if (u.pathname === "/works/OL2W.json") return Response.json({ title: "Obscure Tract", authors: [{ author: { key: "/authors/OL7A" } }], first_publish_date: "May 1701" }); if (u.pathname === "/authors/OL7A.json") return Response.json({ name: "A. Nonymous" });
  if (s.get("action") === "wbgetentities") return Response.json({ entities: Object.fromEntries(s.get("ids")!.split("|").map((i) => [i, items[i] ?? { id: i, missing: "" }])) });
  if (s.get("action") === "wbsearchentities") return Response.json({ search: Object.values(items).filter((x) => x.labels.en.value.toLowerCase().startsWith(s.get("search")!.toLowerCase())).map((x) => ({ id: x.id, label: x.labels.en.value, description: "a thing" })) });
  if (s.get("action") === "query") return Response.json({ query: { search: ({ "haswbstatement:P648=OL1W": ["Q1"], "haswbstatement:P356=10.1/ABC": ["Q9"] } as Record<string, string[]>)[s.get("srsearch")!]?.map((title) => ({ title })) ?? [] } });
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
Object.assign(process.env, { DATABASE_URL: url, EMBED_URL: `http://127.0.0.1:${stub.port}/embed`, OOPSPAM_URL: `http://127.0.0.1:${stub.port}/spam`, OOPSPAM_KEY: "test", WIKIDATA_URL: `http://127.0.0.1:${stub.port}`, OPENLIBRARY_URL: `http://127.0.0.1:${stub.port}`, WORK_TRIES: "2", MCP_SECRET: "s".repeat(40), ADJUDICATOR_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair).privateKey)), HIT_CUTOFF: "300", KEYS_DIR: (await $`mktemp -d`.text()).trim(), POSTS_PER_HOUR: "12", CRON_SECRET: "cron", GOOGLE_URL: `http://127.0.0.1:${stub.port}` });
await $`psql ${url} -q -c ${"drop schema public cascade; create schema public"}`.quiet();
import { schema } from "../api/src/schema";
await Bun.write("/tmp/forum-schema.sql", schema); await $`psql ${url} -q -f /tmp/forum-schema.sql`.quiet();
