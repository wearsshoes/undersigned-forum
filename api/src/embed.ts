import calibration from "../../embed/calibration.json" with { type: "json" };
import { cfg } from "./config";

/** 768 sign bits, as '0'/'1' characters. */
export interface Embedded { sents: string[]; post: string | null }
const PREFIX = "task: sentence similarity | query: ";

/** Raw vectors, from Cloudflare or from a local server that answers {texts} with {vectors}. */
async function vectors(texts: string[]): Promise<number[][]> {
  if (cfg.embed) { const r = await fetch(cfg.embed, { method: "POST", body: JSON.stringify({ texts }), signal: AbortSignal.timeout(180_000) }); if (!r.ok) throw new Error("embedding server " + r.status); return ((await r.json()) as any).vectors; }
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 50) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfg.cloudflare.account}/ai/run/@cf/google/embeddinggemma-2`, { method: "POST", signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${cfg.cloudflare.token}`, "content-type": "application/json" }, body: JSON.stringify({ input: texts.slice(i, i + 50).map((t) => PREFIX + t) }) });
    if (!r.ok) throw new Error(`cloudflare ${r.status} ${(await r.text()).slice(0, 200)}`);
    out.push(...((await r.json()) as any).result.data.sort((a: any, b: any) => a.index - b.index).map((x: any) => x.embedding));
  }
  return out;
}
const minus = (v: number[], m: number[]) => v.map((x, i) => x - m[i]!), signs = (v: number[]) => v.map((x) => (x > 0 ? "1" : "0")).join("");
export async function embed(sents: string[], post?: string): Promise<Embedded> {
  const v = await vectors(post === undefined ? sents : [...sents, post]);
  return { sents: v.slice(0, sents.length).map((x) => signs(minus(x, calibration.sentence))), post: post === undefined ? null : signs(minus(v.at(-1)!, calibration.post)) };
}
export const distance = (a: string, b: string) => { let n = 0; for (let i = 0; i < a.length; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) n++; return n; };

/** A concept's bits, and cutoffs set so it catches a fixed small share of ordinary sentences and posts. */
const unpack = (b: string) => { const x = Buffer.from(b, "base64"), out: string[] = []; for (let i = 0; i < x.length; i += 96) out.push([...x.subarray(i, i + 96)].map((y) => y.toString(2).padStart(8, "0")).join("")); return out; };
let background: { sents: string[]; posts: string[] } | undefined;
export async function concept(name: string, def: string, examples: string[] = []) {
  background ??= { sents: unpack(calibration.background.sents), posts: unpack(calibration.background.posts) };
  const [d, ...ex] = await vectors([`${name[0]!.toUpperCase()}${name.slice(1)}: ${def}`, ...examples]), unit = (v: number[]) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
  let v = unit(minus(d!, calibration.concept)); if (ex.length) { const e = ex.map((x) => unit(minus(x, calibration.sentence))); v = v.map((x, i) => x + e.reduce((a, y) => a + y[i]!, 0) / e.length); }
  const bits = signs(v), cut = (bg: string[], q: number) => { const s = bg.map((x) => distance(bits, x)).sort((a, b) => a - b); return s[Math.floor((s.length - 1) * q)]!; };
  return { bits, cut_s: cut(background.sents, 0.004), cut_p: cut(background.posts, 0.02) };
}
