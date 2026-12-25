"use client";
import { useEffect, useState } from "react"; import { fileName, markSaved, safe, saveKey, short, useMine, type Mine } from "./keys";
/** Saves the key as a file. It counts as saved once the browser confirms it, or the person does. */
export default function Save({ k, look = "btn", label = "Save key file" }: { k: Mine; look?: string; label?: string }) {
  const [at, setAt] = useState<"" | "asking" | "saved">(""), [err, setErr] = useState("");
  const go = async () => { setErr(""); try { setAt((await saveKey(k)) ? "saved" : "asking"); } catch (e: any) { setAt(""); setErr(e?.message ?? "The file wasn’t saved. Try again."); } };
  return <><button className={look} onClick={go}>{at === "asking" ? "Save it again" : label}</button><span className="small" role="status">
    {at === "asking" && <>Is <span className="mono">{fileName(k)}</span> in your downloads? This browser can’t tell us. <button className="plain" onClick={() => markSaved(k).then(() => setAt("saved"))}>Yes, I have the file</button></>}
    {at === "saved" && "Saved. Whoever has that file can post as you, so keep it private."}</span>{err && <span className="small red" role="alert">{err}</span>}</>;
}
/** Shown after posting with a key that exists only in this browser. */
export function Keep({ className }: { className?: string }) {
  const k = useMine(), [show, setShow] = useState(false); useEffect(() => { if (k && !safe(k)) setShow(true); }, [k]);
  return k && show ? <div className={`small ${className ?? ""}`}><p>You have a key now, <span className="mono">{short(k)}</span>, and you’re signed in with it. It’s the only proof that your posts are yours. It exists only in this browser, and nobody can replace it, so save it.</p><div className="row"><Save k={k} /></div></div> : null;
}
