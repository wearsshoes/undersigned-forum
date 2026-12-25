// Which sentences say about the same thing, whatever words they use. Text goes in, bits and distances come out.
// It knows nothing of posts, the database, where it's running or what the forum is about: whoever uses it hands over a source of vectors, a calibration and the cutoffs.
import { createHash } from "node:crypto";
export { cloudflare, PREFIX, server, type Source } from "./sources";
import { PREFIX, type Source } from "./sources";

/** Bits kept for a sentence or a post. The database's columns are this wide too. */
export const BITS = 768;
/** The averages and ordinary sentences that everything is measured against. Made once from texts on the forum's own subject, by calibrate.py. With another one, every bit already stored means something else. */
export interface Calibration { version: string; model: string; sentence: number[]; post: number[]; concept: number[]; background: { sents: string; posts: string } }
/** In bits apart. `match`: about the same thing. `close`: near enough to show a reader. */
export interface Cutoffs { match: number; close: number }
/** One numbered sentence, as bits. */
export interface Sentence { n: number; bits: string }
/** Bits as '0' and '1' characters. */
export interface Embedded { sents: string[]; post: string | null }
/** [our sentence, their sentence, bits apart] */
export type Hit = number[];

export const distance = (a: string, b: string) => { let n = 0; for (let i = 0; i < a.length; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) n++; return n; };
/** How near the nearest two sentences are. */
export const closest = (a: { bits: string }[], b: { bits: string }[]) => Math.min(BITS, ...a.flatMap((x) => b.map((y) => distance(x.bits, y.bits))));
const minus = (v: number[], m: number[]) => v.map((x, i) => x - m[i]!), signs = (v: number[]) => v.map((x) => (x > 0 ? "1" : "0")).join(""), unit = (v: number[]) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const unpack = (b: string) => { const x = Buffer.from(b, "base64"), w = BITS / 8, out: string[] = []; for (let i = 0; i < x.length; i += w) out.push([...x.subarray(i, i + w)].map((y) => y.toString(2).padStart(8, "0")).join("")); return out; };

/** The calibration's hash, with every number written to six decimals, which is all it has. Next rewrites long numbers in their last digit when it builds the site, so hashing them as they are gives another answer there than from the file. */
export const fingerprint = (c: Calibration) => createHash("sha256").update(JSON.stringify(c, (_, v) => (typeof v === "number" ? v.toFixed(6) : v))).digest("hex");

export function matcher({ source, calibration: c, cutoffs }: { source: Source; calibration: Calibration; cutoffs: Cutoffs }) {
  for (const k of ["sentence", "post", "concept"] as const) if (c[k].length !== BITS) throw new Error(`the calibration's ${k} average has ${c[k].length} numbers, not ${BITS}`);
  let background: { sents: string[]; posts: string[] } | undefined;
  return {
    /** Sentences, and the whole post they came from if there is one. */
    async embed(sents: string[], post?: string): Promise<Embedded> {
      const v = await source(post === undefined ? sents : [...sents, post]);
      return { sents: v.slice(0, sents.length).map((x) => signs(minus(x, c.sentence))), post: post === undefined ? null : signs(minus(v.at(-1)!, c.post)) };
    },
    /** Which sentences of a take up which sentences of b? Nearest match first, under the cutoff. */
    compare(a: Sentence[], b: Sentence[]): Hit[] {
      const out: Hit[] = []; for (const x of a) for (const y of b) { const d = distance(x.bits, y.bits); if (d < cutoffs.match) out.push([x.n, y.n, d]); }
      return out.sort((p, q) => p[0]! - q[0]! || p[2]! - q[2]!);
    },
    /** Near enough to show a reader? */
    close: (d: number) => d < cutoffs.close,
    /** A concept's bits, and cutoffs set so it catches a fixed small share of ordinary sentences and posts. */
    async concept(name: string, def: string, examples: string[] = []) {
      background ??= { sents: unpack(c.background.sents), posts: unpack(c.background.posts) };
      const [d, ...ex] = await source([`${name[0]!.toUpperCase()}${name.slice(1)}: ${def}`, ...examples]);
      let v = unit(minus(d!, c.concept)); if (ex.length) { const e = ex.map((x) => unit(minus(x, c.sentence))); v = v.map((x, i) => x + e.reduce((a, y) => a + y[i]!, 0) / e.length); }
      const bits = signs(v), cut = (bg: string[], q: number) => { const s = bg.map((x) => distance(bits, x)).sort((a, b) => a - b); return s[Math.floor((s.length - 1) * q)]!; };
      return { bits, cut_s: cut(background.sents, 0.004), cut_p: cut(background.posts, 0.02) };
    },
    /** What anybody needs to know to work out the same bits. It goes in the first entry of the log. */
    method: () => ({ model: c.model, version: c.version, prefix: PREFIX, calibration: fingerprint(c), cutoff: cutoffs.match }),
  };
}
