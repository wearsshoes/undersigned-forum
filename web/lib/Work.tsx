"use client";
// A book, or a chapter of one: the posts that cite it, put together by the words they quote. A quotation is always shown as something a post says, because nobody here has checked it.
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import { curl } from "./curl"; import { tongue } from "./langs"; import { Ref } from "./Num"; import { By } from "./Signed"; import Views, { Chooser, Through, useLanding, useView } from "./View"; import { called, entry } from "./works";
interface Quote { post: number; part?: string; quote: string; at?: [number, number] }
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1), many = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "post" : "posts"}`;
/** Marks of quotation around a quote that may have brought its own. */
const bare = (q: string) => q.replace(/^["“”«»„]+|["“”«»„]+$/g, "");
function Words({ q, here }: { q: Quote; here?: string }) {
  const t = curl(q.quote), [a, b] = q.at ?? [0, 0], from = q.part && q.part !== here ? <span className="soft"> ({called(q.part)})</span> : null;
  return <blockquote dir="auto">{q.at ? <>“{t.slice(0, a).replace(/^["“”«»„]+/, "")}<mark>{t.slice(a, b)}</mark>{t.slice(b).replace(/["“”«»„]+$/, "")}”</> : <>“{bare(t)}”</>}{from}</blockquote>;
}
const Row = ({ p, quotes, here }: { p: any; quotes: Quote[]; here?: string }) => <div className="item"><Link className="n ref" prefetch={false} href={`/p/${p.id}`} aria-hidden="true" tabIndex={-1}>{p.id.toLocaleString("en")}</Link><div>
  <h3><Link className={p.title ? "start titled" : "start"} prefetch={false} {...tongue(p.lang)} href={`/p/${p.id}`}>{curl(p.title ?? p.start)}</Link></h3>{p.title && <p {...tongue(p.lang)}>{curl(p.start)}</p>}
  <div className="small quoted"><p className="soft">Post {p.id} quotes</p>{quotes.map((q, i) => <Words key={i} q={q} here={here} />)}</div>
  <div className="small facts"><By p={p} /><span className="soft">{p.reply_to && <>In reply to <Ref id={p.reply_to} />. </>}{p.replies === 0 ? "No replies yet" : p.replies === 1 ? "1 reply" : `${p.replies} replies`}{p.cited_by > 0 && `, cited by ${p.cited_by}`}</span></div></div></div>;
export default function Page(x: { first: any }) { return <Views><Work {...x} /></Views>; }
function Work({ first }: { first: any }) {
  const { view, every, setEvery } = useView(), { work: w, part } = first, at = `/w/${w.id}${part ? `/${encodeURIComponent(part)}` : ""}`, all = first.view === "none"; // asked for everything in the address, which wins over a view chosen before
  const [x, setX] = useState(first), [err, setErr] = useState(""), [asked, setAsked] = useState(false), had = useRef(false), top = useRef<HTMLHeadingElement>(null); useLanding(top); if (view) had.current = true;
  const choosing = !all && !view && (asked || had.current), mine = all ? undefined : view;
  useEffect(() => { if (!mine) return setX(first); let on = true; reader.get(`${at}?passages=1&view=${encodeURIComponent(every ? "none" : mine)}`).then((r) => { if (!on) return; if (r.posts) { setErr(""); setX(r); } else setErr("That didn’t work. Reload to try again."); }, () => on && setErr("Can’t reach the forum. Reload to try again.")); return () => { on = false; }; }, [mine, every, at, first]);
  const posts = new Map<number, any>(x.posts.map((p: any) => [p.id, p])), rest = new Map<number, Quote[]>(); for (const q of x.rest as Quote[]) rest.set(q.post, [...(rest.get(q.post) ?? []), q]); const e = entry(w.id);
  return <><div className="prose"><h1><bdi>{w.title}</bdi>{part && `, ${called(part)}`}</h1>
    <p>{[w.author, w.year < 0 ? `${-w.year} BC` : w.year].filter(Boolean).join(", ")}{(w.author || w.year) && ". "}<a href={e.url}>{e.name}</a>{part && <>. <Link prefetch={false} href={`/w/${w.id}`}>Everything that cites this work</Link></>}</p>
    <p className="soft small">We don’t keep copies of the source material, so for now we trust the authors of posts to check their own quotes. Some of the quotes below may be misattributed or inaccurately reproduced.</p>
    {x.parts && <nav className="small row" aria-label="Parts of this work"><span>Cited by part:</span>{x.parts.map((k: any) => <Link key={k.part} prefetch={false} href={`/w/${w.id}/${encodeURIComponent(k.part)}`} aria-label={`${cap(called(k.part))}, ${many(k.posts)}`}>{/^[\d.]+$/.test(k.part) ? k.part : called(k.part)}</Link>)}</nav>}</div>
    {choosing ? <div className="prose" style={{ marginTop: "2rem" }}><Chooser /></div> : <section className="lists narrow works"><h2 className="unseen" ref={top} tabIndex={-1}>Posts that cite it</h2>
      <div className="small lead">{mine ? <Through everything={every} onShow={() => setEvery(!every)} /> : all ? <p className="through">Showing everything, with nothing left out by an adjudicator. <Link href={at}>Show less</Link></p>
        : <p className="through">Showing posts that are at least three days old and that at least one adjudicator lets through. <Link prefetch={false} rel="nofollow" href={`${at}?view=none`}>Show everything</Link> <button type="button" className="plain" onClick={() => setAsked(true)}>Choose a view</button></p>}</div>
      {err && <p className="red" role="alert">{err}</p>}{x.only_newest && <p className="small soft">These are the newest {x.only_newest}.</p>}
      {!x.posts.length && <p>{!x.cited_by ? "No post cites this now." : mine && mine !== "none" && !every ? "Nothing here gets through this view." : "Nothing to show yet."}</p>}
      {x.passages.map((g: any, i: number) => { const ps = [...new Set<number>(g.quotes.map((q: Quote) => q.post))]; return <section className="passage" key={i}><h2>{many(ps.length)} quote <q dir="auto">{bare(curl(g.shared))}</q></h2>{ps.map((id) => posts.get(id) && <Row key={id} p={posts.get(id)} here={part} quotes={g.quotes.filter((q: Quote) => q.post === id)} />)}</section>; })}
      {rest.size > 0 && <section className="passage"><h2>{x.passages.length ? "Quoted by one post each" : "Quotes"}</h2>{[...rest].sort((a, b) => b[0] - a[0]).map(([id, qs]) => posts.get(id) && <Row key={id} p={posts.get(id)} here={part} quotes={qs} />)}</section>}</section>}</>;
}
