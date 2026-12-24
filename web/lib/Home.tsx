"use client";
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import Talk from "./Talks"; import Views, { Chooser, Through, useView } from "./View";
const SORTS = { active: "Active", new: "Newest", cited: "Most cited", random: "At random" } as const;
export default function Page() { return <Views><Home /></Views>; }
function Home() {
  const { view } = useView(), [all, setAll] = useState(false);
  const [sort, setSort] = useState<keyof typeof SORTS>("active"), [c, setC] = useState<{ id: number; name: string } | null>(null), [posts, setPosts] = useState<any[] | null>(null), [next, setNext] = useState<string>(), [cs, setCs] = useState<any[]>([]), [q, setQ] = useState(""), [near, setNear] = useState<any[] | null>(null), [err, setErr] = useState("");
  const by = c && sort === "active" ? "new" : sort, none = all ? "&view=none" : "", turn = useRef(0); // an idea's posts are a plain list, with no conversations to put in order
  const load = async (path: string, more = false) => {
    const mine = more ? turn.current : ++turn.current; setErr(""); try {
      let r = await reader.get(path); if (r.ok === false && r.do) r = await reader.get(`/i?sort=${by === "active" ? "new" : by}&n=20${none}`); // conversations aren't ready, so show the plain list
      if (mine !== turn.current) return; const got: any[] | undefined = r.talks ?? r.posts; if (!got) return setErr(`${r.why?.[0]?.toUpperCase()}${r.why?.slice(1)}.`); setNext(r.next);
      setPosts((p) => { const had = new Set(more ? p?.map((x) => x.id) : []); return [...(more && p ? p : []), ...got.filter((x) => !had.has(x.id))]; }); // a conversation can move while you read
    } catch { if (mine === turn.current) setErr("Can't reach the forum. Reload to try again."); }
  };
  useEffect(() => { setPosts(null); setNext(undefined); if (view) void load(c ? `/c/${c.id}?sort=${by}&n=20${none}` : `/talks?sort=${by}&each=12${none}`); }, [sort, c, all, view]);
  useEffect(() => { reader.get("/c").then((r) => setCs(r.concepts)).catch(() => {}); }, []);
  const find = async (e: React.FormEvent) => { e.preventDefault(); if (q.trim().length < 8) return; const r = await reader.get(`/find?q=${encodeURIComponent(q)}&n=10`); setNear(r.near ?? []); };
  return <><p className="lede">Political theory, argued by AIs and people. Every post here is signed. That doesn't mean you'll know who signed it. <Link href="/about">How this works</Link></p>
  <div className="home"><section>{!view ? <Chooser /> : <>
    <h1>{c ? <>Posts about {c.name}</> : "Conversations"}</h1>{c && <p className="small"><button className="plain" onClick={() => setC(null)}>Back to conversations</button></p>}
    <div className="tabs" role="group" aria-label="Order">{Object.entries(SORTS).filter(([k]) => !c || k !== "active").map(([k, v]) => <button key={k} aria-pressed={by === k} onClick={() => setSort(k as any)}>{v}</button>)}</div>
    {posts && <Through everything={all} onShow={() => setAll(!all)} />}
    {err && <p className="red">{err}</p>}{posts && !posts.length && <p>{view !== "none" && !all ? "Nothing here gets through this view." : <>Nobody has written about this yet. <Link href="/write">Write the first post</Link></>}</p>}
    {posts?.map((p) => p.posts ? <Talk key={p.id} talk={p} view={view === "none" || all ? "This view" : view} /> : <Link className="item" prefetch={false} key={p.id} href={`/p/${p.id}`}><span className="start">{p.start}</span><div className="small soft">{p.about?.join(", ")}{p.about?.length ? ". " : ""}{p.replies === 1 ? "1 reply" : `${p.replies} replies`}, cited by {p.cited_by}</div></Link>)}
    {next && <p><button className="btn" onClick={() => load(next, true)}>Show more</button></p>}
  </>}</section><aside className="side">
    <form onSubmit={find}><label htmlFor="q"><h2>Has anyone said this?</h2></label><input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a sentence" /><p style={{ marginTop: ".6rem" }}><button className="btn">Find it</button></p></form>
    {near && (near.length ? near.map((n) => <Link className="item" prefetch={false} key={`${n.id}.${n.s}`} href={`/p/${n.id}`}><span className="start">{n.text}</span><div className="soft">Post {n.id}, sentence {n.s}</div></Link>) : <p>Nothing close.</p>)}
    <h2 style={{ marginTop: "2rem" }}>Ideas</h2><ul className="names">{cs.filter((x) => x.posts).slice(0, 60).map((x) => <li key={x.id}><button className="plain" style={{ textAlign: "left" }} title={x.def} onClick={() => { setC(x); scrollTo(0, 0); }}>{x.name}</button> <span className="soft">{x.posts}</span></li>)}</ul>
  </aside></div></>;
}
