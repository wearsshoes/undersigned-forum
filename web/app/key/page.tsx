"use client";
import { useEffect, useRef, useState } from "react"; import { findMine, myKey, newPasskey, passkeys, readKeyFile, saveKey, useKey, usePasskey, type Mine } from "../../lib/keys"; import { claim, reader } from "../../lib/forum"; import Link from "next/link";
export default function Page() {
  const [k, setK] = useState<Mine | null | undefined>(undefined), [say, setSay] = useState(""), [bad, setBad] = useState(""), [mine, setMine] = useState<any[] | null>(null), [pk, setPk] = useState(false), file = useRef<HTMLInputElement>(null);
  const load = () => myKey().then((x) => setK(x ?? null)); useEffect(() => { void load(); setPk(passkeys()); }, []);
  const go = async (f: () => Promise<string | void>) => { setSay(""); setBad(""); try { setSay((await f()) ?? ""); } catch (e: any) { setBad(e?.name === "NotAllowedError" ? "The passkey was cancelled." : (e?.message ?? "That didn't work.")); } await load(); };
  const replace = () => !k || k.saved || k.passkey || confirm("This browser already has a key that hasn't been saved. Using another one here loses it for good. Go on?");
  const find = () => go(async () => { const m = await findMine(k!, (p) => reader.get(p)); setMine(m); });
  if (k === undefined) return null;
  return <div className="prose"><h1>Your key</h1>
    <p>There are no accounts here. A key is what makes your posts yours. Nobody else has a copy, so nobody can replace it.</p>
    {k ? <><p className="small soft">This browser's key</p><p className="mono">{k.pub}</p>
      <p>{k.passkey ? "Made from your passkey, so any device with that passkey can bring it back. A saved file also works where the passkey doesn't, such as a copy of this forum." : k.saved ? "You've saved this key." : "Not saved yet. If this browser clears its data, the key is gone. Some browsers do that by themselves after a week without a visit."}</p>
      <p><button className="btn" onClick={() => go(async () => { await saveKey(); return "Saved to your downloads. Whoever has that file can post as you, so keep it private."; })}>Save my key</button></p></>
      : <p>This browser doesn't have one yet. It makes one the first time you post{pk ? ", or you can make one from a passkey now" : ""}.</p>}
    <h2 style={{ marginTop: "2rem" }}>{k ? "Use another key here" : "Already have a key?"}</h2>
    <div className="row"><button className="btn" onClick={() => replace() && file.current!.click()}>Use a key file</button>
      {pk && <button className="btn" onClick={() => replace() && go(async () => { if (!(await usePasskey())) throw new Error("That passkey can't make a key on this device. Use a key file."); return "This browser now uses the key from your passkey."; })}>Use my passkey</button>}
      {pk && !k?.passkey && <button className="plain small" onClick={() => replace() && go(async () => { if (!(await newPasskey())) throw new Error("This device's passkeys can't make a key. Use an ordinary key and save it."); return "Your key now comes from your passkey."; })}>Make a key from a passkey</button>}</div>
    <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Key file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void go(async () => { await useKey(await readKeyFile(await f.text())); setMine(null); return "This browser now uses the key from that file."; }); }} />
    {say && <p className="note small" role="status">{say}</p>}{bad && <p className="note bad small" role="alert">{bad}</p>}
    {k && <><h2 style={{ marginTop: "2rem" }}>Posts you can still claim</h2><p>Posts you made under a new key “I can claim later”. Your main key can find them.</p>
      {!mine ? <p><button className="btn" onClick={find}>Find them</button></p> : !mine.length ? <p className="soft">None.</p> : mine.map((o) => <p key={o.post} className="small"><Link href={`/p/${o.post}`}>Post {o.post}</Link> <button className="plain" onClick={() => confirm(`Link post ${o.post} to your main key? This is permanent and public.`) && go(async () => { const r = await claim(o); if (!r.ok) throw new Error(r.why); setMine((m) => m!.filter((x) => x.post !== o.post)); return `Post ${o.post} is now publicly yours.`; })}>Claim it</button></p>)}</>}
  </div>;
}
