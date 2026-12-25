import type { MetadataRoute } from "next"; import { preview } from "../../api/src/config"; import { listed, listedWorks, type Listed } from "../../api/src/search"; import { HOLD, SITE } from "../lib/server";
export const dynamic = "force-dynamic";
/** Worked out at most once an hour in each copy of the server, because it looks at every post. A page says for itself, at once, when it shouldn't be listed any more. */
let kept: { t: number; posts: Listed[]; works: Awaited<ReturnType<typeof listedWorks>> } | undefined;
const all = async () => { if (HOLD || preview) return { posts: [], works: [] }; if (!kept || Date.now() - kept.t > 36e5) { const posts = await listed(); kept = { t: Date.now(), posts, works: await listedWorks(posts) }; } return kept; };
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { posts, works } = await all(); return [{ url: SITE, changeFrequency: "hourly" }, { url: `${SITE}/about` }, { url: `${SITE}/follow` }, { url: `${SITE}/report` }, { url: `${SITE}/privacy` }, { url: `${SITE}/accessibility` }, { url: `${SITE}/log` }, ...works.map((w) => ({ url: `${SITE}/w/${w.id}${w.part ? `/${w.part}` : ""}`, lastModified: w.since })), ...posts.map((p) => ({ url: `${SITE}/p/${p.id}`, lastModified: p.since })) /* the day it could first be listed: a crawler that came earlier was told not to */];
}
