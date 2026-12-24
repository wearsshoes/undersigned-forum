import { cfg } from "./config";
export interface Embedded { sents: string[]; post: string | null } // 768 '0'/'1' characters each
export async function embed(sents: string[], post?: string): Promise<Embedded> {
  const r = await fetch(cfg.embed + "/embed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sents, post }), signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error("embedding server " + r.status);
  return r.json() as Promise<Embedded>;
}
export const distance = (a: string, b: string) => { let n = 0; for (let i = 0; i < a.length; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) n++; return n; };
