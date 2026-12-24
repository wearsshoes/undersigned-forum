// Outside works, cited by an ID somebody else keeps: a Wikidata item (w:Q1259616) or, failing that, an Open Library work (w:OL45804W).
// Anything there can be cited. The log holds only the ID, so nobody can write words into it. Titles are looked up once and kept for display.
import { cfg, sql } from "./config";

export interface Work { id: string; title: string; author: string | null; year: number | null }
export const WORK_ID = /^(Q[1-9]\d{0,11}|OL[1-9]\d{0,11}W)$/;
export class Unreachable extends Error { constructor() { super("the lookup service isn't answering, so that work can't be checked. Try again shortly"); } }

const get = async (url: string): Promise<any> => {
  let r: Response; try { r = await fetch(url, { headers: { "user-agent": `Undersigned/1.0 (${cfg.site})`, accept: "application/json" }, signal: AbortSignal.timeout(6000) }); } catch { throw new Unreachable(); }
  if (r.status === 404) return null; if (!r.ok) throw new Unreachable(); return r.json().catch(() => { throw new Unreachable(); });
};
const wd = (q: Record<string, string>) => get(`${cfg.wikidata}/w/api.php?${new URLSearchParams({ format: "json", ...q })}`);
const entities = async (ids: string[], props: string) => (await wd({ action: "wbgetentities", ids: ids.join("|"), props, languages: "en|mul", languagefallback: "1", redirects: "yes" }))?.entities ?? {};
const label = (e: any): string | null => e?.labels?.en?.value ?? e?.labels?.mul?.value ?? null;
const ids = (e: any, p: string): string[] => (e?.claims?.[p] ?? []).map((c: any) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
const strings = (e: any, p: string): string[] => (e?.claims?.[p] ?? []).map((c: any) => { const v = c.mainsnak?.datavalue?.value; return typeof v === "string" ? v : v?.text; }).filter(Boolean);
const yearOf = (e: any) => { for (const p of ["P577", "P571"]) { const t = e?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value?.time, m = /^([+-]\d+)-/.exec(t ?? ""); if (m) return Number(m[1]); } return null; };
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
export async function find(q: { q?: string; isbn?: string; doi?: string }): Promise<{ to: string; title: string; about?: string }[]> {
  const one = async (id: string | null, depth = 0): Promise<{ to: string; title: string; about?: string }[]> => {
    if (!id || depth > 2) return []; const w = await work(id);
    if (typeof w === "string") { const other = /\bw:(Q\d+)/.exec(w)?.[1]; return other ? one(other, depth + 1) : []; }
    return [{ to: `w:${w.id}`, title: w.title, about: [w.author, w.year].filter((x) => x !== null).join(", ") || undefined }];
  };
  if (q.doi) return one(await byStatement("P356", q.doi.replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, "").toUpperCase()));
  if (q.isbn) {
    const n = q.isbn.replace(/[\s-]/g, "").toUpperCase(); if (!/^(\d{13}|\d{9}[\dX])$/.test(n)) return [];
    const b = await get(`${cfg.openlibrary}/isbn/${n}.json`), key = /OL\d+W/.exec(b?.works?.[0]?.key ?? "")?.[0]; return one(key ?? null);
  }
  const r = await wd({ action: "wbsearchentities", search: q.q!, language: "en", uselang: "en", type: "item", limit: "10" });
  return (r?.search ?? []).map((x: any) => ({ to: `w:${x.id}`, title: x.label ?? x.id, about: x.description }));
}
