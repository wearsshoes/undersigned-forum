"use client";
import Link from "next/link"; import { useRouter, useSearchParams } from "next/navigation"; import { Fragment, useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import { curl } from "./curl"; import { tongue } from "./langs"; import { placed } from "./works"; import Views, { Chooser, Through, useLanding, useView } from "./View"; import Who from "./Who";
/** The box. It's an ordinary form, so it works before the scripts arrive, and what was asked for is in the address. */
export function Box({ was = "", quiet }: { was?: string; quiet?: boolean }) {
  const [q, setQ] = useState(was), go = useRouter(); useEffect(() => setQ(was), [was]);
  return <form role="search" action="/search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go.push(`/search?q=${encodeURIComponent(q.trim())}`); }}><label htmlFor="q" className={quiet ? "unseen" : undefined}>Search</label><span className="find"><input id="q" name="q" type="search" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} placeholder="Words or a claim" /><button className="btn quiet">Search</button></span></form>;
}
export default function Search() { return <Views><Results /></Views>; }
const plural = (n: number, a: string, b = a + "s") => `${n.toLocaleString("en")} ${n === 1 ? a : b}`;
/** One post: its title, the sentence that was found, and a way straight to that sentence. */
function Hit({ p }: { p: any }) {
  const m = p.match, at = `/p/${p.id}${m?.s ? `#${m.s}` : ""}`, lang = tongue(p.lang), said = m && <span {...lang}>{m.cites ? `“${curl(m.text)}”` : curl(m.text)}</span>;
  return <div className="item"><Link className="n ref" prefetch={false} href={at} aria-hidden="true" tabIndex={-1}>{p.id.toLocaleString("en")}{m?.s && <small>.{m.s}</small>}</Link><div><Link className={p.title ? "start titled" : "start"} style={{ textDecoration: "none", color: "inherit" }} prefetch={false} {...lang} href={at}>{p.title ? curl(p.title) : m && !m.cites ? curl(m.text) : curl(p.start)}</Link>
    {p.title ? <div>{m?.cites && <span className="soft">Quotes </span>}{said ?? <span {...lang}>{curl(p.start)}</span>}</div> : m?.cites && <div><span className="soft">Quotes </span>{said}</div>}
    <div className="small soft">{p.by && <><Who p={p} />. </>}{p.replaced_by && <>Since revised as <Link prefetch={false} href={`/p/${p.replaced_by}`}>post {p.replaced_by}</Link>. </>}{plural(p.replies, "reply", "replies")}, cited by {p.cited_by}</div></div></div>;
}
function Results() {
  const q = (useSearchParams().get("q") ?? "").trim(), { view, every, setEvery } = useView(), [x, setX] = useState<any>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), turn = useRef(0), top = useRef<HTMLHeadingElement>(null); useLanding(top);
  const load = async (path: string, more = false) => { const mine = more ? turn.current : ++turn.current; setBusy(true); setErr(""); try { const r = await reader.get(path); if (mine !== turn.current) return; if (!r.posts) return setErr(`${r.why?.[0]?.toUpperCase() ?? "That didn’t work"}${r.why?.slice(1) ?? ""}.`); setX((o: any) => (more && o ? { ...o, next: r.next, posts: [...o.posts, ...r.posts.filter((p: any) => !o.posts.some((y: any) => y.id === p.id))] } : r)); } catch { if (mine === turn.current) setErr("Can’t reach the forum. Try again."); } finally { if (mine === turn.current) setBusy(false); } };
  useEffect(() => { setX(null); setErr(""); if (q && view) void load(`/search?q=${encodeURIComponent(q)}&n=10${every ? "&view=none" : ""}`); }, [q, view, every]);
  const none = x && !x.posts.length && !x.people && !x.works, shown = x && x.posts.length;
  return <><div className="prose seek"><h1>Search</h1><Box was={q} quiet /><p className="small soft">Finds posts with all of your words first, then posts that say something close, which a computer guesses at. Put words in quotation marks to find exactly those.</p></div>
    {q && (!view ? <div className="prose" style={{ marginTop: "2rem" }}><Chooser /></div> : <section className="lists narrow" aria-busy={busy}><h2 className="unseen" ref={top} tabIndex={-1}>What was found</h2><div className="small" style={{ paddingLeft: "max(var(--hang), 3.75rem)" }}><Through everything={every} onShow={() => setEvery(!every)} /></div>
      <p className="unseen" role="status">{busy ? "Searching" : none ? "Nothing found" : x ? `${plural(shown, "post")}${x.next ? ", and more to show" : ""}` : ""}</p>{err && <p className="red" role="alert">{err}</p>}
      {(x?.people || x?.works) && <div className="also">{x.people?.map((p: any) => <p key={p.username ?? p.pen ?? p.key}>{p.pen ? <>Signed <Link prefetch={false} href={`/as/${encodeURIComponent(p.pen)}`}><bdi>{p.pen}</bdi></Link></> : <Link prefetch={false} href={p.username ? `/u/${p.username}` : `/k/${p.key}`}>{p.username ? `@${p.username}` : `Key ${p.key.slice(0, 8)}`}</Link>}<span className="soft">, {plural(p.posts, "post")}</span></p>)}
        {x.works?.map((w: any) => <p key={w.to}><Link prefetch={false} href={placed(w.to).href}><i>{w.title}</i></Link>{w.author && `, ${w.author}`}<span className="soft">, cited in {plural(w.cited_by, "post")}</span></p>)}</div>}
      {none && <p className="nothing">{view !== "none" && !every ? "Nothing that gets through this view has those words or comes close to them." : "Nothing here has those words or comes close to them."}</p>}
      {x?.posts.map((p: any, i: number) => <Fragment key={p.id}>{p.match?.by === "meaning" && x.posts[i - 1]?.match?.by !== "meaning" && <h2 className="close">{i ? "Without those words, but close in meaning" : "Close in meaning"}</h2>}<Hit p={p} /></Fragment>)}
      {x?.next && <p style={{ marginTop: "1rem" }}><button className="btn quiet" disabled={busy} onClick={() => load(x.next, true)}>Show more</button></p>}</section>)}</>;
}
