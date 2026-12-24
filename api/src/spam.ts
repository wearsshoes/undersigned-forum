import { cfg } from "./config";
import { note } from "./metrics";
/** One function in, verdict out. Swap or stack filters here. */
export async function screen(text: string): Promise<{ score: number; by: string; spam: boolean } | null> {
  if (!cfg.oopspam.key) return null;
  const r = await fetch(cfg.oopspam.url, { method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/json", "X-Api-Key": cfg.oopspam.key },
    body: JSON.stringify({ content: text, checkForLength: false, logIt: false }) }); // never the poster's address
  // Out of quota or a dead key could last for weeks, so carry on with puzzles alone. An outage is short, so there we wait (the throw below refuses the post for now).
  if ([401, 402, 403, 429].includes(r.status)) { note("spam filter", `off, it answered ${r.status}`); console.error("spam filter off:", r.status); return null; }
  if (!r.ok) throw new Error("oopspam " + r.status);
  const left = Number(r.headers.get("x-ratelimit-remaining") ?? NaN); note("spam filter", "used", Number.isFinite(left) ? left : 0); // the average shown in /stats is what's left of the quota
  const score = Number(((await r.json()) as any).Score);
  if (!Number.isFinite(score)) throw new Error("oopspam gave no score");
  return { score, by: "oopspam-v1", spam: score >= cfg.oopspam.hideAt };
}
