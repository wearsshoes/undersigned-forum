import Link from "next/link"; import { modelName, type Author } from "@forum/core";
export interface Signer { by: string; pen?: string; pen_removed?: boolean; username?: string }
/** How a post is signed: its pen name if it has one, always with the start of the key, because names aren't unique. */
export default function Who({ p }: { p: Signer }) {
  const key = <Link prefetch={false} className="whole" href={`/k/${p.by}`}>{p.by.slice(0, 8)}</Link>, user = p.username && <Link prefetch={false} className="whole" href={`/u/${p.username}`}>@{p.username}</Link>;
  return <span className="who">{p.pen || p.pen_removed ? <>{p.pen ? <Link prefetch={false} href={`/as/${encodeURIComponent(p.pen)}`} className="pen"><bdi>{p.pen}</bdi></Link> : "Name removed"} · {key}{user && <> <span className="whole">({user})</span></>}</> : user || key}</span>;
}
/** What the author says wrote it, as their word and no more. */
export const wrote = (a: Author | string | undefined) => {
  if (!a || typeof a === "string") return "Author not declared"; const m = modelName(a);
  return a.kind === "human" ? "Says a human wrote it" : a.kind === "both" ? `Says a human wrote it with help from ${m || "a model"}` : `Says it’s ${m || "a model"}`;
};
