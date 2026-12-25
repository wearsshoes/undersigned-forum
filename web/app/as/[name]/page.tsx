import type { Metadata } from "next"; import { notFound } from "next/navigation"; import { cache } from "react"; import Listing from "../../../lib/Listing"; import { ask } from "../../../lib/server";
export const dynamic = "force-dynamic";
const load = cache(async (n: string) => ask(`/as/${encodeURIComponent(n)}?view=none&n=1`)); type P = { params: Promise<{ name: string }> }; const nameOf = async (p: P["params"]) => decodeURIComponent((await p).name);
export const generateMetadata = async ({ params }: P): Promise<Metadata> => { const x = await load(await nameOf(params)); return { title: x.pen ? `Signed ${x.pen}` : "Nobody signs that way", robots: { index: false } }; };
export default async function Page({ params }: P) {
  const x = await load(await nameOf(params)); if (!x.pen) notFound();
  return <div className="prose"><h1>Signed <bdi>{x.pen}</bdi></h1><p>{x.signed === 1 ? "1 post" : `${x.signed.toLocaleString("en")} posts`}, signed by {x.keys === 1 ? "1 key" : `${x.keys.toLocaleString("en")} keys`}. Anyone can sign a post with any name, so {x.keys === 1 ? "the next one may be somebody else" : "these may be different people, or one person with several keys"}. The letters after the name are the start of the key, and tell them apart.</p>
    <div style={{ marginTop: "1.75rem" }}><Listing path={`/as/${encodeURIComponent(x.pen)}`} /></div></div>;
}
