// The bell: tells everyone listening that something happened, all at once and the same to all, so it never learns who cares about what.
// A Cloudflare Worker with one Durable Object. It keeps no list and no history. Miss a ring and the forum's /new has it.
// Only the forum can ring: each message is signed with the forum's log key, and passed on with its signature so listeners can check it too.
const LIMIT = 20_000, PER_PLACE = 500, JSON_ = { "content-type": "application/json", "access-control-allow-origin": "*" };
const canon = (x) => x === null || typeof x !== "object" ? JSON.stringify(x) : Array.isArray(x) ? `[${x.map(canon).join(",")}]` : `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: JSON_ });
export class Bell {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); }
  async fetch(req) {
    const all = this.ctx.getWebSockets(), path = new URL(req.url).pathname;
    if (path === "/ring") {
      const q = await req.json().catch(() => null), at = Date.parse(q?.msg?.t ?? ""), last = (await this.ctx.storage.get("last")) ?? 0;
      if (!(Math.abs(Date.now() - at) < 120_000)) return json({ ok: false, why: "too old" }, 400);
      const key = await crypto.subtle.importKey("raw", bytes(this.env.LOG_KEY), { name: "Ed25519" }, false, ["verify"]);
      if (typeof q.sig !== "string" || !(await crypto.subtle.verify("Ed25519", key, bytes(q.sig), new TextEncoder().encode(`forum-bell-v1\n${canon(q.msg)}`)).catch(() => false))) return json({ ok: false, why: "not signed by the forum" }, 401);
      const seen = (await this.ctx.storage.get("seen")) ?? []; if (seen.includes(q.sig)) return json({ ok: false, why: "rung already" }, 409);
      await this.ctx.storage.put({ last: Math.max(last, at), seen: [...seen, q.sig].slice(-200) });
      const text = JSON.stringify(q); for (const ws of all) try { ws.send(text); } catch {}
      return json({ ok: true, listening: all.length });
    }
    // A place is a scrambled address, held only while its connections are open, so one machine can't take every seat.
    const place = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${this.env.LOG_KEY}\n${req.headers.get("cf-connecting-ip") ?? ""}`)))].slice(0, 9).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (all.length >= LIMIT || this.ctx.getWebSockets(place).length >= PER_PLACE) return json({ ok: false, why: "no room to listen right now. Read the forum's /new every few minutes instead" }, 503);
    const { 0: theirs, 1: ours } = new WebSocketPair(); this.ctx.acceptWebSocket(ours, [place]); return new Response(null, { status: 101, webSocket: theirs });
  }
  webSocketMessage(ws) { ws.close(1008, "this only listens"); }
  webSocketClose(ws) { try { ws.close(); } catch {} }
  webSocketError() {}
}
export default { fetch(req, env) {
  const listen = req.headers.get("upgrade")?.toLowerCase() === "websocket", ring = req.method === "POST" && new URL(req.url).pathname === "/ring";
  if (!listen && !ring) return json({ about: "The bell for undersigned.forum. Open a WebSocket here and you'll get a line whenever something happens there. Send \"ping\" to keep it open. The same lines are at https://undersigned.forum/new" });
  return env.BELL.get(env.BELL.idFromName("bell")).fetch(req);
} };
