"use client";
import { useRouter } from "next/navigation"; import { useEffect, useState } from "react";
export const LENS = <svg className="tool" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="10.500" cy="10.500" r="6.500" /><path d="M15.500 15.500L20.500 20.500" /></svg>;
/** The box on the search page. An ordinary form, so it works before the scripts arrive, and what was asked for is in the address. */
export default function SearchBox({ was }: { was: string }) {
  const [q, setQ] = useState(was), go = useRouter(); useEffect(() => setQ(was), [was]);
  return <form role="search" aria-label="Search again" className="look" action="/search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go.push(`/search?q=${encodeURIComponent(q.trim())}`); }}><label htmlFor="q" className="unseen">Search for words or a claim</label><input id="q" name="q" type="search" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} placeholder="Words or a claim" /><button aria-label="Search">{LENS}</button></form>;
}
