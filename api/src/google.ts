// Once a day, ask Google what became of each page we let it list: kept, read and refused, or not looked at yet. A growing share of refusals is the only early sign that Google thinks less of the site.
// It's for the people running the forum. It never decides what's shown or listed, or Google would be the adjudicator.
import { b64u, utf8 } from "@forum/core";
import { cfg, sql } from "./config";
import { listed } from "./search";

const host = () => new URL(cfg.site).hostname, property = () => `sc-domain:${host()}`;
const READ = "https://www.googleapis.com/auth/webmasters.readonly", JOIN = "https://www.googleapis.com/auth/siteverification https://www.googleapis.com/auth/webmasters";
class Trouble extends Error {}
/** A pass for an hour, from the key file Google gives a service account. */
async function pass(scope: string): Promise<string> {
  let k: any; try { k = JSON.parse(cfg.google.key); if (!k.client_email || !k.private_key) throw 0; } catch { throw new Trouble("GOOGLE_KEY isn't the key file Google gave"); }
  const uri = k.token_uri ?? "https://oauth2.googleapis.com/token", now = Math.floor(Date.now() / 1000), part = (o: object) => b64u(utf8(JSON.stringify(o)));
  const der = Buffer.from(k.private_key.replace(/-----[^-]+-----|\s/g, ""), "base64"), key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]).catch(() => { throw new Trouble("GOOGLE_KEY isn't the key file Google gave"); });
  const claim = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: k.client_email, scope, aud: uri, iat: now, exp: now + 3600 })}`, sig = b64u(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(claim))));
  const r = await fetch(uri, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claim}.${sig}` }), signal: AbortSignal.timeout(20_000) }), x = (await r.json().catch(() => ({}))) as any;
  if (!x.access_token) throw new Trouble(`Google didn't accept GOOGLE_KEY: ${x.error ?? r.status}`); return x.access_token;
}
const call = (token: string, method: string, url: string, body?: object) => fetch(url, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
/** Search Console has refused to add new service accounts as users since April 2026. So ours shows that it controls the domain, the way a person does: with a record in its DNS. */
async function join() {
  const t = await pass(JOIN), site = { type: "INET_DOMAIN", identifier: host() }, at = `${cfg.google.accounts}/siteVerification/v1`;
  if (!(await call(t, "POST", `${at}/webResource?verificationMethod=DNS_TXT`, { site })).ok) {
    const r = (await (await call(t, "POST", `${at}/token`, { verificationMethod: "DNS_TXT", site })).json().catch(() => ({}))) as any;
    throw new Trouble(r.token ? `Google needs a TXT record on ${host()}: ${r.token}` : `Google won't say how to prove the site is ours: ${r.error?.message ?? "no reason given"}`);
  }
  const r = await call(t, "PUT", `${cfg.google.accounts}/webmasters/v3/sites/${encodeURIComponent(property())}`); if (!r.ok) throw new Trouble(`Google won't add the site: it answered ${r.status}`);
}
export type Fate = "kept" | "refused" | "waiting" | "other";
/** Google's words, in ours. "refused" is a page it read and chose not to keep. "other" is one it read and left out for a reason that isn't about quality, such as seeing it before it could be listed. */
export const fate = (r: any): Fate => r?.verdict === "PASS" ? "kept" : /^crawled\W.*not indexed/i.test(r?.coverageState ?? "") || r?.pageFetchState === "SOFT_404" ? "refused" : r?.lastCrawlTime ? "other" : "waiting";

const PAGES = ["", "/about", "/privacy", "/accessibility", "/log"], DAILY = 1900; // Google answers 2,000 a day
/** Ask about as many pages as there's time for, those asked longest ago first. */
export async function look(ms: number): Promise<{ ok: boolean; why?: string; asked?: number; left?: number }> {
  if (!cfg.google.key) return { ok: true, why: "no GOOGLE_KEY, so Google isn't asked" };
  const end = Date.now() + ms, say = (why: string | null) => sql`insert into meta (k, v) values ('google', ${sql.json({ why, t: new Date().toISOString() })}) on conflict (k) do update set v = excluded.v`;
  try {
    const posts = cfg.testing ? [] : (await listed(undefined, 1e6)).map((p) => p.id), all = [...PAGES.map((path) => ({ path, post: null as number | null })), ...posts.map((id) => ({ path: `/p/${id}`, post: id as number | null }))];
    await sql`delete from google where not (path = any(${all.map((x) => x.path)}))`; // removed, or banned since
    const asked = new Map((await sql`select path, t from google`).map((r) => [r.path as string, Number(r.t)])), todo = all.sort((a, b) => (asked.get(a.path) ?? 0) - (asked.get(b.path) ?? 0)).slice(0, DAILY);
    let token = await pass(READ), n = 0, stop = false; const ask = (path: string) => call(token, "POST", `${cfg.google.search}/v1/urlInspection/index:inspect`, { inspectionUrl: `${cfg.site}${path || "/"}`, siteUrl: property(), languageCode: "en-US" });
    if ((await ask("")).status === 403) { await join(); token = await pass(READ); const r = await ask(""); if (!r.ok) throw new Trouble(`Google answered ${r.status} after we proved the site is ours. It may need a day`); }
    const one = async () => { for (let x; !stop && Date.now() < end && (x = todo.shift()); ) {
      const r = await ask(x.path).catch(() => null); if (r?.status === 429) { stop = true; return; } if (!r?.ok) continue; // that's all for today, or a hiccup on one page
      const s = ((await r.json()) as any).inspectionResult?.indexStatusResult; if (!s) continue; n++;
      await sql`insert into google ${(sql as any)({ path: x.path, post: x.post, fate: fate(s), said: String(s.coverageState ?? "").slice(0, 200), read: s.lastCrawlTime ?? null })} on conflict (path) do update set fate=excluded.fate, said=excluded.said, read=excluded.read, t=now()`;
    } };
    await Promise.all(Array.from({ length: 10 }, one)); if (!n) throw new Trouble("Google didn't answer about a single page");
    await sql`insert into google_days (day, kept, refused, waiting, other) select (now() at time zone 'utc')::date, count(*) filter (where fate='kept'), count(*) filter (where fate='refused'), count(*) filter (where fate='waiting'), count(*) filter (where fate='other') from google where post is not null
      on conflict (day) do update set kept=excluded.kept, refused=excluded.refused, waiting=excluded.waiting, other=excluded.other`;
    await say(null); return { ok: true, asked: n, left: todo.length };
  } catch (e) { const why = e instanceof Trouble ? e.message : "it broke on our side"; if (!(e instanceof Trouble)) console.error("google", e); await say(why).catch(() => {}); return { ok: false, why }; }
}
/** For the alarm. Quiet about a new site, where refusals are normal, and loud about a jump. */
export async function worries(): Promise<string[]> {
  if (!cfg.google.key || !(await sql`select to_regclass('public.google_days') t`)[0]!.t) return [];
  const out: string[] = [], [m] = await sql`select v from meta where k='google'`; if (m?.v.why) out.push(`the daily look at Google didn't work: ${m.v.why}`); else if (m && Date.now() - Date.parse(m.v.t) > 50 * 36e5) out.push("Google hasn't been asked about our pages for two days");
  const days = await sql`select kept, refused, refused::float8 / (kept + refused) share from google_days where day > (now() at time zone 'utc')::date - 15 and kept + refused >= 20 order by day`, a = days[0], b = days.at(-1);
  if (a && b && b.share >= 0.3 && b.share - a.share >= 0.2) out.push(`Google now refuses ${Math.round(b.share * 100)}% of the posts it has read, up from ${Math.round(a.share * 100)}% two weeks ago. Spam may be getting through: see tools/google.ts`);
  return out;
}
/** For the people running the forum: how the posts each adjudicator lets through have fared. */
export async function report() {
  const by = new Map((await listed(undefined, 1e6)).map((p) => [p.id, p.by])), rows = await sql`select path, post, fate, said, read, t from google order by post desc nulls first`, [m] = await sql`select v from meta where k='google'`;
  const who = new Map<string, Record<string, number>>(); for (const r of rows) for (const name of r.post === null ? [] : by.get(r.post) ?? []) { const x = who.get(name) ?? { let_through: 0, kept: 0, refused: 0, waiting: 0, other: 0, refused_and_nobody_else_let_through: 0 }; x.let_through!++; x[r.fate]!++; if (r.fate === "refused" && by.get(r.post)!.length === 1) x.refused_and_nobody_else_let_through!++; who.set(name, x); }
  return { ok: true, last: m?.v ?? null, pages: rows.filter((r) => r.post === null).map((r) => ({ page: r.path || "/", fate: r.fate, google_says: r.said, read: r.read })), adjudicators: Object.fromEntries(who), refused: rows.filter((r) => r.post !== null && r.fate === "refused").slice(0, 200).map((r) => ({ post: r.post, let_through_by: by.get(r.post) ?? [], google_says: r.said })), days: await sql`select day::text, kept, refused, waiting, other from google_days order by day desc limit 60` };
}
