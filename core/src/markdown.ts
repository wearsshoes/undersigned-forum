// Posts are Markdown: emphasis, links, lists, block quotes, code, footnotes and images. Tables aren't read, and HTML is shown as the characters it's made of.
// This file is the "s2" and "s3" splitters, which differ only in split(). It decides where sentences end, so the parser's version is pinned: changing either means a new splitter and a new entry in the log.
import type { Definition, Html, Image, Link, Nodes, Paragraph, Root, Text } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown"; import { gfmFootnoteFromMarkdown } from "mdast-util-gfm-footnote";
import { gfmFootnote } from "micromark-extension-gfm-footnote"; import { decodeString } from "micromark-util-decode-string";
import { split, SPLITTER, squash, STOPS, type Splitter } from "./index";

export const parse = (src: string): Root => fromMarkdown(src, { extensions: [gfmFootnote()], mdastExtensions: [gfmFootnoteFromMarkdown()] });
const from = (n: Nodes) => n.position!.start.offset!, to = (n: Nodes) => n.position!.end.offset!, kids = (n: Nodes) => ("children" in n ? (n.children as Nodes[]) : []);
const said = (n: Nodes): string => ("value" in n ? n.value : n.type === "image" ? n.alt ?? "" : kids(n).map(said).join(""));

/** The paragraph with everything that isn't prose painted over, character for character, so a full stop in an address doesn't end a sentence. */
function mask(p: Paragraph, src: string, quoted: boolean, by: Splitter): string {
  const a = from(p), out = [...Array(to(p) - a)].map((_, i) => src[a + i]!), fill = (x: number, y: number, c: string) => { for (let i = x; i < y; i++) out[i - a] = c; };
  const walk = (n: Nodes) => {
    if (n.type === "text") { for (let i = from(n); i < to(n) - 1; i++) if (src[i] === "\\" && /[!-/:-@[-`{-~]/.test(src[i + 1]!)) { fill(i, i + 2, "x"); i++; } }
    else if (n.type === "emphasis" || n.type === "strong") { const k = kids(n); k.forEach(walk); if (k.length) { fill(from(n), from(k[0]!), out[from(k[0]!) - a]!); fill(to(k.at(-1)!), to(n), "”"); } }
    else if (n.type === "footnoteReference") fill(from(n), to(n), "”");
    else if (n.type !== "break") { fill(from(n), to(n), "x"); const last = n.type === "link" ? said(n).at(-1) ?? "" : ""; if (last && STOPS[by].includes(last)) out[to(n) - 1 - a] = last; }
  };
  p.children.forEach(walk); const s = out.join("");
  return quoted ? s.replace(/\n(?:[ \t]*>)+[ \t]?/g, (m) => "\n" + " ".repeat(m.length - 1)) : s;
}
/** Where each sentence ends. The pieces between always add up to exactly the text. */
function starts(root: Root, src: string, by: Splitter) {
  const at: { start: number; quoted: boolean }[] = [];
  const walk = (n: Nodes, start: number, quoted: boolean): void => {
    if (n.type === "paragraph") {
      const parts: string[] = []; for (const x of split(mask(n, src, quoted, by), by)) if (parts.length && /^\s*\d{1,3}[.)]\s*$/.test(parts.at(-1)!)) parts[parts.length - 1] += x; else parts.push(x);
      let o = from(n); parts.forEach((x, i) => { at.push({ start: i ? o : start, quoted }); o += x.length; });
    } else if (n.type === "heading" || n.type === "code" || n.type === "html" || n.type === "definition") at.push({ start, quoted });
    else kids(n).forEach((k, i) => walk(k, i ? from(k) : start, quoted || n.type === "blockquote"));
  };
  walk(root, 0, false); if (!at.length) at.push({ start: 0, quoted: false }); at[0]!.start = 0; return at;
}

/** Hand out the visible words of a text node to the sentences they belong to. Offsets are in the source, where words can be longer than they look (\*, &amp;, a quote's "> "). */
export function deal(n: Text, src: string, ends: number[]): { n: number; text: string }[] {
  const which = (o: number) => { const i = ends.findIndex((e) => e > o); return (i < 0 ? ends.length - 1 : i) + 1; }, a = from(n), b = to(n), first = which(a), last = which(b - 1);
  if (first === last) return [{ n: first, text: n.value }];
  const shown = (y: number) => decodeString(src.slice(a, y).replace(/[ \t]*\n(?:[ \t]*>)*[ \t]*/g, "\n")).length, out: { n: number; text: string }[] = []; let o = 0;
  if (shown(b) !== n.value.length) return [{ n: first, text: n.value }];
  for (let i = first; i <= last; i++) { const y = i === last ? n.value.length : shown(ends[i - 1]!); if (y > o) out.push({ n: i, text: n.value.slice(o, y) }); o = y; }
  return out;
}
export const sentenceAt = (offset: number, ends: number[]) => { const i = ends.findIndex((e) => e > offset); return (i < 0 ? ends.length - 1 : i) + 1; };

/** `end` is an offset in the source, `text` is what a reader sees, `quoted` means it's in a block quote, so it's somebody else's sentence. */
export interface Unit { end: number; text: string; quoted: boolean }
export function units(src: string, by: Splitter = SPLITTER): Unit[] {
  if (!src.trim()) return [];
  const root = parse(src), at = starts(root, src, by), ends = at.map((_, i) => at[i + 1]?.start ?? src.length), words = at.map(() => "");
  const add = (n: Nodes, t: string) => { words[sentenceAt(from(n), ends) - 1] += t; };
  const walk = (n: Nodes): void => {
    if (n.type === "text") for (const x of deal(n, src, ends)) words[x.n - 1] += x.text;
    else if (n.type === "break") add(n, " "); else if (n.type === "definition") add(n, src.slice(from(n), to(n)));
    else if (n.type === "inlineCode" || n.type === "code" || n.type === "html") add(n, n.value); else if (n.type === "image") add(n, n.alt ?? "");
    else kids(n).forEach(walk);
  };
  walk(root); return at.map((x, i) => ({ end: ends[i]!, text: squash(words[i]!), quoted: x.quoted }));
}

/** A served post's sentences. It doesn't say which rules cut it, so take the ones that give the same cuts. */
export function reread(s: string[]): Unit[] {
  const src = s.join(""), now = units(src); let o = 0; const same = (us: Unit[]) => { o = 0; return us.length === s.length && us.every((u, i) => u.end === (o += s[i]!.length)); };
  if (same(now)) return now; const old = units(src, "s2"); return same(old) ? old : now;
}

/** Where a link may go: the open web, or another post here. Anything else is shown as typed. */
export const safeUrl = (u: string) => /^\/p\/\d{1,12}$/.test(u) || (/^https?:\/\/[^\s]+$/i.test(u) && URL.canParse(u));
/** Characters nobody can see, but a program reads: controls, text direction, zero-width marks and Unicode tags. Joiners stay, since Persian and emoji need them. */
export const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\ufff9-\ufffb]|\udb40[\udc00-\udfff]/;
/** What's wrong with it as Markdown, if anything. */
export function fault(src: string): string | undefined {
  if (UNSEEN.test(src)) return "control, text-direction and invisible characters aren't allowed";
  let why: string | undefined; const walk = (n: Nodes): void => {
    if (("value" in n && typeof n.value === "string" && UNSEEN.test(n.value)) || ((n.type === "image" || n.type === "link") && UNSEEN.test(`${n.url}${n.title ?? ""}${n.type === "image" ? n.alt ?? "" : ""}`))) why ??= "control, text-direction and invisible characters aren't allowed, even spelled out as &#...;";
    if (n.type === "image") { if (squash(n.alt ?? "").length < 3) why ??= "describe each picture, for readers who can't or won't load it: ![what it shows](https://...)"; if (!/^https:\/\//i.test(n.url) || !URL.canParse(n.url)) why ??= "a picture's address must start with https://"; }
    kids(n).forEach(walk);
  }; walk(parse(src)); return why;
}
/** Titles are one line of plain text. They aren't Markdown, and aren't one of the numbered sentences. */
export const MAX_TITLE = 120;
/** What's wrong with it as a title, if anything. */
export function titleFault(t: string): string | undefined {
  if (UNSEEN.test(t)) return "control, text-direction and invisible characters aren't allowed in a title";
  if (/[\n\r\t]/.test(t)) return "a title is one line"; if (squash(t) !== t) return "a title can't start or end with a space, or have two in a row";
  if (t.length > MAX_TITLE) return `that title is ${t.length} characters; the limit is ${MAX_TITLE}`; if (!/[\p{L}\p{N}]/u.test(t)) return "a title needs words in it";
}
export type { Definition, Html, Image, Link, Nodes, Root, Text };
