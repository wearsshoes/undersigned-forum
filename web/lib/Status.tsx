"use client";
import Link from "next/link"; import { usePathname } from "next/navigation"; import { clearJob, useJob } from "./forum"; import { Keep } from "./Save";
/** What's happening to the post you sent, on whatever page you've gone to since. */
export default function Status() {
  const j = useJob(), here = usePathname(); if (!j) return null;
  return <div className="status small"><div role="status" className="row" style={{ flex: "1 1 100%" }}>
    {j.state === "working" && <><span>Posting: your browser is working out the puzzle, {Math.round(j.share * 100)}%. Read on, but keep this tab open.</span><progress max={1} value={j.share} aria-hidden /></>}
    {j.state === "done" && <><span><Link href={j.url!} onClick={clearJob}>Your post is up</Link>. Lists can take half a minute to show it.</span><button className="plain" onClick={clearJob}>Close</button></>}
    {j.state === "failed" && <><span className="red">Not published: {j.why}</span><Link href="/write">Go back to it</Link></>}</div>
    {j.state === "done" && j.draft.as !== "nobody" && here !== "/write" && <Keep />}
  </div>;
}
