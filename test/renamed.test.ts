import "./setup"; import { afterAll, expect, test } from "bun:test";
const { app } = await import("../api/src/app"), { sql } = await import("../api/src/config"), { schema } = await import("../api/src/schema"), { found } = await import("../api/src/curate"), { newKey } = await import("@forum/core");
const get = async (p: string) => (await app.fetch(new Request(`http://x${p}`, { headers: { accept: "application/json" } }))).json() as any;
afterAll(async () => { await sql`delete from curators`; });
test("a database from when curators were called adjudicators works from the first request, and keeps what it had", async () => {
  const k = await newKey(); await found([{ name: "Olive", key: k.pub }], {}); await sql`alter table curators rename to adjudicators`;
  const all = await Promise.all([get("/a"), get("/a/Olive"), get("/a"), get("/i?view=Olive")]); // several at once, as after a deploy
  expect(all[0].curators.map((x: any) => x.name)).toEqual(["Olive"]); expect(all[0].adjudicators).toBeUndefined(); expect(all[1].name).toBe("Olive"); expect(all.every((r) => r.why === undefined)).toBe(true);
  expect((await sql`select to_regclass('public.adjudicators') t`)[0]!.t).toBeNull(); expect((await sql`select relrowsecurity r from pg_class where relname='curators'`)[0]!.r).toBe(true);
  await sql.unsafe(schema).simple(); expect((await get("/a")).curators.length).toBe(1); // and the daily job has nothing left to do
});
test("nothing brings the old word back, such as a branch from before the change", async () => {
  const may = new Set(["test/renamed.test.ts", "api/src/schema.ts", "api/src/mcp.ts", "tools/second.ts", "web/lib/live.ts", "api/src/data/reserved.json", "presets/reserved-by-hand.txt"]), root = `${import.meta.dir}/../`; // each says why
  const files = (await Bun.$`git ls-files -co --exclude-standard`.cwd(root).text()).trim().split("\n"), found: string[] = []; expect(files.length).toBeGreaterThan(50);
  for (const f of files) { const x = Bun.file(root + f); if (/adjudicat/i.test(f) || (!may.has(f) && (await x.exists()) && /adjudicat/i.test(await x.text()))) found.push(f); } expect(found).toEqual([]);
});
