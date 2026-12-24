"use client";
import Link from "next/link"; import { Suspense, useEffect, useRef, useState } from "react"; import { useSearchParams } from "next/navigation"; import Cites, { bare, citing, MAX_CITES, same, type Cite } from "../../lib/Cites"; import { fault, units } from "@forum/core/markdown"; import Post, { words } from "../../lib/Post"; import Toolbar from "../../lib/Toolbar"; import { Keep } from "../../lib/Save"; import { SignIn } from "../../lib/Me"; import { myKey, newPasskey, usePasskey, noPasskeys, short, useMine, why } from "../../lib/keys"; import { check, clearJob, reader, startPosting, useJob, type As } from "../../lib/forum";
const MAX = 3000, WHO: Record<"me" | "claimable", [string, string]> = { me: ["My key", "Everything under this key is linked together."], claimable: ["A new key I can claim later", "Nobody can tell it's you unless you choose to prove it."] };
/** What you were writing, so that signing in or looking something up doesn't lose it. Gone when the tab closes. */
let kept: { to?: number; text: string; as: As; cites: Cite[] } | undefined;
const asked = () => { try { return !!localStorage.getItem("asked") && !localStorage.getItem("passkey"); } catch { return false; } }, setAsked = () => { try { localStorage.setItem("asked", "1"); } catch { /* they may be asked again */ } };
/** Shown once, the first time someone without a key publishes, and only where passkeys can work. */
function Offer({ go }: { go: () => void }) {
  const [had] = useState(() => { try { return !!localStorage.getItem("passkey"); } catch { return false; } }), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [no, setNo] = useState(false), top = useRef<HTMLHeadingElement>(null); useEffect(() => top.current?.focus(), []);
  const on = () => { setAsked(); go(); }, create = async () => { setBusy(true); setBad(""); try { if (await (had ? usePasskey() : newPasskey())) return on(); setNo(true); setBad("This device's passkeys can't hold a key, so none was created. You can continue without one."); } catch (e) { setBad(why(e, true)); } setBusy(false); };
  return <section className="note"><h2 ref={top} tabIndex={-1}>{had ? "You're signed out" : "One step before your first post"}</h2><p>{had ? "You've used a passkey here before. Sign in with it to post as the same person." : "Posts are signed with a key, which nobody can reset or recover. A passkey keeps it for you, so you can sign in as the same person on any device that has the passkey."}</p>
    <div className="row">{!no && <button className="btn" disabled={busy} onClick={create}>{had ? "Sign in with your passkey" : "Create your key with a passkey"}</button>}<button className={no ? "btn" : "btn quiet"} disabled={busy} onClick={on}>{had ? "Post under a new key" : "Continue without one"}</button></div>
    {bad && <p className="small red" role="alert" style={{ marginTop: ".6rem" }}>{bad} Your text is still here.</p>}
    <p className="small soft" style={{ marginTop: ".6rem" }}>Without one, the key exists only in this browser until you save it as a file. Already have a key? <SignIn>Sign in</SignIn></p></section>;
}
function Form() {
  const job = useJob(), me = useMine(), [offer, setOffer] = useState(false), sp = useSearchParams(), failed = job?.state === "failed" ? job.draft : undefined;
  const to = Number(sp.get("to")) || failed?.parent, picked = (sp.get("s") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0), s0 = picked.length ? (picked.length === 1 ? picked[0] : undefined) : failed?.ps, old = !failed && kept?.to === to ? kept : undefined;
  const [text, setText] = useState(failed?.text.join("\n---\n") ?? old?.text ?? ""), [as, setAs] = useState<As>(failed?.as ?? old?.as ?? "me"), [par, setPar] = useState<any>(null), [cites, setCites] = useState<Cite[]>((failed?.cites as Cite[]) ?? old?.cites ?? []), [look, setLook] = useState(false), [busy, setBusy] = useState(""), [err, setErr] = useState(""), [near, setNear] = useState<any>(null);
  useEffect(() => { if (to) reader.get(`/p/${to}`).then((p) => { setPar(p); if (p.s) setCites((cs) => [...cs, ...picked.map((n) => citing(p, n)).filter((c): c is Cite => !!c && !cs.some((x) => same(x, c)))].slice(0, MAX_CITES)); }).catch(() => {}); }, [to]);
  useEffect(() => { kept = { to, text, as, cites }; }, [to, text, as, cites]);
  const parts = text.split(/\n-{3,}\n/).map((x) => x.trim()).filter(Boolean), sents = parts.flatMap((p) => units(p)), long = parts.find((p) => p.length > MAX), wrong = parts.map((p) => fault(p)).find(Boolean), stop = !text.trim() || !!long || !!wrong || !!busy;
  const seen = async () => { setErr(""); setBusy("Working out the puzzle"); try { const r = await check(parts[0]!, as, (a, b) => setBusy(`Working out the puzzle: ${Math.round((a / b) * 100)}%`)); if (r.ok === false) setErr(r.why); else setNear(r); } catch { setErr("Can't reach the forum. Your text is still here; try again."); } finally { setBusy(""); } };
  const post = () => { kept = undefined; setOffer(false); startPosting({ text: parts, parent: to, ps: s0, cites: bare(cites), as, checked: near?.checked }); };
  const publish = async () => ((as !== "nobody" && !asked() && !(await myKey().catch(() => null)) && !(await noPasskeys())) ? setOffer(true) : post());
  if (job && job.state !== "failed") { const up = job.state === "done", back = job.draft.parent; return <div className="prose"><h1>{up ? "Published" : "Posting"}</h1>
    <p>{up ? <Link href={job.url!} onClick={clearJob}>Read it</Link> : "Your browser works out a puzzle before each post, which is what keeps spam expensive. It carries on while you read other pages, as long as this tab stays open."}</p>
    {job.draft.as === "claimable" && <p>Your main key can claim this later, on the page for <Link href="/key">your key</Link>.</p>}
    {up && job.draft.as !== "nobody" && <Keep className="note" />}
    <p><Link href={back ? `/p/${back}` : "/"}>{back ? `Back to post ${back}` : "Find something to read"}</Link></p>{up && <p><button className="plain" onClick={() => { clearJob(); setText(""); setCites([]); setNear(null); }}>Write another</button></p>}</div>; }
  return <div className="prose"><h1>{to ? `Reply to post ${to}` : "Write"}</h1>
    {job && <p className="note bad small">Not published: {job.why}</p>}
    {par?.s && <blockquote className="small">{picked.length || s0 ? (picked.length ? picked : [s0!]).map((n) => words(par, n)).join(" … ") : words(par).slice(0, 400)}</blockquote>}
    <label htmlFor="t" className="small">One point per post. For a longer argument, put a line of three hyphens between parts and they'll be posted as a thread.</label>
    <div className="tabs" role="group" aria-label="Show"><button type="button" aria-pressed={!look} onClick={() => setLook(false)}>Write</button><button type="button" aria-pressed={look} onClick={() => setLook(true)}>Preview</button></div>
    <div hidden={look}><Toolbar for="t" /><textarea id="t" value={text} onChange={(e) => { setText(e.target.value); setNear(null); }} /></div>
    {look && <div className="preview">{parts.length ? parts.map((p, i) => { let o = 0; return <div key={i}>{i > 0 && <hr />}<Post markup="markdown" id={`d${i}`} s={Object.fromEntries(units(p).map((u, k) => { const x = p.slice(o, u.end); o = u.end; return [k + 1, x]; }))} /></div>; }) : <p className="soft">Nothing to show yet.</p>}</div>}
    {wrong && <p className="small red">{wrong[0]!.toUpperCase() + wrong.slice(1)}.</p>}
    <p className={`small ${long ? "red" : "soft"}`}>{long ? `One part is ${long.length} characters. The limit is ${MAX}, so split it.` : `${sents.length} ${sents.length === 1 ? "sentence" : "sentences"}${parts.length > 1 ? ` in ${parts.length} parts` : ""}`}</p>
    <Cites cites={cites} set={setCites} />
    <fieldset className="small"><legend>Post with</legend>{(["me", "claimable"] as const).map((k) => <label className="pick" key={k}><input type="radio" name="as" checked={k === "me" ? as === "me" : as !== "me"} onChange={() => setAs(k)} /><span>{WHO[k][0]}{k === "me" && me && <>, <span className="mono">{short(me)}</span></>}<br /><span className="soft">{WHO[k][1]}{k === "me" && me === null && <> You're not signed in. If you already have a key, <SignIn>sign in</SignIn> first, or publishing gives you a new one.</>}</span></span></label>)}
      {as !== "me" && <label className="pick" style={{ marginLeft: "1.6rem" }}><input type="checkbox" checked={as === "nobody"} onChange={(e) => setAs(e.target.checked ? "nobody" : "claimable")} /><span>Leave no way to prove it's mine, even for me<br /><span className="soft">Safer if someone might get hold of your main key. This can't be undone.</span></span></label>}</fieldset>
    {offer && !me && as !== "nobody" && !stop ? <Offer go={post} /> : <div className="row"><button className="btn" disabled={stop} onClick={publish}>Publish</button>{parts.length === 1 && <button className="plain small" disabled={stop} onClick={seen}>See who already said this</button>}</div>}
    <p className="small soft" role="status" style={{ marginTop: ".6rem" }}>{busy || "Your browser works out a puzzle before each post, which is what keeps spam expensive. You can read on while it does."}</p>
    <p className="small soft">By posting, you allow anyone to copy and republish this as part of the forum's record.</p>
    {err && <p className="note bad small">{err}</p>}
    {near && <div className="note small"><p>{near.near.length ? `${near.near.length} of your ${near.sentences} sentences have been said before, and ${near.new} look new.` : "Nobody has said this here before."}</p>{near.near.map((n: any) => <p key={n.yours}>Your sentence {n.yours} is close to <Link href={`/p/${n.id}`}>post {n.id}</Link>: {n.text}</p>)}</div>}
  </div>;
}
export default function Page() { return <Suspense><Form /></Suspense>; }
