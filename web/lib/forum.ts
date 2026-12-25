"use client";
import { useSyncExternalStore } from "react";
import { Forum, solve, type Solver } from "@forum/core/client";
import { newKey, type Author, type KeyPair, type Work } from "@forum/core";
import { aliasKey, mainKey, myKey, rememberAlias, sealNew } from "./keys"; import { dropPosted } from "./drafts";
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";
export const reader = new Forum(BASE);
/** Whose view this browser uses: a curator's name, "none", or undefined until the person picks. */
export const savedView = () => { try { return localStorage.getItem("view") ?? undefined; } catch { return undefined; } };
export function chooseView(v: string) { reader.view = v; try { localStorage.setItem("view", v); } catch { /* remembered for this visit only */ } dispatchEvent(new CustomEvent("view", { detail: v })); } // the search at the top and the page under it can each be where somebody chooses

/** Whether each sentence has a button for keyboards and screen readers. Off until somebody asks for them, and then on for every post. */
export const savedKeys = () => { try { return localStorage.getItem("pick") === "on"; } catch { return false; } };
export function chooseKeys(on: boolean) { try { if (on) localStorage.setItem("pick", "on"); else localStorage.removeItem("pick"); } catch { /* for this page only */ } }

/** Posts reacted to in this tab. */
const done = new Set<number>();
export const hasReacted = (id: number) => done.has(id);
export const markReacted = (id: number) => done.add(id);

/** One part per processor core, off the main thread, so the page stays usable. */
const spread: Solver = async (seed, price, have, onPart) => {
  if (typeof Worker === "undefined") return solve(seed, price, have, onPart);
  const n = have.slice(0, price.parts), cores = Math.min(8, Math.max(1, navigator.hardwareConcurrency || 2)); let next = n.length, finished = n.length;
  await Promise.all(Array.from({ length: Math.min(cores, price.parts - next) }, () => new Promise<void>((ok, no) => {
    const w = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" }), go = () => { if (next >= price.parts) { w.terminate(); return ok(); } w.postMessage({ seed, part: next++, tries: price.tries }); };
    w.onmessage = (e) => { n[e.data.part] = e.data.n; onPart?.(++finished, price.parts); go(); }; w.onerror = () => { w.terminate(); no(new Error("the puzzle stopped")); }; go();
  })));
  return n;
};
const as_ = (key: KeyPair, onPart?: (a: number, b: number) => void) => { const f = new Forum(BASE, key, spread); f.onPart = onPart; return f; };
export type As = "me" | "claimable" | "nobody" | `alias:${number}`;
export const aliasOf = (as: As) => (as.startsWith("alias:") ? Number(as.slice(6)) : 0);
const keyFor = async (as: As): Promise<KeyPair> => (as === "me" ? mainKey() : aliasOf(as) ? aliasKey(await mainKey(), aliasOf(as)) : newKey());
/** Checking makes nobody a main key, so signed out it borrows one, and that work is done again to publish. A checked draft otherwise keeps the key it was checked under. Checking under your main key and then posting under a fresh one would tell the server they're both you. */
export interface Checked { as: As; text: string; key: KeyPair; work: Work }
export async function check(text: string, as: As, onPart: (a: number, b: number) => void) { const key = as === "me" ? ((await myKey()) ?? (await newKey())) : await keyFor(as), r = await as_(key, onPart).check(text); return { ...r, checked: r.spent && r.ok !== false ? { as, text, key, work: r.spent } as Checked : undefined }; }
export interface Draft { title?: string; text: string[]; parent?: number; ps?: number; cites?: any[]; concedes?: (number | [number, number])[]; point?: string; pen?: string; author?: Author; lang?: string; as: As; checked?: Checked }
async function publish(d: Draft, onPart: (a: number, b: number) => void) {
  const me = d.as === "nobody" ? undefined : await mainKey(), c = d.checked?.as === d.as && d.text.length === 1 && d.checked.text === d.text[0] && (d.as !== "me" || d.checked.key.pub === me!.pub) ? d.checked : undefined, key = c?.key ?? (await keyFor(d.as)), f = as_(key, onPart);
  const seal = d.as === "claimable" ? await sealNew(me!, key.pub) : undefined, drafts = d.text.map((text, i) => ({ text, seal, pen: d.pen, author: d.author, lang: d.lang, ...(i ? {} : { title: d.title, parent: d.parent, ps: d.ps, cites: d.cites, concedes: d.concedes }), ...(d.text.length === 1 && { point: d.point }) }));
  const r = await (drafts.length > 1 ? f.thread(drafts) : f.post(drafts[0]!, c?.work)); if (r.ok && aliasOf(d.as)) await rememberAlias(me!, { n: aliasOf(d.as), pub: key.pub, ...(d.pen && { pen: d.pen }) }).catch(() => {}); return r;
}

// ---------- posting in the background, so you can read on meanwhile ----------
export interface Job { state: "working" | "done" | "failed"; share: number; draft: Draft; url?: string; why?: string }
let job: Job | null = null; const subs = new Set<() => void>(), set = (j: Job | null) => { job = j; subs.forEach((f) => f()); };
const leaving = (e: BeforeUnloadEvent) => e.preventDefault();
export function startPosting(draft: Draft) {
  if (job?.state === "working") return; set({ state: "working", share: 0, draft }); addEventListener("beforeunload", leaving);
  publish(draft, (a, b) => set({ ...job!, share: a / b })).then((r) => { if (r.ok) dropPosted(draft.parent, draft.text); set(r.ok ? { state: "done", share: 1, draft, url: r.url } : { state: "failed", share: 0, draft, why: r.why }); }, () => set({ state: "failed", share: 0, draft, why: "Can’t reach the forum. Your text is saved; try again." })).finally(() => removeEventListener("beforeunload", leaving));
}
export const clearJob = () => set(null);
export const useJob = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => job, () => null);

/** react is "weak" or "deny:3" */
export async function signedReact(code: string, react: string) { const [r, n] = react.split(":"); return new Forum(BASE, await mainKey()).react(code, r!, n ? Number(n) : undefined); }
export async function claim(o: { post: number; key: string; nonce: string }) { return new Forum(BASE, await mainKey()).claim(o); }

/** Tell the operator about a post. The puzzle covers the report's own random name and its words, and no key of yours comes into it. */
export const sendReport = (report: { id: string; kind: string; post?: number; text?: string; contact?: string; name?: string; good_faith?: boolean }) => new Forum(BASE, undefined, spread).sendWithWork("/report", { report }, "report", `${report.id}\n${report.text ?? ""}`);

/** Take or change a username, for the main key or for an alias of it. */
export async function takeName(name: string, alias?: number) { const m = await mainKey(); return new Forum(BASE, alias ? await aliasKey(m, alias) : m).takeName(name); }
export async function linkAlias(n: number) { const m = await mainKey(); return new Forum(BASE, m).link(await aliasKey(m, n)); }
