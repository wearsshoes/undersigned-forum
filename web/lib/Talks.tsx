"use client";
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum"; import Num, { Ref } from "./Num"; import { By } from "./Signed"; import When from "./When"; import { curl } from "./curl"; import { OURS, tongue } from "./langs";
interface Node { p: any; kids: Node[] }
const plural = (n: number, a: string, b: string) => `${n.toLocaleString("en")} ${n === 1 ? a : b}`;
/** The API lists a conversation in reading order, each post with its depth. */
export const nest = (posts: any[]): Node => { const path: Node[] = []; for (const p of posts) { const x = { p, kids: [] }; path[p.depth - 1]?.kids.push(x); path[p.depth] = x; } return path[0]!; };
const all = (x: Node): number[] => [x.p.id, ...(x.p.versions ?? []), ...x.kids.flatMap(all)];
/** Put what came back where it was asked for: older replies go below, anything else is the whole branch again. */
const graft = (x: Node, at: number, got: Node, older: boolean): Node => x.p.id === at ? { p: { ...x.p, more: got.p.more, next: got.p.next }, kids: older ? [...x.kids, ...got.kids] : got.kids } : { p: x.p, kids: x.kids.map((k) => graft(k, at, got, older)) };
/** As many whole sentences as fit, and always the first. */
const fit = (says: string[], room: number) => { let out = says[0] ?? ""; for (const x of says.slice(1)) { if (out.length + x.length + 1 > room) break; out += ` ${x}`; } return out; };
/** A title that runs into the text needs a stop, unless it brings its own. */
export const Run = ({ t }: { t?: string }) => (t ? <><span className="run">{curl(t)}{/[.!?…]$/.test(t) ? "" : "."}</span> </> : null);
const clip = (t: string, n = 88) => (t.length > n ? `${t.slice(0, n).replace(/[\s,;:.]+\S*$/, "")}…` : t);

/** What a reply is about, by number: "On 9.2, conceding 9.4, “the words it answers”". */
function Answers({ p, above }: { p: any; above: any }) {
  const gave: [number, number | null][] = p.concedes ?? []; if (!p.reply_to) return null;
  return <p className="on">{!p.under ? "On " : above?.versions?.includes(p.reply_to) ? "On another version, " : "On a later part, "}<Ref id={p.reply_to} s={p.reply_to_s} />{gave.length > 0 && <>, conceding {gave.map(([id, s], i) => <span key={i}>{i > 0 && ", "}{s ? <Ref id={id} s={s} /> : <>all of <Ref id={id} /></>}</span>)}</>}{p.on && <>, <span {...tongue(above?.lang)}>“{clip(curl(p.on)).replace(/^[“"]|[”"]$/g, "")}”</span></>}</p>;
}
function Line({ x, depth, view, above, first, total }: { x: Node; depth: number; view: string; above?: any; first: any; total: number }) {
  const p = x.p, to = <Link prefetch={false} href={`/p/${p.id}`}>post {p.id}</Link>, no = depth ? <Link prefetch={false} className="n" href={`/p/${p.id}`} aria-hidden="true" tabIndex={-1}>{p.id.toLocaleString("en")}</Link> : <Num id={p.id} twin />, said = <span className="unseen" {...OURS}>Post {p.id}: </span>; // one link to each post, not two
  if (p.left_out || p.removed) return <div className={depth ? "line" : "line first"}>{no}<div><p className="small soft gone">{p.removed ? <>Removed: {to}</> : <>{view} leaves out {to}</>}</p></div></div>;
  const says: string[] = p.says ?? [p.start || `Post ${p.id}`], head = p.title ?? says[0]!, rest = p.title ? says : says.slice(1), facts = [p.versions && "revised", p.more_parts && `${p.more_parts + 1} parts`].filter(Boolean).join(", ");
  return <div className={depth ? "line" : "line first"}>{no}
    <div>{depth ? <><Answers p={p} above={above} /><p className="says" {...tongue(p.lang)}><Link prefetch={false} href={`/p/${p.id}`}>{said}<Run t={p.title} />{curl(fit(says, p.title ? 130 : 175))}</Link></p></> : <><h2 className="says" {...tongue(p.lang)}><Link prefetch={false} href={`/p/${p.id}`}>{said}{curl(head)}</Link></h2>{rest.length > 0 && <p className="excerpt" {...tongue(p.lang)}>{curl(fit(rest, 230))}</p>}{p.about?.length > 0 && <p className="on">On {p.about.join(", ")}</p>}</>}</div>
    <div className="side"><By p={p} first={depth ? first : undefined} />{!depth && <span className="soft">{p.t && <><When t={p.t} day /><br /></>}{total > 1 ? plural(total - 1, "reply", "replies") : "No replies yet"}{p.cited_by > 0 && `, cited by ${p.cited_by}`}</span>}{facts && <span className="soft">{!depth && <br />}{facts}</span>}</div></div>;
}
export default function Talk({ talk, view }: { talk: any; view: string }) {
  const [root, setRoot] = useState(() => nest(talk.posts)), [busy, setBusy] = useState(0), [err, setErr] = useState(0), go = useRef(0), box = useRef<HTMLElement>(null);
  useEffect(() => { if (go.current) { box.current?.querySelector<HTMLElement>(`#t${go.current} .says a`)?.focus({ preventScroll: true }); go.current = 0; } }, [root]); // the button that was pressed may be gone
  const open = async (x: Node) => {
    setBusy(x.p.id); setErr(0); try { const r = await reader.get(x.p.next); if (!r.posts) throw 0; const got = nest(r.posts), had = new Set(x.kids.map((k) => k.p.id)); go.current = got.kids.find((k) => !had.has(k.p.id))?.p.id ?? got.kids[0]?.p.id ?? 0; setRoot((t) => graft(t, x.p.id, got, /[?&]before=/.test(x.p.next))); } catch { setErr(x.p.id); } setBusy(0);
  };
  // Flat, in reading order. Each reply says by number what it answers, so nothing needs indenting however deep it goes
  const draw = (x: Node, depth: number, above?: any): React.ReactNode => <div key={x.p.id} id={`t${x.p.id}`} style={{ display: "contents" }}>
    <Line x={x} depth={depth} view={view} above={above} first={root.p} total={talk.total} />{x.kids.map((k) => draw(k, depth + 1, x.p))}
    {x.p.next && <div className="line"><span /><p className="small"><button className="plain" disabled={busy === x.p.id} onClick={() => open(x)}>{plural(x.p.more, x.kids.length ? "more reply" : "reply", x.kids.length ? "more replies" : "replies")} to {x.p.id}</button>{err === x.p.id && <span className="red" role="alert"> Can’t reach the forum. Try again.</span>}</p></div>}</div>;
  const latest = talk.latest && !all(root).includes(talk.latest) ? talk.latest : 0;
  return <article className="talk" ref={box}>{draw(root, 0)}{latest > 0 && <div className="line"><span /><p className="small soft latest">The latest reply is <Link prefetch={false} href={`/p/${latest}`}>post {latest}</Link></p></div>}</article>;
}
