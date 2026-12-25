// Matching by itself: no forum, no database, no network.
import { expect, test } from "bun:test"; import { BITS, closest, distance, fingerprint, matcher, type Calibration } from "@forum/match";
import calibration from "../api/src/data/calibration.json";
const zero = Array(BITS).fill(0), blank = Buffer.alloc(BITS / 8 * 4).toString("base64"), plain: Calibration = { version: "t", model: "t", sentence: zero, post: zero, concept: zero, background: { sents: blank, posts: blank } };
/** A text is a number, and its vector is above zero in that many places. */
const source = async (ts: string[]) => ts.map((t) => zero.map((_, i) => (i < parseInt(t.replace(/\D/g, "")) ? 1 : -1))), m = matcher({ source, calibration: plain, cutoffs: { match: 100, close: 50 } });

test("sentences are compared by how many bits apart they are, nearest first, under the cutoff", async () => {
  const say = async (...ns: number[]) => (await m.embed(ns.map(String))).sents.map((bits, i) => ({ n: i + 1, bits })), a = await say(10, 400), b = await say(70, 15, 600);
  expect(distance(a[0]!.bits, b[0]!.bits)).toBe(60); expect(m.compare(a, b)).toEqual([[1, 2, 5], [1, 1, 60]]); expect(closest(a, b)).toBe(5); expect(closest(a, [])).toBe(BITS); expect([m.close(49), m.close(50)]).toEqual([true, false]);
  expect((await m.embed(["1"], "2")).post!.indexOf("0")).toBe(2); expect((await m.embed(["1"])).post).toBeNull();
});
test("a calibration of the wrong size is refused", () => { expect(() => matcher({ source, calibration: { ...plain, post: [0] }, cutoffs: { match: 1, close: 1 } })).toThrow("post average"); });
test("the calibration hasn't changed, and its hash is the same however its numbers are spelled", () => { // if this fails, every comparison already stored is wrong
  expect(matcher({ source, calibration, cutoffs: { match: 320, close: 300 } }).method()).toEqual({ model: "google/embeddinggemma-2", version: "egemma2-m1", prefix: "task: sentence similarity | query: ", calibration: "e38786beea8cd24e58ce54aaf95b9f51adf387fa52c96eb4574e88f3b219c399", cutoff: 320 });
  const nudge = (v: number[]) => v.map((x) => x + 1e-17); expect(fingerprint({ ...calibration, sentence: nudge(calibration.sentence) })).toBe(fingerprint(calibration)); expect(fingerprint({ ...calibration, sentence: calibration.sentence.map((x, i) => x + (i ? 0 : 1e-6)) })).not.toBe(fingerprint(calibration));
});
