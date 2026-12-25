import { expect, test } from "bun:test";
import { newKey } from "@forum/core"; import { curl } from "../web/lib/curl"; import { mark } from "../web/lib/mark";

test("straight quotes curl the right way, and nothing else changes", () => {
  for (const [a, b] of [[`"Yes," she said, "it's Locke's."`, "“Yes,” she said, “it’s Locke’s.”"], [`("a" 'b')`, "(“a” ‘b’)"], [`the '90s and '90s kids`, "the ’90s and ’90s kids"], ["“done” already", "“done” already"], [`"'Tis so"`, "“’Tis so”"]] as const) { expect(curl(a)).toBe(b); expect(curl(a).length).toBe(a.length); }
  expect(curl(`"`, "d")).toBe("”"); expect(curl(`"`, " ")).toBe("“"); // the character before decides, across a change of markup
});
test("a key always signs the same way, inside the box, and different keys sign differently", async () => {
  const keys = await Promise.all(Array.from({ length: 300 }, async () => (await newKey()).pub)), drawn = keys.map(mark); expect(new Set(drawn).size).toBe(300);
  for (const [i, d] of drawn.entries()) {
    expect(mark(keys[i]!)).toBe(d); expect(d).toMatch(/^M[-\d. MCl]+$/);
    const at = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[CM]|$)/g)].map((m) => [Number(m[1]), Number(m[2])]); for (const [x, y] of at) { expect(x).toBeGreaterThanOrEqual(-2); expect(x).toBeLessThanOrEqual(212); expect(y).toBeGreaterThanOrEqual(-4); expect(y).toBeLessThanOrEqual(62); }
  }
  expect(mark("fiLjX_LhDkHm0OV3I-5EUzG3Z1E9Ka1xp-TganjlXkc")).toMatchSnapshot(); // changing the drawing changes everybody's signature, so do it knowingly
});
test("a preview never passes on a post, a signature or a password", async () => {
  const { live } = await import("../web/lib/live"), real = globalThis.fetch, asked: string[] = []; globalThis.fetch = (async (u: any) => { asked.push(String(u)); return Response.json({ ok: true }); }) as any;
  try {
    const say = async (path: string, method = "GET") => (await live(new Request(`http://x${path}`, { method }))).json() as any;
    for (const [p, m] of [["/p", "POST"], ["/claim", "POST"], ["/mcp/secret", "GET"], ["/mcp", "POST"], ["/tick", "GET"], ["/p/9", "DELETE"]] as const) expect((await say(p, m)).ok).toBe(false); expect(asked).toEqual([]);
    await say("/p/9/replies?r=9.abc:agree:3:KEY:SIG&n=20"); expect(new URL(asked[0]!).searchParams.get("r")).toBe("9.abc:none"); expect(new URL(asked[0]!).searchParams.get("n")).toBe("20");
  } finally { globalThis.fetch = real; }
});

test("every sentence can be picked without a mouse, and headings are headings", async () => {
  const from = (path: string): Promise<any> => import(`../web/${path}`), { createElement: h } = await from("node_modules/react/index.js"), { renderToStaticMarkup } = await from("node_modules/react-dom/server.js"), { default: Post } = await from("lib/Post.tsx"), { units } = await import("@forum/core/markdown");
  const show = (text: string, x: object = {}) => { let o = 0; const s = Object.fromEntries(units(text).map((u, i) => { const y = text.slice(o, u.end); o = u.end; return [i + 1, y]; })); return { n: Object.keys(s).length, html: renderToStaticMarkup(h(Post, { s, markup: "markdown", id: "t", cap: true, onPick: () => {}, ...x })) }; };
  const long = `${"Power moves to whoever decides what nobody else can change, and it stays there for a very long time. ".repeat(20)}\n\n### Who decides\n\nNobody asked. ##### Not one\n\n##### And who pays\n\nEverybody.`;
  for (const [text, cap] of [[long, "cap3"], ["Short. And plain.", ""]] as const) { const { n, html } = show(text); expect(html.includes("cap3")).toBe(!!cap); expect([...html.matchAll(/data-key="(\d+)"/g)].map((m) => Number(m[1]))).toEqual(Array.from({ length: n }, (_, i) => i + 1)); }
  const { html } = show(long, { lang: "fr" }); expect(html).toStartWith('<div class="post" lang="fr" dir="ltr">'); expect([...html.matchAll(/<(h\d)/g)].map((m) => m[1])).toEqual(["h2", "h3"]); // levels follow on from the page's own heading, with none missed
  expect(show("Short.", { onPick: undefined }).html).not.toContain("<button"); expect(show(long, { keys: false }).html).not.toContain("<button"); // read straight through, until somebody asks for the buttons
});

test("which way a language runs", async () => {
  const { rtl, tongue, LANGS } = await import("../web/lib/langs"); for (const x of ["ar", "he", "fa", "ur", "ps", "ar-EG", "az-Arab"]) expect(rtl(x)).toBe(true); for (const x of ["en", "tr", "zh-Hant", "ur-Latn", "arn", "", undefined]) expect(rtl(x)).toBe(false);
  expect(tongue()).toEqual({}); expect(tongue("he")).toEqual({ lang: "he", dir: "rtl" }); const { badLang } = await import("@forum/core"); for (const [x] of LANGS) expect(badLang(x)).toBeNull(); // everything on the menu can be posted
});
