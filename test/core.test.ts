import { expect, test } from "bun:test";
import { bodyHash, canonical, consistencyProof, hex, inclusionProof, leafHash, newKey, nodeHash, random, rootOf, sign, split, squash, utf8, verify, verifyConsistency, verifyInclusion, type Range } from "@forum/core";
import { reread, units } from "@forum/core/markdown";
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
test("sentences end where they do in the language they're in", () => {
  const cases: [string, string, string[]][] = [
    ["ar","من وافق على ذلك؟ لا أحد. لكنه يلزمهم جميعا.",["من وافق على ذلك؟","لا أحد.","لكنه يلزمهم جميعا."]],
    ["ar doubt","قال إنه حر (؟) ثم سكت. انتهى.",["قال إنه حر (؟) ثم سكت.","انتهى."]],
    ["ar quote","قال: «من يحكم؟» ثم سكت. انتهى.",["قال: «من يحكم؟»","ثم سكت.","انتهى."]],
    ["ar ؟!","حقا؟! نعم.",["حقا؟!","نعم."]],["ar !؟","حقا!؟ نعم.",["حقا!؟","نعم."]],
    ["fa","چه کسی موافقت کرد؟ هیچ کس. «چرا؟» پرسید.",["چه کسی موافقت کرد؟","هیچ کس.","«چرا؟»","پرسید."]],
    ["ur","کس نے اتفاق کیا؟ کسی نے نہیں۔ لیکن یہ سب پر لازم ہے۔",["کس نے اتفاق کیا؟","کسی نے نہیں۔","لیکن یہ سب پر لازم ہے۔"]],
    ["ur initials","ایم۔کیو۔ایم ایک جماعت ہے۔ یہ پرانی ہے۔",["ایم۔کیو۔ایم ایک جماعت ہے۔","یہ پرانی ہے۔"]],
    ["hi","किसने सहमति दी? किसी ने नहीं। लेकिन यह सबको बाँधता है।",["किसने सहमति दी?","किसी ने नहीं।","लेकिन यह सबको बाँधता है।"]],
    ["hi tight","किसी ने नहीं।लेकिन यह बाँधता है।",["किसी ने नहीं।","लेकिन यह बाँधता है।"]],
    ["bn","কেউ রাজি হয়নি। তবু সবাই বাধ্য।",["কেউ রাজি হয়নি।","তবু সবাই বাধ্য।"]],
    ["he","מי הסכים לזה? אף אחד. אבל זה מחייב.",["מי הסכים לזה?","אף אחד.","אבל זה מחייב."]],
    ["hy","Ոչ ոք չհամաձայնեց։ Բայց դա պարտադիր է։",["Ոչ ոք չհամաձայնեց։","Բայց դա պարտադիր է։"]],
    ["am","ማንም አልተስማማም። ግን ግዴታ ነው።",["ማንም አልተስማማም።","ግን ግዴታ ነው።"]],
    ["my","ဘယ်သူမှ သဘောမတူဘူး။ ဒါပေမဲ့ လိုက်နာရတယ်။",["ဘယ်သူမှ သဘောမတူဘူး။","ဒါပေမဲ့ လိုက်နာရတယ်။"]],
    ["zh","谁同意了？没有人。他说：“不。”然后走了。",["谁同意了？","没有人。","他说：“不。”","然后走了。"]],
    ["zh open","他说。“不。”",["他说。","“不。”"]],
    ["fr","« Qui a dit oui ? » Personne. Il a dit : « Non. » Fin.",["« Qui a dit oui ? »","Personne.","Il a dit : « Non. »","Fin."]],
    ["de","Er sagte: „Nein.“ Sie ging. »Warum?« Keiner weiß es.",["Er sagte: „Nein.“","Sie ging.","»Warum?«","Keiner weiß es."]],
    ["de open","Er ging. »Nein«, sagte sie.",["Er ging.","»Nein«, sagte sie."]],
    ["en","Mr. Hobbes says so. “Why?” he asked. Then, e.g. taxes (really?) fell. End.",["Mr. Hobbes says so.","“Why?” he asked.","Then, e.g. taxes (really?) fell.","End."]],
    ["md","**من يقرر؟** لا أحد. انظر [هل وافقوا؟](https://x.org/a) نعم.",["من يقرر؟","لا أحد.","انظر هل وافقوا؟","نعم."]],
  ];
  for (const [name, text, want] of cases) expect([name, units(text).map((u) => u.text)]).toEqual([name, want]);
});
test("older rules still cut as they did, and a served post is read by the ones that cut it", () => {
  const t = "من وافق؟ لا أحد. **نعم.** «Oui.» Non.", cuts = (by: "s2" | "s3") => { let o = 0; return units(t, by).map((u) => { const x = t.slice(o, u.end); o = u.end; return x; }); };
  expect(split("من وافق؟ لا أحد. Yes.")).toEqual(["من وافق؟ لا أحد. ", "Yes."]); expect(cuts("s2")).toHaveLength(3); expect(cuts("s3")).toHaveLength(5);
  for (const by of ["s2", "s3"] as const) expect(reread(cuts(by))).toEqual(units(t, by));
});
