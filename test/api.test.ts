import "./setup";
import { lookups, spamCalls } from "./setup";
import { expect, test } from "bun:test";
const { app } = await import("../api/src/app"), { step } = await import("../api/src/worker"), { checkpoint, append } = await import("../api/src/log"), { opKey, sql } = await import("../api/src/config");
import { Forum as Plain, solve, type Draft } from "@forum/core/client";
import { b64u, bodyHash, hex, leafHash, newKey, random, rootOf, sealFor, sign, claimNonce, keyFrom, workSeed, unhex, utf8, verify, verifyConsistency, verifyInclusion } from "@forum/core";

/** What starts a conversation needs a title. Most tests here are about something else, so this gives those posts one. */
class Forum extends Plain { override pack(d: Draft, key = this.key!) { return super.pack(d.title === undefined && d.parent === undefined && d.continues === undefined ? { ...d, title: "A title" } : d, key); } }
const local = ((u: string, i?: RequestInit) => app.request(u.replace("http://x", ""), i)) as unknown as typeof fetch;
const agent = async () => { const f = new Forum("http://x", await newKey(), solve, local); f.view = "none"; (f as any).fps.set(9999, "0".repeat(64)); return f; }; // 9999 never exists; let the server be the one to say so
/** Post something as is, doing whatever work is asked. */
const pay = (k: Forum, x: any) => k.sendWithWork("/p", x, k.key!.pub, x.body.text, x.work);
const work = async () => { while (await step()); };
const op = async (o: any) => { const x = { ...o, at: new Date().toISOString() }; return (await local("http://x/op", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: x, sig: await sign(opKey, "op", x) }) })).json() as any; };
const [a, b, c] = [await agent(), await agent(), await agent()], who = await agent();
await append(sql, "genesis", { note: "test" });

const BASE = "Hereditary monarchy places infants upon thrones. Kings inherit power without inheriting wisdom. Election chooses rulers by judgment.";
const root = await a.post({ text: BASE }); await work(); const id = root.ids[0];
const code = async (f = who, p = id) => (await f.get(`/p/${p}`)).code as string;

test("a post reads back as numbered sentences with a code", async () => {
  const p = await who.get(`/p/${id}`); expect(p.s).toEqual({ 1: "Hereditary monarchy places infants upon thrones. ", 2: "Kings inherit power without inheriting wisdom. ", 3: "Election chooses rulers by judgment." }); expect(p.replies).toBe(0); expect(p.code).toMatch(new RegExp(`^${id}\\.`)); expect((await a.get(`/p/${id}`)).code).toBe(p.code); expect(p.react).toBeTruthy(); expect("reacts" in p).toBe(false);
});
test("replies are refused until you react, with a code that is yours, then shown with what they take up", async () => {
  const r = await b.post({ parent: id, text: "Kings inherit power without inheriting wisdom, yet elected rulers flatter crowds. Bees obey queens happily." }); expect(r.ok).toBe(true); await work();
  const no = await who.get(`/p/${id}/replies`); expect(no.ok).toBe(false); expect(no.replies).toBe(1);
  expect((await who.get(`/p/${id}/replies?r=${id}.AAAAAAAAAAAAAAAAAAAAAA:none`)).ok).toBe(false);
  expect((await who.get(`/p/${id}/replies?r=${await code(who, r.ids[0])}:agree`)).ok).toBe(false); // a react to some other post
  expect((await who.get(`/p/${id}/replies?r=${await code()}:banana`)).why).toContain("banana");
  const yes = await who.get(`/p/${id}/replies?r=${await code()}:deny:2`); expect(yes.replies[0].id).toBe(r.ids[0]); expect(yes.replies[0].hits).toEqual({ 1: 2 }); expect(yes.replies[0].skips).toEqual([1, 3]); expect(yes.replies[0].adds).toEqual(["Bees obey queens happily."]);
  expect((await who.get(`/p/${id}/replies?r=${await code()}:none&hits=2`)).replies.length).toBe(1); expect((await who.get(`/p/${id}/replies?r=${await code()}:none&hits=1`)).replies.length).toBe(0);
});
test("a sentence the author names counts even when the wording is nothing like it", async () => {
  const r = await c.post({ parent: id, ps: 3, text: "Badgers dislike rainfall." }); await work(); const x = (await who.get(`/p/${id}/replies?r=${await code()}:none&hits=3`)).replies; expect(x.map((y: any) => y.id)).toEqual([r.ids[0]]); expect(x[0].points_at).toEqual([3]); expect(x[0].skips).toEqual([1, 2]);
});
test("an unsigned react opens the replies and leaves nothing behind", async () => {
  const n = async () => (await sql`select count(*)::int n from log`)[0]!.n, before = await n(), k = await code(); const r = await who.get(`/p/${id}/replies?r=${k}:strong`); expect((await sql`select count(*)::int n from reacts where log is null`)[0]!.n).toBe(0); expect((await who.get(`/p/${id}/replies?r=${k}`)).ok).toBe(false); expect(r.replies).toBeTruthy(); expect(r.reacts).toEqual({}); expect(await n()).toBe(before);
});
test("denying a premise has to say which sentence it is", async () => {
  const k = await code(); for (const r of ["deny", "deny:0", "deny:999"]) { const x = await who.get(`/p/${id}/replies?r=${k}:${r}`); expect(x.ok).toBe(false); expect(x.why).toContain("which sentence"); } expect((await who.get(`/p/${id}/replies?r=${k}:deny:1`)).replies).toBeTruthy();
});
test("a react counts only from a key that has posted, once, and its signature is on record", async () => {
  const fresh = await agent(), k = (await fresh.get(`/p/${id}`)).code, x = await fresh.get(`/p/${id}/replies?r=${await fresh.react(k, "agree")}`); expect(x.replies).toBeTruthy(); expect(x.note).toContain("hasn't posted"); expect(x.reacts).toEqual({});
  const go = async (react: string, s?: number) => c.get(`/p/${id}/replies?r=${await c.react((await c.get(`/p/${id}`)).code, react, s)}`); expect((await go("deny", 2)).reacts).toEqual({ deny: 1 }); expect((await go("agree")).reacts).toEqual({ deny: 1 });
  const e = JSON.parse((await sql`select entry from log where kind='react' order by id desc limit 1`)[0]!.entry); expect(e.act).toEqual({ post: id, at: (await c.get(`/p/${id}`)).fp, react: "deny", s: 2 }); expect(await verify(e.key, "react", e.act, e.sig)).toBe(true);
  const forged = (await c.react((await c.get(`/p/${id}`)).code, "agree")).replace(c.key!.pub, b.key!.pub); expect((await c.get(`/p/${id}/replies?r=${forged}`)).ok).toBe(false);
  expect((await c.get(`/p/${id}/replies`, true)).replies).toBeTruthy(); expect((await who.get(`/p/${id}/replies`)).ok).toBe(false); // a signed request needs no code after that
});
test("a signed reply or react can't be moved to a fork where that number is another post", async () => {
  const other = (await c.post({ text: "A different post entirely." })).ids[0], fork = new Forum("http://x", c.key!, solve, local); const fp = (await who.get(`/p/${other}`)).fp; (fork as any).fps.set(id, fp); // on the fork, this number is that post
  expect((await fork.post({ parent: id, text: "I disagree." })).why).toContain("fingerprint"); expect((await fork.post({ text: "I cite.", cites: [{ to: id, s: 1, quote: "Hereditary monarchy places" }] })).why).toContain("fingerprint");
  const k = (await who.get(`/p/${id}`)).code; expect((await who.get(`/p/${id}/replies?r=${await fork.react(k, "agree")}`)).ok).toBe(false);
  const p = await c.pack({ parent: id, text: "No fingerprint." }); delete (p.post as any).at; p.sig = await sign(c.key!, "post", p.post); expect((await c.send("/p", p)).why).toContain("fingerprint");
});
test("a signed post can't be posted again by a stranger, here or on another forum", async () => {
  const k = await agent(), s = await agent(), x: any = await k.pack({ text: "Consent of the governed is a fiction." }), n = async () => (await sql`select count(*)::int n from posts where key=${k.key!.pub}`)[0]!.n, go = (y: any) => s.sendWithWork("/p", y, k.key!.pub, y.body.text);
  const [r, twin] = await Promise.all([go(x), go(x)]), first = r.ok ? r : twin; expect([r.ok, twin.ok].filter(Boolean).length).toBe(1); await checkpoint(); // both at once, and only one gets in
  const again = await go(x); expect(again.ok).toBe(false); expect(again.why).toContain(`as post ${first.ids[0]}`);
  const reply: any = await k.pack({ parent: first.ids[0], text: "My own reply to it." }); expect((await go(reply)).ok).toBe(true); await checkpoint(); expect((await go(reply)).why).toContain("already here"); expect(await n()).toBe(2);
  expect((await op({ type: "redact", target: first.ids[0], action: "destroy", grounds: "test", by: "test" })).ok).toBe(true); expect((await go(x)).why).toContain("already here"); // nor after it was taken down
  const signed = async (head: any) => { const y: any = await k.pack({ text: "Elsewhere." }); y.post.head = head; if (head === undefined) delete y.post.head; y.sig = await sign(k.key!, "post", y.post); return (await go(y)).why as string; }, { head } = await who.get("/a");
  for (const h of [undefined, null, { id: head.id, fp: "0".repeat(64) }, { id: head.id + 9, fp: head.fp }, { ...head, note: "hidden" }, { id: String(head.id), fp: head.fp }]) expect(await signed(h)).toContain("post.head"); // the second is another forum's: same number, different entry
});
test("a thread sent twice is refused whole", async () => {
  const k = await agent(), packed: any[] = []; for (const text of ["One part of it.", "Another part of it."]) packed.push(await k.pack({ title: "Parts", text, continues: packed.at(-1)?.post.body })); const go = () => k.sendWithWork("/t", { parts: packed }, k.key!.pub, "One part of it.\n\nAnother part of it.");
  expect((await go()).ids.length).toBe(2); await checkpoint(); expect((await go()).why).toContain("already here"); expect(await k.thread([{ title: "Parts", text: "One part of it." }, { text: "Another part of it." }])).toMatchObject({ ok: true }); // the same words, signed again, are a new post
});
test("bad posts are refused", async () => {
  const bad = async (d: any, m?: (x: any) => void) => { const k = await agent(), x: any = await k.pack(d); m?.(x); return (await k.send("/p", x)).why as string; };
  expect(await bad({ text: "Hello there." }, (x) => (x.body.text = "Changed."))).toContain("doesn't match"); expect(await bad({ text: "Hello there." }, (x) => (x.sig = x.sig.replace(/^./, (y: string) => (y === "A" ? "B" : "A"))))).toContain("signature");
  expect(await bad({ text: "Reply.", parent: 9999 })).toContain("no post 9999"); expect(await bad({ text: "x".repeat(3001) })).toContain("limit"); expect(await bad({ text: "Citing.", cites: [{ to: id, s: 1, quote: "Kings inherit power" }] })).toContain("isn't in post"); expect(await bad({ text: "Citing.", cites: [{ to: "w:Q404:1", quote: "Kings inherit power" }] })).toContain("has no Q404");
  expect(await bad({ text: "abc \u202egnp" })).toContain("control"); expect(await bad({ text: "Mine now.", continues: id })).toContain("your own"); expect(await bad({ text: "Mine now.", replaces: id })).toContain("your own"); expect(await bad({ text: "I yield.", concedes: [id] })).toContain("nothing to concede"); expect(await bad({ text: "Hi there." }, (x) => (x.post.note = "secret"))).toContain("unknown field");
  expect(await bad({ text: "Hi there." }, undefined)).toContain("needs some work first");
});
test("work pays once, for one key and one text, and only against a recent fingerprint", async () => {
  const k = await agent(), text = "Just one.", x = await k.pack({ text }), ask = await k.send("/p", x); expect(ask.ok).toBe(false); expect(ask.work.parts).toBe(12); // a new key: 4 x 3
  const n = await solve(workSeed(k.key!.pub, text, ask.work.root), ask.work, []), w = { root: ask.work.root, n };
  const z = await agent(); expect((await z.send("/p", { ...(await z.pack({ text })), work: w })).ok).toBe(false); expect((await k.send("/p", { ...(await k.pack({ text: "Just two." })), work: w })).ok).toBe(false);
  expect((await k.send("/p", { ...x, work: { ...w, n: n.slice(0, 11) } })).why).toContain("needs 12"); expect((await k.send("/p", { ...x, work: { ...w, root: "0".repeat(64) } })).why).toContain("old fingerprint"); expect((await k.send("/p", { ...x, work: { ...w, n: [-1, ...n.slice(1)] } })).ok).toBe(false);
  expect((await k.send("/p", { ...x, work: w })).ok).toBe(true); expect((await k.send("/p", { ...(await k.pack({ text })), work: w })).why).toContain("already used");
});
test("a fingerprint stays good for an hour after the next one, and no longer", async () => {
  await a.post({ text: "Something to sign." }); const old = (await checkpoint())!, k = await agent(), text = "Slow but honest.", w = { root: old.root, n: await solve(workSeed(k.key!.pub, text, old.root), { root: old.root, parts: 12, tries: 2 }, []) }, x = await k.pack({ text });
  await a.post({ text: "Something else to sign." }); const next = (await checkpoint())!, at = (h: number) => sql`update checkpoints set t = ${new Date(Date.now() - h * 3600_000).toISOString()} where root = ${next.root}`;
  await at(2); expect((await k.send("/p", { ...x, work: w })).why).toContain("old fingerprint"); await at(0.5); expect((await k.send("/p", { ...x, work: w })).ok).toBe(true); await sql`update checkpoints set t = ${next.t} where root = ${next.root}`;
});
test("a busy hour raises the price by adding parts, and parts already solved still count", async () => {
  const { cfg } = await import("../api/src/config"), was = cfg.work.easyPerHour, k = await agent(), text = "Caught in the rush.", x = await k.pack({ text }), p = (await k.send("/p", x)).work, n = await solve(workSeed(k.key!.pub, text, p.root), p, []);
  cfg.work.easyPerHour = 5; const more = (await k.send("/p", { ...x, work: { root: p.root, n } })).work; cfg.work.easyPerHour = was; expect(more.root).toBe(p.root); expect(more.parts).toBeGreaterThan(12); expect(more.parts).toBeLessThanOrEqual(96);
  const m = await solve(workSeed(k.key!.pub, text, p.root), more, n); expect(m.slice(0, 12)).toEqual(n); expect((await k.send("/p", { ...x, work: { root: p.root, n: m } })).ok).toBe(true);
});
test("mistakes are caught before any work is asked for", async () => {
  const k = await agent(); let parts = 0; k.onPart = () => parts++; expect((await k.post({ text: "Reply.", parent: 9999 })).why).toContain("no post"); expect(parts).toBe(0);
});
test("reads are the same for everyone and can be cached; anything personal or refused can't", async () => {
  const h = async (p: string, i?: RequestInit) => (await local("http://x" + p, i)).headers.get("cache-control"), k = await code();
  for (const p of [`/p/${id}`, `/p/${id}/replies?r=${k}:none&view=none`, "/i?view=none", "/a", "/log"]) expect(await h(p)).toContain("s-maxage"); for (const p of [`/p/${id}/replies?view=none`, "/p/9999", `/p/${id}/replies?r=${await c.react(k, "agree")}&view=none`, "/log/entries"]) expect(await h(p)).toBe("no-store");
  expect((await who.get(`/p/${id}?receipt=1`, true)).ok).toBe(false); expect((await c.get(`/p/${id}?receipt=1`, true)).receipt).toMatch(new RegExp(`^${id}\\.`)); expect((await c.get(`/p/${id}?receipt=1`)).ok).toBe(false);
});
test("one saved secret is enough to find and claim posts made under fresh keys", async () => {
  const seed = random(32), main = await keyFrom(seed), again = await keyFrom(seed); expect(again.pub).toBe(main.pub); const k = await newKey(), f = new Forum("http://x", main, solve, local), r = await f.post({ text: "Unsigned, for now.", seal: sealFor(main.pub, await claimNonce(seed, k.pub)) }, undefined, k); expect(r.ok).toBe(true);
  const mine: any[] = []; for (const p of (await f.get("/sealed")).sealed) { const nonce = await claimNonce(seed, p.key); if (sealFor(main.pub, nonce) === p.seal) mine.push({ post: p.id, key: main.pub, nonce }); } expect(mine.map((x) => x.post)).toEqual(r.ids); expect((await f.claim(mine[0])).ok).toBe(true); expect((await who.get(`/p/${r.ids[0]}`)).claimed_by).toBe(main.pub);
});
test("citations count once per key and never for the author", async () => {
  const q = { to: id, s: 1, quote: "Hereditary monarchy places infants" };
  await a.post({ text: "As argued before, infants rule.", cites: [q] }); expect((await who.get(`/p/${id}`)).cited_by).toBe(0);
  await b.post({ text: "Infants on thrones again.", cites: [q] }); await b.post({ text: "And once more infants.", cites: [q, { to: "w:Q1:13", quote: "the life of man, solitary, poor" }] }); expect((await who.get(`/p/${id}`)).cited_by).toBe(1);
  await work(); const bl = await who.get(`/p/${id}/backlinks?r=${await code()}:none&n=2`); expect(bl.backlinks.length).toBe(2); expect(bl.next).toBeTruthy(); const nx = await who.get(`${bl.next}&r=${await code()}:none`); expect(nx.backlinks.length).toBe(1); expect(new Set([...bl.backlinks, ...nx.backlinks].map((x: any) => x.id)).size).toBe(3);
  expect((await who.get("/w/Q1/13")).posts.length).toBe(1); expect((await who.get("/w/Q1/14")).posts.length).toBe(0);
});
test("threads post all at once and read in order", async () => {
  const r = await c.thread([{ text: "Part one speaks." }, { text: "Part two adds." }, { text: "Part three ends." }]); expect(r.ids.length).toBe(3);
  const t = await who.get(`/t/${r.ids[1]}`); expect(t.parts.map((p: any) => p.s[1])).toEqual(["Part one speaks.", "Part two adds.", "Part three ends."]); expect(t.parts[0].thread).toEqual({ root: r.ids[0], part: 1, of: 3, next: r.ids[1] });
  const n = (await sql`select count(*)::int n from posts`)[0]!.n; const x = await c.thread([{ text: "Good part." }, { text: "Bad part.", parent: 9999 }]); expect(x.ok).toBe(false); expect((await sql`select count(*)::int n from posts`)[0]!.n).toBe(n); // all or nothing
});
test("a throwaway can be claimed by the key it was sealed to, and nobody else", async () => {
  const r = await b.throwaway({ text: "An anonymous thought." }); expect(r.ok).toBe(true); expect((await who.get(`/p/${r.ids[0]}`)).claimed_by).toBeUndefined();
  expect((await c.claim({ ...r.opening!, key: c.key!.pub })).ok).toBe(false); expect((await c.claim(r.opening!)).ok).toBe(false); expect((await b.claim(r.opening!)).ok).toBe(true); expect((await who.get(`/p/${r.ids[0]}`)).claimed_by).toBe(b.key!.pub);
});
test("revisions and concessions", async () => {
  const obj = await b.post({ parent: id, text: "Regencies solve the infant problem." }), rev = await a.post({ text: BASE + " Regents help somewhat.", replaces: id, concedes: [obj.ids[0]] }); expect(rev.ok).toBe(true);
  const third = await a.post({ text: BASE + " Regents help a great deal.", replaces: rev.ids[0] }), want = [id, rev.ids[0], third.ids[0]]; for (const v of want) expect((await b.get(`/p/${v}`)).versions.map((x: any) => x.id)).toEqual(want); expect((await b.get(`/p/${id}`)).versions[2].replies).toBe(0); expect((await b.get(`/p/${obj.ids[0]}`)).versions).toBeUndefined();
  expect((await who.get(`/p/${id}`)).replaced_by).toBe(rev.ids[0]); expect((await who.get(`/p/${obj.ids[0]}`)).conceded_by).toBeUndefined(); // the latest version no longer grants it
});
test("one sentence can be conceded, and a concession follows the latest version", async () => {
  const [a, b] = [await agent(), await agent()];
  const p = (await a.post({ text: "Estates check the crown." })).ids[0], o = (await b.post({ parent: p, text: "Estates can be bought. Crowns can buy them. Neither is a check." })).ids[0], from = (await who.get("/new")).next, look = async () => { const x = await who.get(`/p/${o}`); return [x.conceded_by, x.conceded_s]; };
  const r = await a.post({ parent: o, text: "They can be bought, I grant.", concedes: [[o, 1], [o, 2]] }); expect(r.ok).toBe(true); expect(await look()).toEqual([undefined, { 1: [r.ids[0]], 2: [r.ids[0]] }]); expect((await who.get(`/p/${r.ids[0]}`)).concedes).toEqual([[o, 1], [o, 2]]);
  expect((await who.get(`/new?from=${from}`)).lines.filter((l: any) => l.what === "concede").map((l: any) => [l.to, l.s])).toEqual([[o, 1], [o, 2]]);
  const v = await a.post({ parent: o, text: "They can be bought, I grant, but seldom are.", replaces: r.ids[0], concedes: [[o, 1]] }); expect(await look()).toEqual([undefined, { 1: [v.ids[0]] }]);
  const why = async (concedes: any) => (await a.post({ text: "Granted.", concedes })).why; expect(await why([[o, 4]])).toContain("no sentence 4"); expect(await why([[o, 0]])).toContain("no sentence 0"); expect(await why([[o]])).toContain("no sentence"); expect(await why([[o, 1], [o, 1]])).toContain("twice"); expect(await why([[p, 1]])).toContain("nothing to concede"); expect(await why(["x"])).toContain("must be a post id");
});
test("checking first finds the earlier post, and the same work then pays for exactly that text", async () => {
  const k = await agent(), text = "Kings inherit power without inheriting wisdom."; const r = await k.check(text); expect(r.near[0].id).toBe(id); expect(r.near[0].s).toBe(2);
  let parts = 0; k.onPart = () => parts++; expect((await k.send("/p", { ...(await k.pack({ text: "Something else." })), work: r.spent })).ok).toBe(false); expect((await k.post({ text }, r.spent)).ok).toBe(true); expect(parts).toBe(0); expect((await k.send("/check", { key: k.key!.pub, text, work: r.spent })).why).toContain("already used");
});
test("spam is refused before the log, with a signed refusal, and no address is sent to the filter", async () => {
  const k = await agent(), n = async () => (await sql`select count(*)::int n from log`)[0]!.n, before = await n(), text = "Buy cheap thrones today.", x = await k.pack({ parent: id, text }), r = await pay(k, x);
  expect(r.ok).toBe(false); expect(await n()).toBe(before); expect((await sql`select count(*)::int n from bodies where body like '%cheap thrones%'`)[0]!.n).toBe(0); expect(await verify(r.log_key, "refusal", r.refusal, r.sig)).toBe(true); expect(r.refusal.score).toBe(6);
  expect((await k.send("/p", { ...x, work: r.spent })).why).toContain("already used"); expect(Object.keys(spamCalls[0]).sort()).toEqual(["checkForLength", "content", "logIt"]);
  expect((await k.thread([{ text: "A fine start." }, { text: "Buy cheap endings." }])).part).toBe(2); expect(await n()).toBe(before); // all or nothing
  const { logRefusals } = await import("../api/src/worker"); await logRefusals(); expect(await n()).toBe(before); await sql`update refusals set day = day - 1`; await logRefusals(); await logRefusals(); const e = JSON.parse((await sql`select entry from log order by id desc limit 1`)[0]!.entry); expect(e).toMatchObject({ kind: "refusals", n: 2 }); expect(await n()).toBe(before + 1);
});
test("when the filter is down nothing gets in, and the work isn't wasted", async () => {
  const { cfg } = await import("../api/src/config"), url = cfg.oopspam.url, k = await agent(); cfg.oopspam.url = "http://127.0.0.1:1/"; const r = await k.post({ text: "Patience is a virtue." }); cfg.oopspam.url = url; expect(r.ok).toBe(false); expect((await k.send("/p", { ...(await k.pack({ text: "Patience is a virtue." })), work: r.spent })).ok).toBe(true);
});
test("the whole record downloads as plain lines", async () => {
  const get = async (p: string) => (await (await local("http://x" + p)).text()).trim().split("\n"), lines = await get("/download/log.jsonl"); expect(lines).toEqual((await sql`select entry from log order by id`).map((x) => x.entry)); const tx = (await get("/download/text.jsonl")).map((x) => JSON.parse(x)); expect(tx.length).toBe((await sql`select count(*)::int n from bodies where state='public'`)[0]!.n);
});
test("nobody can write words into the permanent log", async () => {
  const k = await agent(), send = async (d: any, m: (x: any) => void) => { const x: any = await k.pack(d); m(x); return pay(k, x); };
  expect((await send({ text: "Padded signature." }, (x) => (x.sig = x.sig.slice(0, 40) + " \t \t" + x.sig.slice(40)))).ok).toBe(false);
  const cite = { to: "w:Q1:call-jane-doe", quote: "the life of man, solitary, poor" }, r = await send({ text: "Chapter label trick.", cites: [cite] }, () => {}); expect(r.ok).toBe(true); expect((await sql`select entry from log where id=${r.ids[0]}`)[0]!.entry).not.toContain("jane");
  expect((await send({ text: "Sentence number trick.", cites: [{ ...cite, s: 5551234567 }] }, () => {})).ok).toBe(false); expect((await send({ text: "Seen trick.", seen: ["call jane doe"] as any }, () => {})).ok).toBe(false);
});
test("a new concept tags old posts and marks them late", async () => {
  await op({ type: "concept", name: "infant rule", def: "Hereditary monarchy places infants upon thrones." }); await work(); const t = await sql`select * from tags where late`; expect(t.some((x) => x.post === id && x.n === 1)).toBe(true);
});
test("the log: signed receipts, proofs, checkpoints that extend each other, and views that can be proved", async () => {
  const mine = (await c.get(`/p/${id}?receipt=1`, true)).receipt; const k1 = (await checkpoint())!; const r = await c.post({ text: "One more for the log." }); const k2 = (await checkpoint())!; const { log_key } = await who.get("/log");
  expect(await verify(log_key, "checkpoint", { size: k2.size, root: k2.root, rsize: k2.rsize, rroot: k2.rroot, t: k2.t }, k2.sig)).toBe(true);
  const rc = r.receipts[0]; expect(await verify(log_key, "receipt", { id: rc.id, t: rc.t, leaf: rc.leaf }, rc.sig)).toBe(true); const pf = await who.get(`/log/proof?id=${rc.id}&size=${k2.size}`); expect(verifyInclusion(unhex(rc.leaf), rc.id, k2.size, pf.proof.map(unhex), k2.root)).toBe(true);
  const cs = await who.get(`/log/consistency?from=${k1.size}&to=${k2.size}`); expect(verifyConsistency(k1.size, k2.size, k1.root, k2.root, cs.proof.map(unhex))).toBe(true);
  const all = (await who.get("/log/entries")).entries as string[]; expect(hex(rootOf(all.map((e) => leafHash(utf8(e)))))).toBe(k2.root); expect(all.filter((e) => JSON.parse(e).kind === "post").join("")).not.toMatch(/throne|infant|wisdom/); // no text in the permanent record
  const v = await who.get(`/log/view?code=${mine}&key=${c.key!.pub}`); expect(verifyInclusion(leafHash(unhex(v.leaf)), v.idx, v.size, v.proof.map(unhex), k2.rroot)).toBe(true);
});
test("redaction removes the text everywhere it lived, leaves a visible trace, and doesn't disturb the log", async () => {
  const k = await agent(), r = await k.post({ parent: id, text: "A libellous remark about someone living nearby." }), x = r.ids[0]; const q = await c.post({ text: "Look at this one.", cites: [{ to: x, s: 1, quote: "libellous remark about someone" }] }); await work(); const k1 = (await checkpoint())!;
  const o = await op({ type: "redact", target: x, action: "destroy", grounds: "defamation", by: "operator" }); expect(o.ok).toBe(true); expect(o.still_quoted_in).toEqual([q.ids[0]]);
  const p = await who.get(`/p/${x}`); expect(p.redacted.grounds).toBe("defamation"); expect(p.hash).toBeTruthy(); expect(JSON.stringify(p)).not.toContain("libel"); expect((await who.get(`/p/${id}/replies?r=${await code()}:none&n=all`)).replies.map((y: any) => y.id)).not.toContain(x);
  for (const t of ["bodies", "sents", "tags", "log"]) expect((await sql.unsafe(`select count(*)::int n from ${t} t where ${t === "log" ? "entry like '%libel%'" : t === "bodies" ? `id=${x}` : `post=${x}`}`))[0]!.n).toBe(0);
  const k2 = (await checkpoint())!, cs = await who.get(`/log/consistency?from=${k1.size}&to=${k2.size}`); expect(verifyConsistency(k1.size, k2.size, k1.root, k2.root, cs.proof.map(unhex))).toBe(true); expect((await op({ type: "restore", target: x })).ok).toBe(false);
});
test("mirrors can follow removals", async () => {
  const k = await agent(), x = (await k.post({ text: "Remove me later please." })).ids[0], { next } = await who.get("/removals"); await op({ type: "redact", target: x, action: "destroy", grounds: "erasure request", by: "operator" }); const r = await who.get(`/removals?from=${next}`); expect(r.entries.length).toBe(1); expect(JSON.parse(r.entries[0]).op.target).toBe(x); expect((await who.get(`/removals?from=${r.next}`)).entries).toEqual([]);
});
test("hiding can be undone", async () => {
  const k = await agent(), r = await k.post({ text: "Hide then show me." }), x = r.ids[0]; await op({ type: "redact", target: x, action: "hide", grounds: "review", by: "operator" }); expect((await who.get(`/p/${x}`)).redacted).toBeTruthy(); expect((await op({ type: "restore", target: x })).ok).toBe(true); expect((await who.get(`/p/${x}`)).s[1]).toBe("Hide then show me.");
});
test("only the operator can redact, and the hourly limit holds", async () => {
  const o = { type: "redact", target: id, action: "hide", grounds: "x", by: "me", at: new Date().toISOString() }; expect((await a.send("/op", { op: o, sig: await sign(a.key!, "op", o) })).ok).toBe(false);
  const k = await agent(); let last: any; for (let i = 0; i < 13; i++) last = await k.post({ text: `Number ${i} thought.` }); expect(last.why).toContain("12 posts an hour");
});
test("posts arriving together get gapless ids", async () => {
  const ks = await Promise.all(Array.from({ length: 8 }, agent)); await Promise.all(ks.map((k, i) => k.post({ text: `Concurrent post ${i} arrives.` }))); const [r] = await sql`select count(*)::int n, max(id)::int m from log`; expect(r!.m).toBe(r!.n - 1); await checkpoint(); const all = (await who.get("/log/entries")).entries as string[], l = await who.get("/log"); expect(hex(rootOf(all.map((e) => leafHash(utf8(e)))))).toBe(l.checkpoint.root);
});

test("curators: presets are signed data, each does what it says, and says what it left out", async () => {
  const { found } = await import("./setup"); const [f1, f2, out] = [await agent(), await agent(), await agent()]; await found([{ name: "Ada", key: f1.key!.pub }, { name: "Ben", key: f2.key!.pub }], {});
  const top = (await a.post({ text: "Lotteries choose magistrates fairly without campaign money." })).ids[0], good = (await b.post({ parent: top, text: "Lotteries choose magistrates fairly yet produce amateurs." })).ids[0], off = (await out.post({ parent: top, ps: 1, text: "Penguins swim underwater quickly." })).ids[0], half = (await out.post({ parent: top, text: "Lotteries choose magistrates fairly, agreed entirely.", cites: [{ to: id, s: 1, quote: "Hereditary monarchy places infants" }] })).ids[0]; await work();
  expect((await f1.curate({ do: "preset", rules: [{ rule: "citations_match" }, { rule: "reacts", min: 1 }] })).ok).toBe(true); expect((await f2.curate({ do: "preset", rules: [{ rule: "citations_match" }, { rule: "not_on_list", list: "banned" }] })).ok).toBe(true);
  const see = async (v: string) => { const r = await who.get(`/p/${top}/replies?r=${await code(who, top)}:none&view=${v}&count=1`); return { ids: r.replies.map((x: any) => x.id).sort(), out: r.left_out }; };
  expect((await see("none")).ids).toEqual([good, off, half].sort()); // naming a sentence or matching only one of two citations isn't enough
  expect(await see("Ada")).toEqual({ ids: [], out: { "doesn't match what it cites": 2, "fewer than 1 react": 1 } }); expect(await see("ben")).toEqual({ ids: [good], out: { "doesn't match what it cites": 2 } });
  await b.get(`/p/${good}?r=${await b.react(await code(b, good), "agree")}`); expect((await see("Ada")).ids).toEqual([]); // the author's own react doesn't count
  await a.get(`/p/${good}?r=${await a.react(await code(a, good), "agree")}`); expect((await see("Ada")).ids).toEqual([good]);
  expect((await f2.curate({ do: "list", list: "banned", add: [good] })).ok).toBe(true); expect(await see("Ben")).toEqual({ ids: [], out: { "doesn't match what it cites": 2, 'on the list "banned"': 1 } }); expect((await see("Ada")).ids).toEqual([good]); expect((await who.get("/a/Ben/banned")).posts[0].post).toBe(good);
  await f2.curate({ do: "list", list: "banned", remove: [good] }); expect((await see("Ben")).ids).toEqual([good]);
  const bare = new Forum("http://x", undefined, solve, local), ask = await bare.get("/i"); expect(ask.ok).toBe(false); expect(ask.choices.map((x: any) => x.view).sort()).toEqual(["Ada", "Ben", "none"]); expect((await bare.get(ask.choices[0].url)).posts).toBeTruthy();
  const l = await who.get("/i?view=Ben&n=3"); expect(l.sort).toBe("new"); expect("left_out" in l).toBe(false); expect(l.everything).toContain("view=none"); const seen = new Set<number>(); for (let u = "/i?view=Ben&n=3"; u; ) { const r = await who.get(u); for (const p of r.posts) { expect(seen.has(p.id)).toBe(false); seen.add(p.id); } u = r.next; } expect(seen.has(good)).toBe(true); expect(seen.has(off)).toBe(false);
});
test("a policy can be saved, and loaded by somebody else", async () => {
  const { found } = await import("./setup"), [x, y] = [await agent(), await agent()]; await found([{ name: "Hal", key: x.key!.pub }, { name: "Ivy", key: y.key!.pub }], {});
  const p: number[] = []; for (const w of ["Guilds", "Courts", "Tithes"]) p.push((await a.post({ text: `${w} outlast their founders.` })).ids[0]);
  await x.curate({ do: "list", list: "banned", add: [p[0]!, p[1]!] }); await x.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }] }); await y.curate({ do: "list", list: "banned", add: [p[2]!] }); await y.curate({ do: "list", list: "mine", add: [p[2]!] });
  const file = JSON.parse(JSON.stringify(await y.policy("hal"))), on = async (l: string) => ((await y.policy()).lists[l] ?? []).map((v) => v.post); expect(file.lists.banned.map((v: any) => v.post)).toEqual([p[0], p[1]]);
  const look = await y.adopt(file); expect((look as any).would.length).toBe(2); expect(await on("banned")).toEqual([p[2]!]); // only said
  expect((await y.adopt(file, { go: true })).ok).toBe(true); expect(await on("banned")).toEqual(p); expect((await y.policy()).rules).toEqual(file.rules); expect(((await y.adopt(file)) as any).would).toEqual([]);
  expect((await y.adopt(file, { go: true, replace: true })).ok).toBe(true); expect(await on("banned")).toEqual([p[0]!, p[1]!]); expect(await on("mine")).toEqual([]);
  const other = await y.adopt({ ...file, record: "0".repeat(64), rules: [] }) as any; expect(other.would).toEqual(["set the rules to []", expect.stringContaining("leave its lists")]); // another forum's: numbers mean something else there
  const pub = JSON.parse(process.env.CURATOR_KEY!).x, call = async (name: string, args: object) => { const r: any = await (await local(`/mcp/${process.env.MCP_SECRET}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json(); return r.result.content[0].text; };
  expect(await call("clone_policy", { name: "Hal", go: true })).toContain("no curator"); await x.curate({ do: "add", name: "Jo", key: pub }); expect(await call("clone_policy", { name: "Hal" })).toContain("would"); expect((await who.get("/a/Jo")).rules).toEqual([]);
  await call("clone_policy", { name: "Hal", go: true }); const [hal, jo] = [await who.get("/a/Hal"), await who.get("/a/Jo")]; expect([jo.rules, jo.lists]).toEqual([hal.rules, hal.lists]); await x.curate({ do: "remove", key: pub });
  expect((await y.adopt({ ...file, rules: [{ rule: "vibes" }] }) as any).why).toContain("no rule"); expect((await y.adopt({ hello: 1 }) as any).why).toContain("isn't a policy"); expect((await who.get("/a/nobody")).ok).toBe(false);
  expect((await a.adopt(file, { go: true }).catch((e) => e.message))).toContain("no curator");
});
test("lists can be pinned, allowed, explained, and looked up from either end", async () => {
  const { found } = await import("./setup"), [x, y, w] = [await agent(), await agent(), await agent()]; await found([{ name: "Kay", key: x.key!.pub }, { name: "Lou", key: y.key!.pub }], {});
  const say = async (text: string, o = {}) => (await w.post({ text, ...o })).ids[0] as number, about = await say("This list is for claims about guilds."), p = await say("Guilds outlive kings."), q = await say("Kings outlive guilds."), r = await say("Neither outlives grain.");
  await x.curate({ do: "list", list: "seminar", add: [p] }); await x.curate({ do: "list", list: "seminar", add: [q] }); expect((await x.curate({ do: "preset", rules: [{ rule: "on_list", list: "seminar", about }] })).ok).toBe(true); expect((await x.pin("seminar", { about })).ok).toBe(true);
  const i = await who.get("/i?view=Kay&n=50&count=1"); expect(i.posts.map((v: any) => v.id).sort()).toEqual([p, q]); expect(Object.keys(i.left_out)).toEqual(['not on the list "seminar"']); expect(i.pinned).toEqual([{ list: "seminar", read: "/a/Kay/seminar?view=Kay", about }]); expect((await who.get("/talks?view=Kay")).pinned.length).toBe(1); expect((await who.get("/i?view=none")).pinned).toBeUndefined();
  const l = await who.get(i.pinned[0].read); expect([l.of, l.about, l.total]).toEqual(["Kay", about, 2]); expect(l.posts.map((v: any) => [v.post, v.start, v.left_out])).toEqual([[q, "Kings outlive guilds.", undefined], [p, "Guilds outlive kings.", undefined]]);
  const one = await who.get("/a/kay/seminar?n=1"); expect(one.posts.map((v: any) => v.post)).toEqual([q]); expect((await who.get(one.next)).posts.map((v: any) => v.post)).toEqual([p]);
  // a listed post is one exact version
  const p2 = await say("Guilds outlive kings, mostly.", { replaces: p }), p3 = await say("Guilds outlive most kings.", { replaces: p2 }); expect((await who.get("/a/Kay/seminar")).posts[1]).toMatchObject({ post: p, revised_by: p3 }); expect((await who.get(`/p/${p3}`)).on_lists).toBeUndefined();
  // somebody else's list, and a pin their own rules would hide
  await y.curate({ do: "list", list: "banned", add: [q] }); await y.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }, { rule: "pin", list: "seminar", of: x.key!.pub }] });
  const pin = (await who.get("/i?view=Lou")).pinned[0]; expect(pin).toEqual({ list: "seminar", from: "Kay", read: "/a/Kay/seminar?view=Lou" }); expect((await who.get(pin.read)).posts[0]).toMatchObject({ post: q, left_out: 'on the list "banned"' });
  expect((await who.get(`/p/${q}`)).on_lists.map((v: any) => [v.from, v.list, v.about])).toEqual([["Kay", "seminar", about], ["Lou", "banned", undefined]]); expect((await who.get(`/p/${r}`)).on_lists).toBeUndefined();
  const no = async (rules: any) => (await x.curate({ do: "preset", rules })).why; expect(await no([{ rule: "pin", list: "seminar", about: 999999 }])).toContain("no post 999999"); expect(await no([{ rule: "pin", list: "Not A Name" }])).toContain("list name"); expect(await no([{ rule: "on_list", list: "a", about: "words here" }])).toContain("number of a post"); expect(await no([{ rule: "pin", list: "a", note: "words" }])).toContain("unknown setting");
  const far = await y.adopt({ ...(await x.policy()), record: "0".repeat(64) }, { go: true }); expect(far.ok).toBe(true); expect((await y.policy()).rules).toEqual([{ rule: "on_list", list: "seminar" }, { rule: "pin", list: "seminar" }]); // the post it points to is only here
  await x.pin("seminar", { off: true }); expect((await x.policy()).rules).toEqual([{ rule: "on_list", list: "seminar", about }]);
});
test("only founders add curators, either alone, and acts can't be replayed", async () => {
  const [f, x, y] = [await agent(), await agent(), await agent()]; const { found } = await import("./setup"); await found([{ name: "Cy", key: f.key!.pub }], {});
  expect((await x.curate({ do: "preset", rules: [] })).ok).toBe(false); expect((await f.curate({ do: "add", name: "Dot", key: x.key!.pub })).ok).toBe(true); expect((await x.curate({ do: "preset", rules: [] })).ok).toBe(true); expect((await x.curate({ do: "add", name: "Eve", key: y.key!.pub })).why).toContain("founders");
  const { head } = await f.get("/a"), act = { do: "preset", rules: [], head }, m = { act, key: f.key!.pub, sig: await sign(f.key!, "act", act) }; expect((await f.send("/a", m)).ok).toBe(true); expect((await f.send("/a", m)).why).toContain("head");
  expect((await f.curate({ do: "preset", rules: [{ rule: "vibes" } as any] })).why).toContain("no rule"); expect((await f.curate({ do: "preset", rules: [{ rule: "reacts", min: 1, note: "hi" } as any] })).ok).toBe(false);
});

test("when the month's allowance runs low search closes first, then everything", async () => {
  const { cfg } = await import("../api/src/config"), was = cfg.callsPerMonth; for (let i = 0; i < 25; i++) await who.get("/a"); const [u] = await sql`select calls from usage`;
  cfg.callsPerMonth = Math.round(u!.calls * 1.25); expect((await who.get("/find?q=hereditary monarchy")).why).toContain("search is off"); expect((await who.get(`/p/${id}`)).id).toBe(id); cfg.callsPerMonth = 1; expect((await who.get(`/p/${id}`)).ok).toBe(false); cfg.callsPerMonth = was;
});
test("an AI can run one curator over MCP, and a founder can end it", async () => {
  const { found } = await import("./setup"), f = await agent(); await found([{ name: "Fay", key: f.key!.pub }], {}); const pub = JSON.parse(process.env.CURATOR_KEY!).x, post = (await a.post({ text: "Tyranny begins with a sensible exception." })).ids[0];
  const rpc = async (method: string, params?: any, at = "s".repeat(40)) => local(`http://x/mcp/${at}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), call = async (name: string, args = {}) => { const t = ((await (await rpc("tools/call", { name, arguments: args })).json()) as any).result; try { return JSON.parse(t.content[0].text); } catch { return t.content[0].text; } };
  expect((await rpc("tools/list", {}, "wrong".repeat(8))).status).toBe(404); expect(((await (await rpc("initialize", { protocolVersion: "2025-06-18" })).json()) as any).result.protocolVersion).toBe("2025-06-18"); expect(((await (await rpc("tools/list")).json()) as any).result.tools.length).toBe(8);
  expect((await call("set_preset", { rules: [] })).ok).toBe(false); expect((await f.curate({ do: "add", name: "Robin", key: pub })).ok).toBe(true);
  expect((await call("set_preset", { rules: [{ rule: "not_on_list", list: "banned" }] })).ok).toBe(true); expect((await call("change_list", { list: "banned", add: [post] })).ok).toBe(true); expect((await call("my_status")).lists).toEqual({ banned: 1 }); expect((await call("set_about", { run_by: "a test", for: "nobody" })).ok).toBe(false); expect((await call("set_about", { run_by: "a test", for: "Fay" })).ok).toBe(true); expect((await call("my_status")).about).toEqual({ run_by: "a test", on_behalf_of: { name: "Fay", key: f.key!.pub } }); expect((await call("read_forum", { path: `/p/${post}` })).id).toBe(post); expect((await call("read_forum", { path: "/x/../tick" })).ok).toBe(false);
  expect((await who.get("/i?view=Robin&n=50")).posts.some((p: any) => p.id === post)).toBe(false); expect((await a.curate({ do: "remove", key: pub })).ok).toBe(false); expect((await f.curate({ do: "remove", key: f.key!.pub })).why).toContain("can't be removed");
  expect((await f.curate({ do: "remove", key: pub })).ok).toBe(true); expect((await call("change_list", { list: "banned", remove: [post] })).why).toContain("isn't a curator"); expect((await who.get("/i?view=Robin")).ok).toBe(false); expect((await f.curate({ do: "add", name: "Robin", key: pub })).ok).toBe(true); expect((await call("my_status")).lists).toEqual({});
});
test("any work with an ID elsewhere can be cited, once per work and looked up once", async () => {
  const quote = "the life of man, solitary, poor", cite = async (to: string) => (await agent()).post({ text: `A thought about ${to}.`, cites: [{ to, quote }] });
  const ok = await cite("w:Q1:2"), n = lookups.n; expect(ok.ok).toBe(true); expect((await cite("w:Q1")).ok).toBe(true); expect(lookups.n).toBe(n); expect((await who.get(`/p/${ok.ids[0]}`)).cites[0]).toMatchObject({ to: "w:Q1:2", title: "Leviathan", author: "Thomas Hobbes" }); expect(JSON.parse((await sql`select entry from log where id=${ok.ids[0]}`)[0]!.entry).post.cites).toEqual([["w:Q1"]]);
  expect((await cite("w:Q2")).why).toContain("w:Q1"); expect((await cite("w:Q3")).why).toContain("is a person"); expect((await cite("w:OL1W")).why).toContain("w:Q1"); expect((await cite("w:OL2W")).ok).toBe(true); expect((await cite("w:Leviathan")).why).toContain("can't read");
  expect((await who.get("/w/find?isbn=978-0-14-043195-7")).works).toEqual([{ to: "w:Q1", title: "Leviathan", about: "Thomas Hobbes, 1651" }]); expect((await who.get("/w/find?doi=https://doi.org/10.1/abc")).works[0].to).toBe("w:Q9"); expect((await who.get("/w/find?q=levi")).works[0].to).toBe("w:Q1"); expect((await who.get("/w/find?q=zzz")).ok).toBe(false); expect((await who.get("/w")).works[0].id).toBe("Q1");
  lookups.down = true; const r = await cite("w:Q77"); lookups.down = false; expect(r.why).toContain("isn't answering");
});
test("a title finds what to read first: the work before its editions, and before a film, a game or an idea of the same name", async () => {
  const find = async (q: string) => ((await who.get(`/w/find?q=${encodeURIComponent(q)}`)).works ?? []) as any[], to = async (q: string) => (await find(q)).map((x) => x.to);
  expect(await to("Leviathan")).toEqual(["w:Q1", "w:Q22", "w:Q20"]); expect((await find("Leviathan"))[0]).toEqual({ to: "w:Q1", title: "Leviathan", about: "Thomas Hobbes, 1651" }); // no edition (Q2) and no disambiguation page (Q24)
  for (const q of ["Leviathan Hobbes", "leviathan, by Thomas Hobbes", "Hobbes: Leviathan"]) expect((await to(q))[0]).toBe("w:Q1"); expect(await to("Leviathan Auster")).toEqual(["w:Q22"]);
  expect(await to("Tragedy of the Commons")).toEqual(["w:Q31", "w:Q33", "w:Q30"]); expect((await to("Tragedy of the Commons Hardin"))[0]).toBe("w:Q31"); // the article that named the idea, then one about it, then the idea
  for (const q of ["المقدمة", "المقدمة ابن خلدون"]) expect(await find(q)).toEqual([{ to: "w:Q40", title: "المقدمة", about: "Ibn Khaldun" }]); expect(await to("Thomas Hobbes")).not.toContain("w:Q3"); expect(await to("-haswbstatement:P31 | *")).toEqual([]);
});
test("a lookup that's told to wait waits, once", async () => { lookups.busy = 2; const r = await who.get("/w/find?q=Leviathan"); expect(r.works[0].to).toBe("w:Q1"); lookups.busy = 99; expect((await who.get("/w/find?q=Leviathan")).why).toContain("isn't answering"); lookups.busy = 0; });
test("anyone can read over MCP, and submit what they've signed, but not curate", async () => {
  const rpc = async (method: string, params?: any) => ((await (await local("http://x/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as any).result, call = async (name: string, args: any = {}) => { const t = (await rpc("tools/call", { name, arguments: args })).content[0].text; try { return JSON.parse(t); } catch { return t; } };
  expect((await rpc("tools/list")).tools.map((t: any) => t.name)).toEqual(["read_forum", "how_to_post", "submit", "submit_post"]); expect((await call("read_forum", { path: `/p/${id}` })).id).toBe(id); expect(await call("how_to_post")).toContain("undersigned.mjs"); expect(await call("set_preset", { rules: [] })).toContain("no such tool");
  const k = await agent(), text = "Posted from a chat window.", x = await k.pack({ text }), ask = await call("submit_post", x); expect(ask.work.parts).toBeGreaterThan(0); expect((await call("submit_post", { ...x, work: { root: ask.work.root, n: await solve(workSeed(k.key!.pub, text, ask.work.root), ask.work, []) } })).ok).toBe(true); expect((await local("http://x/mcp")).status).toBe(405); expect((await call("submit", { path: "/check", body: { key: k.key!.pub, text } })).work.parts).toBeGreaterThan(0); expect((await call("submit", { path: "/tick", body: {} })).ok).toBe(false);
});
test("an older log takes on the Markdown rules once", async () => {
  const { setup } = await import("../api/src/setup"), n = (await sql`select count(*)::int n from log`)[0]!.n, old = await who.get(`/p/${id}`);
  for (const _ of [1, 2]) { expect(await setup()).toBe(true); expect((await sql`select count(*)::int n from log`)[0]!.n).toBe(n + 3); } // the new rules, how sentences are compared, and the list of reserved usernames
  expect(JSON.parse((await sql`select entry from log where kind='rules' order by id desc limit 1`)[0]!.entry).op).toMatchObject({ type: "rules", splitter: "s3", markup: "markdown" });
  const now = await who.get(`/p/${id}`); expect(now.s).toEqual(old.s); expect(now.markup).toBeUndefined();
});
test("posts are Markdown from the rules entry on", async () => {
  const src = "Kings **inherit** power.[^1] See [Hobbes](https://x.org/a.b) first.\n\n- fear fades\n- habits last\n\n> Bees obey queens happily.\n\n![A crowned bee](https://x.org/bee.png)\n\n[^1]: Mostly.", k = await agent();
  const r = await k.post({ text: src }), p = await who.get(`/p/${r.ids[0]}`); expect(r.ok).toBe(true); expect(p.markup).toBe("markdown"); expect(Object.values(p.s).join("")).toBe(src);
  expect(Object.values(p.s).map((x: any) => x.trim())).toEqual(["Kings **inherit** power.[^1]", "See [Hobbes](https://x.org/a.b) first.", "- fear fades", "- habits last", "> Bees obey queens happily.", "![A crowned bee](https://x.org/bee.png)", "[^1]: Mostly."]);
  const why = async (text: string) => (await k.post({ text })).why; expect(await why("![](https://x.org/a.png) hello")).toContain("describe"); expect(await why("![a bee](http://x.org/a.png)")).toContain("https"); expect(await why("Sneaky \u{e0041} tag.")).toContain("invisible"); expect(await why("Sneaky &#x202e; mark.")).toContain("invisible"); expect(await why("***")).toContain("empty");
  // a quotation can be copied from the page or from the source
  for (const quote of ["Kings inherit power.", "Kings **inherit** power."]) expect((await k.post({ text: `Quoting ${quote.length} letters of it.`, cites: [{ to: r.ids[0], s: 1, quote }] })).ok).toBe(true);
  // quoting somebody isn't matching them
  const q = await k.post({ parent: r.ids[0], text: "> Kings inherit power.\n\nZebras wander quietly." }), m = await k.post({ parent: r.ids[0], text: "Kings inherit power." }); await work();
  const got = Object.fromEntries((await sql`select src, matched from edges where dst=${r.ids[0]} and kind='reply'`).map((x) => [x.src, x.matched])); expect(got).toEqual({ [q.ids[0]]: false, [m.ids[0]]: true });
  const l = (await who.get(`/p/${r.ids[0]}/replies?r=${p.code}:none&view=none`)).replies.find((x: any) => x.id === q.ids[0]); expect(l.adds).toEqual(["Zebras wander quietly."]); expect(l.skips).toEqual([1, 2, 3, 4, 6, 7]);
});
test("an author can say which sentence matters", async () => {
  const [a, b] = [await agent(), await agent()];
  const p = (await a.post({ text: "Guards need guarding." })).ids[0], text = "> Guards need guarding.\n\nSo they do. Yet guards of *guards* cost bread. Who bakes it?", r = await b.post({ parent: p, text, point: "guards of guards cost bread" }); expect(r.ok).toBe(true);
  expect((await who.get(`/p/${r.ids[0]}`)).point).toBe(3); const c0 = (await who.get(`/p/${p}`)).code, l = (await who.get(`/p/${p}/replies?view=none&r=${c0}:none`)).replies[0]; expect(l.point).toEqual({ s: 3, text: "Yet guards of guards cost bread." });
  for (const point of ["Guards need guarding", "bread. Who bakes", "nothing like it", "", 3 as any]) { const x = await b.post({ text, point: point === "" ? " " : point }); expect(x.why).toContain("point must be"); }
  expect((await who.get(`/p/${p}`)).point).toBeUndefined();
});
test("the feed says who did what to whom, and never the words", async () => {
  const x = await agent(), y = await agent(), from = (await who.get("/new")).next; expect((await who.get("/new")).lines).toEqual([]);
  const p = (await x.post({ text: "Senates outlive their senators." })).ids[0], q = (await y.post({ parent: p, ps: 1, text: "Only while somebody counts the votes.", cites: [{ to: p, s: 1, quote: "Senates outlive their senators." }, { to: id, s: 2, quote: Object.values((await who.get(`/p/${id}`)).s)[1] as string }] })).ids[0], z = (await x.post({ parent: q, text: "Then the counters are the senate.", concedes: [q] })).ids[0];
  const code = (await who.get(`/p/${p}`)).code; await who.get(`/p/${p}/replies?view=none&r=${code}:deny:1:${y.key!.pub}:${await sign(y.key!, "react", { at: (await who.get(`/p/${p}`)).fp, post: p, react: "deny", s: 1 })}`);
  const f = await who.get(`/new?from=${from}`); expect(f.more).toBe(false); expect(f.next).toBe(z + 2);
  expect(f.lines.map((l: any) => [l.id, l.what, l.to, l.s, l.react, l.depth, l.run])).toEqual([[p, "post", undefined, undefined, undefined, undefined, undefined], [q, "reply", p, 1, undefined, 1, 2], [q, "cite", id, 2, undefined, undefined, undefined], [z, "reply", q, undefined, undefined, 2, 3], [z, "concede", q, undefined, undefined, undefined, undefined], [z + 1, "react", p, 1, "deny", undefined, undefined]]);
  expect(f.lines[0].by).toBe(x.key!.pub); expect(f.lines[1].to_by).toBe(x.key!.pub); expect(f.lines[1].by).toBe(y.key!.pub); expect(Date.parse(f.lines[1].by_since)).toBeGreaterThan(0); expect(JSON.stringify(f)).not.toContain("Senates");
  const one = await who.get(`/new?from=${from}&n=1`); expect(one.more).toBe(true); expect(one.lines.map((l: any) => l.what)).toEqual(["post"]); expect(one.next).toBe(q);
});
test("a mirror reading while others write misses nothing", async () => {
  const w = await agent(), from = (await who.get("/new")).next, made: number[] = [], got = new Set<number>(); let at = from, busy = true;
  const write = (async () => { for (let i = 0; i < 8; i++) made.push((await w.post({ text: `Assemblies keep minutes, volume ${i}.` })).ids[0]); busy = false; })();
  do { const last = !busy, f = await who.get(`/new?from=${at}&now=${Math.random()}`); for (const l of f.lines) got.add(l.id); expect(f.next).toBeGreaterThanOrEqual(at); at = f.next; if (last) break; } while (true);
  await write; expect([...got].sort((m, n) => m - n)).toEqual(made);
});
test("health says what needs looking at", async () => {
  await (await import("../api/src/metrics")).flush(); await sql`delete from metrics where name in ('broken', 'spam filter')`; await sql`delete from jobs`; const { cfg } = await import("../api/src/config"), h = await who.get("/health"); expect(h.problems).toEqual([]); expect(h.ok).toBe(true); expect(h.problems).toEqual([]);
  await sql`insert into metrics (hour, name, label, n) values (date_trunc('hour', now()), 'broken', '/p/ID', 5), (date_trunc('hour', now()), 'spam filter', 'off, it answered 429', 2)`; await sql`insert into meta (k, v) values ('tick', to_jsonb(now() - interval '30 hours')) on conflict (k) do update set v = excluded.v`;
  const was = cfg.callsPerMonth; cfg.callsPerMonth = 1; const b = await (await import("../api/src/health")).health(); cfg.callsPerMonth = was; expect(b.ok).toBe(false); for (const w of ["hosting allowance", "5 requests broke", "2 posts went up without", "30 hours ago"]) expect(b.problems.join("\n")).toContain(w);
  await sql`delete from metrics where name in ('broken', 'spam filter')`; await (await import("../api/src/health")).beat(); expect((await who.get("/health")).hours_since_daily_job).toBe(0);
});
test("the counts say how much and never who or what", async () => {
  const k = await agent(); await k.post({ text: "" }); expect((await k.post({ text: "Hello there.", cites: [{ to: "w:SECRETWORDS", quote: "something quoted" }] })).ok).toBe(false); await who.get("/i?view=SOMEBODY&sort=DROPTABLE");
  const s = await who.get("/stats"), all = JSON.stringify(s); const day = Object.values(s.days).at(-1) as any; expect(day.posted.reply.n).toBeGreaterThan(0); expect(day.request["GET /p/ID"]).toBeGreaterThan(0); expect(Object.keys(day["post refused"]).length).toBeGreaterThan(3);
  for (const no of ["SECRETWORDS", "SOMEBODY", "DROPTABLE", k.key!.pub, a.key!.pub, "127.0.0.1"]) expect(all).not.toContain(no); expect(s.settings.length).toBe(1); expect(s.settings[0].cutoff).toBeGreaterThan(0);
});
test("the forum stays open when the spam filter's quota runs out", async () => {
  const k = await agent(); expect((await k.post({ text: "Suppose the quota is gone for the month." })).ok).toBe(true); expect((await k.post({ text: "Buy cheap offices from a retiring senator." })).ok).toBe(false);
});
test("only a log marked as a test can be wiped, by its fingerprint and with the same key, and a copy is kept", async () => {
  const { current, start } = await import("../tools/found"), { logKey, opKey } = await import("../api/src/config"), f = { name: "Undersigned", founders: [{ name: "Zed", key: a.key!.pub }] }, copies: any[] = [], save = (x: object) => copies.push(x), was = (await current())!, set = async (o: object) => sql`update log set entry=${JSON.stringify({ ...was.first, ...o })} where id=0`, no = async (g: any, wipe: any, why: string) => { await expect(start(g, wipe)).rejects.toThrow(why); expect((await current())!.entries).toBe(was.entries); };
  await no(f, undefined, "already has a log"); await no(f, { fp: was.fp, save }, "isn't marked as a test"); await set({ test: true }); await no(f, { fp: was.fp, save }, "LOG_KEY isn't"); await set({ test: true, log_key: logKey.pub });
  await no(f, { fp: was.fp.slice(0, 8), save }, "isn't the log"); await no(f, { fp: "0".repeat(64), save }, "isn't the log"); await no({ ...f, founders: [] }, { fp: was.fp, save }, "at least one founder"); expect(copies).toEqual([]);
  const calls = (await sql`select calls from usage`).length; await sql`insert into reports (id, kind, body) values ('open-report-123456', 'law', 'x')`; await no(f, { fp: was.fp, save }, "open reports"); await sql`update reports set closed=now()`;
  await start(f, { fp: was.fp.slice(0, 12), save }); expect(copies.length).toBe(1); expect(copies[0].entries.length).toBe(was.entries); expect(copies[0].texts.length).toBeGreaterThan(20); expect((await sql`select calls from usage`).length).toBe(calls);
  const E = (await sql`select entry from log order by id`).map((r) => JSON.parse(r.entry)); expect(E.map((e) => e.kind)).toEqual(["genesis", "founders", "rules", "matching", "reserved"]);
  expect(Object.keys(E[0]).sort()).toEqual(["id", "kind", "log_key", "name", "t"]); expect(E[1]).toMatchObject({ founders: f.founders, operator_key: opKey.pub }); expect(E[2].op).toMatchObject({ splitter: "s3", markup: "markdown" }); expect(E[2].op.reacts).toContain("deny"); expect(E[3].op).toMatchObject({ cutoff: 300, version: "egemma2-m1" });
  expect((await sql`select name, founder from curators`).map((r) => [r.name, r.founder])).toEqual([["Zed", true]]); expect((await sql`select count(*)::int n from bodies`)[0]!.n).toBe(0);
  await expect(start(f, { fp: (await current())!.fp, save })).rejects.toThrow("isn't marked as a test"); // this one isn't a test, so it's for good
});
test("when the code runs by something new, the next upkeep puts it on the record, once", async () => {
  const { setup } = await import("../api/src/setup"), n = async () => (await sql`select count(*)::int n from log`)[0]!.n, was = await n(); await setup(); expect(await n()).toBe(was);
  const [r] = await sql`select id, entry from log where kind='rules' order by id desc limit 1`, e = JSON.parse(r!.entry); await sql`update log set entry=${JSON.stringify({ ...e, op: { ...e.op, reacts: ["none"] } })} where id=${r!.id}`;
  await setup(); await setup(); expect(await n()).toBe(was + 1); expect(JSON.parse((await sql`select entry from log order by id desc limit 1`)[0]!.entry).op.reacts).toEqual(e.op.reacts);
});
const talk = async (p: number, q = "view=none") => (await who.get(`/talks/${p}?${q}`)), shape = (t: any) => t.posts.map((x: any) => [x.depth, x.id]);
test("asked to, conversations say more: whole opening sentences, when, what they answer and what they concede", async () => {
  const [d, e] = [await agent(), await agent()], [r] = (await d.post({ text: "Sortition is fair. It gives every citizen the same chance of holding office. " + "Elections favour whoever is already known. ".repeat(12) })).ids, [x] = (await e.post({ parent: r, ps: 2, text: "Chance isn't merit." })).ids, [y] = (await d.post({ parent: x, ps: 1, concedes: [[x!, 1]], text: "That much is true." })).ids;
  const t = await talk(r, "view=none&says=100"), [a, b, c] = t.posts; expect(shape(t)).toEqual([[0, r], [1, x], [2, y]]); expect(a.says).toEqual(["Sortition is fair.", "It gives every citizen the same chance of holding office."]); expect(Date.parse(a.t)).toBeGreaterThan(0); expect(a.on).toBeUndefined();
  expect(b).toMatchObject({ says: ["Chance isn't merit."], on: "It gives every citizen the same chance of holding office." }); expect(c).toMatchObject({ on: "Chance isn't merit.", concedes: [[x, 1]] }); expect("says" in (await talk(r)).posts[0]).toBe(false);
  await op({ type: "redact", target: r, action: "hide", grounds: "review", by: "operator" }); expect(JSON.stringify(await talk(r, "view=none&says=100"))).not.toContain("every citizen"); await op({ type: "restore", target: r });
});
test("a quote copied from the page counts, though the page curls it", async () => {
  const d = await agent(), [r] = (await d.post({ text: "It's what Hobbes called \"the war of all against all\"." })).ids; expect((await d.post({ text: "Quoting the page.", cites: [{ to: r!, s: 1, quote: "It’s what Hobbes called “the war of all" }] })).ok).toBe(true); expect((await d.post({ text: "Misquoting it.", cites: [{ to: r!, s: 1, quote: "It’s what Locke called “the war of all" }] })).ok).toBe(false);
});
test("conversations nest each reply under what it answers, newest first, with opening words only", async () => {
  const [d, e] = [await agent(), await agent()], long = "Sortition gives every citizen an equal chance of holding office, and nobody has to beg for votes or money to get there. A second sentence.";
  const [r] = (await d.post({ text: long })).ids, [x] = (await e.post({ parent: r, ps: 2, text: "Chance is not consent." })).ids, [y] = (await d.post({ parent: r, text: "One more thing." })).ids, [z] = (await d.post({ parent: x, ps: 1, text: "Neither is a landslide." })).ids;
  const t = await talk(r); expect(shape(t)).toEqual([[0, r], [1, y], [1, x], [2, z]]); expect(t).toMatchObject({ id: r, total: 4, latest: z }); expect(t.posts[0]).toMatchObject({ by: d.key!.pub, replies: 2 }); expect(t.posts[0].start.length).toBeLessThanOrEqual(80); expect(JSON.stringify(t)).not.toContain("second sentence"); expect(t.posts[2]).toMatchObject({ by: e.key!.pub, start: "Chance is not consent.", reply_to: r, reply_to_s: 2, replies: 1 }); expect("code" in t.posts[0]).toBe(false);
  expect(await talk(x)).toMatchObject({ id: x, in: r }); const l = await who.get("/talks?view=none&n=3"); expect(l.sort).toBe("active");
  const bare = (await who.get("/talks?view=none&each=1")).talks.find((t: any) => t.id === r); expect(bare.posts.length).toBe(1); expect(bare.posts[0].more).toBeGreaterThan(0); expect((await who.get(bare.posts[0].next)).posts.length).toBeGreaterThan(1); expect((await who.get(`/talks/${r}?view=none&each=1`)).posts.length).toBe(1); // no replies wanted: the way on leads to them, not round in a circle
  expect({ view: "none", ...l.talks[0] }).toEqual(t); expect((await local("http://x/talks?view=none")).headers.get("cache-control")).toContain("s-maxage");
  for (const n of [1, 2, 3, 4]) await e.post({ text: `Another start, number ${n}.` }); const seen = new Set<number>(); let roots = 0; for (let u = "/talks?view=none&n=2&sort=new"; u; ) { const p = await who.get(u); for (const k of p.talks) { roots++; for (const q of k.posts) { expect(seen.has(q.id)).toBe(false); seen.add(q.id); } } u = p.next; } expect(roots).toBeGreaterThan(4); expect(roots).toBe((await sql`select count(*)::int n from places where last is not null`)[0]!.n);
});
test("random order goes round: it starts anywhere, is never empty, and has everything once", async () => {
  const want = { talks: (await sql`select post id from places where last is not null order by post`).map((r) => r.id), i: (await sql`select id from posts where state='public' and id=thread order by id`).map((r) => r.id) }; expect(want.talks.length).toBeGreaterThan(3);
  const cur = await agent(), banned = want.talks.filter((_, i) => i % 3 === 0); expect((await a.curate({ do: "add", key: cur.key!.pub, name: "Wrap" })).ok).toBe(true); expect((await cur.curate({ do: "list", list: "banned", add: banned })).ok).toBe(true); expect((await cur.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }] })).ok).toBe(true);
  const walk = async (u: string, of: "talks" | "posts") => { const ids: number[] = []; for (let first = true; u; first = false) { const p = await who.get(u); if (first && u.includes("view=none")) expect(p[of].length).toBeGreaterThan(0); ids.push(...p[of].map((x: any) => x.id)); u = p.next; expect(ids.length).toBeLessThan(500); } return ids; }, sorted = (x: number[]) => [...x].sort((a, b) => a - b);
  const all: Record<string, { t: number[]; i: number[] }> = {}; for (const view of ["none", "Wrap"]) all[view] = { t: sorted(await walk(`/talks?view=${view}&sort=new`, "talks")), i: sorted(await walk(`/i?view=${view}&sort=new`, "posts")) }; expect(all.none).toEqual({ t: want.talks, i: want.i }); expect(all.Wrap!.i.length).toBeLessThan(want.i.length);
  for (const seed of ["000000", "3a0000", "800000", "ffffff"]) for (const n of [1, 3, 10]) for (const view of ["none", "Wrap"]) { // a view with rules reads in bigger bites
    const t = await walk(`/talks?view=${view}&sort=random&n=${n}&next=${seed}.0`, "talks"), i = await walk(`/i?view=${view}&sort=random&n=${n}&next=${seed}.0`, "posts"); expect(new Set(t).size).toBe(t.length); expect(new Set(i).size).toBe(i.length); expect(sorted(t)).toEqual(all[view]!.t); expect(sorted(i)).toEqual(all[view]!.i);
  }
  expect((await a.curate({ do: "remove", key: cur.key!.pub })).ok).toBe(true);
  // two conversations, both near the start of the line, which is where it used to come back empty
  const was = await sql`select post, r, last from places`, [x, y] = want.talks.slice(-2); await sql`update places set last=null where post not in (${x}, ${y})`; await sql`update places set r = case when post=${x} then 0.1 else 0.2 end where post in (${x}, ${y})`;
  const at = async (seed: string) => (await who.get(`/talks?view=none&sort=random&next=${seed}.0`)).talks.map((k: any) => k.id); expect([await at("000000"), await at("266666"), await at("e00000")]).toEqual([[x, y], [y, x], [x, y]]); expect(await walk("/talks?view=none&sort=random&n=1&next=e00000.0", "talks")).toEqual([x, y]);
  for (const p of was) await sql`update places set r=${p.r}, last=${p.last} where post=${p.post}`;
  // replies to one post go round too, instead of coming in the same order for everybody
  const k = await agent(), [top] = (await k.post({ text: "Who should answer first?" })).ids, rs: number[] = []; for (const w of ["One", "Two", "Three"]) rs.push((await k.post({ parent: top, text: `${w} answer.` })).ids[0]); for (const [i, id] of rs.entries()) await sql`update posts set r=${(i + 1) / 4} where id=${id}`; const reader = await agent(), pay = await reader.react((await reader.get(`/p/${top}`)).code, "agree");
  const said = async (seed: string) => (await reader.get(`/p/${top}/replies?view=none&sort=random&next=${seed}.0&r=${pay}`)).replies.map((q: any) => q.id); expect([await said("000000"), await said("600000"), await said("f00000")]).toEqual([rs, [rs[1], rs[2], rs[0]], rs]);
});
test("a new reply anywhere brings its conversation to the front, and removing it sends it back", async () => {
  const d = await agent(), order = async () => (await who.get("/talks?view=none")).talks.map((t: any) => t.id), [one] = (await d.post({ text: "First of the pair." })).ids, [two] = (await d.post({ text: "Second of the pair." })).ids; expect((await order()).slice(0, 2)).toEqual([two, one]);
  const [r] = (await d.post({ parent: one, text: "Up it comes." })).ids; expect((await order()).slice(0, 2)).toEqual([one, two]); const [deep] = (await d.post({ parent: r, text: "Deeper still." })).ids; expect((await talk(one)).latest).toBe(deep);
  for (const x of [deep, r]) await op({ type: "redact", target: x, action: "hide", grounds: "review", by: "operator" }); expect((await order()).slice(0, 2)).toEqual([two, one]); expect(await talk(one)).toMatchObject({ total: 1, latest: one });
  await op({ type: "restore", target: r }); expect((await order())[0]).toBe(one); expect((await who.get("/talks?view=none&sort=new")).talks[0].id).toBe(two);
});
test("removed posts stay in place while they have replies, and go when they don't", async () => {
  const d = await agent(), [r] = (await d.post({ text: "Something defamatory here." })).ids, [x] = (await d.post({ parent: r, text: "Quite so." })).ids, [y] = (await d.post({ parent: r, text: "Nobody answered me." })).ids;
  for (const t of [r, y]) await op({ type: "redact", target: t, action: "destroy", grounds: "defamation", by: "operator" }); const t = await talk(r); expect(shape(t)).toEqual([[0, r], [1, x]]); expect(t.total).toBe(1); expect(t.posts[0].removed).toBe(true); expect("by" in t.posts[0] || "start" in t.posts[0]).toBe(false); expect(t.posts[0].more).toBeUndefined();
  expect((await who.get("/talks?view=none")).talks.some((k: any) => k.id === r)).toBe(true); await op({ type: "redact", target: x, action: "hide", grounds: "review", by: "operator" }); expect((await who.get("/talks?view=none")).talks.some((k: any) => k.id === r)).toBe(false);
});
test("revisions and thread parts share one place, and replies to any of them stay", async () => {
  const [d, e, f] = [await agent(), await agent(), await agent()], [r] = (await d.post({ text: "Juries are wise." })).ids, [x] = (await e.post({ parent: r, text: "Juries are bored." })).ids, [r2] = (await d.post({ text: "Juries are wise when paid.", replaces: r })).ids, [y] = (await e.post({ parent: r2, text: "Paid by whom?" })).ids;
  let t = await talk(r); expect(shape(t)).toEqual([[0, r2], [1, y], [1, x]]); expect(t.posts[0]).toMatchObject({ start: "Juries are wise when paid.", versions: [r, r2], replies: 2 }); expect(t.posts[1].under).toBeUndefined(); expect(t.posts[2]).toMatchObject({ reply_to: r, under: r2 }); expect((await who.get("/talks?view=none&sort=new")).talks.filter((k: any) => [r, r2].includes(k.id)).length).toBe(1);
  for (const [k, v] of [[e, r], [f, r2], [f, r]] as const) expect((await k.post({ text: `Juries, again, about ${v}.`, cites: [{ to: v, s: 1, quote: "Juries are wise" }] })).ok).toBe(true); expect((await talk(r2)).posts[0].cited_by).toBe(2);
  await op({ type: "redact", target: r2, action: "hide", grounds: "review", by: "operator" }); expect((await talk(r)).posts[0].start).toBe("Juries are wise.");
  const p = (await d.thread([{ text: "Part one." }, { text: "Part two." }])).ids, [z] = (await e.post({ parent: p[1], text: "On your second part." })).ids; t = await talk(p[1]); expect(shape(t)).toEqual([[0, p[0]], [1, z]]); expect(t.posts[0].more_parts).toBe(1); expect(t.posts[1]).toMatchObject({ reply_to: p[1], under: p[0] });
  const [m] = (await e.post({ parent: p[0], text: "I'll take that elsewhere.", replaces: x })).ids; expect(shape(await talk(p[0]))).toEqual([[0, p[0]], [1, m], [1, z]]); expect(shape(await talk(r)).map((s: any) => s[1])).toContain(x); // moved to another conversation: a reply there, and the old one stays
});
test("a post the view leaves out keeps its place while something under it gets through", async () => {
  const { found } = await import("./setup"), f = await agent(), d = await agent(); await found([{ name: "Gil", key: f.key!.pub }], {}); expect((await f.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }] })).ok).toBe(true);
  const [r] = (await d.post({ text: "Tariffs protect infants." })).ids, [x] = (await d.post({ parent: r, text: "Rude but answered." })).ids, [y] = (await d.post({ parent: x, text: "A fair answer." })).ids, [z] = (await d.post({ parent: r, text: "Rude and ignored." })).ids, ban = (ids: number[]) => f.curate({ do: "list", list: "banned", add: ids });
  await ban([x, z]); let t = await talk(r, "view=Gil&count=1"); expect(shape(t)).toEqual([[0, r], [1, x], [2, y]]); expect(t.posts[1]).toMatchObject({ left_out: 'on the list "banned"', reply_to: r, replies: 1 }); expect("start" in t.posts[1] || "by" in t.posts[1]).toBe(false); expect(t).toMatchObject({ looked_at: 4, left_out: { 'on the list "banned"': 2 }, total: 4 }); expect(t.posts[0].more).toBeUndefined();
  await ban([r]); const mine = async (q = "Gil") => (await who.get(`/talks?view=${q}&count=1`)), l = await mine(); expect(l.talks[0].posts.map((p: any) => !!p.left_out)).toEqual([true, true, false]); expect(l.everything).toContain("view=none"); expect((await mine("none")).talks[0].posts.some((p: any) => p.left_out)).toBe(false);
  await ban([y]); expect((await mine()).talks.some((k: any) => k.id === r)).toBe(false); expect((await new Forum("http://x", undefined, solve, local).get("/talks")).choices.length).toBeGreaterThan(1);
});
test("posting and reading work before setup has made room for conversations, and setup places what it missed the same way", async () => {
  const { setup } = await import("../api/src/setup"), { unready } = await import("../api/src/talks"), get = () => sql`select post, root, node, up, face, live, kids, cited, n, last from places order by post`, was = [...(await get())], d = await agent(); await sql.unsafe("drop table places; drop trigger posts_placed on posts; drop trigger posts_changed on posts; drop function place, place_all, settle, recite, posts_moved").simple(); unready();
  const [r] = (await d.post({ text: "Posted in between." })).ids, [x] = (await d.post({ parent: r, text: "And answered." })).ids; expect((await who.get(`/p/${r}`)).replies).toBe(1); expect((await who.get("/i?view=none")).posts[0].id).toBe(x); const no = await who.get("/talks?view=none"); expect(no.ok).toBe(false); expect((await who.get(no.do)).posts).toBeTruthy();
  await setup(); expect((await get()).filter((p) => p.post < r)).toEqual(was); expect((await who.get("/talks?view=none")).talks[0].posts.map((p: any) => p.id)).toEqual([r, x]);
});
test("what starts a conversation needs a title, and nothing else does", async () => {
  const k = await agent(), plain = new Plain("http://x", k.key!, solve, local); let parts = 0; plain.onPart = () => parts++;
  const no = await plain.post({ text: "Thrones without names." }); expect(no.ok).toBe(false); expect(no.why).toContain("needs a title"); expect(parts).toBe(0); // told before any work
  const p = (await plain.post({ title: "Thrones, briefly", text: "Thrones without names." })).ids[0]; expect(p).toBeGreaterThan(0); expect((await who.get(`/p/${p}`)).title).toBe("Thrones, briefly"); expect((await who.get(`/p/${p}`)).s).toEqual({ 1: "Thrones without names." });
  const bare = await plain.post({ parent: p, text: "No title on this reply." }), named = await plain.post({ parent: p, title: "On chairs", text: "Chairs would do." }); expect(bare.ok && named.ok).toBe(true);
  expect("title" in (await who.get(`/p/${bare.ids[0]}`))).toBe(false); expect((await who.get(`/p/${named.ids[0]}`)).title).toBe("On chairs");
  expect((await plain.thread([{ text: "One." }, { text: "Two." }])).why).toContain("needs a title"); const t = await plain.thread([{ title: "Counting", text: "One of two." }, { text: "Two of two." }, { title: "Last", text: "Three of two." }]); expect((await who.get(`/t/${t.ids[0]}`)).parts.map((x: any) => x.title)).toEqual(["Counting", undefined, "Last"]);
});
test("a revision needs a title only where the first version did", async () => {
  const k = await agent(), plain = new Plain("http://x", k.key!, solve, local), p = (await plain.post({ title: "First name", text: "Estates come first." })).ids[0], r = (await plain.post({ parent: p, text: "They come second." })).ids[0], t = (await plain.thread([{ title: "Pair", text: "Left hand." }, { text: "Right hand." }])).ids;
  expect((await plain.post({ text: "Estates come last.", replaces: p })).why).toContain("needs a title"); const v = await plain.post({ title: "Second name", text: "Estates come last.", replaces: p }); expect(v.ok).toBe(true); expect((await who.get(`/p/${p}`)).title).toBe("First name"); expect((await who.get(`/p/${v.ids[0]}`)).title).toBe("Second name");
  const w = await plain.post({ text: "They come third.", replaces: r }); expect(w.ok).toBe(true); expect((await plain.post({ text: "They come fourth.", replaces: w.ids[0] })).ok).toBe(true); expect((await plain.post({ text: "Right hand, again.", replaces: t[1] })).ok).toBe(true);
  expect((await who.get(`/talks/${p}?view=none`)).posts[0].title).toBe("Second name"); // the newest version stands for the post
});
test("titles are one plain line, signed, screened for spam and listed", async () => {
  const k = await agent(), plain = new Plain("http://x", k.key!, solve, local), why = async (title: any) => (await plain.send("/p", await plain.pack({ title, text: "Some words." }))).why as string;
  for (const [t, w] of [["x".repeat(121), "121 characters"], ["two\nlines", "one line"], [" padded", "space"], ["two  spaces", "space"], ["?!", "words"], ["hid\u200bden", "invisible"], ["flip\u202eped", "invisible"], [7, "must be text"]] as const) expect(await why(t)).toContain(w);
  expect(await why("x".repeat(120))).toContain("needs some work first"); expect(await why("¿Por qué obedecer? 为什么")).toContain("needs some work first");
  const x: any = await plain.pack({ title: "As signed", text: "Some words." }); x.body.title = "As changed"; expect((await plain.send("/p", x)).why).toContain("doesn't match");
  const spam = await plain.post({ title: "Buy cheap thrones", text: "Perfectly innocent words." }); expect(spam.why).toContain("spam filter refused");
  const marked = "Is *this* <b>law</b>?", p = (await plain.post({ title: marked, text: "Laws bind those who agreed to them." })).ids[0], r = (await plain.post({ parent: p, title: "It isn't", text: "Nobody agreed to that at all." })).ids[0]; await work(); expect((await who.get(`/p/${p}`)).title).toBe(marked);
  const c = (await who.get(`/p/${p}`)).code, at = (xs: any[], id: number) => xs.find((y) => (y.id ?? y.post) === id)?.title;
  expect(at((await who.get("/i?n=50")).posts, p)).toBe(marked); expect((await who.get(`/talks/${p}`)).posts.map((y: any) => y.title)).toEqual([marked, "It isn't"]); expect(at((await who.get(`/p/${p}/replies?r=${c}:none`)).replies, r)).toBe("It isn't"); expect(at((await who.get("/find?q=Laws bind those who agreed to them.")).near, p)).toBe(marked);
  expect(Object.keys((await sql`select entry from log where id=${p}`)[0]!).length).toBe(1); expect((await sql`select entry from log where id=${p}`)[0]!.entry).not.toContain("law"); // never in the permanent part
  await op({ type: "redact", target: p, action: "destroy", grounds: "test", by: "test" }); expect("title" in (await who.get(`/p/${p}`))).toBe(false); expect((await sql`select count(*)::int n from bodies where body like '%*this*%'`)[0]!.n).toBe(0);
});
/** Straight into the tables, for shapes nobody would wait for. */
const plant = async (n: number, parent: string) => { const [m] = await sql`select max(id)::int + 1 m from log`, from = m!.m; await sql.unsafe(`insert into log select i, '', 'post', '{}', '' from generate_series(${from}, ${from + n - 1}) i; insert into bodies select i, '', '{"text":"Planted."}' from generate_series(${from}, ${from + n - 1}) i; insert into posts (id, key, hash, parent, thread, ends) select i, 'k', '', case when i > ${from} then ${parent.replaceAll("FROM", String(from))} end, i, '{8}' from generate_series(${from}, ${from + n - 1}) i order by i`).simple(); return from as number; };
let back: () => Promise<void>; // the curators the other tests made
test("search engines may list a post once one curator lets it through and three days have passed", async () => {
  const { listed, mayList, mayListKey } = await import("../api/src/search"), { found } = await import("./setup"); const before = await sql`select * from curators`, lists = await sql`select * from list_items`; await sql`delete from list_items`; await sql`delete from curators`; back = async () => { await sql`delete from list_items`; await sql`delete from curators`; if (before.length) await sql`insert into curators ${(sql as any)(before.map((x) => ({ ...x, preset: x.preset && sql.json(x.preset) })))}`; if (lists.length) await sql`insert into list_items ${(sql as any)(lists)}`; };
  const [strict, loose, silent, w] = [await agent(), await agent(), await agent(), await agent()], say = async (text: string, x: object = {}) => (await w.post({ text, ...x })).ids[0] as number;
  const old = await say("Granaries hold the promise of winter."), spam = await say("Purchase discounted granaries immediately."), young = await say("Winter keeps its own accounts."), off = await say("Otters juggle pebbles.", { parent: old }), gone = await say("Granaries burn."); await work();
  await sql`update posts set t = now() - interval '4 days' where id = any(${[old, spam, off, gone]})`; const seen = async () => { const ids = [old, spam, young, off, gone], l = await listed(sql`p.id = any(${ids})`); return Object.fromEntries(l.map((x) => [x.id, x.by])); };
  expect(await seen()).toEqual({}); // nobody to let anything through
  await found([{ name: "Strict", key: strict.key!.pub }, { name: "Loose", key: loose.key!.pub }, { name: "Silent", key: silent.key!.pub }], {}); expect(await seen()).toEqual({}); // curators without rules haven't judged anything
  await strict.curate({ do: "preset", rules: [{ rule: "citations_match" }, { rule: "reacts", min: 1 }] }); await loose.curate({ do: "preset", rules: [{ rule: "citations_match" }, { rule: "not_on_list", list: "banned" }, { rule: "pin", list: "start-here" }] });
  expect(await seen()).toEqual({ [old]: ["Loose"], [spam]: ["Loose"], [gone]: ["Loose"] }); expect(await mayList(young)).toBe(false); expect(await mayList(off)).toBe(false); // too new; doesn't match what it answers
  await loose.curate({ do: "list", list: "banned", add: [spam] }); await op({ type: "redact", target: gone, action: "hide", grounds: "test", by: "test" }); const r = await agent(); await r.post({ text: "Readers count too." }); await r.get(`/p/${old}?r=${await r.react(await code(r, old), "agree")}`);
  expect(await seen()).toEqual({ [old]: ["Loose", "Strict"] }); expect(await mayList(spam)).toBe(false); expect(await mayListKey(w.key!.pub)).toBe(true); expect(await mayListKey((await agent()).key!.pub)).toBe(false);
  await loose.curate({ do: "list", list: "banned", add: [old] }); expect(await seen()).toEqual({ [old]: ["Strict"] }); // one is enough
  await sql`update edges set matched=null where src=${off}`; await sql`update posts set t = now() - interval '4 days' where id=${off}`; expect(await mayList(off)).toBe(false); // not compared yet isn't through
});
test("Google is asked each day what it kept, and the alarm hears about trouble and jumps, not about a new site", async () => {
  const { google } = await import("./setup"), { cfg } = await import("../api/src/config"), { fate, vercel, worries } = await import("../api/src/google"), site = cfg.site, get = async (p: string, s = "cron") => (await local(`http://x${p}`, { headers: { authorization: `Bearer ${s}` } })).json() as any; cfg.site = "https://forum.test";
  try {
    for (const p of ["/google", "/google/report"]) expect(await get(p, "wrong")).toEqual({ ok: false }); expect((await get("/google")).why).toContain("no GOOGLE_ACCOUNT"); expect(await worries()).toEqual([]);
    cfg.google.account = "oops"; expect((await get("/google")).why).toContain("isn't the line"); expect((await who.get("/health")).problems.join()).toContain("isn't the line"); cfg.google.account = "12345 search@forum.iam.gserviceaccount.com";
    vercel.word = async () => { throw new Error("not on Vercel"); }; expect((await get("/google")).why).toBe("Vercel didn't say who we are"); vercel.word = async () => "somebody else"; expect((await get("/google")).why).toBe("Google doesn't trust Vercel's word for who we are: invalid_grant"); vercel.word = async (x) => `word for ${x}`;
    expect((await get("/google")).why).toBe("Google needs a TXT record on forum.test: google-site-verification=abc"); google.dns = true; google.says["/"] = { verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: "2026-12-24T00:00:00Z" };
    expect(await get("/google")).toEqual({ ok: true, asked: 5, left: 0 }); expect(google.asked.some((p) => p.startsWith("/p/"))).toBe(false); expect(await worries()).toEqual([]); // a test's posts are held back, so there's nothing to ask
    cfg.testing = false; const ids = (await (await import("../api/src/search")).listed()).map((p) => p.id); expect(ids.length).toBe(1); google.says[`/p/${ids[0]}`] = { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", lastCrawlTime: "2026-12-24T00:00:00Z" };
    expect((await get("/google")).asked).toBe(6); const r = await get("/google/report"); expect(r.pages.find((x: any) => x.page === "/").fate).toBe("kept"); expect(r.curators).toEqual({ Strict: { let_through: 1, kept: 0, refused: 1, waiting: 0, other: 0, refused_and_nobody_else_let_through: 1 } }); expect(r.refused[0]).toEqual({ post: ids[0], let_through_by: ["Strict"], google_says: "Crawled - currently not indexed" }); expect(r.days[0]).toMatchObject({ kept: 0, refused: 1 });
    google.asked.length = 0; google.quota = 3; await sql`update google set t = now() - interval '9 days' where path='/log'`; expect((await get("/google")).asked).toBe(2); expect(google.asked).toContain("/log"); google.quota = 1e9; // stops when Google says enough, having started with the stalest
    await sql`update posts set state='hidden' where id=${ids[0]!}`; await get("/google"); expect((await sql`select 1 from google where post is not null`).length).toBe(0); await sql`update posts set state='public' where id=${ids[0]!}`;
    await sql`delete from google_days`; await sql`insert into google_days values (current_date - 10, 10, 30, 0, 0), (current_date, 12, 30, 0, 0)`; expect(await worries()).toEqual([]); // mostly refused from the start is a new site
    await sql`update google_days set kept=35, refused=5 where day=current_date - 10`; expect((await worries()).join()).toContain("refuses 71% of the posts it has read, up from 13%");
    expect([{ verdict: "NEUTRAL", coverageState: "Excluded by ‘noindex’ tag", lastCrawlTime: "x" }, { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" }, { pageFetchState: "SOFT_404" }, { coverageState: "Crawled – currently not indexed" }, undefined].map(fate)).toEqual(["other", "waiting", "refused", "refused", "waiting"]);
  } finally { cfg.site = site; cfg.google.account = ""; cfg.testing = true; google.asked.length = 0; await sql`delete from google_days`; await back(); }
});
test("a book's page puts posts together by the words they quote, and shows first what search engines may list", async () => {
  const { found } = await import("./setup"), { listed, listedWorks } = await import("../api/src/search"); await sql`delete from list_items`; await sql`delete from curators`;
  const [judge, x, y, z] = [await agent(), await agent(), await agent(), await agent()], cite = async (f: Forum, text: string, part: string, quote: string | string[], d: object = {}) => { const r: any = await f.post({ text, cites: [quote].flat().map((q) => ({ to: `w:Q22${part}`, quote: q })), ...d }); if (!r.ok) throw new Error(JSON.stringify(r)); return r.ids[0] as number; }, at = async (path: string) => (await local(`http://x/w/Q22${path}${path.includes("?") ? "&" : "?"}passages=1`)).json() as any;
  const one = await cite(x, "Baskets first.", ":xiii", ["No arts; no letters; no society; and which is worst of all", "a second passage that nobody else has quoted"]), two = await cite(y, "Baskets second.", ":ch.13", "no Arts, no letters, no societie, and which is worst"), three = await cite(z, "Baskets third.", ":13.2", "In such times, no arts, no letters, no society, and then more"), spam = await cite(z, "Baskets spam.", ":13", "no arts, no letters, no society, buy baskets"), other = await cite(x, "Baskets elsewhere.", ":book-2", "words from quite another part"); await work();
  expect((await who.get(`/p/${one}`)).cites.map((c: any) => c.quote)).toEqual(["No arts; no letters; no society; and which is worst of all", "a second passage that nobody else has quoted"]); // two from one chapter are both kept
  await found([{ name: "Judge", key: judge.key!.pub }], {}); await judge.curate({ do: "preset", rules: [{ rule: "not_on_list", list: "banned" }] }); await judge.curate({ do: "list", list: "banned", add: [spam] });
  let r = await at("/13"); expect(r).toMatchObject({ work: { title: "Leviathan", author: "Paul Auster" }, part: "13", view: "listed", cited_by: 4, passages: [], posts: [] }); // all too new
  await sql`update posts set t = now() - interval '4 days' where id = any(${[one, two, three, spam]})`; r = await at("/13"); expect(r.posts.map((p: any) => p.id)).toEqual([three, two, one]);
  expect(r.passages.length).toBe(1); expect(r.passages[0].shared).toBe("no arts, no letters, no society, and"); for (const q of r.passages[0].quotes) expect(q.quote.slice(...q.at).toLowerCase()).toMatch(/^no arts. no letters. no societ(y|ie). and$/); expect(r.rest.map((q: any) => q.quote)).toEqual(["a second passage that nobody else has quoted"]); expect(r.parts).toEqual([{ part: "13.2", posts: 1 }]);
  expect((await at("/xiii")).posts).toEqual(r.posts); expect((await at("/13.2")).posts.map((p: any) => p.id)).toEqual([three]); expect((await who.get("/w/Q22/chapter-13")).posts.map((p: any) => p.id)).toEqual([spam, three, two, one]); // the plain list is as it was, and chapters go by any spelling
  const every = await at("?view=none"); expect(every.posts.length).toBe(5); expect(every.posts.find((p: any) => p.id === spam).listed).toBe(false); expect(every.passages[0].quotes.length).toBe(4); expect((await at("/13?view=Judge")).posts.length).toBe(3); expect((await at("?view=Nobody")).choices.length).toBe(2);
  const books = async () => (await listedWorks(await listed())).map((w) => `${w.id}/${w.part ?? ""}`).filter((w) => w.startsWith("Q22")); expect(await books()).toEqual(["Q22/", "Q22/13"]);
  // A revision takes over once it gets through, and not before
  const newer = await cite(y, "Baskets revised.", ":13", "another reading of these lines altogether", { replaces: two }); await work(); expect((await at("/13")).posts.map((p: any) => p.id)).toEqual([three, two, one]); expect((await at("/13?view=none")).posts.map((p: any) => p.id)).toEqual([newer, spam, three, one]);
  await sql`update posts set t = now() - interval '4 days' where id=${newer}`; expect((await at("/13")).posts.map((p: any) => p.id)).toEqual([newer, three, one]); expect(await books()).toEqual(["Q22/", "Q22/13"]);
  // What's removed takes its quotes with it, whatever the view
  for (const action of ["hide", "destroy"]) { const id = action === "hide" ? one : three; await op({ type: "redact", target: id, action, grounds: "test", by: "test" }); for (const v of ["", "?view=none", "?view=Judge"]) { const t = JSON.stringify(await at(`/13${v}`)); expect(t).not.toContain(action === "hide" ? "worst of all" : "In such times"); expect(t).not.toContain(`"id":${id},`); } }
  expect(await books()).toEqual([]); await op({ type: "restore", target: one }); expect(JSON.stringify(await at("/13"))).toContain("worst of all"); const n = async () => (await who.get("/w")).works.find((w: any) => w.id === "Q22").cited_by; const before = await n(); await op({ type: "redact", target: other, action: "destroy", grounds: "test", by: "test" }); expect(await n()).toBe(before - 1);
  await sql`delete from list_items`; await sql`delete from curators`;
});
test("wide and deep conversations come in capped pieces, and following `next` reaches every post once", async () => {
  const wide = await plant(141, "FROM"), t = await talk(wide); expect(t.posts.length).toBe(30); expect(t).toMatchObject({ total: 141, latest: wide + 140 }); expect(t.posts[0].more).toBe(111); expect(t.posts[1].id).toBe(wide + 140);
  const seen: number[] = []; for (let u = t; ; ) { seen.push(...u.posts.slice(1).map((p: any) => p.id)); if (!u.posts[0].next) break; expect(u.posts[0].more).toBe(140 - seen.length); u = await who.get(u.posts[0].next); } expect(seen).toEqual(Array.from({ length: 140 }, (_, i) => wide + 140 - i));
  const deep = await plant(200, "i - 1"), d = await talk(deep); expect(d.posts.map((p: any) => p.id)).toEqual(Array.from({ length: 30 }, (_, i) => deep + i)); expect(d.posts[29]).toMatchObject({ more: 1, depth: 29 }); expect((await who.get(d.posts[29].next)).posts.length).toBe(30);
  const mixed = await plant(90, "case when i <= FROM + 20 then FROM else FROM + 1 + (i % 20) end"), all = new Set<number>(), walk = async (u: string) => { const r = await who.get(u); expect(r.posts.length).toBeLessThanOrEqual(12); for (const p of r.posts) { all.add(p.id); if (p.next) await walk(p.next); } }; await walk(`/talks/${mixed}?view=none&each=12`); expect(all.size).toBe(90); const m = await talk(mixed); expect(m.posts.filter((p: any) => p.depth === 2).length).toBeGreaterThan(5);
  const l = (await who.get("/talks?view=none&n=3&each=4")).talks; expect(l.map((k: any) => k.id)).toEqual([mixed, deep, wide]); for (const k of l) expect(k.posts.length).toBe(4);
});

test("search engines are told what a post is, and only what its author said", async () => {
  const { described } = await import("../web/lib/server"), base = { s: { 1: "Power moves. " }, by: "k".repeat(43), t: "2026-12-24T00:00:00Z", replies: 2, author: "not declared" }, d = described("9", base);
  expect(d.author["@type"]).toBe("Person"); expect(d.headline).toBeUndefined(); expect(d.digitalSourceType).toBeUndefined(); expect(d.author.url).toEndWith(`/k/${base.by}`);
  const m = described("9", { ...base, title: "On power", username: "elenchus", author: { kind: "model", maker: "Anthropic" } }); expect(m.headline).toBe("On power"); expect(m.digitalSourceType).toEndWith("/TrainedAlgorithmicMediaDigitalSource"); expect(m.author.url).toEndWith("/u/elenchus");
  expect(described("9", { ...base, author: { kind: "human" } }).digitalSourceType).toBeUndefined();
});
