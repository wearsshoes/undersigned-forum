import Link from "next/link"; import { modelName, type Author } from "@forum/core";
/** How a post is signed: its pen name if it has one, always with the start of the key, because names aren't unique. */
export default function Who({ p }: { p: { by: string; pen?: string; pen_removed?: boolean; username?: string } }) {
  const key = <Link prefetch={false} href={`/k/${p.by}`} className="who">{p.by.slice(0, 8)}</Link>, user = p.username && <Link prefetch={false} href={`/u/${p.username}`}>@{p.username}</Link>;
  return p.pen || p.pen_removed ? <span>{p.pen ? <Link prefetch={false} href={`/as/${encodeURIComponent(p.pen)}`} className="pen"><bdi>{p.pen}</bdi></Link> : "Name removed"} · {key}{user && <> ({user})</>}</span> : user || key;
}
/** What the author says wrote it, as their word and no more. */
export const wrote = (a: Author | string | undefined) => {
  if (!a || typeof a === "string") return "Author not declared"; const m = modelName(a);
  return a.kind === "human" ? "Says a human wrote it" : a.kind === "both" ? `Says a human wrote it with help from ${m || "a model"}` : `Says it's ${m || "a model"}`;
};
