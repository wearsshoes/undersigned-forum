// Outside works, cited by an ID somebody else keeps: a Wikidata item (w:Q1259616) or, failing that, an Open Library work (w:OL45804W).
// Anything there can be cited. The log holds only the ID, so nobody can write words into it. Titles are looked up once and kept for display.
import { cfg, sql } from "./config";

export interface Work { id: string; title: string; author: string | null; year: number | null }
export const WORK_ID = /^(Q[1-9]\d{0,11}|OL[1-9]\d{0,11}W)$/;
export interface Found { to: string; title: string; about?: string }
export class Unreachable extends Error { constructor() { super("the lookup service isn't answering, so that work can't be checked. Try again shortly"); } }

const get = async (url: string): Promise<any> => {
  const ask = () => fetch(url, { headers: { "user-agent": `Undersigned/1.0 (${cfg.site})`, accept: "application/json" }, signal: AbortSignal.timeout(6000) });
  let r: Response; try { r = await ask(); if (r.status === 429) { const s = Number(r.headers.get("retry-after") ?? 1); if (s <= 3) { await new Promise((f) => setTimeout(f, s * 1000 + 200)); r = await ask(); } } } catch { throw new Unreachable(); } // our host shares its address with others, so we can be told to wait for something they did
  if (r.status === 404) return null; if (!r.ok) throw new Unreachable(); return r.json().catch(() => { throw new Unreachable(); });
};
const wd = (q: Record<string, string>) => get(`${cfg.wikidata}/w/api.php?${new URLSearchParams({ format: "json", ...q })}`);
const entities = async (ids: string[], props: string) => (await wd({ action: "wbgetentities", ids: ids.join("|"), props, languages: "en|mul", languagefallback: "1", redirects: "yes" }))?.entities ?? {};
const label = (e: any): string | null => e?.labels?.en?.value ?? e?.labels?.mul?.value ?? null;
const ids = (e: any, p: string): string[] => (e?.claims?.[p] ?? []).map((c: any) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
const strings = (e: any, p: string): string[] => (e?.claims?.[p] ?? []).map((c: any) => { const v = c.mainsnak?.datavalue?.value; return typeof v === "string" ? v : v?.text; }).filter(Boolean);
const yearOf = (e: any) => { for (const p of ["P577", "P571"]) { const t = e?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value?.time, m = /^([+-]\d+)-/.exec(t ?? ""); if (m) return Number(m[1]); } return null; };
const era = (y: number | null) => (y !== null && y < 0 ? `${-y} BC` : y);
const byStatement = async (p: string, v: string): Promise<string | null> => (await wd({ action: "query", list: "search", srlimit: "1", srsearch: `haswbstatement:${p}=${v}` }))?.query?.search?.[0]?.title ?? null;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The work with this ID, or why it can't be cited. */
export async function work(id: string): Promise<Work | string> {
  if (!WORK_ID.test(id)) return `can't read the work "${id.slice(0, 40)}". Find its ID with GET /w/find?q=TITLE, ?isbn= or ?doi=`;
  const [k] = await sql`select id, title, author, year from works where id=${id}`; if (k) return k as unknown as Work;
  let w: Work;
  if (id[0] === "Q") {
    const e = (await entities([id], "labels|claims"))[id];
    if (!e || e.missing !== undefined) { return `Wikidata has no ${id}, or has merged it into another. GET /w/find?q=TITLE`; }
    if (ids(e, "P31").includes("Q5")) return `${id} is a person. Cite something they wrote`;
    const whole = ids(e, "P629")[0]; if (whole) return `${id} is one edition. Cite the work itself, w:${whole}, so that every edition's citations count together`;
    const by = ids(e, "P50").slice(0, 3), names = by.length ? Object.values(await entities(by, "labels")).map(label).filter(Boolean) as string[] : strings(e, "P2093").slice(0, 3);
    w = { id, title: clip(label(e) ?? strings(e, "P1476")[0] ?? id, 200), author: names.length ? clip(names.join(", "), 200) : null, year: yearOf(e) };
  } else {
    const o = await get(`${cfg.openlibrary}/works/${id}.json`); if (!o?.title) return `Open Library has no work ${id}`;
    const q = await byStatement("P648", id); if (q) return `cite this as w:${q}. That's the same work on Wikidata, which we prefer so that its citations count together`;
    const a = o.authors?.[0]?.author?.key, name = a ? (await get(`${cfg.openlibrary}${a}.json`))?.name : null, y = /\d{4}/.exec(o.first_publish_date ?? "")?.[0];
    w = { id, title: clip(o.title, 200), author: name ? clip(name, 200) : null, year: y ? Number(y) : null };
  }
  await sql`insert into works ${sql({ ...w })} on conflict do nothing`; return w;
}

/** From what people have to hand (a title, an ISBN, a DOI) to IDs that can be cited. */
export async function find(q: { q?: string; isbn?: string; doi?: string }): Promise<Found[]> {
  const one = async (id: string | null, depth = 0): Promise<Found[]> => {
    if (!id || depth > 2) return []; const w = await work(id);
    if (typeof w === "string") { const other = /\bw:(Q\d+)/.exec(w)?.[1]; return other ? one(other, depth + 1) : []; }
    return [{ to: `w:${w.id}`, title: w.title, about: [w.author, era(w.year)].filter((x) => x !== null).join(", ") || undefined }];
  };
  if (q.doi) return one(await byStatement("P356", q.doi.replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, "").toUpperCase()));
  if (q.isbn) {
    const n = q.isbn.replace(/[\s-]/g, "").toUpperCase(); if (!/^(\d{13}|\d{9}[\dX])$/.test(n)) return [];
    const b = await get(`${cfg.openlibrary}/isbn/${n}.json`), key = /OL\d+W/.exec(b?.works?.[0]?.key ?? "")?.[0]; return one(key ?? null);
  }
  return search(q.q!);
}

/** Never something to cite: people, and Wikipedia's own housekeeping (disambiguation pages, categories, templates, lists). */
const NEVER = new Set(["Q5", "Q4167410", "Q4167836", "Q11266439", "Q13406463", "Q17362920", "Q22808320"]);
/** Kinds of writing, for the works whose author nobody knows or nobody entered: the Bible, a constitution, a treaty. */
const WRITING = new Set(["Q47461344", "Q7725634", "Q571", "Q13442814", "Q191067", "Q35760", "Q1980247", "Q49848", "Q179461", "Q820655", "Q7755", "Q131569", "Q253623", "Q1266946", "Q187685", "Q5185279", "Q8261", "Q25379", "Q277759", "Q1667921", "Q193495", "Q133492", "Q861911", "Q10870555", "Q12308638", "Q17518461", "Q732577", "Q3331189", "Q1318295", "Q36279", "Q4184"]);
/** Entries that only written things have: a work's number at Open Library, Goodreads, LibraryThing or OCLC, an ISBN, a DOI. Films, games and albums are told by who made them. */
const SHELF = ["P648", "P8383", "P1085", "P5331", "P212", "P957", "P356"], SCREEN = ["P57", "P161", "P178", "P175"];
/** Small words that people leave out, add, or put between a title and its author. */
const SMALL = new Set(["the", "a", "an", "by", "of", "and", "le", "la", "les", "l", "el", "il", "der", "die", "das", "de", "du", "al"]);
const words = (s: string) => (s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []), big = (s: string) => { const w = words(s), b = w.filter((x) => !SMALL.has(x)); return b.length ? b : w; };
const names = (e: any): string[] => [...Object.values<any>(e?.labels ?? {}).map((x) => x.value), ...Object.values<any>(e?.aliases ?? {}).flat().map((x: any) => x.value), ...strings(e, "P1476")];

/**
 * A title, or a title and its author, in any language. This asks Wikidata's full search, which reads everything about an item, so it understands "Leviathan Hobbes". The search of names behind the box on its own site doesn't.
 * We ask twice, once for anything and once for what has an author, or a famous idea can crowd out the article that named it. It can't know we want something to read, so the order is ours: does it have all the words asked for, is it a written work, is that its whole title, and how many Wikipedias (and the like) have a page on it.
 */
async function search(q: string): Promise<Found[]> {
  const ws = words(q); if (!ws.length) return []; const plain = q.replace(/[^\p{L}\p{M}\p{N}'’\s]+/gu, " ").trim(); // the full search has a language of its own, in signs we don't want to speak by accident
  const full = (s: string, n: number) => wd({ action: "query", list: "search", srlimit: String(n), srprop: "", srsearch: s }).then((r) => (r?.query?.search ?? []).map((x: any) => x.title as string));
  const asked = await Promise.allSettled([full(plain, 15), full(`${big(plain).join(" ")} haswbstatement:P50|P2093`, 15)]), got = asked.flatMap((x) => (x.status === "fulfilled" ? x.value : [])); if (asked.every((x) => x.status === "rejected")) throw new Unreachable(); // either is enough
  if (!got.length) got.push(...((await wd({ action: "wbsearchentities", search: q, language: "en", uselang: "en", type: "item", limit: "10" }))?.search ?? []).map((x: any) => x.id)); // half a name, which only the search of names can finish
  const ids_ = [...new Set(got)].filter((x) => /^Q\d+$/.test(x)).slice(0, 40); if (!ids_.length) return [];
  const load = async (of: string[], props: string) => (of.length ? (await wd({ action: "wbgetentities", ids: of.slice(0, 50).join("|"), props, redirects: "yes" }))?.entities ?? {} : {}), ALL = "labels|aliases|descriptions|claims|sitelinks";
  const es: Record<string, any> = await load(ids_, ALL), whole = (id: string) => ids(es[id], "P629")[0] ?? id;
  Object.assign(es, await load([...new Set(ids_.map(whole))].filter((x) => !es[x]), ALL)); // an edition stands for the work it's an edition of
  const items = [...new Set(ids_.map(whole))].filter((id) => es[id]?.claims && !ids(es[id], "P31").some((k) => NEVER.has(k))), people = await load([...new Set(items.flatMap((id) => ids(es[id], "P50").slice(0, 3)))], "labels|aliases");
  const wanted = big(q), about = (e: any) => [ids(e, "P50").slice(0, 3).map((a) => label(people[a])).filter(Boolean).join(", ") || strings(e, "P2093").slice(0, 3).join(", "), era(yearOf(e))].filter((x) => x !== null && x !== "").join(", ");
  return items.map((id, n) => {
    const e = es[id], kinds = ids(e, "P31"), has = (ps: string[]) => ps.some((p) => e.claims[p]), written = !has(SCREEN) && (has(["P50", "P2093", ...SHELF]) || kinds.some((k) => WRITING.has(k)));
    const by = new Set(words([...ids(e, "P50").flatMap((a) => names(people[a])), ...strings(e, "P2093")].join(" "))), called = names(e).map(big), known = new Set([...called.flat(), ...by, ...words(e.descriptions?.en?.value ?? ""), String(yearOf(e))]);
    const missed = wanted.filter((w) => !known.has(w)).length, rest = wanted.filter((w) => !by.has(w)), exact = called.some((c) => [wanted, rest].some((w) => w.length && c.length === w.length && c.every((x, i) => x === w[i])));
    return { rank: [missed, written ? 0 : 1, exact ? 0 : 1, -Object.keys(e.sitelinks ?? {}).length, n], out: { to: `w:${id}`, title: clip(label(e) ?? strings(e, "P1476")[0] ?? names(e)[0] ?? id, 200), about: clip((written && about(e)) || e.descriptions?.en?.value || "", 200) || undefined } };
  }).sort((a, b) => { const i = a.rank.findIndex((x, i) => x !== b.rank[i]); return i < 0 ? 0 : a.rank[i]! - b.rank[i]!; }).slice(0, 10).map((x) => x.out);
}
