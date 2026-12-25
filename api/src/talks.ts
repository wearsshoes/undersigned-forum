// Conversations: a post with the replies under it, and theirs. Built from `places`, a bounded walk per conversation, however many replies there are or how deep they go.
import { sql } from "./config";
import { flags, type View } from "./curate";

/** Is every post placed? Not between a deploy and the setup that follows it. Setup goes oldest first in one go, so the first post answers for all. */
let on = false;
export const ready = async () => on ||= (await sql`select (select min(id) from posts) is null or exists (select 1 from places where post=(select min(id) from posts)) ok`.catch(() => []))[0]?.ok ?? false;
export const unready = () => { on = false; };

const WIDE = 50, LOOK = 150; // the newest replies to any one post, and posts in all, looked at per conversation
interface Node { id: number; up: number | null; live: boolean; kids: number; cited: number; face?: number; newest?: number; why?: string; keep: boolean }
export interface Branch { head: Node; nodes: Node[]; more: Map<number, number>; next: Map<number, number | true>; looked: number; out: Record<string, number> }

/**
 * For each node, what's under it: replies newest first, level by level, up to LOOK. Keeps `each`, and always everything above a post it keeps.
 * A post the view leaves out, or one that was removed, stays only if something under it is kept.
 */
export async function grow(ids: number[], view: View, each: number, before?: number): Promise<Branch[]> {
  if (!ids.length) return [];
  const rows = await sql`select w.*, h.live, h.kids, h.cited, p.id as face ${flags(view)} from unnest(${ids}::bigint[]) s(top) cross join lateral (
      with recursive walk(id, up, d) as (select s.top, null::bigint, 0 union all
        select k.post, w.id, w.d + 1 from walk w cross join lateral (select post from places where up=w.id ${before ? sql`and (w.d > 0 or post < ${before})` : sql``} order by post desc limit ${WIDE}) k)
      select s.top, id, up from walk limit ${LOOK}) w join places h on h.post=w.id
    left join lateral (select q.* from places a join posts q on q.id=a.post and q.state='public' where a.node=w.id and a.face order by a.post desc limit 5) p on true order by w.id desc, p.id desc`; // a revision nobody has judged yet falls back to the version before it
  const older = before ? (await sql`select count(*)::int n from places where up=${ids[0]!} and live and post < ${before}`)[0]!.n as number : 0;
  return ids.map((top) => {
    const by = new Map<number, Node>(), kids = new Map<number, Node[]>(), out: Record<string, number> = {};
    for (const r of rows) if (r.top === top) {
      let x = by.get(r.id); if (!x) { by.set(r.id, x = { id: r.id, up: r.up, live: r.live, kids: r.kids, cited: r.cited, keep: false }); if (r.up !== null) kids.set(r.up, [...(kids.get(r.up) ?? []), x]); }
      if (!r.face || x.face) continue; x.newest ??= r.face; const bad = view.rules.findIndex((_, i) => r[`f${i}`] !== "ok");
      if (bad < 0) x.face = r.face; else x.why ??= r[`f${bad}`] === "wait" ? "not compared yet" : view.labels[bad]!;
    }
    const nodes = [...by.values()], head = by.get(top)!; // newest first, so replies come before what they answer
    for (const x of nodes) { x.keep ||= !!x.face || (x.live && !x.newest); if (!x.face && x.why) out[x.why] = (out[x.why] ?? 0) + 1; if (x.keep && x.up !== null) by.get(x.up)!.keep = true; }
    const got = new Set([top]), direct = kids.get(top) ?? [], tops = direct.filter((x) => x.keep), under = new Map<number, Node[]>(), first = Math.ceil(each / 3); let n = 0;
    for (const x of nodes) if (x.keep && x.id !== top && x.up !== top) { let t = x; while (t.up !== top) t = by.get(t.up!)!; under.set(t.id, [...(under.get(t.id) ?? []), x]); }
    const fill = (xs: Node[]) => { for (const x of xs) { const path: number[] = []; for (let y: Node | undefined = x; y && !got.has(y.id); y = by.get(y.up!)) path.push(y.id); if (got.size + path.length <= each) path.forEach((i) => got.add(i)); } };
    // A third of the room goes to direct replies, then to what's under those, then to further ones while there's room.
    for (const t of tops.slice(0, first)) if (got.size < each) { got.add(t.id); n++; }
    fill(tops.slice(0, n).flatMap((t) => under.get(t.id) ?? []).sort((a, b) => b.id - a.id));
    for (const t of tops.slice(n)) { if (got.size >= each) break; got.add(t.id); n++; fill(under.get(t.id) ?? []); }
    const more = new Map<number, number>(), next = new Map<number, number | true>();
    for (const id of got) {
      const x = by.get(id)!, seen = kids.get(id) ?? [], left = (id === top && before ? older : x.kids) - seen.filter((k) => k.live).length + seen.filter((k) => k.keep && !got.has(k.id)).length; if (left <= 0) continue;
      more.set(id, left); next.set(id, id !== top || !direct.length ? true : n >= tops.length ? direct.at(-1)!.id : n ? tops[n - 1]!.id : before ?? true); // with no room for a single reply, go on from where this began
    }
    return { head, nodes: nodes.filter((x) => got.has(x.id)), more, next, looked: nodes.length, out };
  });
}
/**
 * Random order: every row has a place on the 0..1 line. Start somewhere on it, go to the end, and carry on from the beginning, so each row comes up once wherever the start is.
 * Two reads and not one sort, because an index can serve each half. `count` is only asked once a reader has paged past the end of the line.
 */
export async function around(half: (which: any, limit: number, off: number) => Promise<any>, count: (which: any) => Promise<number>, r: any, from: number, limit: number, off: number): Promise<any[]> {
  const on = sql`${r} >= ${from}`, a = await half(on, limit, off); if (a.length >= limit) return a;
  return [...a, ...await half(sql`${r} < ${from}`, limit - a.length, a.length || !off ? 0 : Math.max(0, off - await count(on)))];
}
/** Conversations in order: their first posts, by node. */
export const roots = (sort: string, from: number, limit: number, off: number): PromiseLike<any[]> => sort === "random"
  ? around((which, n, skip) => sql`select post from places where last is not null and ${which} order by r, post limit ${n} offset ${skip}`, async (which) => (await sql`select count(*)::int n from places where last is not null and ${which}`)[0]!.n, sql`r`, from, limit, off)
  : sql`select post from places where last is not null order by ${sort === "active" ? sql`last desc` : sort === "cited" ? sql`cited desc, r, post` : sql`post desc`} limit ${limit} offset ${off}`;
/** What a list may say about each post: opening words, counts, and what it answers. */
export const details = (bs: Branch[], more = false) => { const xs = bs.flatMap((b) => b.nodes); return sql`select x.node, h.parent, h.ps, z.root, z.n, z.last, p.id, p.key, p.parent as said, p.ps as said_s, p.ends, p.splitter, b.body,
    (select count(*)::int from places a where a.node=x.node and not a.face) parts, (select array_agg(post order by post) from (select post from places a where a.node=x.node and a.face order by post desc limit 20) v) versions,
    case when h.id = z.root then (select json_agg(c.name order by t.d) from tags t join concepts c on c.id=t.concept where t.post=p.id and t.n=0) end about
    ${more ? sql`, p.t, u.ends as up_ends, u.splitter as up_splitter, ub.body as up_body, (select json_agg(json_build_array(e.dst, e.s) order by e.dst, e.s) from edges e where e.src=p.id and e.kind='concedes') concedes` : sql``}
  from unnest(${xs.map((x) => x.id)}::bigint[], ${xs.map((x) => x.face ?? null) as any}::bigint[]) x(node, face) join posts h on h.id=x.node join places z on z.post=x.node left join posts p on p.id=x.face left join bodies b on b.id=p.id and b.state='public'
    ${more ? sql`left join posts u on u.id=h.parent and u.state='public' left join bodies ub on ub.id=u.id and ub.state='public'` : sql``}`; };
