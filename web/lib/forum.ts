"use client";
import { Forum, solvePuzzle } from "@forum/core/client";
import { b64u, newKey, random, sealFor, type KeyPair } from "@forum/core";
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";
export const reader = new Forum(BASE);
/** Whose view this browser uses: an adjudicator's name, "none", or undefined until the person picks. */
export const savedView = () => { try { return localStorage.getItem("view") ?? undefined; } catch { return undefined; } };
export function chooseView(v: string) { reader.view = v; try { localStorage.setItem("view", v); } catch { /* remembered for this visit only */ } }

/** Keys live in this browser's IndexedDB as non-extractable CryptoKeys: a script on the page can use one but can't copy it out. */
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("forum", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export const kv = {
  get: async <T,>(k: string) => { const d = await db(); return new Promise<T | undefined>((ok, no) => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  set: async (k: string, v: unknown) => { const d = await db(); return new Promise<void>((ok, no) => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); },
};
export async function mainKey(): Promise<KeyPair> { const k = await kv.get<KeyPair>("key"); if (k) return k; const n = await newKey(); await kv.set("key", n); return n; }
export type As = "me" | "claimable" | "nobody";
export interface Opening { post: number; key: string; nonce: string }
export const openings = () => kv.get<Opening[]>("openings").then((x) => x ?? []);

/** Codes for posts read in this tab, so a react can be sent with any later request. */
const codes = new Map<number, string>(), done = new Set<number>();
export const remember = (p: any) => { if (p?.code) codes.set(p.id, p.code); (Object.values(p?.with ?? {}) as any[]).flat().forEach((x) => x?.code && codes.set(x.id, x.code)); return p; };
export const codeFor = (id: number) => codes.get(id);
export const hasReacted = (id: number) => done.has(id);
export const markReacted = (id: number) => done.add(id);

const keyFor = async (as: As) => (as === "me" ? mainKey() : newKey());
/** A checked draft keeps the key it was checked under. Checking under your main key and then posting under a fresh one would tell the server they're both you. */
export interface Checked { as: As; text: string; key: KeyPair; ticket: string }
export async function check(text: string, as: As, onTry: (n: number) => void) { const key = await keyFor(as), r = await new Forum(BASE, key, (c) => solvePuzzle(c, onTry)).check(text); return { ...r, checked: r.ticket ? { as, text, key, ticket: r.ticket } as Checked : undefined }; }
export async function publish(d: { text: string[]; parent?: number; ps?: number; cites?: any[]; as: As; checked?: Checked }, onTry: (n: number) => void) {
  const me = await mainKey(), c = d.checked?.as === d.as && d.text.length === 1 && d.checked.text === d.text[0] ? d.checked : undefined, key = c?.key ?? (await keyFor(d.as)), f = new Forum(BASE, key, (x) => solvePuzzle(x, onTry));
  const nonce = b64u(random(24)), seal = d.as === "claimable" ? sealFor(me.pub, nonce) : undefined, seen = d.parent ? [codes.get(d.parent)!].filter(Boolean) : [];
  const drafts = d.text.map((text, i) => ({ text, seal, ...(i ? {} : { parent: d.parent, ps: d.ps, cites: d.cites, seen: d.as === "me" ? seen : [] }) }));
  const r = drafts.length > 1 ? await f.thread(drafts) : await f.post(drafts[0]!, c ? { ticket: c.ticket } : {});
  if (r.ok && seal) await kv.set("openings", [...(await openings()), ...r.ids.map((post: number) => ({ post, key: me.pub, nonce }))]);
  return r;
}
/** react is "crux" or "crux:3" */
export async function signedReact(code: string, react: string) { const [r, n] = react.split(":"); return new Forum(BASE, await mainKey()).react(code, r!, n ? Number(n) : undefined); }
export async function claim(o: Opening) { const r = await new Forum(BASE, await mainKey()).claim(o); if (r.ok) await kv.set("openings", (await openings()).filter((x) => x.post !== o.post)); return r; }
