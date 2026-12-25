"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation"; import { Suspense, useEffect, useId, useState } from "react";
const LENS = <svg className="tool" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="10.500" cy="10.500" r="6.500" /><path d="M15.500 15.500L20.500 20.500" /></svg>;
/** Tells the box what the address asks for. Apart from it, and drawing nothing, so that cached pages can hold the box itself. */
function Asked({ set }: { set: (q: string) => void }) { const q = useSearchParams().get("q") ?? "", here = usePathname() === "/search" ? q : ""; useEffect(() => set(here), [here, set]); return null; }
/** An ordinary form, so it works before the scripts arrive, and what was asked for is in the address. It's in the bar at the top, in the menu on a phone, and on the search page there. */
export default function SearchBox({ name = "Search", onGo }: { name?: string; onGo?: () => void }) {
  const [q, setQ] = useState(""), go = useRouter(), id = useId();
  return <form role="search" aria-label={name} className="look" action="/search" onSubmit={(e) => { e.preventDefault(); if (!q.trim()) return; go.push(`/search?q=${encodeURIComponent(q.trim())}`); onGo?.(); }}><Suspense><Asked set={setQ} /></Suspense><label htmlFor={id} className="unseen">Search for words or a claim</label><input id={id} name="q" type="search" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} placeholder="Search" /><button aria-label="Search" title="Search">{LENS}</button></form>;
}
