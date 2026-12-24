import { createChallenge, solveChallenge, verifySolution, type Challenge } from "altcha-lib";
import { argon2id } from "hash-wasm";
import { cfg, sql } from "./config";

// WebAssembly, so it runs on any version of Node. The built-in one needs 24.7.
const deriveKey = async (p: any, salt: Uint8Array, password: Uint8Array) => ({ parameters: {}, derivedKey: await argon2id({ password, salt, hashLength: p.keyLength ?? 32, iterations: p.cost, memorySize: p.memoryCost, parallelism: p.parallelism ?? 1, outputType: "binary" }) });

/**
 * ALTCHA proof of work on Argon2id. We use its random mode ("find a key starting 00", about 256 tries) and not
 * its deterministic mode, because that one makes the server run Argon2 for every puzzle anybody asks for.
 */
export async function make(key: string, sentences: number) {
  const [k] = await sql`select 1 from keys where key=${key} and posts > 0 and first_t < now() - interval '1 hour'`;
  const cost = cfg.puzzle.cost * Math.max(1, Math.ceil(sentences / 20)) * (k ? 1 : cfg.puzzle.newKeyFactor);
  return createChallenge({ algorithm: "ARGON2ID", cost, memoryCost: cfg.puzzle.memory, parallelism: 1, keyPrefix: "00", deriveKey,
    expiresAt: new Date(Date.now() + 15 * 60_000), data: { k: key, n: sentences }, hmacSignatureSecret: cfg.puzzle.secret });
}
export async function spend(p: any, key: string, sentences: number): Promise<string | null> {
  const c = p?.challenge as Challenge | undefined;
  if (!c?.signature || !p.solution) return "puzzle missing. GET /puzzle?key=KEY&sentences=N, solve it, send it as `puzzle`";
  const d = (c.parameters as any)?.data ?? {};
  if (d.k !== key) return "that puzzle was issued to another key";
  if (sentences > d.n) return `that puzzle covers ${d.n} sentences and this has ${sentences}`;
  // Burn it before checking, so a wrong answer costs a new puzzle and a right one works once.
  const burned = await sql`insert into spent (id, expires) values (${c.signature}, now() + interval '20 minutes') on conflict do nothing returning 1`;
  if (!burned.length) return "that puzzle was already used";
  const r = await verifySolution({ challenge: c, solution: p.solution, deriveKey, hmacSignatureSecret: cfg.puzzle.secret });
  return r.verified ? null : r.expired ? "that puzzle expired" : "wrong answer to the puzzle";
}
export const solve = async (challenge: Challenge) => ({ challenge, solution: await solveChallenge({ challenge, deriveKey, timeout: 600_000 }) });
