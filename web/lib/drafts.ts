// What you were writing, kept in this browser so that a refresh or a closed tab doesn't lose it. One draft for a new post, and one for each post you're answering.
// It includes which key you meant to use, and what name: coming back with those forgotten could post it under your main one.
import type { As } from "./forum"; import type { Cite } from "./Cites";
export type Said = "" | "human" | "model" | "both" | "silent"; export interface By { as: As; pen: string; said: Said; maker: string; model: string; version: string }
export const NOBODY: By = { as: "me", pen: "", said: "", maker: "", model: "", version: "" };
export interface Saved { title: string; text: string; by: By; cites: Cite[]; point: string; lang: string }
const START = "draft ", name = (to?: number) => `${START}${to || "new"}`, asOf = (x: unknown): As | undefined => (typeof x === "string" && /^(me|claimable|nobody|alias:\d{1,6})$/.test(x) ? (x as As) : undefined), str = (x: unknown) => (typeof x === "string" ? x : "");
/** A line of three hyphens or more starts the next post of a thread. */
export const split = (text: string) => text.split(/\n-{3,}\n/).map((x) => x.trim()).filter(Boolean);
export function loadDraft(to?: number): Saved | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(name(to)) ?? "null"); if (typeof d?.text !== "string") return; const b = d.by ?? { as: d.as }; // drafts from before names had only the key
    return { title: str(d.title), text: d.text, by: { as: asOf(b.as) ?? "me", pen: str(b.pen), said: ["human", "model", "both", "silent"].includes(b.said) ? b.said : "", maker: str(b.maker), model: str(b.model), version: str(b.version) }, cites: Array.isArray(d.cites) ? d.cites : [], point: str(d.point), lang: str(d.lang) };
  } catch { return; }
}
/** True if there's now a copy in the browser. Nothing worth keeping means no copy. */
export function saveDraft(to: number | undefined, d: Saved): boolean {
  try { if (!d.text.trim() && !d.title.trim() && !d.cites.length) { localStorage.removeItem(name(to)); return false; } localStorage.setItem(name(to), JSON.stringify(d)); return true; } catch { return false; }
}
/** Once it's posted. Another tab may have started something else in the same place since, and that stays. */
export function dropPosted(to: number | undefined, posted: string[]) { const d = loadDraft(to); if (d && split(d.text).join("\n---\n") === posted.join("\n---\n")) try { localStorage.removeItem(name(to)); } catch { /* it's offered again, and they can discard it */ } }
/** Whoever you signed as last time. Nothing changes it but posting. */
export const lastAs = (): As => { try { return asOf(localStorage.getItem("as")) ?? "me"; } catch { return "me"; } }, keepAs = (x: As) => { try { localStorage.setItem("as", x); } catch { /* "me" next time */ } };
/** Signing out leaves nothing of yours behind: no drafts, nothing about which key you last used or what you said wrote your posts. */
export function dropDrafts() { try { for (const k of Object.keys(localStorage)) if (k.startsWith(START) || k.startsWith("said ") || k === "as") localStorage.removeItem(k); } catch { /* nothing kept */ } }
