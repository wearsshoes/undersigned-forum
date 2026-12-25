// Which posts search engines are asked to list. The forum doesn't judge posts, so this goes by the adjudicators: one of them has to let a post through, and a few days have to pass first.
// It only decides what search engines are told. Every post stays readable, linked and in the downloads.
import { partName, partOf, type Rule } from "@forum/core";
import { flags, type View } from "./adjudicate";
import { sql } from "./config";
/** Time for adjudicators to deal with spam before a search engine sees it. A ban takes minutes here and can take months to reach a search engine. */
export const WAIT_DAYS = 3;
/** The adjudicators who have rules. One without any hasn't judged anything yet, so they don't count. */
const views = async () => (await sql`select key, name, preset from adjudicators order by name`).map((a): View => ({ name: a.name, key: a.key, labels: [], rules: ((a.preset ?? []) as Rule[]).filter((r) => r.rule !== "pin") })).filter((v) => v.rules.length);
/** Who lets post p through, as a list of names. A post still waiting to be compared isn't through. */
const passedBy = (vs: View[]) => vs.map((v) => sql`(select case when ${v.rules.reduce((acc: any, _, i) => sql`${acc} and ${sql(`f${i}`)} = 'ok'`, sql`true`)} then ${v.name}::text end from (select 1 ${flags(v)}) x)`).reduce((acc: any, x) => sql`${acc}, ${x}`, sql`null::text`);
export interface Listed { id: number; since: Date; by: string[] }
/** Posts search engines may list, newest first, since when, and who let them through. */
export async function listed(where: any = sql`true`, limit = 20_000) {
  const vs = await views(); if (!vs.length) return []; // "offset 0" keeps Postgres from working out the same thing twice
  return (await sql`select * from (select p.id, p.t + ${`${WAIT_DAYS} days`}::interval as since, array_remove(array[${passedBy(vs)}], null) as by from posts p where p.state='public' and p.t <= now() - ${`${WAIT_DAYS} days`}::interval and ${where} order by p.id desc offset 0) q where cardinality(by) > 0 limit ${limit}`) as unknown as Listed[];
}
export const mayList = async (id: number) => (await listed(sql`p.id=${id}`, 1)).length > 0;
/** A username's page is listed once something it signed is, so nobody gets into a search engine by taking a name. */
export const mayListKey = async (key: string) => (await listed(sql`p.key=${key}`, 1)).length > 0;

/** Leave out what its author has replaced. Of several versions, the newest among these stands for them all. */
export async function newest(ids: number[]): Promise<number[]> {
  if (!ids.length) return []; const old = new Set((await sql`with recursive v(id) as (select replaces from posts where id = any(${ids}) and replaces is not null union select p.replaces from v join posts p on p.id=v.id where p.replaces is not null) select id from v`).map((r) => r.id as number)); return ids.filter((x) => !old.has(x));
}
/** How many such posts have to cite a book, or a chapter, before its page is for search engines too. A page with one post on it is what they call thin. */
export const WORK_POSTS = 3;
/** A chapter and everything it's in: 3.26 is in 3. */
export const within = (part: string) => part.split(".").map((_, i, a) => a.slice(0, i + 1).join("."));
/** The books and chapters with enough of these posts, and since when. */
export async function listedWorks(posts: Listed[]): Promise<{ id: string; part?: string; since: Date }[]> {
  const when = new Map(posts.map((p) => [p.id, p.since])), at = new Map<string, Set<number>>(), ids = await newest([...when.keys()]); if (!ids.length) return [];
  for (const e of await sql`select src, work from edges where src = any(${ids}) and kind='cite' and work is not null`) { const [, id, label] = (e.work as string).split(":"); for (const k of [id!, ...(label ? within(partOf(label)).filter((x) => partName(x)).map((x) => `${id}/${x}`) : [])]) (at.get(k) ?? at.set(k, new Set()).get(k)!).add(e.src); }
  return [...at].filter(([, s]) => s.size >= WORK_POSTS).map(([k, s]) => { const [id, part] = k.split("/"), since = [...s].map((x) => when.get(x)!).sort((a, b) => +new Date(b) - +new Date(a))[0]!; return { id: id!, part, since }; });
}
