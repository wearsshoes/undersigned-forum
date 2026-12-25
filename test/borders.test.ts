// The engine (core, match, api) is kept apart from where it runs, and matching from the forum, so that either can be lifted out one day. This stops them growing together unnoticed.
import { expect, test } from "bun:test"; import { Glob } from "bun";
const files = async (dir: string) => Promise.all([...new Glob(`${dir}/src/**/*.ts`).scanSync(".")].sort().map(async (f) => ({ f, text: await Bun.file(f).text() })));
const imports = (text: string) => [...text.matchAll(/(?:\bfrom|\bimport|\bimport\()\s*["']([^"']+)["']/g)].map((m) => m[1]!);

test("only these files know about Vercel", async () => {
  const knows = [...(await files("api")), ...(await files("core")), ...(await files("match"))].filter(({ text }) => /@vercel\/|VERCEL|\bNEXT_/.test(text)).map((x) => x.f);
  expect(knows).toEqual(["api/src/after.ts", "api/src/config.ts", "api/src/google.ts", "api/src/metrics.ts"]);
});
test("matching knows nothing of the forum, and core nothing of either", async () => {
  const m = await files("match"), c = await files("core"); expect(m.length).toBeGreaterThan(1); expect(c.length).toBeGreaterThan(3);
  for (const { f, text } of m) { expect([f, imports(text).filter((x) => !/^(\.\/|node:)/.test(x))]).toEqual([f, []]); expect([f, /process\.env/.test(text)]).toEqual([f, false]); }
  for (const { f, text } of c) expect([f, imports(text).filter((x) => /^\.\.|@forum|^next|^hono|^postgres/.test(x))]).toEqual([f, []]);
});
test("the engine doesn't reach into the site", async () => {
  for (const { f, text } of await files("api")) expect([f, imports(text).filter((x) => /\/web\/|^next|^react/.test(x))]).toEqual([f, []]);
});
test("the engine never starts a log or wipes one: tools/found.ts does, by hand", async () => {
  for (const { f, text } of [...(await files("api")), ...(await files("core")), ...(await files("match"))]) { expect([f, /"genesis"|drop table/.test(text)]).toEqual([f, false]); expect([f, imports(text).filter((x) => /tools\//.test(x))]).toEqual([f, []]); }
});
