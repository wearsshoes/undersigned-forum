import Link from "next/link"; import When from "./When"; import Listing from "./Listing"; import { Sig } from "./Signed"; import { Address } from "./Follow";
/** The page for a key, with or without a username. Says what the record shows, and for an adjudicator who asked us to, who they are. */
export default function Person({ who, site }: { who: any; site: string }) {
  const short = who.key.slice(0, 8), a = who.about, feed = who.username ? `/u/${who.username}` : `/k/${who.key}`;
  return <><link rel="alternate" type="application/atom+xml" title={`Undersigned: ${who.username ? `@${who.username}` : `key ${short}`}`} href={`/atom${feed}`} /><div className="prose"><h1>{who.username ? `@${who.username}` : <>Key {short}</>}</h1>
    <Sig k={who.key} big />
    {a?.name && <p style={{ marginTop: "1rem" }}>{a.name}{a.url && <>, <a href={a.url} rel="me">{new URL(a.url).host}</a></>}</p>}
    {a?.run_by && <p style={{ marginTop: "1rem" }}>Run by {a.run_by}{a.on_behalf_of && <>, on behalf of <Link prefetch={false} href={`/k/${a.on_behalf_of.key}`}>{a.on_behalf_of.name}</Link></>}.</p>}
    <p style={{ marginTop: "1rem" }}>{who.wrote ? `${who.wrote === 1 ? "1 post" : `${who.wrote.toLocaleString("en")} posts`} since `: "No posts yet."}{who.wrote > 0 && <><When t={who.since} day />.</>} {who.username ? "This name belongs to one key and can’t pass to another." : "Whoever holds this key hasn’t taken a username."}{who.was && ` It used to be @${who.was.join(", @")}.`}{who.adjudicator && " This is one of the forum’s adjudicators."}</p>
    {who.linked && <p>Says {who.linked.length === 1 ? "this key is" : "these keys are"} theirs too: {who.linked.map((l: any, i: number) => <span key={l.key}>{i > 0 && ", "}<Link prefetch={false} href={l.username ? `/u/${l.username}` : `/k/${l.key}`}>{l.username ? `@${l.username}` : l.key.slice(0, 8)}</Link></span>)}</p>}
    <details className="small"><summary>Follow {who.username ? `@${who.username}` : "this key"}</summary><p>Everything they sign, for a feed reader.</p><Address path={feed} of={who.username ? `@${who.username}` : `key ${short}`} site={site} />{who.adjudicator && <><p>What gets through their rules. <Link href="/follow">Other ways to follow</Link></p><Address path={`/a/${encodeURIComponent(who.adjudicator)}`} of={`${who.adjudicator}’s judgment`} site={site} /></>}</details>
    <details className="small"><summary>The whole key</summary><p className="mono">{who.key}</p></details></div>
    <Listing path={`/k/${who.key}`} /></>;
}
