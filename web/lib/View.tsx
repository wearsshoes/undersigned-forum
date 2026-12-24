"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"; import type { Rule } from "@forum/core"; import { chooseView, reader, savedView } from "./forum";
interface V { view?: string; as: any[] | null; err: boolean; every: boolean; setEvery: (v: boolean) => void; pick: (v: string) => void; change: () => void }
const Ctx = createContext<V>({ as: null, err: false, every: false, setEvery: () => {}, pick: () => {}, change: () => {} }); export const useView = () => useContext(Ctx);
/** Lists have plain names like unanswered-objections, so they can be read out as they are. */
export const title = (list: string) => list.replaceAll("-", " ");
const say = (r: Rule, who: string) => r.rule === "citations_match" ? "Everything a post answers or cites must share a similar sentence with it" : r.rule === "reacts" ? `At least ${r.min} signed ${r.min === 1 ? "react" : "reacts"}${r.by_author ? "" : " from someone other than the author"}` : r.rule === "pin" ? `Puts ${who}'s list "${title(r.list)}" in front` : `${r.rule === "on_list" ? "Only what's on" : "Nothing on"} ${who}'s list "${title(r.list)}"`;
/** Holds the choice of whose judgment to read through. There is no default: until someone picks, lists show the Chooser. */
export default function Views({ children }: { children: ReactNode }) {
  const [view, setView] = useState<string>(), [as, setAs] = useState<any[] | null>(null), [err, setErr] = useState(false), [every, setEvery] = useState(false); // every: looking past the chosen view for now. Choosing again ends that
  useEffect(() => { reader.get("/a").then((r) => { const s = savedView(), l = r.adjudicators ?? []; if (!l.length) { reader.view = "none"; setView("none"); } else if (s && (s === "none" || l.some((a: any) => a.name === s))) { reader.view = s; setView(s); } setAs(l); }).catch(() => setErr(true)); }, []);
  return <Ctx.Provider value={{ view, as, err, every, setEvery, pick: (v) => { chooseView(v); setEvery(false); setView(v); }, change: () => { reader.view = undefined; setView(undefined); } }}>{children}</Ctx.Provider>;
}
export function Chooser() {
  const { as, err, pick } = useView(); if (err) return <p className="red">Can't reach the forum. Reload to try again.</p>; if (!as) return null;
  return <div className="prose"><h2>Whose judgment do you want to read through?</h2><p>The forum doesn't decide what's worth reading. These adjudicators do, and everything they leave out stays one press away.</p>
    {as.map((a) => <button className="choice" key={a.key} onClick={() => pick(a.name)}><strong>{a.name}</strong><ul>{(a.rules ?? []).map((r: Rule, i: number) => <li key={i}>{say(r, ("of" in r && r.of && as.find((x) => x.key === r.of)?.name) || a.name)}</li>)}{!a.rules?.length && <li>No rules yet</li>}</ul></button>)}
    <button className="choice" onClick={() => pick("none")}><strong>Nobody</strong><ul><li>Show everything</li></ul></button></div>;
}
/** The line above every list. */
export function Through({ everything, onShow }: { everything: boolean; onShow: () => void }) {
  const { view, change } = useView();
  return <p className="small soft">{view === "none" ? "Nobody's judgment applied. " : everything ? "Showing everything. " : `Through ${view}. `}{view !== "none" && <><button className="plain" onClick={onShow}>{everything ? `Back to ${view}` : "Show everything"}</button> </>}<button className="plain" onClick={change}>Change view</button></p>;
}
