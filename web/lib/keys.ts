"use client";
import { b64u, claimNonce, keyFrom, random, sealFor, unb64u, type KeyPair } from "@forum/core";
/** Your key is 32 secret bytes. They live in this browser, and leave it only when you save them. */
export interface Mine extends KeyPair { seed: Uint8Array; saved?: boolean; passkey?: boolean }
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("undersigned", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export const kv = {
  get: async <T,>(k: string) => { const d = await db(); return new Promise<T | undefined>((ok, no) => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  set: async (k: string, v: unknown) => { const d = await db(); return new Promise<void>((ok, no) => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); },
};
export const myKey = () => kv.get<Mine>("key");
const adopt = async (seed: Uint8Array, x: { saved?: boolean; passkey?: boolean } = {}) => { const m: Mine = { ...(await keyFrom(seed)), seed, ...x }; await kv.set("key", m); void navigator.storage?.persist?.().catch(() => {}); return m; };
export const mainKey = async () => (await myKey()) ?? adopt(random(32));

/** The same file works here and in undersigned.mjs. */
export async function saveKey() {
  const m = await mainKey(), text = JSON.stringify({ forum: "Undersigned", key: m.pub, secret: b64u(m.seed), note: "Whoever has this file can post as you and find the posts you can claim. Keep it private." }, null, 2);
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = `undersigned-key-${m.pub.slice(0, 6)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  await kv.set("key", { ...m, saved: true });
}
export async function readKeyFile(text: string): Promise<Uint8Array> {
  let seed: Uint8Array, pub: string | undefined; try { const j = JSON.parse(text); seed = unb64u(j.secret); pub = j.key; } catch { throw new Error("That isn't a key file from here."); }
  if (seed.length !== 32 || (pub && (await keyFrom(seed)).pub !== pub)) throw new Error("That key file is damaged: its two halves don't match."); return seed;
}
export const useKey = (seed: Uint8Array) => adopt(seed, { saved: true });

// ---------- claiming ----------
export const sealNew = async (m: Mine, postKey: string) => sealFor(m.pub, await claimNonce(m.seed, postKey));
/** Which sealed posts are mine? Fetches the list of all of them, so the server doesn't learn which. */
export async function findMine(m: Mine, get: (p: string) => Promise<any>) {
  const out: { post: number; key: string; nonce: string }[] = [];
  for (let u: string | undefined = "/sealed"; u; ) { const r: any = await get(u); for (const p of r.sealed) if (!p.claimed) { const nonce = await claimNonce(m.seed, p.key); if (sealFor(m.pub, nonce) === p.seal) out.push({ post: p.id, key: m.pub, nonce }); } u = r.next; }
  return out;
}

// ---------- passkeys ----------
/**
 * A passkey can hand back the same secret every time, and the key is made from that. Passkeys belong to one web address for good,
 * so this stays off until the forum has its permanent one: set NEXT_PUBLIC_PASSKEY_DOMAIN to it.
 */
const domain = process.env.NEXT_PUBLIC_PASSKEY_DOMAIN;
export const passkeys = () => !!domain && typeof PublicKeyCredential !== "undefined" && (location.hostname === domain || location.hostname.endsWith(`.${domain}`));
const prf = { eval: { first: new TextEncoder().encode("undersigned-key-v1") as BufferSource } };
const seedOf = async (c: Credential | null) => {
  const x = (c as PublicKeyCredential | null)?.getClientExtensionResults().prf?.results?.first; if (!x) return;
  const k = await crypto.subtle.importKey("raw", x as BufferSource, "HKDF", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("forum-main-key-v1") }, k, 256));
};
const ask = (allow?: BufferSource) => navigator.credentials.get({ publicKey: { rpId: domain, challenge: random(32) as BufferSource, userVerification: "required", allowCredentials: allow ? [{ type: "public-key", id: allow }] : [], extensions: { prf } } });
/** Undefined means this device's passkeys can't make a key; the caller falls back to an ordinary one. */
export async function newPasskey() {
  const c = await navigator.credentials.create({ publicKey: { rp: { id: domain, name: "Undersigned" }, user: { id: random(16) as BufferSource, name: "Undersigned key", displayName: "Undersigned key" }, challenge: random(32) as BufferSource, pubKeyCredParams: [-8, -7, -257].map((alg) => ({ type: "public-key" as const, alg })), authenticatorSelection: { residentKey: "required", userVerification: "required" }, extensions: { prf } } }) as PublicKeyCredential;
  if (!c.getClientExtensionResults().prf?.enabled) return;
  const seed = (await seedOf(c)) ?? (await seedOf(await ask(c.rawId))); return seed && adopt(seed, { passkey: true });
}
export async function usePasskey() { const seed = await seedOf(await ask()); return seed && adopt(seed, { passkey: true }); }
