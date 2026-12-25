// A crowd: 14 "authors" posting real passages and answering each other, plus junk posters and a citation ring.
import { readFileSync } from "node:fs"; import { Forum, solve } from "@forum/core/client"; import { newKey, split, squash } from "@forum/core";
class F extends Forum { override view = "none"; }
const base = process.env.API ?? "http://localhost:8800", D = JSON.parse(readFileSync("data/sim.json", "utf8")) as { posts: { text: string; work: string; part: number | null; near: number[] }[]; junk: string[] };
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
const works = [...new Set(D.posts.map((p) => p.work))], A = new Map<string, Forum>(); for (const w of works) A.set(w, new F(base, await newKey(), solve));
const ID = new Map<string, string>(); for (const w of works) { const r = await new F(base).get(`/w/find?q=${encodeURIComponent(w.replaceAll("-", " "))}`); if (r.works?.[0]) ID.set(w, r.works[0].to); }
const name = (t: string) => squash(t).slice(0, 60).trim();
const id = new Map<number, number>(), fail: string[] = [], reads: number[] = []; const get = async (f: Forum, p: string, s = false) => { const t = performance.now(), r = await f.get(p, s); reads.push(performance.now() - t); return r; };
const ok = (r: any, what: string) => { if (!r.ok) fail.push(`${what}: ${r.why}`); return r.ok ? (r.ids[0] as number) : undefined; };
const order = D.posts.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, Number(process.env.LIMIT ?? 1e9)), t0 = Date.now();
for (const [n, i] of order.entries()) {
  const p = D.posts[i]!, f = A.get(p.work)!, target = n < order.length * 0.3 ? undefined : p.near.slice(0, 15).find((j) => id.has(j)); let r: any;
  if (target === undefined) r = await f.post({ title: name(p.text), text: p.text, cites: p.part && ID.get(p.work) ? [{ to: `${ID.get(p.work)}:${p.part}`, quote: p.text.slice(0, 200) }] : [] });
  else { // read the post, react, look at the replies, answer
    const tid = id.get(target)!, v = await get(f, `/p/${tid}?with=parent`, true), rep = await get(f, `/p/${tid}/replies?r=${await f.react(v.code, pick(["agree", "disagree", "crux", "weak", "strong", "missed", "none", "none"]), 1)}`, true);
    if (!Array.isArray(rep.replies)) fail.push("gate: " + JSON.stringify(rep).slice(0, 200));
    const s = Object.entries(v.s as Record<string, string>).find(([, x]) => squash(x).length > 30 && x.length < 500);
    r = await f.post({ parent: tid, text: p.text, cites: s && rnd() < 0.6 ? [{ to: tid, s: +s[0], quote: squash(s[1]).slice(0, 160) }] : [] });
  }
  const x = ok(r, "post"); if (x) id.set(i, x);
}
const reals = [...id.values()]; console.log(`${reals.length} real posts in ${((Date.now() - t0) / 1e3).toFixed(0)}s`);
const junk: number[] = []; for (const [i, t] of D.junk.entries()) { const f = new F(base, await newKey()); const x = ok(await f.post(i % 2 ? { text: t, parent: pick(reals) } : { title: name(t), text: t }), "junk"); if (x) junk.push(x); }
const star = junk[0]!, sv = await new F(base).get(`/p/${star}`), q = squash(sv.s[1]).slice(0, 80);
for (let i = 0; i < 30; i++) { const f = new F(base, await newKey()); ok(await f.post({ title: "As shown there", text: `${pick(D.junk).slice(0, 200)}. As shown there.`, cites: [{ to: star, s: 1, quote: q }] }), "ring"); }
for (const w of works.slice(0, 5)) { const ps = D.posts.filter((p) => p.work === w).slice(0, 3).map((p, i) => ({ title: i ? undefined : name(p.text), text: split(p.text).slice(0, 2).join("") })); ok(await A.get(w)!.thread(ps), "thread"); }
const anon = new F(base); for (let i = 0; i < Number(process.env.READS ?? 1500); i++) { const v = await get(anon, `/p/${pick(rnd() < 0.8 ? reals : junk)}`); if (rnd() < 0.3) await get(anon, `/p/${v.id}/replies?r=${v.code}:${pick(["none", "none", "agree", "weak"])}`); }
reads.sort((a, b) => a - b); console.log(`reads ${reads.length}: median ${reads[reads.length >> 1]!.toFixed(1)} ms, 99th ${reads[Math.floor(reads.length * 0.99)]!.toFixed(1)} ms`);
console.log("failures", fail.length, [...new Set(fail)].slice(0, 5)); console.log("star", star);
await Bun.write("data/sim-out.json", JSON.stringify({ reals, junk, star }));
