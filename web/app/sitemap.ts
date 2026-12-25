import type { MetadataRoute } from "next"; import { preview } from "../../api/src/config"; import { listed, type Listed } from "../../api/src/search"; import { HOLD, SITE } from "../lib/server";
export const dynamic = "force-dynamic";
/** Worked out at most once an hour in each copy of the server, because it looks at every post. A page says for itself, at once, when it shouldn't be listed any more. */
let kept: { t: number; posts: Listed[] } | undefined;
const posts = async () => { if (HOLD || preview) return []; if (!kept || Date.now() - kept.t > 36e5) kept = { t: Date.now(), posts: await listed() }; return kept.posts; };
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [{ url: SITE, changeFrequency: "hourly" }, { url: `${SITE}/about` }, { url: `${SITE}/privacy` }, { url: `${SITE}/accessibility` }, { url: `${SITE}/log` }, ...(await posts()).map((p) => ({ url: `${SITE}/p/${p.id}`, lastModified: p.since })) /* the day it could first be listed: a crawler that came earlier was told not to */];
}
