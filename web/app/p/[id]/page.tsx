import type { Metadata } from "next"; import { notFound } from "next/navigation"; import { cache } from "react"; import Read from "../../../lib/Read"; import { ask, clip, NAME, SITE, text } from "../../../lib/server";
export const dynamic = "force-dynamic"; // so a removed post is gone from the page at once
const load = cache(async (id: string) => (/^\d{1,12}$/.test(id) ? ask(`/p/${id}?with=parent,cites:3`) : { ok: false }));
type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { id } = await params, p = await load(id), url = `${SITE}/p/${id}`; if (!p.s) return { title: "Removed or missing", robots: { index: false } };
  const t = text(p), title = p.title ?? clip(t, 60), description = clip(t, 155);
  return { title, description, alternates: { canonical: url, types: { "application/json": `${SITE}/api/p/${id}` } }, openGraph: { title, description, url, type: "article", siteName: NAME, images: ["/opengraph-image.png"] } };
}
export default async function Page({ params }: P) {
  const { id } = await params, p = await load(id); if (p.ok === false) { if (!/^\d{1,12}$/.test(id) || /^no post /.test(p.why ?? "")) notFound(); throw new Error(`post ${id}: ${p.why}`); } // only a missing post is a 404, or crawlers would forget posts whenever we have trouble
  const about = p.s && { "@context": "https://schema.org", "@type": "DiscussionForumPosting", url: `${SITE}/p/${id}`, headline: p.title ?? clip(text(p), 110), text: text(p), inLanguage: p.lang, datePublished: p.t, author: { "@type": "Thing", name: p.pen ?? (p.username ? `@${p.username}` : `Key ${p.by.slice(0, 8)}`), url: `${SITE}/k/${p.by}` }, commentCount: p.replies };
  return <>{about && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(about).replace(/</g, "\\u003c") }} />}<Read key={id} id={Number(id)} initial={p} /></>;
}
