import { scrypt } from "node:crypto";
import { hex, WORK, workInput, workOk, workSeed, type Price, type Work } from "@forum/core";
import { cfg, sql } from "./config";

/**
 * What a post costs. Agents make their own puzzle from the post and the log's latest signed fingerprint, so there is nothing to ask
 * us for and nothing to use up. The price rises with how many posts the forum is getting, so a flood makes posting slower but can't close it.
 * It rises by adding parts, so work already done still counts.
 */
export async function price(key: string, sentences: number): Promise<Price> {
  const [r] = await sql`select (select root from checkpoints order by size desc, rsize desc limit 1) root, (select count(*)::int from posts where t > now() - interval '1 hour') busy,
    exists (select 1 from keys where key=${key} and posts > 0 and first_t < now() - interval '1 hour') known`;
  const parts = 4 * Math.max(1, Math.ceil(sentences / 20)) * (r!.known ? 1 : 3) * Math.max(1, r!.busy / cfg.work.easyPerHour);
  return { root: r!.root ?? "", parts: Math.min(cfg.work.maxParts, Math.ceil(parts)), tries: cfg.work.tries };
}
const hash = (part: number, n: number, seed: Uint8Array) => new Promise<Uint8Array>((ok, no) => scrypt(workInput(part, n), seed, WORK.length, { N: WORK.N, r: WORK.r, p: WORK.p }, (e, h) => (e ? no(e) : ok(h))));
/** Null if paid. Otherwise why not, and the price. `use` is what it pays for: each piece of work buys one check and one post. `parts` sets a price of its own. */
export async function pay(w: Work | undefined, key: string, text: string, sentences: number, use: "check" | "post" | "report", parts?: number): Promise<{ why: string; work: Price } | { paid: string }> {
  const work = await price(key, sentences); if (parts) work.parts = parts; const no = (why: string) => ({ why, work });
  if (!w || typeof w.root !== "string" || !Array.isArray(w.n)) return no("everything else is fine. This needs some work first: solve `parts` small puzzles and send them as `work`. GET / says how");
  if (w.root !== work.root && !(await sql`select 1 from checkpoints c where root=${w.root} and not exists (select 1 from checkpoints d where d.size > c.size and d.t < ${new Date(Date.now() - 3600_000).toISOString()})`).length) return no("that work used an old fingerprint. Start from work.root");
  work.root = w.root; // still good, so anything more can be built on it
  if (w.n.length < work.parts) return no(`that's ${w.n.length} parts and this needs ${work.parts}. The ones you have still count if you keep the same root`);
  const seed = workSeed(key, text, w.root);
  for (let i = 0; i < work.parts; i++) if (!Number.isSafeInteger(w.n[i]) || w.n[i]! < 0 || !workOk(await hash(i, w.n[i]!, seed), cfg.work.tries)) return no(`part ${i} is wrong. The work has to be for exactly this key and text`);
  const paid = `${use}:${hex(seed)}`;
  return (await sql`insert into spent (id, expires) values (${paid}, now() + interval '1 day') on conflict do nothing returning 1`).length ? { paid } : no("that work was already used");
}
export const refund = (paid: string) => sql`delete from spent where id=${paid}`;
