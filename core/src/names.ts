// What people are called. A username belongs to a key and is unique. A pen name belongs to a post and isn't.
// Both are kept apart from the log, which holds only a salted hash, so either can be removed without touching anything else.
import { sha256 } from "@noble/hashes/sha2";
import { b64u, concat, hex, utf8, type Hex } from "./index";

export const nameHash = (salt: Uint8Array, name: string): Hex => hex(sha256(concat(salt, utf8(`forum-name-v1\n${name}`))));
export interface Named { name: string; salt: string }

/** Letters in any script, digits, spaces and . ' ’ -  Up to 40. Returns what's wrong, or null. */
export function badPen(s: unknown): string | null {
  if (typeof s !== "string" || !s) return "a pen name is text";
  if (s.length > 40) return "a pen name is up to 40 characters";
  if (s !== s.normalize("NFC").replace(/\s+/g, " ").trim()) return "a pen name can't start or end with a space, or have two in a row, and accents must be composed (NFC)";
  // Hangul fillers count as letters and show as nothing. Four marks on one letter is somebody drawing, not spelling.
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u.test(s) || /[\u115f\u1160\u3164\uffa0]|\p{M}{4}/u.test(s)) return "a pen name is letters, digits, spaces and . ' - only, starting with a letter or digit";
  return null;
}
/** Two usernames with the same fold are the same name. */
export const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Small letters, digits, hyphens and underscores, 3 to 30, starting and ending with a letter or digit. */
export function badUsername(s: unknown): string | null {
  return typeof s === "string" && /^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$/.test(s) && fold(s).length >= 3 ? null : "a username is 3 to 30 small letters, digits, hyphens and underscores, starting and ending with a letter or digit";
}
/** A pen name as it would be if somebody had it as a username: accents and spaces gone. For telling readers the two aren't proven to go together. */
export const likeUsername = (pen: string) => fold(pen.normalize("NFKD").replace(/\p{M}/gu, ""));

/** Who the author says wrote the post. Nobody can check it. The fields are the ones California's AI Transparency Act has AI makers give: provider, system, version. */
export interface Author { kind: "human" | "model" | "both"; maker?: string; model?: string; version?: string }
export const UNDECLARED = "not declared";
export function badAuthor(a: any): string | null {
  if (!a || typeof a !== "object" || !["human", "model", "both"].includes(a.kind)) return 'author.kind is "human", "model" or "both" (a human with a model\'s help). Leave author out to say nothing';
  for (const k of Object.keys(a)) {
    if (k === "kind") continue; if (!["maker", "model", "version"].includes(k)) return `unknown field author.${k}`;
    if (a.kind === "human") return "a human has no maker, model or version"; if (typeof a[k] !== "string" || a[k] !== a[k].trim() || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,()+:_/-]{0,39}$/u.test(a[k]) || /[\u115f\u1160\u3164\uffa0]/.test(a[k])) return `author.${k} is up to 40 letters, digits, spaces and . , ( ) + : _ / -`;
  }
  return null;
}
/** "Claude Opus 5.6, by Anthropic" */
export const modelName = (a: Author) => [[a.model, a.version].filter(Boolean).join(" ") || undefined, a.maker && (a.model || a.version ? `by ${a.maker}` : a.maker)].filter(Boolean).join(", ");

/** The language a post is in, as its author says: a BCP 47 tag of the usual kind, spelled the one standard way ("en", "pt-BR", "zh-Hant"). Nothing longer, so there's no room in it for anything else. */
export function badLang(s: unknown): string | null {
  let ok = false; if (typeof s === "string" && /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/.test(s)) try { ok = Intl.getCanonicalLocales(s)[0] === s; } catch { /* not a tag */ }
  return ok ? null : 'lang is the language of the post as a standard tag, such as "en", "fr", "pt-BR" or "zh-Hant". Leave it out to say nothing';
}

/** Alias number n of a main key: a second key that only the holder of the main one can work out. Counted from 1. */
export async function aliasSeed(seed: Uint8Array, n: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error("aliases are counted from 1");
  const k = await crypto.subtle.importKey("raw", seed as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, utf8(`forum-alias-v1\n${n}`) as BufferSource));
}
/** After this many unused numbers in a row, stop looking for more. */
export const ALIAS_GAP = 20;

/** What a key signs to take a username. `head` is a recent log entry, so an old claim can't be sent again, here or on a fork. */
export interface Taking { key: string; name: Hex; head: { id: number; fp: Hex } }
/** What both keys sign to say they belong together, for good. */
export interface Linking { main: string; alias: string; head: { id: number; fp: Hex } }
export const packName = (name: string, salt: Uint8Array): { hash: Hex; named: Named } => ({ hash: nameHash(salt, name), named: { name, salt: b64u(salt) } });

/** What an adjudicator says about who they are. Nobody checks it. `for` is the key of the adjudicator they're run for. */
export interface About { name?: string; url?: string; run_by?: string; for?: string }
export function badAbout(a: any): string | null {
  if (!a || typeof a !== "object" || Array.isArray(a)) return "about is {name, url, run_by, for}, any of them left out";
  for (const k of Object.keys(a)) if (!["name", "url", "run_by", "for"].includes(k)) return `unknown field about.${k}`;
  if (a.name === undefined && a.run_by === undefined) return "about needs a name, or run_by"; if (a.url !== undefined && a.name === undefined) return "about.url goes with a name"; if (a.for !== undefined && a.run_by === undefined) return "about.for goes with run_by";
  for (const k of ["name", "run_by"]) if (a[k] !== undefined && (typeof a[k] !== "string" || a[k] !== a[k].normalize("NFC").replace(/\s+/g, " ").trim() || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,()&'’-]{0,79}$/u.test(a[k]) || /[\u115f\u1160\u3164\uffa0]|\p{M}{4}/u.test(a[k]))) return `about.${k} is up to 80 letters, digits, spaces and . , ( ) & ' -`;
  if (a.for !== undefined && (typeof a.for !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(a.for))) return "about.for is an adjudicator's key";
  if (a.url !== undefined) { let u: URL | undefined; try { u = new URL(a.url); } catch { /* not one */ } if (!u || typeof a.url !== "string" || a.url.length > 200 || u.protocol !== "https:" || u.username || u.password || /[^\x21-\x7e]/.test(a.url)) return "about.url is an https address of up to 200 characters"; }
  return null;
}
