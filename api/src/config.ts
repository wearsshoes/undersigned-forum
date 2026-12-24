import postgres from "postgres";
import { b64u, newKey, type KeyPair, unb64u } from "@forum/core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const env = process.env;
export const cfg = {
  url: env.DATABASE_URL ?? "postgres://forum:forum@localhost:5432/forum",
  embed: env.EMBED_URL ?? "http://127.0.0.1:8801",
  site: env.SITE_URL ?? "http://localhost:8800",
  port: Number(env.PORT ?? 8800),
  puzzle: { memory: Number(env.PUZZLE_MEMORY_KIB ?? 19456), cost: Number(env.PUZZLE_COST ?? 2), newKeyFactor: 3, secret: env.PUZZLE_SECRET ?? "dev-only-secret" },
  oopspam: { key: env.OOPSPAM_KEY ?? "", url: env.OOPSPAM_URL ?? "https://api.oopspam.com/v1/spamdetection", hideAt: 3 },
  maxChars: 3000, maxParts: 25, perHour: Number(env.POSTS_PER_HOUR ?? 30),
  cutoff: Number(env.HIT_CUTOFF ?? 300),
  checkpointMs: Number(env.CHECKPOINT_MS ?? 60_000),
};
if (env.NODE_ENV === "production") for (const k of ["PUZZLE_SECRET", "LOG_KEY", "OPERATOR_KEY", "DATABASE_URL"]) if (!env[k]) throw new Error(`set ${k} before running in production`);
export const sql = postgres(cfg.url, { max: Number(env.DB_POOL ?? 10), onnotice: () => {}, types: { bigint: { to: 20, from: [20], parse: (x: string) => Number(x), serialize: (x: number) => String(x) } } });
export type Tx = postgres.TransactionSql | typeof sql;

// Two server keys: the log key signs checkpoints and receipts, the operator key signs redactions and concepts.
async function load(name: string): Promise<KeyPair> {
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
