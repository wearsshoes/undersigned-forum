"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react"; import type { Rule } from "@forum/core"; import { chooseView, reader, savedView } from "./forum";
interface V { view?: string; as: any[] | null; err: boolean; every: boolean; setEvery: (v: boolean) => void; pick: (v: string) => void; change: () => void; moved: { current: boolean } }
const Ctx = createContext<V>({ as: null, err: false, every: false, setEvery: () => {}, pick: () => {}, change: () => {}, moved: { current: false } }); export const useView = () => useContext(Ctx);
/** Choosing a view, or going back to choose again, takes away the button that was pressed. Focus goes to the heading of what comes instead, or a keyboard would start again from the top of the page. */
export function useLanding(to: RefObject<HTMLElement | null>) { const { view, moved } = useView(); useEffect(() => { if (moved.current && to.current) { moved.current = false; to.current.focus({ preventScroll: true }); } }, [view]); }
/** Lists have plain names like unanswered-objections, so they can be read out as they are. */
export const title = (list: string) => list.replaceAll("-", " ");
const say = (r: Rule, who: string) => r.rule === "citations_match" ? "Everything a post answers or cites must share a similar sentence with it" : r.rule === "reacts" ? `At least ${r.min} signed ${r.min === 1 ? "react" : "reacts"}${r.by_author ? "" : " from someone other than the author"}` : r.rule === "pin" ? `Puts ${who}'s list “${title(r.list)}” in front` : `${r.rule === "on_list" ? "Only what’s on" : "Nothing on"} ${who}'s list “${title(r.list)}”`;
/** Holds the choice of whose judgment to read through. There is no default: until someone picks, lists show the Chooser. */
export default function Views({ children }: { children: ReactNode }) {
  const [view, setView] = useState<string>(), [as, setAs] = useState<any[] | null>(null), [err, setErr] = useState(false), [every, setEvery] = useState(false), moved = useRef(false); // every: looking past the chosen view for now. Choosing again ends that
  useEffect(() => { reader.get("/a").then((r) => { const s = savedView(), l = r.curators ?? []; if (!l.length) { reader.view = "none"; setView("none"); } else if (s && (s === "none" || l.some((a: any) => a.name === s))) { reader.view = s; setView(s); } setAs(l); }).catch(() => setErr(true)); }, []);
  useEffect(() => { const f = (e: Event) => setView((e as CustomEvent<string>).detail); addEventListener("view", f); return () => removeEventListener("view", f); }, []);
  return <Ctx.Provider value={{ view, as, err, every, setEvery, moved, pick: (v) => { chooseView(v); moved.current = true; setEvery(false); setView(v); }, change: () => { reader.view = undefined; moved.current = true; setView(undefined); } }}>{children}</Ctx.Provider>;
}
export function Chooser() {
  const { as, err, pick } = useView(), top = useRef<HTMLHeadingElement>(null); useLanding(top); if (err) return <p className="red" role="alert">Can’t reach the forum. Reload to try again.</p>; if (!as) return null;
  return <div className="chooser"><h2 ref={top} tabIndex={-1}>Which curator’s view do you want?</h2><p>Our forum has two principles: 1) anybody can post, and 2) nobody should control what you see. Curators help sort the signal from the noise, and you can always turn them off.</p>
    {as.map((a, n) => <div className="choice" key={a.key}><button aria-describedby={`view-${n}-rules`} onClick={() => pick(a.name)}>{a.name}</button><ul id={`view-${n}-rules`}>{(a.rules ?? []).map((r: Rule, i: number) => <li key={i}>{say(r, ("of" in r && r.of && as.find((x) => x.key === r.of)?.name) || a.name)}</li>)}{!a.rules?.length && <li>No rules yet</li>}</ul></div>)}
    <div className="choice"><button aria-describedby="view-none-rules" onClick={() => pick("none")}>Nobody</button><ul id="view-none-rules"><li>Show everything</li></ul></div><p className="small soft">Your choice is remembered in this browser.</p></div>;
}
/** The line above every list. */
export function Through({ everything, onShow, children }: { everything: boolean; onShow: () => void; children?: ReactNode }) {
  const { view, change } = useView();
  return <p className="through">{view === "none" ? "Nobody’s judgment applied. " : everything ? "Showing everything. " : `Through ${view}. `}{view !== "none" && <><button className="plain" onClick={onShow}>{everything ? `Back to ${view}` : "Show everything"}</button> </>}<button className="plain" onClick={change}>Change view</button>{children}</p>;
}
