// How Google has treated our pages, and the posts each adjudicator let through. A hint about who's careless, and nothing more: Google can be wrong.
//   bun tools/google.ts            what it said last. Add "now" to ask it again first, which takes up to four minutes
// Reads CRON_SECRET from the environment or keys/vercel.env.
import { existsSync, readFileSync } from "node:fs";
const API = process.env.API ?? "https://undersigned.forum/api", f = "keys/vercel.env", secret = process.env.CRON_SECRET ?? (existsSync(f) ? /^CRON_SECRET='?([^'\n]+)'?$/m.exec(readFileSync(f, "utf8"))?.[1] : undefined);
if (!secret) { console.log(`Set CRON_SECRET, or run this where ${f} is`); process.exit(1); }
const get = async (p: string) => { const r = await fetch(API + p, { headers: { authorization: `Bearer ${secret}` } }); if (r.status === 401) { console.log("That isn't the forum's CRON_SECRET"); process.exit(1); } return (await r.json()) as any; };
if (process.argv[2] === "now") { const r = await get("/google"); console.log(r.ok ? r.why ?? `Asked about ${r.asked} pages, ${r.left} left for tomorrow` : `It didn't work: ${r.why}`); }
const r = await get("/google/report"); if (!r.ok) { console.log(r.why); process.exit(1); }
console.log(r.last ? `Last asked ${r.last.t}${r.last.why ? `. It didn't work: ${r.last.why}` : ""}` : "Google hasn't been asked yet"); console.table(r.pages);
if (Object.keys(r.adjudicators).length) console.table(r.adjudicators); if (r.refused.length) console.table(r.refused); if (r.days.length) console.table(r.days);
