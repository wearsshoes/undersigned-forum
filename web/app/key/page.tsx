"use client";
import Link from "next/link"; import { useRouter } from "next/navigation"; import { useEffect, useRef, useState } from "react"; import { called, findAliases, findMine, rememberAlias, noPasskeys, safe, short, signOut, useAliases, useMine, type Alias, type Mine } from "../../lib/keys"; import { claim, linkAlias, reader, takeName, useJob } from "../../lib/forum"; import { remember } from "../../lib/Me"; import Save from "../../lib/Save"; import { Sig } from "../../lib/Signed"; import { badUsername } from "@forum/core";
export default function Page() {
  const k = useMine(), router = useRouter(), job = useJob(), [say, setSay] = useState(""), [bad, setBad] = useState(""), [open, setOpen] = useState<any[] | null>(null), [leaving, setLeaving] = useState(false), [pk, setPk] = useState(false);
  useEffect(() => { void noPasskeys().then((no) => setPk(!no)); }, []);
  useEffect(() => { if (k === null) { remember(); router.replace("/signin"); } setOpen(null); setLeaving(false); }, [k?.pub, k === null]);
  const go = async (f: () => Promise<string | void>) => { setSay(""); setBad(""); try { setSay((await f()) ?? ""); } catch (e: any) { setBad(e?.message ?? "That didn’t work."); } };
  // A full page load, so that nothing in this tab's memory still holds the key
  const out = (givingUp = false) => go(async () => { await signOut(k!, givingUp); location.replace("/"); });
  if (!k) return null;
  return <div className="prose"><h1>Your profile</h1>
    <p>You’re signed in as <span className="mono">{short(k)}</span>. This is its signature, and the whole key:</p><Sig k={k.pub} big /><p className="mono" style={{ marginTop: "1rem" }}>{k.pub}</p>
    <p>{k.passkey ? "Your passkey holds this key. Sign out whenever you like: signing in with the passkey, here or on any device that has it, brings back the same key." : k.saved ? "You’ve saved this key as a file. Use that to sign in elsewhere." : "This key exists only in this browser. If the browser clears its data, the key is gone, and some do that by themselves after a week without a visit. Nobody can reset or recover it, so save it."}</p>
    {!k.passkey && <div className="row"><Save k={k} look={safe(k) ? "btn quiet" : "btn"} label={k.saved ? "Save key file again" : undefined} /></div>}
    <p style={{ marginTop: "1rem" }}><button className="btn quiet" aria-expanded={k.passkey ? undefined : leaving} onClick={() => (job?.state === "working" ? setBad("Your post isn’t up yet. Wait until it is, then sign out.") : k.passkey ? out() : setLeaving(!leaving))}>Sign out</button></p>
    {leaving && <Leave k={k} out={out} stay={() => setLeaving(false)} />}
    {bad && <p className="note bad small" role="alert">{bad}</p>}{say && <p className="note small" role="status">{say}</p>}
    {k.passkey ? <details><summary>Use this key somewhere the passkey doesn’t work</summary><p style={{ marginTop: ".5rem" }}>A key file works in other programs and on copies of this forum. Whoever has the file can post as you.</p><div className="row"><Save k={k} look="btn quiet" /></div></details>
      : pk && <details><summary>Use a passkey instead</summary><p style={{ marginTop: ".5rem" }}>This key can’t be moved into a passkey, because a passkey makes its own. It would be a new identity, and your old posts would stay under <span className="mono">{short(k)}</span>. If you want that, save this key, sign out, then create a key with a passkey.</p></details>}
    <h2 style={{ marginTop: "2rem" }}>Your username</h2><Username pub={k.pub} go={go} />
    <Aliases k={k} go={go} />
    <h2 style={{ marginTop: "2rem" }}>Posts you can still claim</h2><p>Posts you made under a new key, for one post only. Your main key can find them.</p>
    {!open ? <p><button className="btn quiet" onClick={() => go(async () => setOpen(await findMine(k, (p) => reader.get(p))))}>Find them</button></p> : !open.length ? <p className="soft">None.</p> : open.map((o) => <p key={o.post} className="small"><Link href={`/p/${o.post}`}>Post {o.post}</Link> <button className="plain" onClick={() => confirm(`Link post ${o.post} to your main key? This is permanent and public.`) && go(async () => { const r = await claim(o); if (!r.ok) throw new Error(r.why); setOpen((m) => m!.filter((x) => x.post !== o.post)); return `Post ${o.post} is now publicly yours.`; })}>Claim it</button></p>)}
  </div>;
}
type Go = (f: () => Promise<string | void>) => Promise<void>;
/** Optional. Asks the forum whether a name is free before signing anything, since it's for good. */
function Username({ pub, alias, go, took }: { pub: string; alias?: Alias; go: Go; took?: (name: string) => Promise<void> }) {
  const [now, setNow] = useState<{ username?: string; wrote: number } | null>(null), [want, setWant] = useState(""), [open, setOpen] = useState(false), id = `u${alias?.n ?? 0}`, name = want.trim().replace(/^@/, "").toLowerCase();
  // An alias brings its own answer, from the list everyone gets. Asking about it from here would show the server that this browser cares about both
  const load = async () => alias ? setNow({ username: alias.username, wrote: 1 }) : reader.get(`/k/${pub}?view=none&n=1&now=${Date.now()}`).then((r) => setNow({ username: r.username, wrote: r.wrote ?? 0 })).catch(() => {}); useEffect(() => { setNow(null); void load(); }, [pub, alias?.username]);
  const take = (e: React.FormEvent) => { e.preventDefault(); void go(async () => { const bad = badUsername(name); if (bad) throw new Error(`${bad[0]!.toUpperCase()}${bad.slice(1)}.`); const r = await reader.get(`/u/${name}?view=none&n=1&now=${Date.now()}`); if (r.key && r.key !== pub) throw new Error("That username is taken. Usernames are never given to anyone else, even when their owner stops using them."); if (!r.key && !r.free) throw new Error(`${r.why[0].toUpperCase()}${r.why.slice(1)}.`);
    if (!confirm(`Take @${name}? It’s public, it belongs to this key for good, and you can change it once every 30 days.`)) return; const x = await takeName(name, alias?.n); if (!x.ok) throw new Error(`${x.why[0].toUpperCase()}${x.why.slice(1)}.`); setWant(""); setOpen(false); await took?.(name); await load(); return `You’re now @${name}.`; }); };
  if (!now) return null; if (!now.wrote) return <p className={alias ? "small soft" : ""}>A username is optional. You can take one once you’ve posted something.</p>;
  return <>{now.username ? <p>{alias ? "" : "You’re "}<Link href={`/u/${now.username}`}>@{now.username}</Link>{!open && <> <button className="plain small" onClick={() => setOpen(true)}>Change it</button></>}</p> : !alias && <p>Optional. A username is unique and leads to a page with everything under this key. You can post without one.</p>}
    {(open || !now.username) && <form className="row" onSubmit={take}><label htmlFor={id} className="small">{now.username ? "New username" : "Username"}</label><input id={id} type="text" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={31} value={want} onChange={(e) => setWant(e.target.value)} /><button className="btn quiet" disabled={!want.trim()}>Take it</button></form>}</>;
}
function Aliases({ k, go }: { k: Mine; go: Go }) {
  const list = useAliases(k), [looked, setLooked] = useState(false); useEffect(() => setLooked(false), [k.pub]);
  return <><h2 style={{ marginTop: "2rem" }}>Your aliases</h2><p>Other identities you can come back to, all worked out from this key. Nobody can tell they’re yours unless you say so. Whoever gets hold of this key can find them too. To start one, choose “An alias” when you <Link href="/write">write</Link>.</p>
    {list.map((a) => <div className="alias" key={a.n}><p className="by"><Sig k={a.pub} /><Link href={`/k/${a.pub}`}>{called(a)}</Link></p><Username pub={a.pub} alias={a} go={go} took={(username) => rememberAlias(k, { ...a, username })} />
      <p className="small" style={{ marginTop: ".5rem" }}><button className="plain" onClick={() => confirm("Say in public that this alias is yours? Everything under it will be linked to your main key, for good. It can’t be undone.") && go(async () => { const r = await linkAlias(a.n); if (!r.ok) throw new Error(`${r.why[0].toUpperCase()}${r.why.slice(1)}.`); return "That alias is now publicly yours."; })}>Say it’s mine</button></p></div>)}
    {!looked && <p><button className="btn quiet" onClick={() => go(async () => { const l = await findAliases(k, (p) => reader.get(p)); setLooked(true); if (!l.length) return "You haven’t used any aliases yet."; })}>{list.length ? "Look for others" : "Find them"}</button></p>}</>;
}
/** Elsewhere, signing out is harmless. Here it can destroy the only copy of a key that isn't from a passkey. */
function Leave({ k, out, stay }: { k: Mine; out: (givingUp?: boolean) => void; stay: () => void }) {
  const [sure, setSure] = useState(false), top = useRef<HTMLHeadingElement>(null); useEffect(() => top.current?.focus(), []);
  return <section className={`note ${k.saved ? "" : "bad"}`}><h2 ref={top} tabIndex={-1}>{k.saved ? "Do you still have the file?" : "Save your key before you sign out"}</h2>
    {k.saved ? <><p>Signing out removes the key from this browser. To sign in again you’ll need your key file. Its name starts with <span className="mono">undersigned-key-{k.pub.slice(0, 6)}</span>, unless you changed it.</p><p className="row"><button className="btn" onClick={() => out()}>I have it, sign out</button><button className="plain" onClick={stay}>Stay signed in</button></p></>
      : <><p>Signing out removes the key from this browser, and this is the only copy. Without it you can never post as <span className="mono">{short(k)}</span> again, or claim posts you made to claim later.</p><div className="row"><Save k={k} /></div>
        <label className="pick" style={{ marginTop: "1rem" }}><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>I’m giving this key up for good, and I know nobody can bring it back</span></label><p className="row"><button className="btn quiet" disabled={!sure} onClick={() => out(true)}>Erase my key and sign out</button><button className="plain" onClick={stay}>Stay signed in</button></p></>}</section>;
}
