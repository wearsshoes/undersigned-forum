"use client";
// A post the way its author laid it out. Each sentence is numbered, and is a span you can pick. Nothing a program would read is hidden from people:
// HTML shows as text, links show where they go, and link titles and code labels are written out.
import Link from "next/link"; import { createElement as h, Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { deal, parse, reread, safeUrl, sentenceAt, units, type Nodes } from "@forum/core/markdown"; import { curl } from "./curl"; import { tongue } from "./langs";
interface Seg { n: number; el: ReactNode }
export interface Pick { on?: number[]; up?: Record<number, number>; onPick?: (n: number) => void; after?: ReactNode; keys?: boolean; at?: number }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } }, FEW = 5;
/** Notes go by letter, since numbers belong to sentences: a to z, then aa, ab. */
const letter = (i: number): string => (i < 26 ? "" : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(97 + (i % 26));

/** How tall the opening letter is, in lines: 3 for a long post, 2 for a middling one, 0 for a short one, or one that doesn't open with a paragraph long enough to go round it. Never for scripts written right to left: in most of them the letters join, and one can't be taken out of its word. */
export function initial(us: { text: string }[], opening: string): 0 | 2 | 3 {
  const words = us.reduce((n, u) => n + u.text.split(/\s+/).filter(Boolean).length, 0), n = opening.trim().length; if (!/^\s*\p{L}/u.test(opening) || /^\s*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(opening)) return 0;
  return words >= 250 && n >= 260 ? 3 : words >= 80 && n >= 150 ? 2 : 0;
}
/** Asks every picture on the page to load, for somebody about to print. */
export const LOAD = "load-pictures";
/** Drawn only when asked for, since another site will see it being fetched. One of our own is kept ready for paper, where nobody can press anything. */
function Picture({ url, alt }: { url: string; alt: string }) {
  const [show, setShow] = useState(false), [bad, setBad] = useState(false), [ours, setOurs] = useState(false); useEffect(() => setOurs(host(url) === host(location.href)), [url]); // whoever serves this page already knows you're here
  useEffect(() => { const f = () => setShow(true); addEventListener(LOAD, f); return () => removeEventListener(LOAD, f); }, []);
  return <span className="pic" data-waits={show || ours ? undefined : host(url)} onClick={(e) => e.stopPropagation()}>{ours && !show && !bad && <img className="paper-only" src={url} alt="" onError={() => setBad(true)} />}{show && !bad && <img src={url} alt={alt} referrerPolicy="no-referrer" decoding="async" onError={() => setBad(true)} />}
    <span className="cap">Picture: <em>{curl(alt)}</em> <span className="soft"><span className="screen">({host(url)})</span><span className="paper-only url">({url})</span></span></span>{bad ? <span className="cap red">It couldn’t be loaded.</span> : !show && <span className="cap"><button type="button" className="plain" onClick={() => setShow(true)}>Load it</button>{!ours && <span className="soft"> {host(url)} will see that you did.</span>}</span>}</span>;
}
/** How a keyboard or a screen reader picks a sentence. Unseen until it has focus. `after` comes straight after the last one picked: the way on to what can be done with it. `out` is for one that stands before its paragraph or heading, so as not to be part of it. `keys` false leaves them all out, so that a post can be read straight through. */
const Key = ({ n, on, up, onPick, after, keys = true, out }: Pick & { n: number; out?: boolean }) => { const c = up?.[n], x = out ? "key out" : "key"; return !onPick || !keys ? null : <><button type="button" className={x} data-key={n} aria-pressed={!!on?.includes(n)} onClick={() => onPick(n)}>Sentence {n}{c ? `, taken up by ${c}` : ""}</button>{n === on?.at(-1) && after}</>; };
/** `lead` is where the sentence begins, and carries its number. The rest of it, in another cell or after a break, doesn't repeat it. `keyed` means its button has been drawn already. */
function Sentence({ n, lead, keyed, on, up, onPick, after, keys, at, children }: Pick & { n: number; lead: boolean; keyed?: boolean; children: ReactNode }) {
  const picked = !!on?.includes(n), c = up?.[n], no = lead && <sup className={c ? "v up" : "v"} aria-hidden="true" title={c ? `${c} ${c === 1 ? "reply takes" : "replies take"} this up` : undefined}>{n}</sup>; if (!onPick) return picked ? <span className="s on">{no}{children}</span> : <>{no}{children}</>;
  return <span className={`s${picked ? " on" : ""}${n === at ? " at" : ""}`} data-n={n} onClick={(e) => { if ((e.target as Element).closest("a, button") || String(getSelection())) return; onPick(n); }}>
    {lead && !keyed && <Key {...{ n, on, up, onPick, after, keys }} />}{no}{children}</span>;
}
function Marked({ src, ends, pick, id, cap, sign }: { src: string; ends: number[]; pick: Pick; id: string; cap: boolean; sign?: ReactNode }) {
  const [note, setNote] = useState(""), [every, setEvery] = useState(false);
  const from = (n: Nodes) => n.position!.start.offset!, raw = (n: Nodes) => src.slice(from(n), n.position!.end.offset!), at = (n: Nodes) => sentenceAt(from(n), ends), seen = new Set<number>(), lead = (n: number) => !seen.has(n) && !!seen.add(n);
  const kids = (n: Nodes) => ("children" in n ? (n.children as Nodes[]) : []), root = useMemo(() => parse(src), [src]);
  const names = useMemo(() => { const m = new Map<string, string>(), add = (k: string) => { if (!m.has(k)) m.set(k, letter(m.size)); }, walk = (n: Nodes): void => { if (n.type === "footnoteReference") add(n.identifier); kids(n).forEach(walk); }; walk(root); for (const n of root.children) if (n.type === "footnoteDefinition") add(n.identifier); return m; }, [root]);
  const defs = root.children.filter((n) => n.type === "footnoteDefinition").sort((a, b) => [...names.keys()].indexOf(a.identifier) - [...names.keys()].indexOf(b.identifier));
  /** The character a reader sees just before this one, so a quote mark knows which way to face. */
  const before = (o: number) => { let i = o - 1; while (i >= 0 && /[*_]/.test(src[i]!)) i--; return src[i] ?? ""; };
  /** Neighbouring pieces of one sentence, wrapped together. */
  const join = (segs: Seg[], wrap: (n: number, kids: ReactNode, k: number) => ReactNode) => { const out: Seg[] = []; for (let i = 0; i < segs.length; ) { const n = segs[i]!.n, run: ReactNode[] = []; for (; i < segs.length && segs[i]!.n === n; i++) run.push(h(Fragment, { key: i }, segs[i]!.el)); out.push({ n, el: wrap(n, run, out.length) }); } return out; };
  const inline = (n: Nodes): Seg[] => {
    if (n.type === "text") { let p = before(from(n)); return deal(n, src, ends).map((x) => { const t = curl(x.text, p); p = t.at(-1) ?? p; return { n: x.n, el: t }; }); }
    if (n.type === "emphasis" || n.type === "strong") return join(kids(n).flatMap(inline), (_, k) => h(n.type === "strong" ? "strong" : "em", null, k));
    if (n.type === "break") return [{ n: at(n), el: <br /> }]; if (n.type === "inlineCode") return [{ n: at(n), el: <code>{n.value}</code> }];
    if (n.type === "image") return [{ n: at(n), el: <><Picture url={n.url} alt={n.alt ?? ""} />{n.title && <span className="soft"> “{n.title}”</span>}</> }];
    if (n.type === "footnoteReference") { const k = names.get(n.identifier) ?? "a"; return [{ n: at(n), el: <button type="button" className="fn" aria-label={`Note ${k}`} aria-expanded={note === n.identifier} onClick={() => setNote(note === n.identifier ? "" : n.identifier)}>{k}</button> }]; }
    if (n.type === "link") {
      if (!safeUrl(n.url)) return [{ n: at(n), el: raw(n) }];
      const label = kids(n).flatMap(inline).map((x, i) => <Fragment key={i}>{x.el}</Fragment>), words = units(raw(n))[0]?.text ?? "", local = n.url[0] === "/", where = local ? n.url.slice(3) : host(n.url), title = n.title && <span className="soft"> “{n.title}”</span>;
      return [{ n: at(n), el: local ? <><Link prefetch={false} href={n.url}>{label.length ? label : `post ${where}`}</Link>{!words.includes(where) && <span className="soft"> (post {where})</span>}{title}</> : <><a href={n.url} rel="nofollow ugc noopener noreferrer" referrerPolicy="no-referrer">{label.length ? label : n.url}</a>{!words.includes(where) && label.length > 0 && <span className="soft screen"> ({where})</span>}{words !== n.url && label.length > 0 && <span className="paper-only url"> ({n.url})</span>}{title}</> }];
    }
    return [{ n: at(n), el: raw(n) }];
  };
  const line = (n: Nodes, led?: number[]) => join(kids(n).flatMap(inline), (s, k) => { const first = lead(s); if (first) led?.push(s); return <Sentence n={s} lead={first} keyed={!!led} {...pick}>{k}</Sentence>; }).map((x, i) => <Fragment key={i}>{x.el}</Fragment>), one = (n: Nodes, el: ReactNode) => <Sentence n={at(n)} lead={lead(at(n))} {...pick}>{el}</Sentence>;
  const cites = (n: Nodes, k: string): boolean => (n.type === "footnoteReference" ? n.identifier === k : kids(n).some((x) => cites(x, k)));
  const depths = useMemo(() => { const d = new Set<number>(), walk = (n: Nodes): void => { if (n.type === "heading") d.add(n.depth); kids(n).forEach(walk); }; walk(root); return [...d].sort(); }, [root]);
  const block = (n: Nodes, i: number, tight = false): ReactNode => {
    const all = () => kids(n).map((k, j) => block(k, j));
    switch (n.type) {
      case "paragraph": return tight ? <Fragment key={i}>{line(n)}</Fragment> : <p key={i}>{line(n)}</p>;
      case "heading": { const led: number[] = [], words = line(n, led); return <Fragment key={i}>{led.map((s) => <Key key={s} n={s} out {...pick} />)}{h(`h${Math.min(6, 2 + depths.indexOf(n.depth))}`, { className: "head" }, words)}</Fragment>; } // one below the page's own, with no level missed, whichever ones the author used
      case "blockquote": return <blockquote key={i}>{all()}</blockquote>;
      case "list": return h(n.ordered ? "ol" : "ul", { key: i, start: n.ordered ? n.start ?? 1 : undefined }, n.children.map((k, j) => <li key={j}>{k.children.map((x, m) => block(x, m, !n.spread && !k.spread))}</li>));
      case "code": return <div key={i}>{one(n, <>{(n.lang || n.meta) && <span className="soft">{[n.lang, n.meta].filter(Boolean).join(" ")}</span>}<pre><code>{n.value}</code></pre></>)}</div>;
      case "thematicBreak": return <hr key={i} />;
      case "footnoteDefinition": return <div key={i} className="foot-note" id={`${id}-${n.identifier}`}><em>{names.get(n.identifier)}</em><div>{all()}</div></div>;
      default: return kids(n).length ? <div key={i}>{all()}</div> : <p key={i}>{one(n, raw(n))}</p>;
    }
  };
  const size = cap && root.children[0]?.type === "paragraph" ? initial(units(src), units(raw(root.children[0])).map((u) => u.text).join(" ")) : 0;
  const top = root.children.filter((n) => n.type !== "footnoteDefinition"), open = defs.find((d) => d.identifier === note), under = open && top.findIndex((n) => cites(n, note)); if (size) seen.add(1); // the large letter stands for number 1
  // An opened note is a second copy of the one at the end, so it's drawn without numbers
  const copy = (d: Nodes) => { const was = [...seen]; ends.forEach((_, i) => seen.add(i + 1)); const x = kids(d).map((k, j) => block(k, j)); seen.clear(); was.forEach((n) => seen.add(n)); return x; };
  const body = top.map((n, i) => <Fragment key={i}>{block(n, i)}{open && i === under && <div className="foot-note open-note" role="note"><em>{names.get(note)}</em><div>{copy(open)}</div></div>}</Fragment>);
  return <>{size > 0 && <Key n={1} out {...pick} />}<div className={size ? `cap${size}` : undefined}>{body}</div>{sign}{defs.length > 0 && <div className="notes">{defs.map((n, i) => { const x = block(n, i); return every || defs.length <= FEW + 1 || i < FEW ? x : <div key={i} className="paper-only">{x}</div>; })}
    {!every && defs.length > FEW + 1 && <p className="small"><button type="button" className="plain" onClick={() => setEvery(true)}>Show the other {defs.length - FEW} notes, <em>{letter(FEW)}</em> to <em>{letter(defs.length - 1)}</em></button></p>}</div>}</>;
}
/** `s` is what the API serves: numbered sentences that add up to the text. `cap` allows a large opening letter, and `sign` goes between the text and its notes. `lang` is what the author says it's in. */
export default function Post({ s, markup, lang, id, cap = false, sign, ...pick }: Pick & { s: Record<string, string>; markup?: string; lang?: string; id: string; cap?: boolean; sign?: ReactNode }) {
  const parts = Object.values(s), src = parts.join("");
  if (markup === "markdown") { let o = 0; return <div className="post" {...tongue(lang)}><Marked src={src} ends={parts.map((x) => (o += x.length))} pick={pick} id={id} cap={cap} sign={sign} /></div>; }
  const paras: { n: number; x: string }[][] = [[]]; parts.forEach((x, i) => { paras.at(-1)!.push({ n: i + 1, x }); if (/\n\s*\n\s*$/.test(x)) paras.push([]); });
  const size = cap ? initial(parts.map((text) => ({ text })), paras[0]!.map((q) => q.x).join("")) : 0;
  return <div className="post" {...tongue(lang)}>{size > 0 && <Key n={1} out {...pick} />}<div className={size ? `cap${size}` : undefined}>{paras.filter((p) => p.length).map((p, i) => <p key={i} style={{ whiteSpace: "pre-line" }}>{p.map((q, j) => <Sentence key={q.n} n={q.n} lead={!(size && q.n === 1)} {...pick}>{curl(j === p.length - 1 ? q.x.trimEnd() : q.x)}</Sentence>)}</p>)}</div>{sign}</div>;
}
/** The words alone, as they read. */
export const words = (p: { s: Record<string, string>; markup?: string }, n?: number) => p.markup === "markdown" ? (n ? reread(Object.values(p.s))[n - 1]?.text ?? "" : reread(Object.values(p.s)).map((u) => u.text).join(" ")) : (n ? p.s[n] ?? "" : Object.values(p.s).join("")).trim();
