"use client";
import Link from "next/link"; import { useEffect, useState } from "react"; import { reader } from "./forum"; import { title } from "./View";
/** One feed's address, to copy. Shown in full, because the button can fail and some people would rather read it. */
export function Address({ path, of, site }: { path: string; of: string; site: string }) {
  const [said, setSaid] = useState(""), at = (form: string) => `${site}/${form}${path}`; // the forum's own address, even on a preview, because people keep these
  const copy = () => { navigator.clipboard.writeText(at("atom")).then(() => setSaid("Copied"), () => setSaid("Couldn’t copy it. Select the address instead.")); };
  return <div className="feed small"><a className="mono" href={`/atom${path}`}>{at("atom")}</a><p className="row"><button type="button" className="plain" onClick={copy} aria-label={`Copy the address for ${of}`}>Copy address</button><a href={`/rss${path}`} aria-label={`RSS for ${of}`}>RSS</a><span role="status" className="soft">{said}</span></p></div>;
}
export default function Follow({ site }: { site: string }) {
  const [as, setAs] = useState<any[]>(), [err, setErr] = useState(false), [all, setAll] = useState(false), q = all ? "?replies=1" : ""; useEffect(() => { reader.get("/a").then((r) => setAs(r.adjudicators ?? []), () => setErr(true)); }, []);
  return <><label className="pick"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span>Include replies, not only new conversations</span></label>
    <h2>Everything</h2><p>Every new conversation, with nothing left out.</p><Address path={q} of="everything" site={site} />
    <h2>Through an adjudicator</h2><p>Only what gets through their rules. Some also keep lists, which you can follow separately. A list grows when they add to it.</p>
    {err && <p className="red" role="alert">Can’t reach the forum. Reload to try again.</p>}{as && !as.length && <p>There are no adjudicators yet.</p>}
    {as?.map((a) => { const at = `/a/${encodeURIComponent(a.name)}`, hidden = new Set((a.rules ?? []).filter((r: any) => r.rule === "not_on_list").map((r: any) => r.list)), lists = Object.entries(a.lists as Record<string, number>).filter(([l]) => !hidden.has(l)); return <section key={a.key}><h3><Link prefetch={false} href={`/k/${a.key}`}>{a.name}</Link></h3><Address path={at + q} of={a.name} site={site} />
      {lists.map(([l]) => <div key={l}><h4>{a.name}: {title(l)}</h4><Address path={`${at}/${encodeURIComponent(l)}`} of={`${a.name}, ${title(l)}`} site={site} /></div>)}</section>; })}</>;
}
