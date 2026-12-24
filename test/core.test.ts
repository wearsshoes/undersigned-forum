import { expect, test } from "bun:test";
import { bodyHash, canonical, consistencyProof, hex, inclusionProof, leafHash, newKey, nodeHash, random, rootOf, sign, split, squash, utf8, verify, verifyConsistency, verifyInclusion, type Range } from "@forum/core";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const leaves = Array.from({ length: 70 }, (_, i) => leafHash(utf8("entry " + i)));
const h: Range = async (a, b) => { if (b - a === 1) return leaves[a]!; let k = 1; while (k * 2 < b - a) k *= 2; return nodeHash(await h(a, a + k), await h(a + k, b)); };

test("every inclusion proof checks, and no other position or leaf does", async () => {
  for (const n of [1, 2, 3, 5, 8, 13, 33, 70]) { const root = hex(rootOf(leaves.slice(0, n)));
    for (let i = 0; i < n; i++) { const p = await inclusionProof(i, n, h); expect(verifyInclusion(leaves[i]!, i, n, p, root)).toBe(true); expect(verifyInclusion(leaves[i]!, (i + 1) % (n + 1), n, p, root)).toBe(n === 1 ? false : false); expect(verifyInclusion(leafHash(utf8("fake")), i, n, p, root)).toBe(false); } }
});
test("every consistency proof checks, and a rewritten history doesn't", async () => {
  for (let n = 1; n <= 40; n++) for (let m = 0; m <= n; m++) {
    const p = await consistencyProof(m, n, h), a = hex(rootOf(leaves.slice(0, m))), b = hex(rootOf(leaves.slice(0, n)));
    expect(verifyConsistency(m, n, a, b, p)).toBe(true);
    if (m > 0 && m < n) { const x = leaves.slice(0, m); x[m - 1] = leafHash(utf8("altered")); expect(verifyConsistency(m, n, hex(rootOf(x)), b, p)).toBe(false); }
  }
});
test("canonical JSON ignores key order and refuses floats", () => { expect(canonical({ b: 1, a: [undefined, "é"], c: undefined })).toBe('{"a":[null,"é"],"b":1}'); expect(() => canonical({ a: 1.5 })).toThrow(); });
test("signatures bind the kind, the key and the content", async () => {
  const k = await newKey(), s = await sign(k, "post", { a: 1 });
  expect(await verify(k.pub, "post", { a: 1 }, s)).toBe(true); expect(await verify(k.pub, "claim", { a: 1 }, s)).toBe(false); expect(await verify(k.pub, "post", { a: 2 }, s)).toBe(false); expect(await verify((await newKey()).pub, "post", { a: 1 }, s)).toBe(false); expect(await verify("nonsense", "post", { a: 1 }, s)).toBe(false);
});
test("body hash depends on the salt", () => { const b = { text: "x" }; expect(bodyHash(random(16), b)).not.toBe(bodyHash(random(16), b)); });
test("splitter loses nothing on the whole library", () => {
  const dir = "data/books"; if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) { const t = readFileSync(`${dir}/${f}`, "utf8"); expect(split(t).join("")).toBe(t); }
});
test("splitter cases", () => {
  const n = (s: string) => split(s).map(squash);
  expect(n("Mr. Hobbes says so. I disagree! Do you?")).toEqual(["Mr. Hobbes says so.", "I disagree!", "Do you?"]);
  expect(n("First, e.g. taxes. Then \"why?\" he asked. End.")).toEqual(["First, e.g. taxes.", "Then \"why?\" he asked.", "End."]);
  expect(n("One paragraph\n\nAnother paragraph")).toEqual(["One paragraph", "Another paragraph"]);
  expect(n("你好。世界。")).toEqual(["你好。", "世界。"]);
});
