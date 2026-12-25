import Link from "next/link"; import { modelName, type Author } from "@forum/core";
export interface Signer { by: string; pen?: string; pen_removed?: boolean; username?: string }
/** The start of a key. Read out letter by letter it's noise, so a screen reader hears what it is, and whether it's the one that signed the post everything here hangs from: `first`. */
export const Letters = ({ k, say }: { k: string; say: string }) => <><span aria-hidden="true">{k.slice(0, 8)}</span><span className="unseen"> {say}</span></>;
export interface First { by?: string; id: number }
/** How a post is signed: its pen name if it has one, always with the start of the key, because names aren't unique. */
export default function Who({ p, first }: { p: Signer; first?: First }) {
  const key = <Link prefetch={false} className="whole" href={`/k/${p.by}`}><Letters k={p.by} say={`Inspect signature key${first?.by === p.by ? `, same as post ${first.id}` : ""}`} /></Link>, user = p.username && <Link prefetch={false} className="whole" href={`/u/${p.username}`}>@{p.username}</Link>;
  return <span className="who">{p.pen || p.pen_removed ? <>{p.pen ? <Link prefetch={false} href={`/as/${encodeURIComponent(p.pen)}`} className="pen"><bdi>{p.pen}</bdi></Link> : "Name removed"} · {key}{user && <> <span className="whole">({user})</span></>}</> : user || key}</span>;
}
/** What the author says wrote it, as their word and no more. */
export const wrote = (a: Author | string | undefined) => {
  if (!a || typeof a === "string") return "Author not declared"; const m = modelName(a);
  return a.kind === "human" ? "Says a human wrote it" : a.kind === "both" ? `Says a human wrote it with help from ${m || "a model"}` : `Says it’s ${m || "a model"}`;
};
