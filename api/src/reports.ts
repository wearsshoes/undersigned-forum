// Reports about posts, for whoever runs the forum. Private: they never go in the log, the downloads or the counts, and only the operator's key opens them.
import { cfg, sql, type Tx } from "./config";
import * as puzzle from "./puzzle";
import { REPORTS } from "./schema";
/** What a report can be about. The first four are what the rules say gets removed. */
export const KINDS = ["law", "risk", "private", "image", "removal", "other"] as const; export type Kind = (typeof KINDS)[number];
export const KEEP_DAYS = 90, FULL = 1000, TO = "reports@undersigned.forum";
/** The daily job makes new tables. Somebody who needs this one can't wait a day for it. */
let made = false; const ready = async () => { if (made) return; if (!(await sql`select to_regclass('public.reports') t`)[0]!.t) await sql.unsafe(REPORTS).simple(); made = true; };
/** Not opened yet, or opened more than a day ago and still not dealt with. It's a count and nothing else, because anyone can read it, and an alarm does. */
export async function waiting(): Promise<number> { await ready(); return (await sql`select count(*)::int n from reports where closed is null and (seen is null or seen < now() - interval '1 day')`)[0]!.n; }
const FIELDS = ["id", "kind", "post", "text", "contact", "name", "good_faith"], line = (v: unknown, max: number) => v === undefined || (typeof v === "string" && v.length <= max && !/[\u0000-\u001f\u007f-\u009f]/.test(v));
/** Everything that can be wrong with it, or null. */
async function fault(r: any): Promise<string | null> {
  if (!r || typeof r !== "object" || Array.isArray(r)) return "send {report: {id, kind, post, text}, work}"; for (const k of Object.keys(r)) if (!FIELDS.includes(k)) return `unknown field report.${k}`;
  if (typeof r.id !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(r.id)) return "report.id is 16 to 64 random letters and digits that you make up";
  if (!KINDS.includes(r.kind)) return `report.kind is one of: ${KINDS.join(", ")}`;
  if (r.post === undefined ? r.kind !== "other" : !Number.isSafeInteger(r.post) || r.post < 0) return "which post? Give its number as report.post";
  if (r.post !== undefined && !(await sql`select 1 from posts where id=${r.post}`).length) return `there's no post ${r.post}`;
  if (r.text !== undefined && (typeof r.text !== "string" || r.text.length > 5000)) return "report.text can have up to 5,000 characters";
  if (r.kind !== "image" && !(r.text ?? "").trim()) return "say what's wrong, in report.text"; // for an intimate image, which post it is says enough
  if (!line(r.contact, 200) || !line(r.name, 200)) return "report.contact and report.name are one line each, up to 200 characters"; return r.good_faith === undefined || typeof r.good_faith === "boolean" ? null : "report.good_faith is true or false";
}
/** Take a report. It costs a little work, more when many come at once, so that a flood slows reporting down and doesn't stop it. */
export async function submit(q: any): Promise<{ ok: true; id: string } | { why: string; work?: unknown }> {
  const r = q?.report, bad = await fault(r); if (bad) return { why: bad }; await ready();
  if ((await sql`select 1 from reports where id=${r.id}`).length) return { ok: true, id: r.id }; // sent twice
  const [n] = await sql`select (select count(*)::int from reports where closed is null) open, (select count(*)::int from reports where t > now() - interval '1 hour') busy`; if (n!.open >= FULL) return { why: `too many reports are waiting. Write to ${TO} instead` };
  const text = `${r.id}\n${r.text ?? ""}`, paid = await puzzle.pay(q.work, "report", text, 1, "report", Math.min(cfg.work.maxParts, 3 * Math.max(1, Math.ceil(n!.busy / 20)))); if ("why" in paid) return paid;
  const { id, kind, post, ...body } = r; await sql`insert into reports (id, kind, post, body) values (${id}, ${kind}, ${post ?? null}, ${JSON.stringify(body)}) on conflict do nothing`; return { ok: true, id };
}
/** For the operator: what's open. Opening them turns the alarm off, for a day. */
export async function read(tx: Tx) { await ready(); const rows = await tx`select id, t, kind, post, body, seen from reports where closed is null order by t limit 200`; await tx`update reports set seen=now() where closed is null and id = any(${rows.map((r) => r.id)})`; return rows.map(({ body, ...r }) => ({ ...r, ...JSON.parse(body) })); }
/** For the operator: dealt with. `id` can be just the start of it, if that's enough to tell. */
export async function close(tx: Tx, id: unknown, note: unknown): Promise<string | null> {
  await ready(); if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,64}$/.test(id)) return "which report? Give at least the first 4 characters"; const rows = await tx`select id from reports where closed is null and starts_with(id, ${id}) limit 2`;
  if (rows.length !== 1) return rows.length ? "more than one open report starts that way" : "no open report starts that way"; await tx`update reports set closed=now(), note=${typeof note === "string" ? note.slice(0, 1000) : null} where id=${rows[0]!.id}`; return null;
}
export const forget = async () => { await ready(); await sql`delete from reports where closed < now() - ${`${KEEP_DAYS} days`}::interval`; };
