import postgres from "postgres";
import { b64u, newKey, type KeyPair, unb64u } from "@forum/core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const env = process.env;
/** A Vercel preview is given the live database's address but none of the keys. It must never write there, so it isn't told where that is: it shows the live forum, read only. See web/lib/live.ts */
export const preview = env.VERCEL_ENV === "preview";
const idle = preview || env.NEXT_PHASE === "phase-production-build"; // showing somebody else's data, or building the site, not running it
export const cfg = {
  testing: env.TESTING !== "0", // say everywhere that the log will be wiped
  founders: JSON.parse(env.FOUNDERS ?? "[]") as { name: string; key: string }[],
  url: preview ? "postgres://none:none@preview.invalid/none" : env.DATABASE_URL ?? env.POSTGRES_URL ?? "postgres://forum:forum@localhost:5432/forum",
  wikidata: env.WIKIDATA_URL ?? "https://www.wikidata.org", openlibrary: env.OPENLIBRARY_URL ?? "https://openlibrary.org",
  embed: env.EMBED_URL ?? "", // empty means Cloudflare
  cloudflare: { account: env.CLOUDFLARE_ACCOUNT_ID ?? "", token: env.CLOUDFLARE_API_TOKEN ?? "" },
  background: (!!env.VERCEL && !preview) || env.BACKGROUND === "1", // do a post's background work in the same process
  cron: env.CRON_SECRET ?? "",
  site: env.SITE_URL ?? (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^www\./, "")}` : undefined) ?? "http://localhost:8800",
  port: Number(env.PORT ?? 8800),
  work: { tries: Number(env.WORK_TRIES ?? 300), maxParts: 96, easyPerHour: Number(env.EASY_PER_HOUR ?? 200) }, // about 1 second a part in Node on one thread, 3 in a browser
  callsPerMonth: Number(env.CALLS_PER_MONTH ?? 900_000), // Vercel's free plan allows a million, and going over pauses the whole account
  oopspam: { key: env.OOPSPAM_KEY ?? "", url: env.OOPSPAM_URL ?? "https://api.oopspam.com/v1/spamdetection", hideAt: 3 },
  google: { account: env.GOOGLE_ACCOUNT ?? "", search: env.GOOGLE_URL ?? "https://searchconsole.googleapis.com", accounts: env.GOOGLE_URL ?? "https://www.googleapis.com", sts: env.GOOGLE_URL ?? "https://sts.googleapis.com", iam: env.GOOGLE_URL ?? "https://iamcredentials.googleapis.com" }, // who we are at Google, to ask each day what it kept. Not a secret. See google.ts
  maxChars: 3000, maxParts: 25, perHour: Number(env.POSTS_PER_HOUR ?? 30),
  cutoff: Number(env.HIT_CUTOFF ?? 320), // "about the same thing": decides whether a post matches what it cites
  close: Number(env.CLOSE_CUTOFF ?? 300), // "takes this sentence up", and "already said": what readers are shown
  bell: env.BELL_URL ?? process.env.NEXT_PUBLIC_BELL_URL ?? "", // wss address of the bell, if there is one. See bell/
  checkpointMs: Number(env.CHECKPOINT_MS ?? 60_000),
};
if (env.NODE_ENV === "production" && !idle) for (const k of ["LOG_KEY", "OPERATOR_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "CRON_SECRET"]) if (!env[k]) throw new Error(`set ${k} before running in production`);
/** Hosts add settings of their own to the address (Supabase's "supa="), which Postgres would be asked to understand. */
const clean = (u: string) => { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (k !== "sslmode") x.searchParams.delete(k); return x.toString(); };
export const sql = postgres(clean(cfg.url), { max: Number(env.DB_POOL ?? (env.VERCEL ? 3 : 10)), prepare: !env.VERCEL, onnotice: () => {}, types: { bigint: { to: 20, from: [20], parse: (x: string) => Number(x), serialize: (x: number) => String(x) } } });
export type Tx = postgres.TransactionSql | typeof sql;

// Two server keys: the log key signs checkpoints and receipts, the operator key signs redactions and concepts.
async function load(name: string): Promise<KeyPair> {
  if (idle) return newKey();
  const v = env[name.toUpperCase() + "_KEY"], file = env.KEYS_DIR ? `${env.KEYS_DIR}/${name}.json` : `./data/${name}-key.json`;
  let jwk = v ? JSON.parse(v) : existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (!jwk) {
    const k = await newKey(true); jwk = await crypto.subtle.exportKey("jwk", k.priv);
    mkdirSync(env.KEYS_DIR ?? "./data", { recursive: true }); writeFileSync(file, JSON.stringify(jwk), { mode: 0o600 });
  }
  return { pub: b64u(unb64u(jwk.x)), priv: await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]) };
}
export const logKey = await load("log");
export const opKey = await load("operator");
