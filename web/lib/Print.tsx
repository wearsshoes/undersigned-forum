"use client";
import { useEffect, useRef, useState } from "react"; import { LOAD } from "./Post";
/** The sites whose pictures in this post haven't been loaded. */
const waits = () => [...document.querySelectorAll<HTMLElement>(".paper .pic[data-waits]")].filter((e) => !e.closest("details")).map((e) => e.dataset.waits!);
/** Ctrl and P, or ⌘ and P on a Mac, where Ctrl and P means something else. By the letter, or by the place of the key where the keyboard has no such letter. */
const shortcut = (e: KeyboardEvent) => (/Mac|iP/.test(navigator.platform) ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "p" || (e.key > "\u007f" && e.code === "KeyP"));
/**
 * The button for printing, and the question that comes first when a picture hasn't been loaded, since nobody can press anything on paper. The keyboard's shortcut gets the same question.
 * A page can't step in when printing starts from the browser's own menu, so there it's asked once that's over. Pressing the shortcut again while it's asking prints the page as it is.
 */
export default function Print() {
  const box = useRef<HTMLDialogElement>(null), [at, setAt] = useState<string[]>([]), [busy, setBusy] = useState(false), told = useRef(false), many = at.length > 1; // told: they've answered, so don't ask when it's over
  const ask = () => { const w = waits(); if (!w.length || !box.current || box.current.open) return false; setAt(w); box.current.showModal(); return true; }, now = () => { box.current?.close(); told.current = true; print(); };
  /** Wait until they're there or have failed, or for ten seconds. If the question has been closed meanwhile, don't print. */
  const load = async () => { setBusy(true); dispatchEvent(new Event(LOAD)); await new Promise((r) => setTimeout(r, 100)); await Promise.race([Promise.all([...document.querySelectorAll<HTMLImageElement>(".paper .pic img")].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 10_000))]); setBusy(false); if (box.current?.open) now(); };
  useEffect(() => { const key = (e: KeyboardEvent) => { if (!e.defaultPrevented && shortcut(e) && ask()) e.preventDefault(); }, over = () => { if (told.current) told.current = false; else ask(); }; addEventListener("keydown", key); addEventListener("afterprint", over); return () => { removeEventListener("keydown", key); removeEventListener("afterprint", over); }; }, []);
  return <><button type="button" className="plain" onClick={() => { if (!ask()) now(); }}>Print</button>
    <dialog ref={box} className="ask-first" aria-labelledby="print-first"><h2 id="print-first">{many ? "Some pictures aren’t loaded" : "A picture isn’t loaded"}</h2><p>To print {many ? "them" : "it"}, load {many ? "them" : "it"} first. {[...new Set(at)].join(" and ")} will see that you did.</p>
      <p className="row"><button type="button" className="btn" disabled={busy} onClick={() => void load()}>{busy ? "Loading" : "Load and print"}</button><button type="button" className="btn quiet" onClick={now}>Print without</button><button type="button" className="plain" onClick={() => box.current?.close()}>Cancel</button></p></dialog></>;
}
