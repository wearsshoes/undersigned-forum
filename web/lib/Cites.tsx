"use client";
// Everything a post cites: sentences here, and books or articles elsewhere. A post replies to one thing at most and can cite twenty.
import { useState } from "react"; import { squash } from "@forum/core"; import { reader } from "./forum"; import Post, { words } from "./Post"; import { Ref } from "./Num"; import { curl } from "./curl"; import { tongue } from "./langs";
export interface Cite { to: number | string; s?: number; quote: string; name?: string }
export const MAX_CITES = 20;
export const same = (a: Cite, b: Cite) => a.to === b.to && a.s === b.s;
/** Cite sentence n of a post, if it's long enough to quote. */
export const citing = (p: any, n: number): Cite | null => { const quote = squash(words(p, n)).slice(0, 600); return quote.length >= 8 ? { to: p.id, s: n, quote } : null; };
export const bare = (cs: Cite[]) => cs.map(({ to, s, quote }) => ({ to, s, quote }));
export default function Cites({ cites, set }: { cites: Cite[]; set: (f: (c: Cite[]) => Cite[]) => void }) {
  const [q, setQ] = useState(""), [works, setWorks] = useState<any[] | null>(null), [near, setNear] = useState<any[]>([]), [post, setPost] = useState<any>(null), [w, setW] = useState<{ to: string; name: string; part: string; quote: string } | null>(null), [why, setWhy] = useState("");
  const add = (c: Cite) => set((cs) => (cs.some((x) => same(x, c)) || cs.length >= MAX_CITES ? cs : [...cs, c])), clear = () => { setWorks(null); setNear([]); setPost(null); setW(null); setWhy(""); };
  const open = async (id: number) => { clear(); const p = await reader.get(`/p/${id}`); if (p.s) setPost(p); else setWhy(p.redacted ? `Post ${id} was removed.` : `There’s no post ${id}.`); };
  const look = async () => {
    const x = q.trim(), here = /^(?:post\s+)?#?(\d{1,9})$/i.exec(x) ?? /\/p\/(\d{1,12})\b/.exec(x); clear();
    try {
      if (here) return await open(Number(here[1]));
      const isbn = /^[\d\s-]{9,16}[\dXx]$/.test(x), doi = /(^|doi\.org\/)10\.\d{4,}\//i.test(x), [a, b] = await Promise.all([reader.get(`/w/find?${isbn ? "isbn" : doi ? "doi" : "q"}=${encodeURIComponent(x)}`), !isbn && !doi && x.length >= 8 ? reader.get(`/find?q=${encodeURIComponent(x)}&n=4`) : null]);
      setWorks(a.works ?? []); setNear((b?.near ?? []).filter((n: any) => n.bits_apart < 320));
    } catch { setWhy("Can’t reach the forum. Your text is still here; try again."); }
  };
  const pick = (n: number) => { const c = citing(post, n); if (!c) return setWhy("That sentence is too short to cite."); setWhy(""); if (cites.some((x) => same(x, c))) set((cs) => cs.filter((x) => !same(x, c))); else add(c); };
  return <section className="cites"><h2>Cites</h2>
    {cites.length > 0 && <ul>{cites.map((c, i) => <li key={i}><div>{typeof c.to === "number" ? <Ref id={c.to} s={c.s} /> : <>{c.name ?? c.to}{c.to.split(":")[2] ? `, part ${c.to.split(":")[2]}` : ""}</>} <button type="button" className="plain" onClick={() => set((cs) => cs.filter((_, j) => j !== i))}>Remove</button></div><blockquote>{curl(c.quote)}</blockquote></li>)}</ul>}
    {cites.length >= MAX_CITES ? <p>That’s the most a post can cite.</p> : <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) void look(); }}><input type="text" aria-label="What to cite" placeholder="Post number, title, ISBN or DOI" value={q} onChange={(e) => setQ(e.target.value)} /><p style={{ marginTop: ".5rem" }}><button className="plain" disabled={!q.trim()}>Find it</button></p></form>}
    <p className="unseen" role="status">{post ? `Post ${post.id} is open. Pick each sentence you want to cite.` : works && `${works.length} ${works.length === 1 ? "book or article" : "books and articles"} found${near.length ? `, and ${near.length} ${near.length === 1 ? "sentence" : "sentences"} here` : ""}`}</p>
    {why && <p className="red" role="alert">{why}</p>}
    {post && <div className="preview"><p>Click each sentence you want to cite. <button type="button" className="plain" onClick={() => { clear(); setQ(""); }}>Done</button></p><Post s={post.s} markup={post.markup} lang={post.lang} id={`c${post.id}`} on={cites.filter((c) => c.to === post.id && c.s).map((c) => c.s!)} onPick={pick} /></div>}
    {near.length > 0 && <><p>Said here</p><ul>{near.map((n) => <li key={`${n.id}.${n.s}`}><button type="button" className="plain" onClick={() => void open(n.id)}>Post {n.id}</button> <span {...tongue(n.lang)}>{n.text}</span></li>)}</ul></>}
    {works && !w && (works.length ? <><p>Books and articles</p><ul>{works.map((x) => <li key={x.to}><button className="plain" type="button" onClick={() => setW({ to: x.to, name: x.title, part: "", quote: "" })}>{x.title}</button> <span className="soft">{x.about}</span></li>)}</ul></> : <p>No book or article found. If it isn’t on Wikidata, anyone can add it there.</p>)}
    {w && <div style={{ display: "grid", gap: ".5rem", marginTop: ".5rem" }}><p style={{ margin: 0 }}>{w.name}</p><input type="text" aria-label="Chapter or part" placeholder="Chapter or part, if it has one" value={w.part} onChange={(e) => setW({ ...w, part: e.target.value })} /><input type="text" aria-label="Quotation" placeholder="The words you’re citing, at least 8 characters" maxLength={600} value={w.quote} onChange={(e) => setW({ ...w, quote: e.target.value })} />
      <div className="row"><button type="button" className="btn quiet" disabled={squash(w.quote).length < 8} onClick={() => { const part = w.part.trim().toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(0, 16); add({ to: part ? `${w.to}:${part}` : w.to, quote: w.quote.trim(), name: w.name }); clear(); setQ(""); }}>Add it</button><button type="button" className="plain" onClick={() => setW(null)}>Back</button></div></div>}
  </section>;
}
