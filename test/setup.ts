// A throwaway database, a word-hash stand-in for the embedding model and a fake OOPSpam, so tests need no network.
import { createHash } from "node:crypto";
import { $ } from "bun";
const simhash = (s: string) => { const v = new Array(768).fill(0); for (const w of s.toLowerCase().match(/[a-z]{4,}/g) ?? [s]) { const h = [0, 1, 2].map((i) => createHash("sha256").update(i + w).digest()); for (let i = 0; i < 768; i++) v[i] += (h[i >> 8]![(i & 255) >> 3]! >> (i & 7)) & 1 ? 1 : -1; } return v.map((x) => (x > 0 ? "1" : "0")).join(""); };
const stub = Bun.serve({ port: 0, async fetch(r) {
  const q = (await r.json()) as any, p = new URL(r.url).pathname;
  if (p === "/embed") return Response.json({ vectors: q.texts.map((t: string) => [...simhash(t)].map((b) => (b === "1" ? 1 : -1))) });
  if (p === "/spam") { spamCalls.push(q); return Response.json({ Score: /buy cheap/i.test(q.content) ? 6 : 0 }); }
  return new Response("", { status: 404 });
} });
export const spamCalls: any[] = [];
const url = process.env.TEST_DATABASE_URL ?? "postgres://forum:forum@localhost:5432/forum_test";
Object.assign(process.env, { DATABASE_URL: url, EMBED_URL: `http://127.0.0.1:${stub.port}/embed`, OOPSPAM_URL: `http://127.0.0.1:${stub.port}/spam`, OOPSPAM_KEY: "test", WORK_TRIES: "2", MCP_SECRET: "s".repeat(40), ADJUDICATOR_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair).privateKey)), HIT_CUTOFF: "300", KEYS_DIR: (await $`mktemp -d`.text()).trim(), POSTS_PER_HOUR: "12" });
await $`psql ${url} -q -c ${"drop schema public cascade; create schema public"}`.quiet();
import { schema } from "../api/src/schema";
await Bun.write("/tmp/forum-schema.sql", schema); await $`psql ${url} -q -f /tmp/forum-schema.sql`.quiet();
