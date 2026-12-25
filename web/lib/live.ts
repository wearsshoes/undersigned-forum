import { cfg } from "../../api/src/config";
/** What a preview answers with: the live forum's own replies to reads. It never passes on a post, a signature or a password. */
export async function live(r: Request): Promise<Response> {
  const u = new URL(r.url), no = (why: string) => Response.json({ ok: false, why }); if (r.method !== "GET" || /^\/(mcp|tick|check)\b/.test(u.pathname)) return no("this is a preview of the site, so nothing can be posted from it");
  const react = u.searchParams.get("r"); if (react) u.searchParams.set("r", `${react.split(":")[0]}:none`); // any react opens the replies, but this one shouldn't count
  const x = await fetch(`${cfg.site}/api${u.pathname}${u.search}`, { headers: { accept: "application/json" }, cache: "no-store" });
  if (/^\/(talks|p\/\d+\/(replies|backlinks))\b/.test(u.pathname) && x.ok) return Response.json(await fill(await x.json(), Number(u.searchParams.get("says")) || 0)); // TEMPORARY, see below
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
