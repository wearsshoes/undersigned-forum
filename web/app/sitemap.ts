import type { MetadataRoute } from "next"; import { sql } from "../../api/src/config"; import { SITE } from "../lib/server";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await sql`select id, t from posts where state='public' order by id desc limit 20000`.catch(() => []);
  return [{ url: SITE, changeFrequency: "hourly" }, { url: `${SITE}/about` }, { url: `${SITE}/privacy` }, { url: `${SITE}/accessibility` }, { url: `${SITE}/llms.txt` }, ...posts.map((p) => ({ url: `${SITE}/p/${p.id}`, lastModified: new Date(p.t) }))];
}
