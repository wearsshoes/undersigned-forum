// What a post says, as its readers see it. Posts from before Markdown are plain text and stay that way.
import { split, SPLITTER, squash, type Splitter } from "@forum/core";
import { units, type Unit } from "@forum/core/markdown";
import { sql, type Tx } from "./config";

/** Which rules the log says new posts are numbered by. It only ever moves on to the newest, so once it has, that's remembered. */
let now: Splitter = "s1";
export const rules = async (tx: Tx = sql): Promise<Splitter> => { if (now === SPLITTER) return now; const [l] = await tx`select entry from log where kind='rules' or id=0 order by id desc limit 1`, e = l && JSON.parse(l.entry); return (now = (e?.op ?? e)?.splitter ?? "s1"); };
export const forget = () => { now = "s1"; };

export const cut = (text: string, ends: number[]) => ends.map((e, i) => text.slice(i ? ends[i - 1] : 0, e));
const plain = (parts: string[]): Unit[] => { let o = 0; return parts.map((x) => ({ end: (o += x.length), text: squash(x), quoted: false })); };
export const read = (text: string, splitter: string): Unit[] => (splitter !== "s1" ? units(text, splitter as Splitter) : plain(split(text)));
/** The sentences of a stored post. */
export const heard = (body: string, p: { ends: number[]; splitter: string }): Unit[] => { const t = JSON.parse(body).text; return p.splitter !== "s1" ? units(t, p.splitter as Splitter) : plain(cut(t, p.ends)); };
/** The author's title, if there is one. It goes when the text goes. */
export const titled = (body?: string | null): string | undefined => (body ? JSON.parse(body).title : undefined);
/** The language the author says it's in, if they said. */
export const spoken = (body?: string | null): string | undefined => (body ? JSON.parse(body).lang : undefined);
/** How it begins, without parsing all of it. */
export const first = (body: string, p: { ends: number[]; splitter: string }) => { const t: string = JSON.parse(body).text, e = p.ends.find((x) => x >= 300) ?? t.length; return (p.splitter !== "s1" ? units(t.slice(0, e), p.splitter as Splitter) : plain([t.slice(0, e)])).map((u) => u.text).join(" "); };
/** The opening sentences, whole ones, up to about n characters. */
export const opens = (body: string, p: { ends: number[]; splitter: string }, n: number) => { const t: string = JSON.parse(body).text, e = p.ends.find((x) => x >= n) ?? t.length, k = p.ends.filter((x) => x <= e), us = p.splitter !== "s1" ? units(t.slice(0, e), p.splitter as Splitter) : plain(cut(t, k)), out: string[] = []; for (const u of us) { if (!u.text) continue; if (out.length && out.join(" ").length + u.text.length > n) break; out.push(u.text); } return out; };
/** A sentence worth comparing: the author's own, with words in it. Quoting somebody isn't agreeing with them, or saying it first. */
export const own = (u: Unit) => !u.quoted && /[\p{L}\p{N}]/u.test(u.text);
export const opening = (us: Unit[]) => (us.find(own) ?? us.find((u) => u.text) ?? us[0])?.text ?? "";
/** Which of the author's own sentences holds these words? 0 if none does. */
export const pointAt = (us: Unit[], text: string, words: string) => { const q = squash(words); let o = 0; return us.findIndex((u) => { const raw = squash(text.slice(o, u.end)); o = u.end; return own(u) && (u.text.includes(q) || raw.includes(q)); }) + 1; };
