import type { MetadataRoute } from "next"; import { SITE } from "../lib/server";
export const dynamic = "force-dynamic";
/** Everyone is welcome, crawlers and agents included. */
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: "*", allow: "/", disallow: "/api/mcp/" }, sitemap: `${SITE}/sitemap.xml` }; }
