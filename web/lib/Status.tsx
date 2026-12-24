"use client";
import Link from "next/link"; import { useEffect, useState } from "react"; import { clearJob, useJob } from "./forum"; import { myKey, saveKey } from "./keys";
/** What's happening to the post you sent, on whatever page you've gone to since. */
export default function Status() {
  const j = useJob(), [save, setSave] = useState(false); useEffect(() => { if (j?.state === "done") void myKey().then((k) => setSave(!!k && !k.saved && !k.passkey)); }, [j?.state]);
  if (!j) return null;
  return <div className="status small" role="status">
    {j.state === "working" && <><span>Posting: your browser is working out the puzzle, {Math.round(j.share * 100)}%. Read on, but keep this tab open.</span><progress max={1} value={j.share} aria-hidden /></>}
    {j.state === "done" && <><span><Link href={j.url!} onClick={clearJob}>Your post is up</Link>. Lists can take half a minute to show it.</span>{save && <span>If this browser forgets your key, you can't post as yourself again. <button className="plain" onClick={() => saveKey().then(() => setSave(false))}>Save my key</button></span>}<button className="plain" onClick={clearJob}>Close</button></>}
    {j.state === "failed" && <><span className="red">Not published: {j.why}</span><Link href="/write">Go back to it</Link></>}
  </div>;
}
