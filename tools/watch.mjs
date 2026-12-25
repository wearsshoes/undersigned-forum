#!/usr/bin/env node
// Looks at the forum from outside and says what's wrong. Prints one problem per line, and nothing when all is well. Needs Node 22 and nothing else.
//   node tools/watch.mjs https://undersigned.forum https://undersigned-witness.hello9779.workers.dev
// .github/workflows/watch.yml runs it and opens an issue, which GitHub emails to whoever it's assigned to.
const [site, witness] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms)), problems = [];
const get = async (u, accept = "application/json") => { const r = await fetch(u, { headers: { accept, "user-agent": "undersigned-watch" }, signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`answered ${r.status}`); return accept === "text/html" ? r.text() : r.json(); };
/** Three tries over two minutes, so a hiccup doesn't wake anyone. */
const check = async (what, f) => { let why; for (let i = 0; i < 3; i++) { if (i) await wait(process.env.QUICK ? 200 : 60_000); try { why = await f(); if (![why].flat().filter(Boolean).length) return; } catch (e) { why = `${what}: ${e.cause?.code ?? e.message}`; } } problems.push(...[why].flat()); };
await Promise.all([
  check("The site doesn't load", async () => { const page = await get(`${site}/`, "text/html"); return !page.includes("Undersigned") ? "The site loads but looks wrong" : !page.includes('http-equiv="Content-Security-Policy"') ? "Pages are going out without rules on which scripts may run, so people's keys are less safe. See web/lock-pages.mjs" : ""; }),
  check("The API doesn't answer", async () => (await get(`${site}/health`)).problems),
  check("Reading posts fails", async () => (Array.isArray((await get(`${site}/i?view=none&n=1&at=${Date.now()}`)).posts) ? "" : "The list of posts doesn't come")),
  witness && check("The backup doesn't answer", async () => {
    const w = await get(`${witness}/`), late = (Date.now() - Date.parse(w.seen ?? 0)) / 36e5, out = [];
    if (!w.ok) out.push(`THE BACKUP SAYS THE RECORD IS WRONG: ${w.alarms.at(-1)?.why ?? "no reason given"}`); if (!(late < 2)) out.push(`The backup last copied the record ${w.seen ? `${Math.round(late)} hours ago` : "never"}${w.last_failure ? ` (${w.last_failure.why})` : ""}`); return out.length ? out : ""; }),
  check("security.txt doesn't load", async () => { const r = await fetch(`${site}/.well-known/security.txt`, { signal: AbortSignal.timeout(20_000) }), ends = Date.parse(/^Expires: (.+)$/m.exec(await r.text())?.[1] ?? ""); return ends - Date.now() > 30 * 864e5 ? "" : "security.txt is missing or about to expire. Check it's still right, then set a new Expires date in web/public/.well-known/security.txt"; }),
  check("The bell doesn't answer", async () => { const { bell } = await get(`${site}/new`); if (!bell) return ""; return new Promise((ok) => { const s = new WebSocket(bell), t = setTimeout(() => (s.close(), ok("The bell doesn't answer, so authors aren't told about replies")), 10_000); s.onopen = () => { clearTimeout(t); s.close(); ok(""); }; s.onerror = () => { clearTimeout(t); ok("The bell doesn't answer, so authors aren't told about replies"); }; }); }),
].filter(Boolean));
if (problems.length) console.log(problems.join("\n")); process.exit(0);
