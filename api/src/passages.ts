// Which posts quote the same words of a book. People quote more or less of a passage, and slip, so two quotes count as the same passage when they share six words in a row.
// Nobody here has the book, so this only compares what posts say it says.
/** Tried on people's ways of quoting Leviathan, chapter 13: the same passage shared six or more, and chance never more than five. */
export const RUN = 6;
interface Word { w: string; a: number; b: number }
const ALONE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, UNSPACED = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
/** As they sound more than as they're spelled: no capitals or accents, and "poore", "warre" and "societie" are poor, war and society. The same is done to every quote, so it only has to be consistent. */
const plain = (s: string) => { const x = s.normalize("NFKD").replace(/[\p{M}\u0640]/gu, "").toLowerCase(); return x.length > 3 ? x.replace(/e+$/, "").replace(/i$/, "y").replace(/(\p{L})\1+/gu, "$1") : x; };
/** The words of a quote and where each one is. Chinese and Japanese go by the character, since they don't mark where words end. */
export function wordsOf(q: string): Word[] {
  const at = UNSPACED.test(q) ? [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(q)].filter((x) => x.isWordLike).map((x) => ({ s: x.segment, a: x.index })) : [...q.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{M}\p{N}])+/gu)].map((m) => ({ s: m[0], a: m.index }));
  return at.map(({ s, a }) => ({ w: ALONE.test(s) ? s : plain(s), a, b: a + s.length })).filter((x) => x.w);
}
export interface Quote { post: number; quote: string }
export interface Passage<Q extends Quote> { shared: string; quotes: (Q & { at: [number, number] })[] }

/**
 * Groups of quotes that have words in common, and the quotes left over. Everything in a group has the same run of words, so a chain of quotes that each overlap only the next can't join two ends of a chapter.
 * A long quote can be in more than one. `weight` says how much a post counts for when passages are put in order: the most first, then whichever has the newest post.
 */
export function passages<Q extends Quote>(quotes: Q[], weight: (post: number) => number): { passages: Passage<Q>[]; rest: Q[] } {
  const ws = quotes.map((q) => wordsOf(q.quote)), runs = new Map<string, Map<number, number>>(); // a run of words, and which quotes have it, from which word on
  ws.forEach((w, i) => { const n = Math.min(RUN, w.length); for (let k = 0; k + n <= w.length && n; k++) { const key = (n < RUN ? "whole " : "") + w.slice(k, k + n).map((x) => x.w).join(" "), m = runs.get(key) ?? runs.set(key, new Map()).get(key)!; if (!m.has(i)) m.set(i, k); } }); // one shorter than six words has to be the same all through
  const posts = (m: Map<number, number>) => new Set([...m.keys()].map((i) => quotes[i]!.post)), sum = (s: Set<number>) => [...s].reduce((n, p) => n + weight(p), 0);
  const all = [...runs.values()].map((m) => ({ m, p: posts(m) })).filter((x) => x.p.size > 1).map((x) => ({ ...x, n: sum(x.p), last: Math.max(...x.p) })).sort((a, b) => b.p.size - a.p.size || b.n - a.n || b.last - a.last);
  const groups: Map<number, number>[] = []; for (const x of all) if (!groups.some((g) => [...x.m.keys()].every((i) => g.has(i)))) groups.push(x.m); // the largest first. One inside another says nothing new
  const out = groups.map((g) => {
    // From the run they share, go on in both directions for as long as they all agree
    const is = [...g.keys()], n = Math.min(RUN, ws[is[0]!]!.length), same = (d: number) => new Set(is.map((i) => ws[i]![g.get(i)! + d]?.w)).size === 1 && ws[is[0]!]![g.get(is[0]!)! + d] !== undefined; let from = 0, to = n - 1; while (same(from - 1)) from--; while (same(to + 1)) to++;
    const qs = is.map((i) => ({ ...quotes[i]!, at: [ws[i]![g.get(i)! + from]!.a, ws[i]![g.get(i)! + to]!.b] as [number, number] })).sort((a, b) => b.post - a.post), p = posts(g); return { shared: qs[0]!.quote.slice(...qs[0]!.at), quotes: qs, n: sum(p), size: p.size, last: Math.max(...p) };
  }).sort((a, b) => b.n - a.n || b.size - a.size || b.last - a.last);
  const used = new Set(groups.flatMap((g) => [...g.keys()])); return { passages: out.map(({ shared, quotes }) => ({ shared, quotes })), rest: quotes.filter((_, i) => !used.has(i)) };
}
