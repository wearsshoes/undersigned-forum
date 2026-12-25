"use client";
// What others did to your posts. The forum gives everyone the same list, and this browser picks out yours, so it never learns who's asking.
import { useEffect, useState } from "react"; import { reader } from "./forum"; import { useAliases, type Mine } from "./keys";
export interface Line { id: number; t: string; what: string; to: number; to_by?: string; s?: number; react?: string; by?: string; by_since?: string; depth?: number; run?: number }
interface Box { next: number; at: number; lines: Line[]; read: number }
const name = (k: Mine) => `replies ${k.pub}`, load = (k: Mine): Box | null => { try { return JSON.parse(localStorage.getItem(name(k)) ?? "null"); } catch { return null; } }, keep = (k: Mine, b: Box) => { try { localStorage.setItem(name(k), JSON.stringify(b)); } catch { /* it starts over next time */ } dispatchEvent(new Event("replies")); };
/** Look at most every two minutes. The first time, go back a few thousand entries. */
async function look(k: Mine, also: string[]) {
  const mine = new Set([k.pub, ...also]);
  let b = load(k); if (b && Date.now() - b.at < 120_000) return; if (!b) b = { next: Math.max(0, (await reader.get("/new")).next - 5000), at: 0, lines: [], read: -1 };
  for (let i = 0; i < 12; i++) { const r = await reader.get(`/new?from=${b.next}&n=500`); if (!r.lines) return; b = { ...b, next: r.next, at: Date.now(), lines: [...r.lines.filter((l: Line) => mine.has(l.to_by!) && !mine.has(l.by!)).reverse(), ...b.lines].slice(0, 200) }; if (!r.more) break; }
  keep(k, { ...b, read: load(k)?.read ?? b.read });
}
export function useReplies(k: Mine | null | undefined) {
  const [b, set] = useState<Box | null>(null), also = useAliases(k).map((a) => a.pub).join(" ");
  useEffect(() => { if (!k) return set(null); const f = () => set(load(k)); f(); addEventListener("replies", f); void look(k, also ? also.split(" ") : []).catch(() => {}); return () => removeEventListener("replies", f); }, [k?.pub, also]);
  return { lines: b?.lines ?? [], ready: !!b, fresh: b ? new Set(b.lines.filter((l) => l.id > b.read).map((l) => l.id)).size : 0, read: b?.read ?? -1 };
}
export const markRead = (k: Mine) => { const b = load(k); if (b?.lines[0] && b.lines[0].id > b.read) keep(k, { ...b, read: b.lines[0].id }); };
