"use client";
import Link from "next/link"; import { useRouter } from "next/navigation"; import { useEffect, useRef, useState } from "react"; import { createKey, newPasskey, noPasskeys, readKeyFile, short, useKey, useMine, usePasskey, why } from "../../lib/keys"; import { cameFrom, forget } from "../../lib/Me"; import Save from "../../lib/Save";
export default function Page() {
  const k = useMine(), router = useRouter(), [no, setNo] = useState<string | undefined | null>(null), [made, setMade] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState<["in" | "new", string] | null>(null), file = useRef<HTMLInputElement>(null), top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { void noPasskeys().then(setNo); }, []); useEffect(() => { if (made && k) top.current?.focus(); }, [made, !k]);
  const back = () => { const to = cameFrom(); forget(); router.replace(to); };
  const go = async (at: "in" | "new", f: () => Promise<unknown>, then: () => void) => { setBad(null); setBusy(true); try { await f(); then(); } catch (e) { setBusy(false); setBad([at, why(e, at === "new")]); } };
  const signIn = () => go("in", async () => { if (!(await usePasskey())) throw new Error("This browser can't get your key out of that passkey. Try the browser or device where you made it, or use a key file."); }, back);
  const create = () => go("new", async () => { if (!(await newPasskey())) throw new Error("This device's passkeys can't hold a key, so none was created. Create one and save it as a file instead. If your device now lists a passkey for this forum, you can delete it."); }, back);
  const oops = (at: string) => bad?.[0] === at && <p className="note bad small" role="alert">{bad[1]}</p>;
  if (k === undefined || no === null) return null;
  if (k && made) return <div className="prose"><h1 ref={top} tabIndex={-1}>You have a key</h1><p>You're signed in as <span className="mono">{short(k)}</span>.</p>
    <p>{k.saved ? "To sign in again, here or elsewhere, use the file you saved." : "The key exists only in this browser so far. Save it as a file now, because nobody can reset or recover it for you."}</p>
    <div className="row"><Save k={k} look={k.saved ? "btn quiet" : "btn"} /></div>
    <p style={{ marginTop: "1rem" }}><button className={k.saved ? "btn" : "plain"} onClick={back}>{k.saved ? "Continue" : "Continue without saving"}</button></p></div>;
  if (k && !busy) return <div className="prose"><h1>You're signed in</h1><p>This browser is using the key <span className="mono">{short(k)}</span>. To use a different one, sign out first, on the page for <Link href="/key">your key</Link>.</p><p><button className="btn" onClick={back}>Continue</button></p></div>;
  return <div className="prose"><h1>Sign in</h1><p>You sign what you post with a key that only you hold. Signing in puts it in this browser. You don't need it to read.</p>
    <p className="row">{!no && <button className="btn" disabled={busy} onClick={signIn}>Sign in with a passkey</button>}<button className={no ? "btn" : "btn quiet"} disabled={busy} onClick={() => file.current!.click()}>Sign in with a key file</button></p>
    <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Key file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void go("in", async () => useKey(await readKeyFile(await f.text())), back); }} />
    {no && <p className="small soft">{no} A key file works everywhere.</p>}{oops("in")}
    <details><summary>Can't sign in?</summary><p style={{ marginTop: ".5rem" }}>Without your passkey or your key file, there's no way back to that key. We never had a copy, so we have nothing to reset.</p><p>Before you give up, look for the passkey on your other devices and in your password manager, and look in your downloads for a file whose name starts with <span className="mono">undersigned-key</span>. If you're still signed in somewhere else, open the page for your key there and save it as a file.</p><p>If it's gone, create a new key below. Your old posts stay up under the old one.</p></details>
    <h2 style={{ marginTop: "2rem" }}>New here?</h2><p>Create your key. There's nothing to fill in. Nobody can reset or recover it, including us, so {no ? "you'll save it as a file" : "let a passkey keep it for you"}.</p>
    {!no && <><p><button className="btn" disabled={busy} onClick={create}>Create your key with a passkey</button></p><p className="small soft">Most passkeys sync through iCloud, Google or a password manager. Any device that has yours signs you in as the same person.</p></>}
    <p><button className={no ? "btn" : "plain"} disabled={busy} onClick={() => go("new", createKey, () => setMade(true))}>{no ? "Create your key" : "Create a key without a passkey"}</button></p>{!no && <p className="small soft">You'd save it as a file and look after it yourself.</p>}{oops("new")}</div>;
}
