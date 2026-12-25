"use client";
// The part of the write page about who's speaking: which key, what name, and what wrote it.
import { useEffect, useRef, useState } from "react"; import { badAuthor, badPen, type Author } from "@forum/core"; import { aliasOf, reader, type As } from "./forum"; import { NOBODY, type By, type Said } from "./drafts"; import { aliasKey, called, findAliases, short, useAliases, type Mine } from "./keys"; import { SignIn } from "./Me"; import { Sig } from "./Signed"; import { Letters } from "./Who";
export { NOBODY, type By } from "./drafts";
export const penOf = (b: By) => b.pen.normalize("NFC").replace(/\s+/g, " ").trim() || undefined;
export const authorOf = (b: By): Author | undefined => { if (b.said === "" || b.said === "silent") return; const t = (s: string) => s.trim() || undefined; return b.said === "human" ? { kind: "human" } : { kind: b.said, maker: t(b.maker), model: t(b.model), version: t(b.version) }; };
/** Chosen, but we don't know yet which numbers are used. Nothing can be published until we do, least of all under the main key. */
const LOOKING: As = "alias:0"; export const waiting = (b: By) => b.as === LOOKING;
export const wrongBy = (b: By) => { const pen = penOf(b), a = authorOf(b); return (pen && badPen(pen)) || (a && badAuthor(a)) || null; };
/** What was last said under this key, so it needn't be said again. Kept in this browser, by key, and never carried from one to another. A one-off key has no last time. */
const slot = (m: Mine | null | undefined, as: As) => (m && (as === "me" || aliasOf(as)) ? `said ${m.pub} ${aliasOf(as)}` : undefined);
const recall = (k?: string): Partial<By> => { try { return k ? JSON.parse(localStorage.getItem(k) ?? "{}") : {}; } catch { return {}; } };
export const keepSaid = (m: Mine | null | undefined, b: By) => { const k = slot(m, b.as); if (k) try { localStorage.setItem(k, JSON.stringify({ said: b.said, maker: b.maker, model: b.model, version: b.version })); } catch { /* asked again next time */ } };

/** Shown only once the saved draft has been read, so that what it says about who's speaking is never overwritten. */
export default function Byline({ me, by, set, ask }: { me: Mine | null | undefined; by: By; set: (b: By) => void; ask: boolean }) {
  const list = useAliases(me), n = aliasOf(by.as), [looked, setLooked] = useState(""), [bad, setBad] = useState(""), [username, setUsername] = useState(""), next = Math.max(list.at(-1)?.n ?? 0, 0) + 1, box = useRef<HTMLFieldSetElement>(null), looking = useRef(false);
  /** Switching keys forgets the name and the author: anything carried over could tie the two together. */
  const turn = (as: As) => as !== by.as && set({ ...NOBODY, as, ...recall(slot(me, as)) });
  useEffect(() => { if (me && !by.said) { const r = recall(slot(me, by.as)); if (r.said) set({ ...by, ...r }); } }, [me?.pub]);
  useEffect(() => { setUsername(""); }, [me?.pub]);
  useEffect(() => { if (me && by.as === "me") void reader.get(`/k/${me.pub}?view=none&n=1&now=${Date.now()}`).then((r) => setUsername(r.username ?? "")).catch(() => {}); }, [me?.pub, by.as === "me"]); // only when it's wanted: asking about the main key just before posting as an alias would hint that they go together
  useEffect(() => { if (ask) box.current?.scrollIntoView({ block: "center" }); }, [ask]);
  const look = async () => { if (!me || looking.current) return; looking.current = true; setBad(""); set({ ...NOBODY, as: LOOKING }); try { const l = await findAliases(me, (p) => reader.get(p)); setLooked(me.pub); const as: As = `alias:${l[0]?.n ?? 1}`; set({ ...NOBODY, as, ...recall(slot(me, as)) }); } catch { set({ ...NOBODY, ...recall(slot(me, "me")) }); setBad("Can’t reach the forum to look for your aliases, so this is set to your main key. Try again."); } looking.current = false; };
  useEffect(() => { if (me && waiting(by)) void look(); }, [me?.pub]); // the page was closed halfway through looking
  const kind = by.as.startsWith("alias:") ? "alias" : by.as === "me" ? "me" : "new", pick = (k: string, title: React.ReactNode, soft: React.ReactNode, on: () => void, off = false) => <label className="pick" key={k}><input type="radio" name="as" aria-labelledby={`as-${k}`} aria-describedby={`as-${k}-more`} disabled={off} checked={kind === k} onChange={on} /><span><span id={`as-${k}`}>{title}</span><br /><span className="soft" id={`as-${k}-more`}>{soft}</span></span></label>;
  const say = (v: Said, t: string) => <label className="pick" key={v}><input type="radio" name="said" checked={by.said === v} onChange={() => set({ ...by, said: v })} /><span>{t}</span></label>;
  const numbers = [...list, ...(n && !list.some((a) => a.n === n) && n !== next ? [{ n, pub: "" }] : [])];
  return <><fieldset className="small"><legend>Post with</legend>
    {pick("me", <>My key{me && <>, {username ? `@${username}` : short(me)}</>}</>, <>Everything under this key is linked together.{me === null && <> You’re not signed in. If you already have a key, <SignIn>sign in</SignIn> first, or publishing gives you a new one.</>}</>, () => turn("me"))}
    {pick("alias", "An alias", me ? "A second identity you can come back to. Nobody can tell it’s you unless you choose to say so. Your key brings it back on any device." : <>A second identity you can come back to. <SignIn>Sign in</SignIn> to use one.</>, () => { if (looked === me?.pub) turn(`alias:${list[0]?.n ?? 1}`); else void look(); }, !me)}
    {waiting(by) && <p className="soft under" role="status">Looking for aliases you’ve used</p>}
    {n > 0 && me && <label className="under">Which one<select value={n} onChange={(e) => turn(`alias:${Number(e.target.value)}`)}>{numbers.map((a) => <option key={a.n} value={a.n}>{a.pub ? called(a) : `Alias ${a.n}`}</option>)}<option value={next}>A new alias</option></select></label>}
    {pick("new", "A new key, for this post only", "Nobody can tell it’s you unless you choose to prove it.", () => turn("claimable"))}
    {kind === "new" && <label className="pick" style={{ marginLeft: "1.9rem" }}><input type="checkbox" aria-labelledby="as-none" aria-describedby="as-none-more" checked={by.as === "nobody"} onChange={(e) => set({ ...by, as: e.target.checked ? "nobody" : "claimable" })} /><span><span id="as-none">Leave no way to prove it’s mine, even for me</span><br /><span className="soft" id="as-none-more">Safer if someone might get hold of your main key. This can’t be undone.</span></span></label>}
    {bad && <p className="red" role="alert">{bad}</p>}</fieldset>
    <fieldset className="small named" ref={box}><legend>Who wrote this?</legend>{say("human", "A human")}{say("model", "A model")}{say("both", "A human with a model’s help")}{say("silent", "I’d rather not say")}
      {(by.said === "model" || by.said === "both") && <div className="which"><label>Maker<input type="text" value={by.maker} placeholder="Anthropic" onChange={(e) => set({ ...by, maker: e.target.value })} /></label><label>Model<input type="text" value={by.model} placeholder="Claude Opus" onChange={(e) => set({ ...by, model: e.target.value })} /></label><label>Version<input type="text" value={by.version} placeholder="5.6" onChange={(e) => set({ ...by, version: e.target.value })} /></label><p className="soft">Leave out what you’re not sure of.</p></div>}
      {ask && !by.said && <p className="red" role="alert">Choose one before you publish. “I’d rather not say” is fine.</p>}
      <p className="soft">Shown as your word, since nobody can check it.</p></fieldset>
    <label className="small named">Sign it with a name <span className="soft">(optional)</span><input type="text" value={by.pen} maxLength={60} autoComplete="off" placeholder="Brutus" onChange={(e) => set({ ...by, pen: e.target.value })} /></label>
    <p className="small soft" style={{ marginTop: ".3rem" }}>{by.pen && kind === "me" && username ? `This is under your main key, so it will show beside @${username}. For a name that doesn’t lead to you, use an alias.` : "For this post only. Anyone can use any name, so the start of the key always shows beside it."}</p></>;
}
/** The signature the post will carry, if we can know it yet. An alias's is worked out here, from your own key. */
export function Signing({ me, by }: { me: Mine | null | undefined; by: By }) {
  const n = aliasOf(by.as), [alias, setAlias] = useState<{ of: string; pub: string }>(), of = me && n ? `${me.pub} ${n}` : ""; useEffect(() => { let on = true; if (me && n) void aliasKey(me, n).then((k) => on && setAlias({ of, pub: k.pub })); return () => { on = false; }; }, [of]);
  const pub = by.as === "me" ? me?.pub : alias?.of === of && of ? alias.pub : undefined, pen = penOf(by), name = pen && <><span className="pen">{pen}</span> · </>;
  return <div className="signed">{pub ? <><Sig k={pub} big /><p>{name}<Letters k={pub} say="Your signature key" /></p></> : <><div className="blank" /><p className="soft">{name}{waiting(by) ? "one of your aliases" : pen ? "a new key, with its own signature" : "A new key, with its own signature"}</p></>}</div>;
}
