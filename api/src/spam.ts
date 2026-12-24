import { cfg } from "./config";
/** One function in, labels out. Swap or stack filters here; scores are stored with the filter's name. */
export async function screen(text: string): Promise<{ score: number; by: string; hide: boolean } | null> {
  if (!cfg.oopspam.key) return null;
  const r = await fetch(cfg.oopspam.url, { method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/json", "X-Api-Key": cfg.oopspam.key },
    body: JSON.stringify({ content: text, checkForLength: false, logIt: false }) }); // never the poster's address
  if (!r.ok) throw new Error("oopspam " + r.status);
  const score = Number(((await r.json()) as any).Score);
  if (!Number.isFinite(score)) throw new Error("oopspam gave no score");
  return { score, by: "oopspam-v1", hide: score >= cfg.oopspam.hideAt };
}
