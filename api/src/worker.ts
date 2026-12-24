// Runs beside the embedding server: embeds posts, compares them, tags concepts, signs checkpoints.
import { split, squash, type Body } from "@forum/core";
import { cfg, sql } from "./config";
import { cut } from "./app";
import { distance, embed } from "./embed";
import { append, checkpoint } from "./log";

/** Sentences the author pointed at by number, as a reply or a citation. No guessing needed: [0, sentence, 0]. */
const declared = async (src: number, dst: number) => (await sql`select s from edges where src=${src} and dst=${dst} and s is not null union select ps from posts where id=${src} and parent=${dst} and ps is not null order by 1`).map((r) => [0, r.s, 0]);
/** Which sentences of a take up which sentences of b? Nearest match first, under the cutoff. */
export function compare(a: { n: number; bits: string }[], b: { n: number; bits: string }[]) {
  const out: number[][] = [];
  for (const x of a) for (const y of b) { const d = distance(x.bits, y.bits); if (d < cfg.cutoff) out.push([x.n, y.n, d]); }
  return out.sort((p, q) => p[0]! - q[0]! || p[2]! - q[2]!);
}
const bitsOf = async (id: number) => (await sql`select n, bits::text from sents where post=${id} order by n`) as unknown as { n: number; bits: string }[];

/** Naming a sentence isn't matching it: `matched` is only about what the text says. */
const relate = async (src: number, dst: number, found: number[][]) => sql`update edges set hits=${sql.json([...(await declared(src, dst)), ...found])}, matched=${found.length > 0} where src=${src} and dst=${dst}`;

export async function embedPost(id: number) {
  const [p] = await sql`select p.*, b.body from posts p join bodies b on b.id=p.id and b.state='public' where p.id=${id}`;
  if (!p) return;
  const text = (JSON.parse(p.body) as Body).text, ss = cut(text, p.ends).map(squash), e = await embed(ss, squash(text));
  await sql.begin(async (tx) => {
    if (!(await tx`select 1 from posts where id=${id} and state <> 'redacted' for update`).length) return; // redacted while we were working
    await tx`delete from sents where post=${id}`; await tx`delete from tags where post=${id}`;
    await tx`insert into sents ${(tx as any)(e.sents.map((bits, i) => ({ post: id, n: i + 1, bits })))}`;
    await tx`update posts set bits=${e.post}::bit(768), embedded=true where id=${id}`;
    await tx`insert into tags (concept, post, n, d) select c.id, ${id}, 0, bit_count(c.bits # ${e.post}::bit(768)) from concepts c where bit_count(c.bits # ${e.post}::bit(768)) <= c.cut_p`;
    await tx`insert into tags (concept, post, n, d) select c.id, s.post, s.n, bit_count(c.bits # s.bits) from concepts c, sents s where s.post=${id} and bit_count(c.bits # s.bits) <= c.cut_s`;
  });
  // compare with everything it points at, and anything already embedded that points at it
  const mine = await bitsOf(id);
  for (const x of await sql`select distinct dst from edges where src=${id} and dst is not null`) { const d = await bitsOf(x.dst); if (d.length) await relate(id, x.dst, compare(mine, d)); }
  for (const x of await sql`select distinct src from edges where dst=${id} and hits is null`) { const s = await bitsOf(x.src); if (s.length) await relate(x.src, id, compare(s, mine)); }
}
/** Add a concept: old sentences never change, they only gain tags, marked late. */
export async function addConcept(entry: number) {
  const op = JSON.parse((await sql`select entry from log where id=${entry}`)[0]!.entry).op;
  const r = await fetch(cfg.embed + "/concept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: op.name, def: op.def, examples: op.examples_text ?? [] }) });
  if (!r.ok) throw new Error("embedding server " + r.status);
  const k = (await r.json()) as { bits: string; cut_s: number; cut_p: number };
  await sql.begin(async (tx) => {
    await tx`insert into concepts (id, name, def, bits, cut_s, cut_p, link) values (${entry}, ${op.name}, ${op.def}, ${k.bits}::bit(768), ${k.cut_s}, ${k.cut_p}, ${op.link ? sql.json(op.link) : null}) on conflict (id) do nothing`;
    await tx`insert into tags (concept, post, n, d, late) select ${entry}, post, n, bit_count(bits # ${k.bits}::bit(768)), true from sents where bit_count(bits # ${k.bits}::bit(768)) <= ${k.cut_s} on conflict do nothing`;
    await tx`insert into tags (concept, post, n, d, late) select ${entry}, id, 0, bit_count(bits # ${k.bits}::bit(768)), true from posts where bits is not null and bit_count(bits # ${k.bits}::bit(768)) <= ${k.cut_p} on conflict do nothing`;
  });
}
/** Publish how many posts the filter refused on each finished day, so a sudden jump shows. */
export async function logRefusals() {
  for (const r of await sql`select day::text, by, n from refusals where log is null and day < (now() at time zone 'utc')::date order by day`)
    await sql.begin(async (tx) => { const e = await append(tx, "refusals", { day: r.day, by: r.by, n: r.n }); await tx`update refusals set log=${e.id} where day=${r.day} and by=${r.by}`; });
}
export async function step(): Promise<boolean> {
  // Lease a job for five minutes, so a crash just means it runs again.
  const [j] = await sql`update jobs set tries=tries+1, run_after=now() + interval '5 minutes' where id=(select id from jobs where run_after <= now() and tries < 8 order by id for update skip locked limit 1) returning *`;
  if (!j) return false;
  try {
    await ({ embed: embedPost, concept: addConcept } as Record<string, (n: number) => Promise<void>>)[j.kind]!(j.post);
    await sql`delete from jobs where id=${j.id}`;
  } catch (e) { console.error(j.kind, j.post, String(e)); await sql`update jobs set err=${String(e).slice(0, 300)}, run_after=now() + ${`${2 ** j.tries} seconds`}::interval where id=${j.id}`; }
  return true;
}
async function sweep() { // things with an end date
  await sql`delete from bodies where destroy_after < now()`; await sql`delete from spent where expires < now()`; await sql`delete from tickets where expires < now()`;
  await sql`delete from reacts where log is null and t < now() - interval '1 day'`; // unsigned reacts only open a door
}
if (import.meta.main) {
  console.log("worker running"); let last = 0, swept = 0;
  for (;;) {
    const busy = await step().catch((e) => (console.error(e), false));
    if (Date.now() - last > cfg.checkpointMs) { last = Date.now(); await checkpoint().catch(console.error); }
    if (Date.now() - swept > 60_000) { swept = Date.now(); await sweep().catch(console.error); await logRefusals().catch(console.error); }
    if (!busy) await new Promise((r) => setTimeout(r, 250));
  }
}
