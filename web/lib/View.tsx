"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"; import type { Rule } from "@forum/core"; import { chooseView, reader, savedView } from "./forum";
const Ctx = createContext<{ view: string; change: () => void }>({ view: "none", change: () => {} }); export const useView = () => useContext(Ctx);
const say = (r: Rule, who: string) => r.rule === "citations_match" ? "Everything a post answers or cites must share a similar sentence with it" : r.rule === "reacts" ? `At least ${r.min} signed ${r.min === 1 ? "react" : "reacts"}${r.by_author ? "" : " from someone other than the author"}` : `Not on ${who}'s published list "${r.list}"`;
/** Nobody gets a default. The person picks whose judgment to read through, or nobody's. */
export default function ViewGate({ children }: { children: ReactNode }) {
  const [view, setView] = useState<string>(), [as, setAs] = useState<any[] | null>(null), [open, setOpen] = useState(false), [err, setErr] = useState(false);
  useEffect(() => { reader.get("/a").then((r) => { const s = savedView(); setAs(r.adjudicators); if (!r.adjudicators.length) { reader.view = "none"; setView("none"); } else if (s && (s === "none" || r.adjudicators.some((a: any) => a.name === s))) { reader.view = s; setView(s); } }).catch(() => setErr(true)); }, []);
  if (err) return <p className="red">Can't reach the forum. Reload to try again.</p>; if (!as) return null;
  const pick = (v: string) => { chooseView(v); setView(v); setOpen(false); };
  if (!view || open) return <div className="prose"><h1>Whose judgment do you want to read through?</h1><p>The forum doesn't decide what's worth reading. These people do, and everything they leave out stays one press away.</p>
    {as.map((a) => <button className="choice" key={a.key} onClick={() => pick(a.name)}><strong>{a.name}</strong><ul>{(a.rules ?? []).map((r: Rule, i: number) => <li key={i}>{say(r, a.name)}</li>)}{!a.rules?.length && <li>No rules yet</li>}</ul></button>)}
    <button className="choice" onClick={() => pick("none")}><strong>Nobody</strong><ul><li>Show everything, newest first</li></ul></button></div>;
  return <Ctx.Provider value={{ view, change: () => setOpen(true) }}>{children}</Ctx.Provider>;
}
/** The line above every list. */
export function Through({ everything, onShow }: { everything: boolean; onShow: () => void }) {
  const { view, change } = useView();
  return <p className="small soft">{view === "none" ? "Nobody's judgment applied. " : everything ? "Showing everything. " : `Through ${view}. `}{view !== "none" && <><button className="plain" onClick={onShow}>{everything ? `Back to ${view}` : "Show everything"}</button> </>}<button className="plain" onClick={change}>Change view</button></p>;
}
