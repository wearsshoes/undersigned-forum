import { cfg } from "../../api/src/config";
/** What a preview answers with: the live forum's own replies to reads. It never passes on a post, a signature or a password. */
export async function live(r: Request): Promise<Response> {
  const u = new URL(r.url), no = (why: string) => Response.json({ ok: false, why }); if (r.method !== "GET" || /^\/(mcp|tick|check)\b/.test(u.pathname)) return no("this is a preview of the site, so nothing can be posted from it");
  const react = u.searchParams.get("r"); if (react) u.searchParams.set("r", `${react.split(":")[0]}:none`); // any react opens the replies, but this one shouldn't count
  const x = await fetch(`${cfg.site}/api${u.pathname}${u.search}`, { headers: { accept: "application/json" }, cache: "no-store" });
  if (/^\/(talks|p\/\d+\/(replies|backlinks))\b/.test(u.pathname) && x.ok) return Response.json(await fill(await x.json(), Number(u.searchParams.get("says")) || 0)); // TEMPORARY, see below
  const k = /^\/k\/([\w-]{43})$/.exec(u.pathname)?.[1]; if (k && !x.ok) return Response.json(await profile(k)); // TEMPORARY too
  return new Response(x.body, { status: x.status, headers: { "content-type": x.headers.get("content-type") ?? "application/json", "x-robots-tag": "noindex" } });
}

// TEMPORARY: drop this commit before merging. The live API doesn't have says= yet, nor who wrote each reply, so a preview works them out from the posts themselves.
import { units } from "@forum/core/markdown";
const had = new Map<number, Promise<any>>(), post = (id: number) => had.get(id) ?? (had.set(id, fetch(`${cfg.site}/api/p/${id}`, { headers: { accept: "application/json" } }).then((r) => r.json()).catch(() => ({}))), had.get(id)!);
const lines = (p: any): string[] => { const s = Object.values((p.s ?? {}) as Record<string, string>).join(""); return p.markup === "markdown" ? units(s).map((x) => x.text) : Object.values((p.s ?? {}) as Record<string, string>).map((x) => x.trim()); };
async function fill(r: any, says: number) {
  if (says) await Promise.all([...(r.talks ?? []), ...(r.posts ? [r] : [])].flatMap((t: any) => t.posts).map(async (x: any) => { if (!x.by || x.says) return; const p = await post(x.id), up = x.reply_to_s ? await post(x.reply_to) : undefined, out: string[] = []; if (!p.s) return; for (const l of lines(p).filter(Boolean)) { if (out.length && out.join(" ").length + l.length > says) break; out.push(l); } Object.assign(x, { t: p.t, says: out, on: up && lines(up)[x.reply_to_s - 1], concedes: p.concedes?.map((c: any) => (Array.isArray(c) ? c : [c, null])) }); }));
  await Promise.all((r.replies ?? r.backlinks ?? []).map(async (x: any) => { x.by ??= (await post(x.id)).by; })); return r;
}
/** Nor does it have pages for keys. */
async function profile(key: string) {
  const all: any[] = []; for (let id = 0, gone = 0; gone < 40 && id < 400; id += 20) { const ps = await Promise.all(Array.from({ length: 20 }, (_, i) => post(id + i))); for (const p of ps) { if (p.by === key && p.s) all.push(p); gone = p.id === undefined ? gone + 1 : 0; } }
  return { key, wrote: all.length, since: all[0]?.t, posts: all.reverse().map((p) => ({ id: p.id, by: p.by, start: `${lines(p).join(" ").slice(0, 80)}…`, replies: p.replies ?? 0, cited_by: p.cited_by ?? 0 })) };
}
