"use client";
import { useEffect, useSyncExternalStore } from "react"; import { ALIAS_GAP, aliasSeed, b64u, claimNonce, keyFrom, random, sealFor, unb64u, type KeyPair } from "@forum/core"; import { dropDrafts } from "./drafts";
/** Your key is 32 secret bytes. They live in this browser, and leave it only when you save them. */
export interface Mine extends KeyPair { seed: Uint8Array; saved?: boolean; passkey?: boolean }
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("undersigned", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Is there anything to open? Only looking mustn't make the store: if somebody leaves while it's being made, Chrome won't open it again until it's restarted, and they couldn't sign in. */
const kept = async () => { try { return (await indexedDB.databases()).some((d) => d.name === "undersigned"); } catch { return true; } }; // a browser that can't say is asked by opening it
export const kv = {
  get: async <T,>(k: string) => { if (!(await kept())) return undefined; const d = await db(); return new Promise<T | undefined>((ok, no) => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  /** Reads and writes in one step, so two tabs can't overwrite each other. Returning undefined deletes, throwing changes nothing. */
  change: async <T,>(k: string, f: (old: T | undefined) => T | undefined) => { const d = await db(); return new Promise<T | undefined>((ok, no) => { const t = d.transaction("kv", "readwrite"), s = t.objectStore("kv"), r = s.get(k); let v: T | undefined, bad: unknown; r.onsuccess = () => { try { v = f(r.result); } catch (e) { bad = e; return t.abort(); } if (v === undefined) s.delete(k); else s.put(v, k); }; t.oncomplete = () => ok(v); t.onabort = () => no(bad ?? t.error); }); },
};
export const myKey = () => kv.get<Mine>("key");
export const short = (m: { pub: string }) => m.pub.slice(0, 8);
/** Is there a way to get this key back once it's gone from this browser? */
export const safe = (m: Mine) => !!(m.saved || m.passkey);

// ---------- who is signed in, the same in every tab ----------
let mine: Mine | null | undefined; const subs = new Set<() => void>(), tabs = typeof window === "undefined" || typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("key");
const refresh = () => myKey().catch(() => null).then((k) => { mine = k ?? null; subs.forEach((f) => f()); }), changed = () => { tabs?.postMessage(0); return refresh(); };
if (typeof window !== "undefined") { if (tabs) tabs.onmessage = () => void refresh(); addEventListener("pageshow", (e) => { if (e.persisted) void refresh(); }); }
/** Undefined until we've looked, null when signed out. */
export const useMine = () => { useEffect(() => { if (mine === undefined) void refresh(); }, []); return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => mine, () => undefined); };

/** Never replaces a different key: that could destroy it. Sign out first, which checks that there's a copy. */
const adopt = async (seed: Uint8Array, x: { saved?: boolean; passkey?: boolean } = {}, orKeep = false) => {
  const m: Mine = { ...(await keyFrom(seed)), seed, ...x }, k = await kv.change<Mine>("key", (o) => { if (!o) return m; if (o.pub === m.pub) return { ...o, ...x }; if (orKeep) return o; throw new Error("This browser is already signed in with another key. Sign out of that one first."); });
  if (k?.passkey) try { localStorage.setItem("passkey", "1"); } catch { /* they’ll be asked once, like anyone */ }
  void navigator.storage?.persist?.().catch(() => {}); await changed(); return k!;
};
export const mainKey = async () => (await myKey()) ?? adopt(random(32), {}, true);
/** A key with no copy anywhere goes only if its owner has said they're giving it up. */
export async function signOut(m: Mine, givingUp = false) {
  await kv.change<Mine>("key", (o) => { if (o && o.pub !== m.pub) throw new Error("This browser is now signed in with a different key. Reload the page."); if (o && !safe(o) && !givingUp) throw new Error("This key hasn’t been saved."); return undefined; }); await kv.change(shelf(m), () => undefined).catch(() => {}); dropDrafts(); tabs?.postMessage(0);
}

/** The same file works here and in undersigned.mjs. */
export const fileName = (m: Mine) => `undersigned-key-${short(m)}.json`;
/** True once the file is known to be written. False if the browser only offers a plain download, which it can't tell us the end of: then ask, and call markSaved. */
export async function saveKey(m: Mine) {
  const text = JSON.stringify({ forum: "Undersigned", key: m.pub, secret: b64u(m.seed), note: "Whoever has this file can post as you and find the posts you can claim. Keep it private." }, null, 2);
  const pick = (window as any).showSaveFilePicker; let to: any; if (pick) try { to = await pick.call(window, { suggestedName: fileName(m), types: [{ description: "Key file", accept: { "application/json": [".json"] } }] }); } catch (e: any) { if (e?.name === "AbortError") throw new Error("Nothing was saved."); }
  if (to) { const w = await to.createWritable(); await w.write(text); await w.close(); if ((await (await to.getFile()).text()) !== text) throw new Error("The file didn’t save properly. Try again."); await markSaved(m); return true; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = fileName(m); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); return false;
}
export async function markSaved(m: Mine) { await kv.change<Mine>("key", (o) => (o?.pub === m.pub ? { ...o, saved: true } : o)); await changed(); }
export async function readKeyFile(text: string): Promise<Uint8Array> {
  let seed: Uint8Array, pub: string | undefined; try { const j = JSON.parse(text); seed = unb64u(j.secret); pub = j.key; } catch { throw new Error("That isn’t a key file from here."); }
  if (seed.length !== 32 || (pub && (await keyFrom(seed)).pub !== pub)) throw new Error("That key file is damaged: its two halves don’t match."); return seed;
}
export const useKey = (seed: Uint8Array) => adopt(seed, { saved: true }); export const createKey = () => adopt(random(32));

// ---------- claiming ----------
export const sealNew = async (m: Mine, postKey: string) => sealFor(m.pub, await claimNonce(m.seed, postKey));
/** Which sealed posts are mine? Fetches the list of all of them, so the server doesn't learn which. */
export async function findMine(m: Mine, get: (p: string) => Promise<any>) {
  const out: { post: number; key: string; nonce: string }[] = [];
  for (let u: string | undefined = "/sealed"; u; ) { const r: any = await get(u); for (const p of r.sealed) if (!p.claimed) { const nonce = await claimNonce(m.seed, p.key); if (sealFor(m.pub, nonce) === p.seal) out.push({ post: p.id, key: m.pub, nonce }); } u = r.next; }
  return out;
}

// ---------- aliases ----------
/** Other lasting keys, worked out from the main one. What's kept here is only a list of which have been used, and the last pen name of each. */
export interface Alias { n: number; pub: string; pen?: string; username?: string }
export const called = (a: Alias) => `${a.username ? `@${a.username} · ` : a.pen ? `${a.pen} · ` : ""}${a.pub.slice(0, 8)}`;
export const aliasKey = async (m: Mine, n: number) => keyFrom(await aliasSeed(m.seed, n));
const shelf = (m: Mine) => `aliases ${m.pub}`; let known: { pub: string; list: Alias[] } | undefined; const heard = new Set<() => void>(), tell = (m: Mine, list: Alias[]) => { known = { pub: m.pub, list }; heard.forEach((f) => f()); };
/** Which aliases have I used, here or on another device? Fetches the list of every key that has posted, so the server doesn't learn which are mine. */
export async function findAliases(m: Mine, get: (p: string) => Promise<any>): Promise<Alias[]> {
  const all = new Map<string, { pen?: string; username?: string }>(); for (let u: string | undefined = "/keys?n=5000"; u; ) { const r: any = await get(u); if (!r.keys) throw new Error(r.why ?? "That didn’t work."); for (const x of r.keys) all.set(x.key, x); u = r.next; }
  const here = (await kv.get<Alias[]>(shelf(m))) ?? [], out: Alias[] = []; for (let n = 1, gap = 0; gap < ALIAS_GAP; n++) { const { pub } = await aliasKey(m, n), old = here.find((x) => x.n === n); if (all.has(pub) || old) { out.push({ n, pub, pen: all.get(pub)?.pen ?? old?.pen, username: all.get(pub)?.username ?? old?.username }); gap = 0; } else gap++; }
  await kv.change<Alias[]>(shelf(m), () => out); tell(m, out); return out;
}
export async function rememberAlias(m: Mine, a: Alias) { const l = await kv.change<Alias[]>(shelf(m), (o) => [...(o ?? []).filter((x) => x.n !== a.n), { ...o?.find((x) => x.n === a.n), ...a }].sort((x, y) => x.n - y.n)); tell(m, l!); }
/** The aliases this browser knows of. It may not have looked for the others yet. */
export const useAliases = (m: Mine | null | undefined): Alias[] => {
  useEffect(() => { if (m && known?.pub !== m.pub) void kv.get<Alias[]>(shelf(m)).then((l) => tell(m, l ?? [])).catch(() => {}); }, [m?.pub]);
  const l = useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), () => known, () => undefined); return m && l?.pub === m.pub ? l.list : NONE;
}; const NONE: Alias[] = [];

// ---------- passkeys ----------
/**
 * A passkey can hand back the same secret every time, and the key is made from that. Passkeys belong to one web address for good,
 * so this stays off until the forum has its permanent one: set NEXT_PUBLIC_PASSKEY_DOMAIN to it.
 */
const domain = process.env.NEXT_PUBLIC_PASSKEY_DOMAIN;
/** Why passkeys can't be used here, or undefined if they're worth trying. Not every browser says so in advance. */
export async function noPasskeys(): Promise<string | undefined> {
  if (!domain) return "This copy of the forum isn’t set up for passkeys."; if (location.hostname !== domain && !location.hostname.endsWith(`.${domain}`)) return `Passkeys for this forum only work at ${domain}, and this is a different address.`;
  if (typeof PublicKeyCredential === "undefined") return "This browser can’t use passkeys.";
  const can = await (PublicKeyCredential as any).getClientCapabilities?.().catch(() => undefined); if (can?.["extension:prf"] === false) return "This browser has passkeys, but not the kind that can hold a key.";
}
const prf = { eval: { first: new TextEncoder().encode("undersigned-key-v1") as BufferSource } };
const seedOf = async (c: Credential | null) => {
  const x = (c as PublicKeyCredential | null)?.getClientExtensionResults().prf?.results?.first; if (!x) return;
  const k = await crypto.subtle.importKey("raw", x as BufferSource, "HKDF", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("forum-main-key-v1") }, k, 256));
};
const ask = (allow?: BufferSource) => navigator.credentials.get({ publicKey: { rpId: domain, challenge: random(32) as BufferSource, userVerification: "required", allowCredentials: allow ? [{ type: "public-key", id: allow }] : [], extensions: { prf } } });
/** Undefined means this device's passkeys can't make a key; the caller falls back to an ordinary one. */
export async function newPasskey() {
  const name = `Undersigned key, ${new Date().toLocaleDateString(undefined, { dateStyle: "medium" })}`, c = await navigator.credentials.create({ publicKey: { rp: { id: domain, name: "Undersigned" }, user: { id: random(16) as BufferSource, name, displayName: name }, challenge: random(32) as BufferSource, pubKeyCredParams: [-8, -7, -257].map((alg) => ({ type: "public-key" as const, alg })), authenticatorSelection: { residentKey: "required", userVerification: "required" }, extensions: { prf } } }) as PublicKeyCredential;
  if (!c.getClientExtensionResults().prf?.enabled) { void (PublicKeyCredential as any).signalUnknownCredential?.({ rpId: domain, credentialId: b64u(new Uint8Array(c.rawId)) })?.catch(() => {}); return; } // ask the device to drop the useless one
  const seed = (await seedOf(c)) ?? (await seedOf(await ask(c.rawId))); return seed && adopt(seed, { passkey: true });
}
export const why = (e: any, making = false) => (e?.name === "NotAllowedError" ? (making ? "No passkey was created. It may have been cancelled." : `No passkey was used. Either it was cancelled, or this device didn’t find one for this forum.${/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? " If yours is in Apple’s Passwords app, open Settings, then General, then AutoFill & Passwords, and make sure Passwords is turned on. It can be off if you use another password manager." : ""}`) : (e?.message ?? "That didn’t work."));
export async function usePasskey() { const seed = await seedOf(await ask()); return seed && adopt(seed, { passkey: true }); }
