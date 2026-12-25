import { beforeEach, expect, test } from "bun:test";
import { dropDrafts, dropPosted, loadDraft, saveDraft, split, type Saved } from "../web/lib/drafts";
const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
/** Enough of a browser's storage: entries are its own properties, as Object.keys expects. */
beforeEach(() => { const m: any = Object.create({ getItem(k: string) { return this[k] ?? null; }, setItem(k: string, v: string) { this[k] = String(v); }, removeItem(k: string) { delete this[k]; } }); Object.defineProperty(globalThis, "localStorage", { value: m, configurable: true, writable: true }); return () => { if (real) Object.defineProperty(globalThis, "localStorage", real); }; });
const d = (text: string, x: Partial<Saved> = {}): Saved => ({ text, as: "me", cites: [], point: "", ...x });

test("a draft comes back whole, with the key it was meant for", () => { const x = d("One.\n---\nTwo.", { as: "nobody", cites: [{ to: 4, s: 2, quote: "eight or more" }], point: "One." }); expect(saveDraft(undefined, x)).toBe(true); expect(loadDraft()).toEqual(x); });
test("a new post and each reply are kept apart", () => { saveDraft(undefined, d("new")); saveDraft(5, d("to five")); expect(loadDraft()!.text).toBe("new"); expect(loadDraft(5)!.text).toBe("to five"); expect(loadDraft(6)).toBeUndefined(); });
test("emptying a draft removes it", () => { saveDraft(5, d("x")); expect(saveDraft(5, d("  "))).toBe(false); expect(loadDraft(5)).toBeUndefined(); });
test("posting removes that draft, but not one started since", () => { saveDraft(5, d("One.\n----\nTwo.  ")); dropPosted(5, split("One.\n---\nTwo.")); expect(loadDraft(5)).toBeUndefined(); saveDraft(5, d("Something else")); dropPosted(5, ["One."]); expect(loadDraft(5)!.text).toBe("Something else"); });
test("signing out removes drafts and nothing else", () => { saveDraft(undefined, d("a")); saveDraft(5, d("b")); localStorage.setItem("view", "none"); dropDrafts(); expect(loadDraft()).toBeUndefined(); expect(loadDraft(5)).toBeUndefined(); expect(localStorage.getItem("view")).toBe("none"); });
test("damaged or blocked storage is no draft, and no crash", () => { localStorage.setItem("draft new", "{"); expect(loadDraft()).toBeUndefined(); localStorage.setItem("draft new", '{"text":"x","as":"admin"}'); expect(loadDraft()).toEqual(d("x")); Object.defineProperty(globalThis, "localStorage", { get() { throw new Error("blocked"); }, configurable: true }); expect(loadDraft()).toBeUndefined(); expect(saveDraft(1, d("x"))).toBe(false); dropDrafts(); });
