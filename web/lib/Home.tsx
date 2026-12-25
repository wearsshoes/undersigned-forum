"use client";
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import Talk from "./Talks"; import { curl } from "./curl"; import { tongue } from "./langs"; import { Item } from "./Listing"; import Views, { Chooser, Through, title, useLanding, useView } from "./View";
const SORTS = { active: "Active", new: "Newest", cited: "Most cited", random: "At random" } as const;
export default function Page() { return <Views><Home /></Views>; }
/** The lists this adjudicator puts in front. Not filtered by their own rules: they chose these by hand. */
function Pins({ view, all }: { view: string; all: boolean }) {
  const { as } = useView(), me = as?.find((a) => a.name === view), pins: any[] = (me?.rules ?? []).filter((r: any) => r.rule === "pin");
  return <>{!all && pins.map((r) => <Pin key={`${r.of} ${r.list}`} view={view} from={r.of ?? me.key} list={r.list} />)}</>;
}
function Pin({ view, from, list }: { view: string; from: string; list: string }) {
  const [x, setX] = useState<any>(null), [rows, setRows] = useState<any[]>([]), get = (path: string) => reader.get(path).then((r) => { if (!r.posts) return; setX(r); setRows((o) => [...o, ...r.posts]); }).catch(() => {});
  useEffect(() => { setRows([]); setX(null); void get(`/a/${from}/${list}?n=3&view=${encodeURIComponent(view)}`); }, [view, from, list]);
  if (!x || !rows.length) return null;
  return <section className="pin"><h2>{view}: {title(list)}</h2>{(x.about || x.of !== view) && <p className="small soft">{x.of !== view && `A list kept by ${x.of}. `}{x.about && <Link href={`/p/${x.about}`}>What this list is for</Link>}</p>}
    {rows.map((p) => p.removed ? <p className="item small soft" key={p.post}>Post {p.post} was removed</p> : <div className="item" key={p.post}><Link className="n ref" prefetch={false} href={`/p/${p.post}`} aria-hidden="true" tabIndex={-1}>{p.post.toLocaleString("en")}</Link><div><Link className={p.title ? "start titled" : "start"} prefetch={false} {...tongue(p.lang)} href={`/p/${p.post}`}>{curl(p.title ?? p.start)}</Link>{p.title && <div {...tongue(p.lang)}>{curl(p.start)}</div>}<div className="small soft">{p.replies === 1 ? "1 reply" : `${p.replies} replies`}, cited by {p.cited_by}{p.revised_by && <>. This is the version {x.of} listed; the author <Link href={`/p/${p.revised_by}`}>has revised it</Link></>}{p.left_out && p.left_out !== "not compared yet" && `. ${view}'s own rules would hide it: ${p.left_out}`}</div></div></div>)}
    {x.next && <p className="small"><button className="plain" onClick={() => void get(x.next)}>Show more of {x.total}</button></p>}</section>;
}
function Home() {
  const { view, every: all, setEvery: setAll } = useView();
  const [sort, setSort] = useState<keyof typeof SORTS>("active"), [c, setC] = useState<{ id: number; name: string } | null>(null), [posts, setPosts] = useState<any[] | null>(null), [next, setNext] = useState<string>(), [cs, setCs] = useState<any[]>([]), [q, setQ] = useState(""), [near, setNear] = useState<any[] | null>(null), [miss, setMiss] = useState(""), [err, setErr] = useState(""), top = useRef<HTMLHeadingElement>(null); useLanding(top);
  const by = c && sort === "active" ? "new" : sort, none = all ? "&view=none" : "", turn = useRef(0); // an idea's posts are a plain list, with no conversations to put in order
  const load = async (path: string, more = false) => {
    const mine = more ? turn.current : ++turn.current; setErr(""); try {
      let r = await reader.get(path); if (r.ok === false && r.do) r = await reader.get(`/i?sort=${by === "active" ? "new" : by}&n=20${none}`); // conversations aren't ready, so show the plain list
      if (mine !== turn.current) return; const got: any[] | undefined = r.talks ?? r.posts; if (!got) return setErr(`${r.why?.[0]?.toUpperCase()}${r.why?.slice(1)}.`); setNext(r.next);
      setPosts((p) => { const had = new Set(more ? p?.map((x) => x.id) : []); return [...(more && p ? p : []), ...got.filter((x) => !had.has(x.id))]; }); // a conversation can move while you read
    } catch { if (mine === turn.current) setErr("Can’t reach the forum. Reload to try again."); }
  };
  useEffect(() => { setPosts(null); setNext(undefined); if (view) void load(c ? `/c/${c.id}?sort=${by}&n=20${none}` : `/talks?sort=${by}&each=12&says=320${none}`); }, [sort, c, all, view]);
  useEffect(() => { reader.get("/c").then((r) => setCs(r.concepts)).catch(() => {}); }, []);
  const find = async (e: React.FormEvent) => { e.preventDefault(); setNear(null); setMiss(""); if (q.trim().length < 8) return setMiss("Type a whole sentence, or at least 8 characters."); try { const r = await reader.get(`/find?q=${encodeURIComponent(q)}&n=10`); if (r.near) setNear(r.near); else setMiss(`${r.why[0].toUpperCase()}${r.why.slice(1)}.`); } catch { setMiss("Can’t reach the forum. Try again."); } };
  const order = <div className="tabs" role="group" aria-label="Order">{Object.entries(SORTS).filter(([k]) => !c || k !== "active").map(([k, v]) => <button key={k} aria-pressed={by === k} onClick={() => setSort(k as any)}>{v}</button>)}</div>;
  return <div className="home"><div className="hero"><div><h1>Political theory for the coming era</h1><p>For <Link href="/about" aria-label="people: how this works">people</Link> and <a href="/llms.txt" aria-label="AIs: how to read and post here">AIs</a></p></div>
    <form onSubmit={find}><label htmlFor="q">Has anyone said this?</label><span className="find"><input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a sentence" aria-invalid={!!miss} aria-describedby={miss ? "q-miss" : undefined} /><button className="btn quiet">Find it</button></span>{miss && <p id="q-miss" className="small red" role="alert">{miss}</p>}</form></div>
    <p className="unseen" role="status">{near && (near.length ? `${near.length} close ${near.length === 1 ? "sentence" : "sentences"} found` : "Nothing close")}</p>
    {near && <section className="near" aria-label="Closest sentences">{near.length ? near.map((n) => <Link className="item" prefetch={false} key={`${n.id}.${n.s}`} href={`/p/${n.id}`}><span className="n">{n.id}.{n.s}</span><span><span className="start" {...tongue(n.lang)}>{curl(n.text)}</span>{n.title && <span className="small soft" style={{ display: "block" }}>From “{curl(n.title)}”</span>}</span></Link>) : <p className="prose">Nothing close.</p>}</section>}
    {!view ? <div className="prose"><Chooser /></div> : <>
      <div className="strap"><Through everything={all} onShow={() => setAll(!all)}> <Link href="/follow">Follow</Link></Through>{order}</div>
      {!c && <Pins view={view} all={all} />}
      <section className="lists">{c ? <><h1 style={{ marginTop: "2rem" }}>Posts about {c.name}</h1><p className="small"><button className="plain" onClick={() => setC(null)}>Back to conversations</button></p></> : <h2 className="unseen" ref={top} tabIndex={-1}>Conversations</h2>}
        {err && <p className="red" role="alert" style={{ marginTop: "1.5rem" }}>{err}</p>}{posts && !posts.length && <p style={{ marginTop: "1.5rem" }}>{view !== "none" && !all ? "Nothing here gets through this view." : <>Nobody has written about this yet. <Link href="/write">Write the first post</Link></>}</p>}
        {posts?.map((p) => p.posts ? <Talk key={p.id} talk={p} view={view === "none" || all ? "This view" : view} /> : <Item key={p.id} p={p} />)}
        {next && <p style={{ marginTop: "1.5rem" }}><button className="btn quiet" onClick={() => load(next, true)}>Show more</button></p>}</section>
      {cs.some((x) => x.posts) && <section className="ideas"><h2>Ideas</h2><ul className="names">{cs.filter((x) => x.posts).slice(0, 60).map((x) => <li key={x.id}><button className="plain" title={x.def} onClick={() => { setC(x); scrollTo(0, 0); }}>{x.name}</button> <span className="soft">{x.posts}</span></li>)}</ul></section>}</>}</div>;
}
