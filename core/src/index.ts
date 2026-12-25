// Shared by the server, the website, agents and auditors. No I/O here.
export * from "./rules";
export { plan, type Policy } from "./policy";
export * from "./names";
import type { Author } from "./names";
import { sha256 } from "@noble/hashes/sha2";

export type Hex = string;
const enc = new TextEncoder();
export const utf8 = (s: string) => enc.encode(s);
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const unhex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));
export const concat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0; for (const x of a) { out.set(x, o); o += x.length; }
  return out;
};
export const b64u = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
export const unb64u = (s: string) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Canonical JSON: sorted keys, no whitespace, undefined dropped. Integers and strings only. */
export function canonical(x: unknown): string {
  if (x === null || typeof x === "boolean" || typeof x === "string") return JSON.stringify(x);
  if (typeof x === "number") {
    if (!Number.isSafeInteger(x)) throw new Error("only integers can be signed");
    return String(x);
  }
  if (Array.isArray(x)) return "[" + x.map((v) => canonical(v === undefined ? null : v)).join(",") + "]";
  if (typeof x === "object")
    return "{" + Object.keys(x as object).sort().filter((k) => (x as any)[k] !== undefined)
      .map((k) => JSON.stringify(k) + ":" + canonical((x as any)[k])).join(",") + "}";
  throw new Error("cannot canonicalise " + typeof x);
}

// ---------- content ----------
export type CiteTo = number | string; // post id, or "w:leviathan:13"
export interface Cite { to: CiteTo; s?: number; quote: string }
/** The deletable part. Everything a redaction must remove lives here, quotes included. */
export interface Body { title?: string; text: string; cites?: Cite[]; seen?: string[]; point?: string; author?: Author; lang?: string } // title: needed when a post starts a conversation. point: words from the one sentence of the text the author most wants answered. author: who the author says wrote it. lang: the language it's in, so a screen reader can pronounce it

/** A log entry by its number and its fingerprint. Signing one says which log is meant. */
export interface Head { id: number; fp: Hex }
/** The permanent part, signed by the author. Holds no text. */
export interface Envelope {
  v: 1; type: "post"; key: string;       // author's public key, base64url
  body: Hex;                              // sha256(salt || canonical(body))
  parent?: number; ps?: number;           // replying to, and which sentence
  cites?: [CiteTo, number?][];
  continues?: number | Hex;               // previous part: its id, or its body hash when a thread is sent at once
  replaces?: number;                      // author's revision of an earlier post
  concedes?: (number | [number, number])[]; // objections the author grants: a whole post, or one sentence of it
  head?: Head;                            // a recent log entry, usually the newest, so the signature is good in this log and nowhere else. Only the first test posts lack it
  at?: Record<string, Hex>;               // fingerprint of every post named above by number, so the signature can't be moved to a forum where that number is a different post
  seal?: Hex;                             // sealed commitment to a main key, opened by a later claim
  pen?: Hex;                              // a name for this one post, as sha256(its own salt || name). The name travels beside the body and can be removed alone
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
const arabic = (x: string) => (/^\d+$/.test(x) ? String(Number(x)) : /^(?:[ivx]|(?=..)c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))$/.test(x) ? String([...x].reduce((n, k, i) => n + (ROMAN[k]! < (ROMAN[x[i + 1] ?? ""] ?? 0) ? -1 : 1) * ROMAN[k]!, 0)) : x);
/** People write one chapter as 13, xiii, ch.13 and chapter-13. This is the one name for it: a number, with any smaller parts after a stop, like 3.26. Other parts (book-2, preface) keep their names, because the second book isn't the second chapter. */
export const partOf = (label: string): string => label.toLowerCase().replace(/^(?:chapter|chap|ch)(?:[.-]+(?=[\divxlc])|(?=\d))/, "").replace(/^[.-]+|[.-]+$/g, "").split(".").map(arabic).join(".");
/** What to call it in a sentence, or null for a name an author made up, which is their words and not ours. */
export const partName = (part: string): string | null => (/^\d+(\.\d+)*$/.test(part) ? `chapter ${part}` : /^(?:part|book|section|sect|sec|article|art|letter|volume|vol|act|canto|essay|no|page|p)[.-]?(?:\d+|[ivxlc]+)(?:[.-]\d+)*$|^(?:preface|introduction|conclusion|epilogue|prologue|appendix|dedication|foreword|afterword)$/.test(part) ? part.replace(/-/g, " ") : null);
/** What the permanent part says about citations: post and sentence, or just the work. */
export const citeTargets = (cites: Cite[]): [CiteTo, number?][] => cites.map((c) => (typeof c.to === "string" ? [c.to.split(":").slice(0, 2).join(":")] : c.s === undefined ? [c.to] : [c.to, c.s]));
export const bodyHash = (salt: Uint8Array, body: Body): Hex => hex(sha256(concat(salt, utf8(canonical(body)))));
export const sealFor = (mainKey: string, nonce: string): Hex => hex(sha256(utf8(`forum-seal-v1\n${mainKey}\n${nonce}`)));
/** Every post a signed envelope names by number. */
export const refsOf = (e: Pick<Envelope, "parent" | "cites" | "continues" | "replaces" | "concedes">): number[] =>
  [...new Set([e.parent, ...(e.cites ?? []).map((c) => c[0]), e.continues, e.replaces, ...(e.concedes ?? []).map((c) => (Array.isArray(c) ? c[0] : c))].filter((x): x is number => typeof x === "number"))];
/** Comes with a post and is the same for everyone. It depends on the salt, which isn't in the log, so having it means having the post. */
export const codeFor = (id: number, salt: Uint8Array, body: Hex): string => `${id}.${b64u(sha256(utf8(`forum-code-v1\n${b64u(salt)}\n${body}`))).slice(0, 10)}`;

// ---------- work: what a post costs ----------
/** Tied to one key, one text and a recent signed fingerprint of the log, so it can't be reused or stockpiled for long. A thread is its parts joined by a blank line. */
export const workSeed = (key: string, text: string, root: Hex): Uint8Array => sha256(utf8(`forum-work-v1\n${root}\n${key}\n${hex(sha256(utf8(text)))}`));
/** Part i is solved by a number n where scrypt("i:n", seed) starts low enough. One in `tries` numbers works. */
export const WORK = { N: 1024, r: 8, p: 1, length: 32 } as const;
export const workInput = (part: number, n: number) => utf8(`${part}:${n}`);
export const workOk = (h: Uint8Array, tries: number) => new DataView(h.buffer, h.byteOffset).getUint32(0) < 2 ** 32 / tries;
export interface Price { root: Hex; parts: number; tries: number }
export interface Work { root: Hex; n: number[] }

export const receiptLeaf = (code: string, body: Hex, key = ""): Hex => hex(sha256(utf8(`forum-view-v1\n${code}\n${body}\n${key}`)));
/** The form of an address that readers sign. Hosts re-encode queries in passing, so both sides decode first. */
export const signedPath = (path: string) => { try { return decodeURIComponent(path.replaceAll("+", " ")); } catch { return path; } };
export const signable = (kind: string, x: unknown) => utf8(`forum-${kind}-v1\n${canonical(x)}`);

/**
 * Sentence splitter. Citations refer to its numbering, so it can never change silently:
 * a new version needs a new name, and old posts keep the rules they were numbered by.
 */
export const SPLITTER = "s3"; // s1 is for plain text. s2 is Markdown (see markdown.ts), with s1 inside each paragraph. s3 is s2 with stops and quotation marks from more languages
export type Splitter = "s1" | "s2" | "s3";
const ABBR = /(?:\b(?:Mr|Mrs|Ms|Dr|St|Prof|Gen|Hon|Rev|Sr|Jr|vs|etc|viz|cf|al|ch|chap|vol|no|pp?|art|sec|ed|i\.e|e\.g|U\.S|U\.K)|\b[A-Z])\.$/i;
const S1 = /([.!?…]+["'”’)\]]*)(\s+)|([。！？]+[」』”’）]*\s*)|(\n\s*\n\s*)/g;
/** Stops that only end a sentence before a space, because they turn up inside words too: Urdu writes initials with ۔. Then the Armenian and Khmer ones. */
const SPACED = ".!?…‼⁇⁈⁉‽⸮۔։។៕";
/** Stops that end a sentence whatever follows: Chinese and Japanese, the Arabic question mark, the danda of Hindi, Bengali and others, Burmese, Ethiopic. */
const ALONE = "。！？؟।॥။።፧፨";
/** Marks that close along with the sentence. A « or “ straight after a stop is closing, in German or Danish. A space and then » is closing in French, but opening in German unless another space follows. */
const S3 = new RegExp(`([${SPACED}]+(?:["'”’“»«)\\]]|[ \\u00a0\\u202f]»(?=\\s|$))*)(\\s+)|([${SPACED}]*[${ALONE}][${SPACED}${ALONE}]*(?:[」』”’）)\\]»]|["'](?=\\s|$))*\\s*)|(\\n\\s*\\n\\s*)`, "g");
export const STOPS: Record<Splitter, string> = { s1: ".!?…", s2: ".!?…", s3: SPACED + ALONE };
export function split(text: string, by: Splitter = "s1"): string[] {
  const out: string[] = []; let start = 0;
  const s3 = by === "s3", re = new RegExp(s3 ? S3 : S1), on = s3 ? /[a-z,;،؛]/ : /[a-z,;]/; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length, upto = text.slice(start, m.index + (m[1]?.length ?? 0));
    const next = text[end];
    if (m[1] && !/\n\s*\n/.test(m[2]!) && (ABBR.test(upto) || (next && on.test(next)))) continue;
    if (s3 && m[3] && /[(（]/.test(text[m.index - 1] ?? "") && /[)）]/.test(m[3])) continue; // a doubt in brackets, (؟), isn't the end of anything
    if (text.slice(start, end).trim()) { out.push(text.slice(start, end)); start = end; }
  }
  if (text.slice(start).trim()) out.push(text.slice(start));
  else if (out.length && start < text.length) out[out.length - 1] += text.slice(start);
  return out; // joined, this is exactly the input
}
export const squash = (s: string) => s.replace(/\s+/g, " ").trim();

// ---------- Merkle tree (RFC 6962 shape) ----------
export const leafHash = (data: Uint8Array) => sha256(concat(new Uint8Array([0]), data));
export const nodeHash = (l: Uint8Array, r: Uint8Array) => sha256(concat(new Uint8Array([1]), l, r));
const split2 = (n: number) => { let k = 1; while (k * 2 < n) k *= 2; return k; };
export const EMPTY_ROOT = hex(sha256(new Uint8Array()));

/** Root of a full list of leaf hashes. Auditors use this; the server keeps nodes instead. */
export function rootOf(leaves: Uint8Array[]): Uint8Array {
  if (!leaves.length) return sha256(new Uint8Array());
  let row = leaves.slice(); // pair up, carrying an odd last node: same shape as RFC 6962
  while (row.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < row.length; i += 2) next.push(i + 1 < row.length ? nodeHash(row[i]!, row[i + 1]!) : row[i]!);
    row = next;
  }
  return row[0]!;
}
export type Range = (from: number, to: number) => Promise<Uint8Array>;
export async function inclusionProof(i: number, n: number, h: Range, base = 0): Promise<Uint8Array[]> {
  if (n <= 1) return [];
  const k = split2(n);
  return i < k ? [...(await inclusionProof(i, k, h, base)), await h(base + k, base + n)]
               : [...(await inclusionProof(i - k, n - k, h, base + k)), await h(base, base + k)];
}
export function verifyInclusion(leaf: Uint8Array, i: number, n: number, proof: Uint8Array[], root: Hex): boolean {
  const go = (i: number, n: number, p: Uint8Array[]): Uint8Array | null => {
    if (n <= 1) return p.length ? null : leaf;
    if (!p.length) return null;
    const k = split2(n), last = p[p.length - 1]!, rest = p.slice(0, -1);
    const sub = i < k ? go(i, k, rest) : go(i - k, n - k, rest);
    return sub && (i < k ? nodeHash(sub, last) : nodeHash(last, sub));
  };
  const r = i >= 0 && i < n ? go(i, n, proof) : null;
  return !!r && hex(r) === root;
}
export async function consistencyProof(m: number, n: number, h: Range): Promise<Uint8Array[]> {
  const sub = async (m: number, a: number, b: number, whole: boolean): Promise<Uint8Array[]> => {
    if (m === b - a) return whole ? [] : [await h(a, b)];
    const k = split2(b - a);
    return m <= k ? [...(await sub(m, a, a + k, whole)), await h(a + k, b)]
                  : [...(await sub(m - k, a + k, b, false)), await h(a, a + k)];
  };
  return m === 0 || m === n ? [] : sub(m, 0, n, true);
}
export function verifyConsistency(m: number, n: number, oldRoot: Hex, newRoot: Hex, proof: Uint8Array[]): boolean {
  if (m === n) return oldRoot === newRoot && !proof.length;
  if (m === 0) return !proof.length;
  if (m > n) return false;
  const p = proof.slice();
  const go = (m: number, n: number, whole: boolean): [Uint8Array, Uint8Array] | null => {
    if (m === n) { if (whole) return [unhex(oldRoot), unhex(oldRoot)]; const x = p.shift(); return x ? [x, x] : null; }
    const k = split2(n);
    if (m <= k) { const s = go(m, k, whole), r = p.shift(); return s && r ? [s[0], nodeHash(s[1], r)] : null; }
    const s = go(m - k, n - k, false), l = p.shift(); return s && l ? [nodeHash(l, s[0]), nodeHash(l, s[1])] : null;
  };
  const r = go(m, n, true);
  return !!r && !p.length && hex(r[0]) === oldRoot && hex(r[1]) === newRoot;
}

// ---------- keys ----------
export interface KeyPair { pub: string; priv: CryptoKey }
const ED = { name: "Ed25519" } as const;
/** A key from 32 secret bytes, so it can be saved, moved or made again. */
export async function keyFrom(seed: Uint8Array): Promise<KeyPair> {
  const der = concat(unhex("302e020100300506032b657004220420"), seed), full = await crypto.subtle.importKey("pkcs8", der as BufferSource, ED, true, ["sign"]);
  return { pub: b64u(unb64u((await crypto.subtle.exportKey("jwk", full)).x!)), priv: await crypto.subtle.importKey("pkcs8", der as BufferSource, ED, false, ["sign"]) };
}
/** The secret that claims a sealed post, worked out from the main key's secret bytes and the post's own key. Nothing needs saving per post. */
export async function claimNonce(seed: Uint8Array, postKey: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", seed as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", k, utf8(`forum-claim-v1\n${postKey}`) as BufferSource)));
}
export async function newKey(extractable = false): Promise<KeyPair> {
  const k = (await crypto.subtle.generateKey(ED, extractable, ["sign", "verify"])) as CryptoKeyPair;
  return { pub: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))), priv: k.privateKey };
}
const pubs = new Map<string, CryptoKey>();
export const sign = async (k: KeyPair, kind: string, x: unknown) =>
  b64u(new Uint8Array(await crypto.subtle.sign(ED, k.priv, signable(kind, x) as BufferSource)));
export async function verify(pub: string, kind: string, x: unknown, sig: string): Promise<boolean> {
  try {
    let k = pubs.get(pub);
    if (!k) {
      const raw = unb64u(pub); if (raw.length !== 32) return false;
      k = await crypto.subtle.importKey("raw", raw as BufferSource, ED, true, ["verify"]);
      if (pubs.size > 10_000) pubs.clear(); pubs.set(pub, k);
    }
    return await crypto.subtle.verify(ED, k, unb64u(sig) as BufferSource, signable(kind, x) as BufferSource);
  } catch { return false; }
}

// ---------- reacts: a working subset of LessWrong's palette ----------
export const REACTS = {
  none: "read it, nothing to add",
  agree: "agreed", disagree: "disagree", deny: "I deny this premise", changed: "changed my mind",
  strong: "strong argument", weak: "weak argument", missed: "missed the point",
  misreads: "misunderstands the position", addressed: "already addressed", why: "why? / citation?",
  examples: "examples?", clear: "clearly written", unclear: "difficult to parse", scholarship: "nice scholarship",
} as const;
export type React = keyof typeof REACTS;
