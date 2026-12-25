"use client";
import Link from "next/link"; import { useEffect, useRef, useState } from "react"; import { reader } from "./forum";
interface Node { p: any; kids: Node[] }
const plural = (n: number, a: string, b: string) => `${n.toLocaleString("en")} ${n === 1 ? a : b}`;
/** The API lists a conversation in reading order, each post with its depth. */
export const nest = (posts: any[]): Node => { const path: Node[] = []; for (const p of posts) { const x = { p, kids: [] }; path[p.depth - 1]?.kids.push(x); path[p.depth] = x; } return path[0]!; };
const all = (x: Node): number[] => [x.p.id, ...(x.p.versions ?? []), ...x.kids.flatMap(all)];
/** Put what came back where it was asked for: older replies go below, anything else is the whole branch again. */
const graft = (x: Node, at: number, got: Node, older: boolean): Node => x.p.id === at ? { p: { ...x.p, more: got.p.more, next: got.p.next }, kids: older ? [...x.kids, ...got.kids] : got.kids } : { p: x.p, kids: x.kids.map((k) => graft(k, at, got, older)) };
const FLAT = 4; // a phone stops indenting here, so from here on say what each post answers

function answers(p: any, depth: number, above: any) {
  const s = p.reply_to_s ? `sentence ${p.reply_to_s}` : "", where = p.under || depth > FLAT; if (!where) return s && `answers ${s}`;
  return <>answers {!p.under ? "" : above?.versions?.includes(p.reply_to) ? "another version, " : "a later part, "}<Link prefetch={false} href={`/p/${p.reply_to}`}>post {p.reply_to}</Link>{s && `, ${s}`}</>;
}
function Line({ x, depth, view, above, total }: { x: Node; depth: number; view: string; above?: any; total: number }) {
  const p = x.p, to = <Link prefetch={false} href={`/p/${p.id}`}>post {p.id}</Link>;
  if (p.left_out) return <p className="small soft gone">{view} leaves out {to}</p>; if (p.removed) return <p className="small soft gone">Removed: {to}</p>;
  const facts = [depth ? answers(p, depth, above) : p.about?.join(", "), p.versions && "revised", p.more_parts && `${p.more_parts + 1} parts`, !depth && (total > 1 ? plural(total - 1, "reply", "replies") : "no replies yet"), p.cited_by > 0 && `cited by ${p.cited_by}`].filter(Boolean);
  const words = <Link prefetch={false} href={`/p/${p.id}`}>{p.title && depth ? <strong>{p.title}</strong> : p.title || p.start || `Post ${p.id}`}</Link>, rest = p.title && p.start;
  return <>{depth ? <p className="says">{words}{rest && <> {rest}</>}</p> : <><h2 className="says">{words}</h2>{rest && <p>{rest}</p>}</>}<p className="small soft"><span className="who">{p.by.slice(0, 8)}</span>{facts.map((f, i) => <span key={i}>, {f}</span>)}</p></>;
}
export default function Talk({ talk, view }: { talk: any; view: string }) {
  const [root, setRoot] = useState(() => nest(talk.posts)), [busy, setBusy] = useState(0), [err, setErr] = useState(0), go = useRef(0), box = useRef<HTMLElement>(null);
  useEffect(() => { if (go.current) { box.current?.querySelector<HTMLElement>(`#t${go.current} a`)?.focus({ preventScroll: true }); go.current = 0; } }, [root]); // the button that was pressed may be gone
  const open = async (x: Node) => {
    setBusy(x.p.id); setErr(0); try { const r = await reader.get(x.p.next); if (!r.posts) throw 0; const got = nest(r.posts), had = new Set(x.kids.map((k) => k.p.id)); go.current = got.kids.find((k) => !had.has(k.p.id))?.p.id ?? got.kids[0]?.p.id ?? 0; setRoot((t) => graft(t, x.p.id, got, /[?&]before=/.test(x.p.next))); } catch { setErr(x.p.id); } setBusy(0);
  };
  const draw = (x: Node, depth: number, above?: any) => <>
    <Line x={x} depth={depth} view={view} above={above} total={talk.total} />
    {(x.kids.length > 0 || x.p.next) && <ul className={depth >= FLAT ? depth >= 8 ? "under flat deep" : "under flat" : "under"}>{x.kids.map((k) => <li key={k.p.id} id={`t${k.p.id}`}>{draw(k, depth + 1, x.p)}</li>)}
      {x.p.next && <li className="small"><button className="plain" disabled={busy === x.p.id} onClick={() => open(x)}>{plural(x.p.more, x.kids.length ? "more reply" : "reply", x.kids.length ? "more replies" : "replies")}</button>{err === x.p.id && <span className="red"> Can't reach the forum. Try again.</span>}</li>}</ul>}</>;
  const latest = talk.latest && !all(root).includes(talk.latest) ? talk.latest : 0;
  return <article className="talk" ref={box}>{draw(root, 0)}{latest > 0 && <p className="small soft latest">The latest reply is <Link prefetch={false} href={`/p/${latest}`}>post {latest}</Link></p>}</article>;
}
