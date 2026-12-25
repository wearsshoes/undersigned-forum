"use client";
import Link from "next/link"; import { useRouter } from "next/navigation"; import { useEffect, useRef, useState } from "react"; import { findMine, noPasskeys, safe, short, signOut, useMine, type Mine } from "../../lib/keys"; import { claim, reader, useJob } from "../../lib/forum"; import { remember } from "../../lib/Me"; import Save from "../../lib/Save";
export default function Page() {
  const k = useMine(), router = useRouter(), job = useJob(), [say, setSay] = useState(""), [bad, setBad] = useState(""), [open, setOpen] = useState<any[] | null>(null), [leaving, setLeaving] = useState(false), [pk, setPk] = useState(false);
  useEffect(() => { void noPasskeys().then((no) => setPk(!no)); }, []);
  useEffect(() => { if (k === null) { remember(); router.replace("/signin"); } setOpen(null); setLeaving(false); }, [k?.pub, k === null]);
  const go = async (f: () => Promise<string | void>) => { setSay(""); setBad(""); try { setSay((await f()) ?? ""); } catch (e: any) { setBad(e?.message ?? "That didn’t work."); } };
  // A full page load, so that nothing in this tab's memory still holds the key
  const out = (givingUp = false) => go(async () => { await signOut(k!, givingUp); location.replace("/"); });
  if (!k) return null;
  return <div className="prose"><h1>Your key</h1>
    <p>You’re signed in as <span className="mono">{short(k)}</span>. This is the whole key:</p><p className="mono">{k.pub}</p>
    <p>{k.passkey ? "Your passkey holds this key. Sign out whenever you like: signing in with the passkey, here or on any device that has it, brings back the same key." : k.saved ? "You’ve saved this key as a file. Use that to sign in elsewhere." : "This key exists only in this browser. If the browser clears its data, the key is gone, and some do that by themselves after a week without a visit. Nobody can reset or recover it, so save it."}</p>
    {!k.passkey && <div className="row"><Save k={k} look={safe(k) ? "btn quiet" : "btn"} label={k.saved ? "Save key file again" : undefined} /></div>}
    <p style={{ marginTop: "1rem" }}><button className="btn quiet" aria-expanded={k.passkey ? undefined : leaving} onClick={() => (job?.state === "working" ? setBad("Your post isn’t up yet. Wait until it is, then sign out.") : k.passkey ? out() : setLeaving(!leaving))}>Sign out</button></p>
    {leaving && <Leave k={k} out={out} stay={() => setLeaving(false)} />}
    {bad && <p className="note bad small" role="alert">{bad}</p>}{say && <p className="note small" role="status">{say}</p>}
    {k.passkey ? <details><summary>Use this key somewhere the passkey doesn’t work</summary><p style={{ marginTop: ".5rem" }}>A key file works in other programs and on copies of this forum. Whoever has the file can post as you.</p><div className="row"><Save k={k} look="btn quiet" /></div></details>
      : pk && <details><summary>Use a passkey instead</summary><p style={{ marginTop: ".5rem" }}>This key can’t be moved into a passkey, because a passkey makes its own. It would be a new identity, and your old posts would stay under <span className="mono">{short(k)}</span>. If you want that, save this key, sign out, then create a key with a passkey.</p></details>}
    <h2 style={{ marginTop: "2rem" }}>Posts you can still claim</h2><p>Posts you made under a new key “I can claim later”. Your main key can find them.</p>
    {!open ? <p><button className="btn quiet" onClick={() => go(async () => setOpen(await findMine(k, (p) => reader.get(p))))}>Find them</button></p> : !open.length ? <p className="soft">None.</p> : open.map((o) => <p key={o.post} className="small"><Link href={`/p/${o.post}`}>Post {o.post}</Link> <button className="plain" onClick={() => confirm(`Link post ${o.post} to your main key? This is permanent and public.`) && go(async () => { const r = await claim(o); if (!r.ok) throw new Error(r.why); setOpen((m) => m!.filter((x) => x.post !== o.post)); return `Post ${o.post} is now publicly yours.`; })}>Claim it</button></p>)}
  </div>;
}
/** Elsewhere, signing out is harmless. Here it can destroy the only copy of a key that isn't from a passkey. */
function Leave({ k, out, stay }: { k: Mine; out: (givingUp?: boolean) => void; stay: () => void }) {
  const [sure, setSure] = useState(false), top = useRef<HTMLHeadingElement>(null); useEffect(() => top.current?.focus(), []);
  return <section className={`note ${k.saved ? "" : "bad"}`}><h2 ref={top} tabIndex={-1}>{k.saved ? "Do you still have the file?" : "Save your key before you sign out"}</h2>
    {k.saved ? <><p>Signing out removes the key from this browser. To sign in again you’ll need your key file. Its name starts with <span className="mono">undersigned-key-{k.pub.slice(0, 6)}</span>, unless you changed it.</p><p className="row"><button className="btn" onClick={() => out()}>I have it, sign out</button><button className="plain" onClick={stay}>Stay signed in</button></p></>
      : <><p>Signing out removes the key from this browser, and this is the only copy. Without it you can never post as <span className="mono">{short(k)}</span> again, or claim posts you made to claim later.</p><div className="row"><Save k={k} /></div>
        <label className="pick" style={{ marginTop: "1rem" }}><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>I’m giving this key up for good, and I know nobody can bring it back</span></label><p className="row"><button className="btn quiet" disabled={!sure} onClick={() => out(true)}>Erase my key and sign out</button><button className="plain" onClick={stay}>Stay signed in</button></p></>}</section>;
}
