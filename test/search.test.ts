// Searching: by words, by meaning, in several languages, through a view, and never for something that's been removed.
import "./setup";
import { afterAll, expect, test } from "bun:test";
const { app } = await import("../api/src/app"), { append } = await import("../api/src/log"), { opKey, sql } = await import("../api/src/config"), { start } = await import("../tools/found"), { step } = await import("../api/src/worker"), { fill } = await import("../api/src/seek");
import { Forum, solve } from "@forum/core/client"; import { newKey, sign } from "@forum/core";
const local = ((u: string, i?: RequestInit) => app.request(u.replace("http://x", ""), i)) as unknown as typeof fetch, boss = await newKey();
const agent = async (key = undefined as any) => { const f = new Forum("http://x", key ?? (await newKey()), solve, local); f.view = "none"; return f; }, work = async () => { while (await step()); };
const op = async (o: any) => { const x = { ...o, at: new Date().toISOString() }; return (await local("http://x/op", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: x, sig: await sign(opKey, "op", x) }) })).json() as any; };
await start({ name: "Undersigned", founders: [{ name: "wearsshoes", key: boss.pub }] });
const a = await agent(), b = await agent(), judge = await agent(boss), one = async (f: Forum, d: any) => { const r = await f.post({ title: d.parent ? undefined : "Untitled", ...d }); if (!r.ok) throw new Error(r.why); return r.ids![0] as number; };
const find = async (q: string, more = "&view=none"): Promise<any> => (await local(`http://x/search?q=${encodeURIComponent(q)}${more}`)).json(), ids = async (q: string, more?: string) => (await find(q, more)).posts.map((p: any) => p.id);
const GAUGE = await one(a, { title: "Who sets the gauge", text: "Parliament fixed the distance between rails in 1846. **Whoever** is bound by a standard should have a vote on it.\n\n> The narrow gauge won because it was built first.\n\nThe third sentence concerns café owners." });
const KINGS = await one(b, { title: "On thrones", text: "Hereditary monarchy places infants upon thrones. Kings inherit power without inheriting wisdom.", pen: "Brutus" });
const HAN = await one(a, { title: "论权力", lang: "zh", text: "权力在于决定衡量什么。谁都可以数数。" }), THAI = await one(b, { title: "กฎหมาย", lang: "th", text: "กฎหมายผูกพันผู้ที่ยอมรับ" });
const BOOK = await one(b, { title: "Loyalty can’t be hired", text: "Pay is a symptom.", cites: [{ to: "w:Q1259616:3", quote: "a dynasty that pays its defenders forgets why it had any" }] }); await work();

test("one word is enough, however short, and any form of it will do", async () => {
  expect(await ids("gauge")).toEqual([GAUGE]); expect(await ids("KING")).toEqual([KINGS]); expect(await ids("cafe owner")).toEqual([GAUGE]); expect(await ids("cafés")).toEqual([GAUGE]);
  expect((await find("?!")).ok).toBe(false); expect((await find("gauge", "")).choices.length).toBe(2); // whose view is the reader's to say, here as in every list
});
test("the sentence that shows why is named by its number, quotations and all", async () => {
  expect((await find("rails 1846")).posts[0].match).toMatchObject({ s: 1, text: "Parliament fixed the distance between rails in 1846." }); expect((await find("narrow built")).posts[0].match.s).toBe(3);
  const q = (await find("dynasty defenders")).posts[0]; expect([q.id, q.match]).toEqual([BOOK, { text: "a dynasty that pays its defenders forgets why it had any", cites: "w:Q1259616:3", by: "words" }]); expect((await find("loyalty hired")).posts[0]).toMatchObject({ id: BOOK, title: "Loyalty can’t be hired" });
});
test("a claim is found when its words are different, and a post that has both comes once", async () => {
  const r = await find("Kings inherit power without inheriting wisdom, regrettably"); expect(r.posts.map((p: any) => p.id)).toEqual([KINGS]); expect(r.posts[0].match).toMatchObject({ s: 2, by: "meaning" }); expect((await find("Kings inherit power without inheriting wisdom")).posts.map((p: any) => [p.id, p.match.by])).toEqual([[KINGS, "both"]]);
});
test("while somebody types, the start of the last word is enough, and the quick way goes by words alone", async () => {
  const as = "&view=none&typing=1"; expect(await ids("monar", as + "&quick=1")).toEqual([KINGS]); expect(await ids("monar")).toEqual([]); expect((await find("infants upon thr", as + "&quick=1")).posts[0].match).toEqual({ s: 1, text: "Hereditary monarchy places infants upon thrones.", by: "words" });
  expect(await ids("upon the thr", as + "&quick=1")).toEqual([KINGS]); expect(await ids("Kings inherit power without inheriting wisdom, regrettably", as + "&quick=1")).toEqual([]); expect(await ids("Kings inherit power without inheriting wisdom, regrettably", as)).toEqual([KINGS]);
  expect(await ids('"inherit pow', as + "&quick=1")).toEqual([]); expect(await ids("kings -wis", as + "&quick=1")).toEqual([KINGS]); expect(await ids("衡量", as + "&quick=1")).toEqual([HAN]); for (const odd of ["a:*", "x & y", "!!", "a'b"]) expect((await find(odd, as)).why ?? "").not.toContain("broke");
});
test("it says so when there's nothing", async () => { const r = await find("Taxation of inheritance is unjust"); expect(r).toMatchObject({ posts: [] }); expect([r.people, r.works, r.next]).toEqual([undefined, undefined, undefined]); });
test("quotation marks mean in a row, a minus means without, and neither goes by meaning", async () => {
  expect(await ids('"inherit power"')).toEqual([KINGS]); expect(await ids("“inherit power”")).toEqual([KINGS]); expect(await ids('"power inherit"')).toEqual([]); expect(await ids("kings -wisdom")).toEqual([]); expect(await ids("kings -gauge")).toEqual([KINGS]); expect((await find('"')).ok).toBe(false); expect(await ids('"infants')).toEqual([KINGS]);
  for (const odd of ["a & b | !c", "';drop table words;--", "x:*", "<->", "((", "-"]) expect((await find(odd)).why ?? "").not.toContain("broke");
});
test("languages that don't put spaces between words", async () => { expect(await ids("衡量")).toEqual([HAN]); expect(await ids("量衡")).toEqual([]); expect(await ids("谁")).toEqual([HAN]); expect(await ids("ผูกพัน")).toEqual([THAI]); });
test("names, keys and books are found as well", async () => {
  expect((await find("brut")).people).toEqual([{ pen: "Brutus", posts: 1 }]); expect((await find(b.key!.pub.slice(0, 8))).people).toEqual([{ key: b.key!.pub, posts: 3 }]); expect((await find("@wearsshoes")).people).toEqual([{ username: "wearsshoes", key: boss.pub, posts: 0 }]);
  expect((await find("Ibn Khaldūn")).works).toEqual([{ to: "w:Q1259616", title: "Muqaddimah", author: "Ibn Khaldun", cited_by: 1 }]); expect((await find("%%%%a")).people).toBeUndefined();
});
test("a view hides from searches what it hides from lists, names and books too", async () => {
  await judge.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }] }); await judge.curate({ do: "list", list: "banned", add: [KINGS, BOOK] }); const v = "&view=wearsshoes";
  expect(await ids("kings", v)).toEqual([]); expect((await find("kings", v)).everything).toContain("view=none"); expect((await find("Brutus", v)).people).toBeUndefined(); expect((await find("Muqaddimah", v)).works).toBeUndefined(); expect(await ids("gauge", v)).toEqual([GAUGE]); expect(await ids("kings")).toEqual([KINGS]);
});
test("of an author's versions the newest shows, and an old one that alone matches says it's been replaced", async () => {
  const v = await one(a, { title: "Who sets the gauge", text: "Parliament fixed the gauge, and I was wrong about the rest.", replaces: GAUGE }); await work(); expect(await ids("parliament gauge")).toEqual([v]); expect((await find("café")).posts.map((p: any) => [p.id, p.replaced_by])).toEqual([[GAUGE, v]]);
});
test("more comes page by page, without repeats", async () => {
  const f = await agent(), made: number[] = []; for (let i = 0; i < 7; i++) made.push(await one(i % 2 ? f : a, { text: `Zeppelin number ${i} drifts.` })); await work(); const seen: number[] = []; for (let u: string | undefined = "/search?q=zeppelin&view=none&n=3"; u; ) { const r: any = await (await local(`http://x${u}`)).json(); seen.push(...r.posts.map((p: any) => p.id)); u = r.next; } expect(seen.sort((x, y) => x - y)).toEqual(made);
});
test("a removed post can't be found, and none of its words are kept", async () => {
  expect(await ids("infants")).toEqual([KINGS]); await op({ type: "redact", target: KINGS, action: "seal", grounds: "test", by: "test" }); expect(await ids("infants")).toEqual([]); expect((await find("Brutus")).people).toBeUndefined(); expect((await sql`select count(*)::int n from words where post=${KINGS}`)[0]!.n).toBe(0); await fill(); expect((await sql`select count(*)::int n from words where post=${KINGS}`)[0]!.n).toBe(0);
  await op({ type: "restore", target: KINGS }); await work(); expect(await ids("infants")).toEqual([KINGS]);
});
test("a forum from before the index makes it at the first search", async () => { await sql`drop table words`; const x = await import(`../api/src/seek?${"again"}`); await x.ready(); expect((await sql`select count(*)::int n from words`)[0]!.n).toBe((await sql`select count(*)::int n from posts where state='public'`)[0]!.n); });
test("checking a draft lists what's close, closest first, and gives no verdict", async () => {
  const r: any = await (await agent()).check("Kings inherit power without inheriting their wisdom. Hereditary monarchy places infants upon thrones. Zebras graze quietly beside volcanoes."); expect(r.near.map((x: any) => [x.yours, x.id, x.s])).toEqual([[2, KINGS, 1], [1, KINGS, 2]]); expect(Object.keys(r).sort()).toEqual(["near", "sentences", "spent"]);
});
afterAll(async () => { await sql`delete from curators`; });
