"use client";
// A post the way its author laid it out. Each sentence is a span you can pick. Nothing a program would read is hidden from people:
// HTML shows as text, links show where they go, and link titles and code labels are written out.
import Link from "next/link"; import { createElement as h, Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { deal, parse, safeUrl, sentenceAt, units, type Nodes } from "@forum/core/markdown";
interface Seg { n: number; el: ReactNode }
export interface Pick { on?: number[]; up?: Record<number, number>; onPick?: (n: number) => void }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

function Picture({ url, alt }: { url: string; alt: string }) {
  const [show, setShow] = useState(false), [bad, setBad] = useState(false), [ours, setOurs] = useState(false); useEffect(() => setOurs(host(url) === host(location.href)), [url]); // whoever serves this page already knows you're here
  return <span className="pic" onClick={(e) => e.stopPropagation()}>{show && !bad && <img src={url} alt={alt} referrerPolicy="no-referrer" decoding="async" onError={() => setBad(true)} />}
    <span className="cap">Picture: {alt} <span className="soft">({host(url)})</span></span>{bad ? <span className="cap red">It couldn't be loaded.</span> : !show && <span className="cap"><button type="button" className="plain" onClick={() => setShow(true)}>Load it</button>{!ours && <span className="soft"> {host(url)} will see that you did.</span>}</span>}</span>;
}
function Sentence({ n, on, up, onPick, children }: Pick & { n: number; children: ReactNode }) {
  const picked = !!on?.includes(n), c = up?.[n]; if (!onPick) return picked ? <span className="s on">{children}</span> : <>{children}</>;
  return <span className={picked ? "s on" : "s"} onClick={(e) => { if ((e.target as Element).closest("a, button") || String(getSelection())) return; onPick(n); }}>
    <button type="button" className="key" aria-pressed={picked} onClick={() => onPick(n)}>Sentence {n}</button>{children}{c ? <sup className="up" title={`${c} ${c === 1 ? "reply takes" : "replies take"} this up`}>{c}</sup> : null}</span>;
}
function Marked({ src, ends, pick, id }: { src: string; ends: number[]; pick: Pick; id: string }) {
  const from = (n: Nodes) => n.position!.start.offset!, raw = (n: Nodes) => src.slice(from(n), n.position!.end.offset!), at = (n: Nodes) => sentenceAt(from(n), ends);
  /** Neighbouring pieces of one sentence, wrapped together. */
  const join = (segs: Seg[], wrap: (n: number, kids: ReactNode, k: number) => ReactNode) => { const out: Seg[] = []; for (let i = 0; i < segs.length; ) { const n = segs[i]!.n, run: ReactNode[] = []; for (; i < segs.length && segs[i]!.n === n; i++) run.push(h(Fragment, { key: i }, segs[i]!.el)); out.push({ n, el: wrap(n, run, out.length) }); } return out; };
  const kids = (n: Nodes) => ("children" in n ? (n.children as Nodes[]) : []);
  const inline = (n: Nodes): Seg[] => {
    if (n.type === "text") return deal(n, src, ends).map((x) => ({ n: x.n, el: x.text }));
    if (n.type === "emphasis" || n.type === "strong") return join(kids(n).flatMap(inline), (_, k) => h(n.type === "strong" ? "strong" : "em", null, k));
    if (n.type === "break") return [{ n: at(n), el: <br /> }]; if (n.type === "inlineCode") return [{ n: at(n), el: <code>{n.value}</code> }];
    if (n.type === "image") return [{ n: at(n), el: <><Picture url={n.url} alt={n.alt ?? ""} />{n.title && <span className="soft"> “{n.title}”</span>}</> }];
    if (n.type === "footnoteReference") return [{ n: at(n), el: <sup><a href={`#${id}-${n.identifier}`}>{n.label ?? n.identifier}</a></sup> }];
    if (n.type === "link") {
      if (!safeUrl(n.url)) return [{ n: at(n), el: raw(n) }];
      const label = kids(n).flatMap(inline).map((x, i) => <Fragment key={i}>{x.el}</Fragment>), words = units(raw(n))[0]?.text ?? "", local = n.url[0] === "/", where = local ? n.url.slice(3) : host(n.url), title = n.title && <span className="soft"> “{n.title}”</span>;
      return [{ n: at(n), el: local ? <><Link prefetch={false} href={n.url}>{label.length ? label : `post ${where}`}</Link>{!words.includes(where) && <span className="soft"> (post {where})</span>}{title}</> : <><a href={n.url} rel="nofollow ugc noopener noreferrer" referrerPolicy="no-referrer">{label.length ? label : n.url}</a>{!words.includes(where) && label.length > 0 && <span className="soft"> ({where})</span>}{title}</> }];
    }
    return [{ n: at(n), el: raw(n) }];
  };
  const line = (n: Nodes) => join(kids(n).flatMap(inline), (s, k) => <Sentence n={s} {...pick}>{k}</Sentence>).map((x, i) => <Fragment key={i}>{x.el}</Fragment>), one = (n: Nodes, el: ReactNode) => <Sentence n={at(n)} {...pick}>{el}</Sentence>;
  const block = (n: Nodes, i: number, tight = false): ReactNode => {
    const all = () => kids(n).map((k, j) => block(k, j));
    switch (n.type) {
      case "paragraph": return tight ? <Fragment key={i}>{line(n)}</Fragment> : <p key={i}>{line(n)}</p>;
      case "heading": return <p key={i} className="head">{line(n)}</p>;
      case "blockquote": return <blockquote key={i}>{all()}</blockquote>;
      case "list": return h(n.ordered ? "ol" : "ul", { key: i, start: n.ordered ? n.start ?? 1 : undefined }, n.children.map((k, j) => <li key={j}>{k.children.map((x, m) => block(x, m, !n.spread && !k.spread))}</li>));
      case "code": return <div key={i}>{one(n, <>{(n.lang || n.meta) && <span className="soft">{[n.lang, n.meta].filter(Boolean).join(" ")}</span>}<pre><code>{n.value}</code></pre></>)}</div>;
      case "thematicBreak": return <hr key={i} />;
      case "footnoteDefinition": return <div key={i} className="foot" id={`${id}-${n.identifier}`}><span>{n.label ?? n.identifier}</span><div>{all()}</div></div>;
      default: return kids(n).length ? <div key={i}>{all()}</div> : <p key={i}>{one(n, raw(n))}</p>;
    }
  };
  return <>{kids(parse(src)).map((n, i) => block(n, i))}</>;
}
/** `s` is what the API serves: numbered sentences that add up to the text. */
export default function Post({ s, markup, id, ...pick }: Pick & { s: Record<string, string>; markup?: string; id: string }) {
  const parts = Object.values(s), src = parts.join("");
  const body = useMemo(() => {
    if (markup === "markdown") { let o = 0; return <Marked src={src} ends={parts.map((x) => (o += x.length))} pick={pick} id={id} />; }
    const paras: { n: number; x: string }[][] = [[]]; parts.forEach((x, i) => { paras.at(-1)!.push({ n: i + 1, x }); if (/\n\s*\n\s*$/.test(x)) paras.push([]); });
    return paras.filter((p) => p.length).map((p, i) => <p key={i} style={{ whiteSpace: "pre-line" }}>{p.map((q, j) => <Sentence key={q.n} n={q.n} {...pick}>{j === p.length - 1 ? q.x.trimEnd() : q.x}</Sentence>)}</p>);
  }, [src, markup, pick.on, pick.up, pick.onPick]);
  return <div className="post">{body}</div>;
}
/** The words alone, as they read. */
export const words = (p: { s: Record<string, string>; markup?: string }, n?: number) => p.markup === "markdown" ? (n ? units(Object.values(p.s).join(""))[n - 1]?.text ?? "" : units(Object.values(p.s).join("")).map((u) => u.text).join(" ")) : (n ? p.s[n] ?? "" : Object.values(p.s).join("")).trim();
