import type { Metadata } from "next"; import Link from "next/link"; import { Item } from "../../lib/Listing"; import { ask, OUT, SITE } from "../../lib/server";
export const dynamic = "force-dynamic"; // so a removed post is gone from the page at once
type P = { searchParams: Promise<{ from?: string }> }; const PER = 50, start = async (p: P["searchParams"]) => { const n = Number((await p).from); return Number.isSafeInteger(n) && n > 0 ? Math.min(n, 1e6) : 0; };
export const generateMetadata = async ({ searchParams }: P): Promise<Metadata> => { const from = await start(searchParams); return { title: from ? `All posts, from ${from + 1}` : "All posts", description: "Every post on Undersigned, newest first.", robots: OUT, alternates: { canonical: `${SITE}/posts${from ? `?from=${from}` : ""}` } }; };
/** Every post as a plain link. Not listed by search engines itself, because it shows the opening words of posts that nobody has let through. They can still follow it. The front page asks whose judgment to read through before it shows anything, which a crawler can't answer, and nor can a reader without scripts. */
export default async function Page({ searchParams }: P) {
  const from = await start(searchParams), r = await ask(`/i?view=none&sort=new&n=${PER}&next=000000.${from}`); if (!r.posts) throw new Error(`all posts: ${r.why}`);
  return <><div className="prose"><h1>All posts</h1><p>Every post, newest first, with nothing left out by an adjudicator.</p></div>
    <section className="lists narrow">{r.posts.map((p: any) => <Item key={p.id} p={p} />)}{!r.posts.length && <p>No posts here.</p>}
      {(from > 0 || r.next) && <nav className="row" style={{ marginTop: "1.5rem" }} aria-label="More posts">{from > 0 && <Link href={from > PER ? `/posts?from=${from - PER}` : "/posts"}>Newer</Link>}{r.next && <Link href={`/posts?from=${from + PER}`}>Older</Link>}</nav>}</section></>;
}
