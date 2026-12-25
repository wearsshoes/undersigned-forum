import { cfg } from "../../api/src/config";
/** What a preview answers with: the live forum's own replies to reads. It never passes on a post, a signature or a password. */
export async function live(r: Request): Promise<Response> {
  const u = new URL(r.url), no = (why: string) => Response.json({ ok: false, why }); if (r.method !== "GET" || /^\/(mcp|tick|google|check)\b/.test(u.pathname)) return no("this is a preview of the site, so nothing can be posted from it");
  const react = u.searchParams.get("r"); if (react) u.searchParams.set("r", `${react.split(":")[0]}:none`); // any react opens the replies, but this one shouldn't count
  const x = await fetch(`${cfg.site}/api${u.pathname}${u.search}`, { headers: { accept: "application/json" }, cache: "no-store" });
  const words = (await x.text()).replace(/"adjudicator(s?)":/g, '"curator$1":'); // what the live forum still says until this goes live. Take it out after that
  return new Response(words, { status: x.status, headers: { "content-type": x.headers.get("content-type") ?? "application/json", "x-robots-tag": "noindex" } });
}
