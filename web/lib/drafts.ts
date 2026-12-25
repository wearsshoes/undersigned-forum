// What you were writing, kept in this browser so that a refresh or a closed tab doesn't lose it. One draft for a new post, and one for each post you're answering.
// It includes which key you meant to use: coming back with that forgotten could post it under your main one.
import type { As } from "./forum"; import type { Cite } from "./Cites";
export interface Saved { text: string; as: As; cites: Cite[]; point: string }
const START = "draft ", name = (to?: number) => `${START}${to || "new"}`;
/** A line of three hyphens or more starts the next post of a thread. */
export const split = (text: string) => text.split(/\n-{3,}\n/).map((x) => x.trim()).filter(Boolean);
export function loadDraft(to?: number): Saved | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(name(to)) ?? "null"); if (typeof d?.text !== "string") return;
    return { text: d.text, as: ["me", "claimable", "nobody"].includes(d.as) ? d.as : "me", cites: Array.isArray(d.cites) ? d.cites : [], point: typeof d.point === "string" ? d.point : "" };
  } catch { return; }
}
/** True if there's now a copy in the browser. Nothing worth keeping means no copy. */
export function saveDraft(to: number | undefined, d: Saved): boolean {
  try { if (!d.text.trim() && !d.cites.length) { localStorage.removeItem(name(to)); return false; } localStorage.setItem(name(to), JSON.stringify(d)); return true; } catch { return false; }
}
/** Once it's posted. Another tab may have started something else in the same place since, and that stays. */
export function dropPosted(to: number | undefined, posted: string[]) { const d = loadDraft(to); if (d && split(d.text).join("\n---\n") === posted.join("\n---\n")) try { localStorage.removeItem(name(to)); } catch { /* it's offered again, and they can discard it */ } }
/** Signing out leaves nothing of yours behind. */
export function dropDrafts() { try { for (const k of Object.keys(localStorage)) if (k.startsWith(START)) localStorage.removeItem(k); } catch { /* nothing kept */ } }
