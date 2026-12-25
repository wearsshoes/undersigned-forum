"use client";
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import { curl } from "./curl"; import { tongue } from "./langs"; import Views, { Chooser, Through, useLanding, useView } from "./View"; import Who from "./Who";
/** One post in a plain list: its number, its title or opening words, who signed it. */
export const Item = ({ p }: { p: any }) => <div className="item"><Link className="n ref" prefetch={false} href={`/p/${p.id}`} aria-hidden="true" tabIndex={-1}>{p.id.toLocaleString("en")}</Link><div><Link className={p.title ? "start titled" : "start"} style={{ textDecoration: "none", color: "inherit" }} prefetch={false} {...tongue(p.lang)} href={`/p/${p.id}`}>{curl(p.title ?? p.start)}</Link>{p.title && <div {...tongue(p.lang)}>{curl(p.start)}</div>}
  <div className="small soft">{p.by && <><Who p={p} />. </>}{p.about?.length > 0 && `${p.about.join(", ")}. `}{p.replies === 1 ? "1 reply" : `${p.replies} replies`}, cited by {p.cited_by}</div></div></div>;
/** Posts from one address of the API, through whoever's judgment the reader has chosen. */
export default function Listing({ path }: { path: string }) { return <Views><List path={path} /></Views>; }
function List({ path }: { path: string }) {
  const { view, every, setEvery } = useView(), [posts, setPosts] = useState<any[] | null>(null), [next, setNext] = useState<string>(), [err, setErr] = useState(""), top = useRef<HTMLHeadingElement>(null); useLanding(top);
  const load = async (p: string, more = false) => { try { const r = await reader.get(p); if (!r.posts) return setErr(r.why ?? "That didn’t work."); setErr(""); setNext(r.next); setPosts((o) => (more && o ? [...o, ...r.posts] : r.posts)); } catch { setErr("Can’t reach the forum. Reload to try again."); } };
  useEffect(() => { setPosts(null); if (view) void load(`${path}?n=20${every ? "&view=none" : ""}`); }, [path, view, every]);
  if (!view) return <div className="prose" style={{ marginTop: "2rem" }}><Chooser /></div>;
  return <section className="lists narrow"><h2 ref={top} tabIndex={-1}>Posts</h2><div className="small" style={{ paddingLeft: "max(var(--hang), 3.75rem)" }}><Through everything={every} onShow={() => setEvery(!every)} /></div>{err && <p className="red" role="alert">{err}</p>}{posts && !posts.length && <p>{view !== "none" && !every ? "Nothing here gets through this view." : "Nothing yet."}</p>}
    {posts?.map((p) => <Item key={p.id} p={p} />)}
    {next && <p style={{ marginTop: "1rem" }}><button className="btn quiet" onClick={() => load(next, true)}>Show more</button></p>}</section>;
}
