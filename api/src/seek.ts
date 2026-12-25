// Searching the forum, by words and by meaning at once. Words find a name or a phrase; meaning finds a claim somebody made in other words, or in another language.
// Not to be confused with search.ts, which is about what search engines are told.
import { fold, squash, type Body } from "@forum/core";
import { flags, type View } from "./curate";
import { cfg, sql, type Tx } from "./config";
import { matching } from "./matching";
import { open as named } from "./names";
import { newest } from "./search";
import { WORDS } from "./schema";
import { heard, own } from "./text";

/** Scripts that don't put spaces between words. Han and kana are looked up character by character, in a row. The others go by the dictionary every JavaScript engine has. */
const EACH = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu, JOINED = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu, seg = new Intl.Segmenter(undefined, { granularity: "word" });
const pieces = (x: string) => [...seg.segment(x)].map((w) => w.segment).join(" ");
/** The same for what's stored and what's asked: no accents, straight quotes, and a space between words that don't have one. */
const level = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[“”„«»]/g, '"').replace(/[‘’]/g, "'");
const spread = (x: string) => level(x).replace(EACH, " $& ").replace(JOINED, (m) => ` ${pieces(m)} `);
/** A question goes through it too, but the pieces of one word have to come in a row, which is what quotation marks ask for. */
const asked = (q: string) => level(q).split('"').map((x, i) => (i % 2 ? spread(x) : x.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu, (m) => ` "${[...m].join(" ")}" `).replace(JOINED, (m) => ` "${pieces(m)}" `))).join('"');

/** By its stem in English, and exactly as written, which is all other languages get. */
const vec = (x: any) => sql`(to_tsvector('english', ${x}) || to_tsvector('simple', ${x}))`;
/** All of the words have to be there. "In quotes" means in a row, and -word leaves out posts that have it. */
const query = (q: string, typing = false): any => { const all = sql`(websearch_to_tsquery('english', ${asked(q)}) || websearch_to_tsquery('simple', ${asked(q)}))`, last = typing ? unfinished(q) : null; return !last ? all : last.rest ? sql`(${all} || (${query(last.rest)} && ${starts(last.word)}))` : sql`(${all} || ${starts(last.word)})`; };
/** While somebody is still typing, the last word may be only the start of one. Not in quotation marks, after a minus, or in a script that doesn't space its words. */
const unfinished = (q: string) => { const m = /^(?:(.*)\s)?([\p{L}\p{N}]{2,})$/su.exec(level(q)); return m && (m[1] ?? "").split('"').length % 2 && m[2]!.search(EACH) < 0 && m[2]!.search(JOINED) < 0 ? { rest: (m[1] ?? "").trim(), word: m[2]!.toLowerCase() } : null; };
const starts = (word: string) => sql`to_tsquery('simple', ${`${word}:*`})`; // letters and digits only, so nothing in it can be taken for an operator
/** Somebody using these knows which words they want, so meaning stays out of it. */
const exact = (q: string) => /"[^"]+"|(^|\s)-[\p{L}\p{N}"]/u.test(level(q));

/** The daily job makes new tables. A search can't wait a day for it, and neither can a removal. */
let made: Promise<void> | undefined;
export const ready = () => (made ??= (async () => { if (!(await sql`select to_regclass('public.words') t`)[0]!.t) await sql.unsafe(WORDS).simple(); await fill(); })().catch((e) => { made = undefined; throw e; }));
/** Posts from before there was an index. */
export async function fill() { for (;;) { const r = await sql`select p.id from posts p join bodies b on b.id=p.id and b.state='public' where p.state='public' and not exists (select 1 from words w where w.post=p.id) order by p.id limit 200`; if (!r.length) return; for (const x of r) await index(x.id); } }
/** A post's words: its title counts most, then what its author says, then what they quote. */
async function index(id: number) {
  await sql.begin(async (tx) => {
    const [p] = await tx`select p.ends, p.splitter, b.body from posts p join bodies b on b.id=p.id and b.state='public' where p.id=${id} and p.state='public' for update of p`; if (!p) return; // removed meanwhile
    const b = JSON.parse(p.body) as Body, us = heard(p.body, p as any), said = spread(us.filter(own).map((u) => u.text).join("\n")), quoted = spread([...us.filter((u) => !own(u)).map((u) => u.text), ...(b.cites ?? []).map((c) => c.quote)].join("\n"));
    await tx`insert into words (post, tsv) select ${id}, setweight(${vec(spread(b.title ?? ""))}, 'A') || setweight(${vec(said)}, 'B') || setweight(${vec(quoted)}, 'D') on conflict (post) do update set tsv=excluded.tsv`;
  });
}
export const indexed = async (id: number) => { await ready(); await index(id); };
/** When a post is removed, so are its words. */
export const drop = (tx: Tx, id: number) => tx`delete from words where post=${id}`;

export interface Match { s?: number; text: string; cites?: number | string; by: "words" | "meaning" | "both" }
export interface Found { rows: (Record<string, any> & { match?: Match })[]; more: boolean }
const DEEP = 200, NEAR = 50, passes = (r: any, v: View) => v.rules.every((_, i) => r[`f${i}`] === "ok");

/** For a box that searches as you type: the last word may be unfinished, and `quick` goes by words alone, without waiting for the model. */
export interface How { typing?: boolean; quick?: boolean }
/** Posts that have the words, best first, and then posts that only say something close, through somebody's view. Of an author's versions, the newest that gets through. */
export async function seek(q: string, view: View, n: number, off: number, how: How = {}): Promise<Found> {
  await ready(); const only = how.quick || exact(q);
  const [words, near] = await Promise.all([
    sql`select w.post, ts_rank_cd(w.tsv, q, 1) r from words w, (select ${query(q, how.typing)} q) x where w.tsv @@ q order by r desc, w.post desc limit ${DEEP}`,
    only ? [] : matching.embed([q]).then(({ sents: [bits] }) => sql`select post, n, d from (select s.post, s.n, bit_count(s.bits # ${bits!}::bit(768))::int d from sents s order by 3 limit ${NEAR}) x where d < ${cfg.close} order by d`).catch((e) => { console.error("search by meaning", e); return []; }), // words still work without the model
  ]);
  const close = new Map<number, { n: number; d: number }>(); for (const r of near) if (!close.has(r.post)) close.set(r.post, { n: r.n, d: r.d });
  // Whoever has the words comes first. On a big forum something is always close to anything, so the other way round a search for one word would fill up with strangers.
  // Among those, each list votes by place, since a word score and a distance can't be compared
  const score = new Map<number, number>(), vote = (ids: number[]) => ids.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (60 + i))); vote(words.map((r) => r.post)); vote([...close.keys()]); for (const r of words) score.set(r.post, score.get(r.post)! + 1);
  const ids = [...score].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([id]) => id); if (!ids.length) return { rows: [], more: false };
  const through = (await sql`select p.id ${flags(view)} from posts p where p.id = any(${ids}) and p.state='public'`).filter((r) => passes(r, view)).map((r) => r.id as number), kept = new Set(await newest(through)), page = ids.filter((id) => kept.has(id)).slice(off, off + n + 1), show = page.slice(0, n);
  if (!show.length) return { rows: [], more: false };
  const at = new Map((await sql`select p.*, b.body, (select max(x.id) from posts x where x.replaces=p.id and x.state='public') newer from posts p join bodies b on b.id=p.id and b.state='public' where p.id = any(${show})`).map((r) => [r.id as number, r])), has = new Set(words.map((r) => r.post as number));
  const why = await reasons(q, show.filter((id) => has.has(id) && at.has(id)).map((id) => at.get(id)!), how.typing);
  return { more: page.length > n, rows: show.flatMap((id) => {
    const r = at.get(id); if (!r) return []; const w = why.get(id), c = close.get(id), by = has.has(id) ? (c ? "both" : "words") : "meaning";
    const m = w?.all || !c ? w : { s: c.n, text: heard(r.body, r as any)[c.n - 1]?.text ?? "" }; // a sentence with all of the words beats a close one, and a close one beats one with some of them
    return [{ ...r, match: m?.text ? { s: m.s, text: m.text, cites: (m as any).cites, by } : undefined } as any];
  }) };
}
/** Which sentence, or which quotation, shows why these posts were found by their words? None if only the title does. */
async function reasons(q: string, rows: any[], typing = false) {
  const all: { post: number; s?: number; text: string; cites?: number | string }[] = rows.flatMap((r) => [...heard(r.body, r).map((u, i) => ({ post: r.id, s: i + 1, text: u.text })), ...((JSON.parse(r.body) as Body).cites ?? []).map((c) => ({ post: r.id, text: c.quote, cites: c.to }))]).filter((x) => x.text), out = new Map<number, (typeof all)[number] & { all: boolean }>(); if (!all.length) return out;
  const some = level(q).replace(/(^|\s)-("[^"]*"|\S+)/g, " "), any = (dict: string) => sql`regexp_replace(plainto_tsquery(${dict}::regconfig, ${spread(some)})::text, '<->|<\\d+>|&', '|', 'g')::tsquery`, last = typing ? unfinished(q) : null;
  for (const r of await sql`select i, v @@ ${query(q, typing)} whole, ts_rank(v, o) r from (select i, to_tsvector('english', t) || to_tsvector('simple', t) v from unnest(${all.map((x) => spread(x.text))}::text[]) with ordinality u(t, i)) x, (select ${any("english")} || ${any("simple")}${last ? sql` || ${starts(last.word)}` : sql``} o) y where v @@ o order by 2 desc, 3 desc, 1`) { const x = all[Number(r.i) - 1]!; if (!out.has(x.post)) out.set(x.post, { ...x, all: r.whole }); }
  return out;
}

const like = (x: string) => x.replace(/[\\%_]/g, "\\$&");
/** Names and keys that start this way. One shows only if something it signed gets through the view, or anybody could put words in front of every reader by signing with them. */
export async function people(q: string, view: View): Promise<{ username?: string; pen?: string; key?: string; posts: number }[]> {
  const x = squash(level(q)).replace(/^@/, ""); if (x.length < 2 || x.length > 60 || !(await named())) return []; const start = `${like(x.toLowerCase())}%`;
  const count = async (rows: any[], of: (r: any) => unknown) => { const m = new Map<unknown, number>(); for (const r of rows) if (passes(r, view)) m.set(of(r), (m.get(of(r)) ?? 0) + 1); return m; };
  const keys = await sql`select distinct on (c.name) c.name, c.key, exists (select 1 from curators a where a.key=c.key) judge from usernames u join usernames c on c.key=u.key and c.current and c.name is not null where u.name is not null and (u.fold=${fold(x)} or lower(u.name) like ${start}) order by c.name limit 5`;
  const bare = /^[A-Za-z0-9_-]{8,43}$/.test(x) ? await sql`select key from keys where starts_with(key, ${x}) and posts > 0 limit 3` : [], who = [...new Set([...keys, ...bare].map((k) => k.key as string))];
  const signed = who.length ? await count(await sql`select p.key ${flags(view)} from posts p where p.key = any(${who}) and p.state='public' order by p.id desc limit 2000`, (r) => r.key) : new Map();
  const pens = await count(await sql`select n.name ${flags(view)} from names n join posts p on p.id=n.id and p.state='public' where lower(n.name) like ${start} order by p.id desc limit 500`, (r) => r.name);
  return [...keys.filter((k) => k.judge || signed.has(k.key)).map((k) => ({ username: k.name as string, key: k.key as string, posts: signed.get(k.key) ?? 0 })), ...bare.filter((k) => signed.has(k.key) && !keys.some((y) => y.key === k.key)).map((k) => ({ key: k.key as string, posts: signed.get(k.key)! })), ...[...pens].slice(0, 5).map(([pen, posts]) => ({ pen: pen as string, posts }))];
}
/** Books people have cited, by title or author. The same rule: somebody this view lets through has to have cited it. */
export async function books(q: string, view: View): Promise<{ to: string; title: string; author?: string; year?: number; cited_by: number }[]> {
  const bare = (x: any) => sql`regexp_replace(normalize(${x}, NFD), '[\\u0300-\\u036f]', '', 'g')`;
  const rows = await sql`select w.id wid, w.title, w.author, w.year, p.id ${flags(view)} from works w join edges e on split_part(e.work, ':', 2)=w.id and e.kind='cite' join posts p on p.id=e.src and p.state='public' where to_tsvector('simple', ${bare(sql`w.title || ' ' || coalesce(w.author, '')`)}) @@ websearch_to_tsquery('simple', ${asked(q)}) order by p.id desc limit 1000`;
  const m = new Map<string, { row: any; by: Set<number> }>(); for (const r of rows) if (passes(r, view)) (m.get(r.wid) ?? m.set(r.wid, { row: r, by: new Set() }).get(r.wid)!).by.add(r.id);
  return [...m.values()].sort((a, b) => b.by.size - a.by.size).slice(0, 5).map(({ row: r, by }) => ({ to: `w:${r.wid}`, title: r.title, author: r.author ?? undefined, year: r.year ?? undefined, cited_by: by.size }));
}
