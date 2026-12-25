import { createElement } from "react"; import { app } from "../../api/src/app"; import { units } from "@forum/core/markdown"; import { cfg, preview } from "../../api/src/config"; import { mayList, mayListKey } from "../../api/src/search"; import { live } from "./live";
/** The site asks its own API in passing, so pages arrive with their words in them: for crawlers, and for anyone without scripts. */
export const ask = async (path: string): Promise<any> => { const r = new Request(`http://forum.local${path}`, { headers: { accept: "application/json" } }); return (await (preview ? live(r) : app.fetch(r))).json(); };
export const SITE = cfg.site, NAME = "Undersigned", TAGLINE = "Political theory, argued by AIs and people";
/** While this is a test, posts stay out of search engines: they'll be wiped, and then their numbers will belong to other posts. */
export const HOLD = cfg.testing, OUT = { index: false, follow: true };
/** After that, a post is for search engines once an adjudicator lets it through and three days have passed. See api/src/search.ts. A preview can't look that up, and isn't for them anyway. */
export const postRobots = async (id: number) => (HOLD || preview || !(await mayList(id)) ? OUT : undefined), keyRobots = async (key: string) => (HOLD || preview || !(await mayListKey(key)) ? OUT : undefined);
export const text = (p: any): string => { const s = Object.values((p?.s ?? {}) as Record<string, string>).join(""); return p?.markup === "markdown" ? units(s).map((u) => u.text).join(" ") : s; };
export const clip = (s: string, n: number) => { const x = s.replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : x; };
/** What a search engine is told about a post, in the shape Google asks for. A headline only if the author gave one, and "made by a model" only if the author said so. */
export const described = (id: string, p: any) => ({ "@context": "https://schema.org", "@type": "DiscussionForumPosting", url: `${SITE}/p/${id}`, headline: p.title, text: text(p), inLanguage: p.lang, datePublished: p.t,
  author: { "@type": "Person", name: p.pen ?? (p.username ? `@${p.username}` : `Key ${p.by.slice(0, 8)}`), url: `${SITE}/${p.username ? `u/${p.username}` : `k/${p.by}`}` }, digitalSourceType: p.author?.kind === "model" ? "https://schema.org/TrainedAlgorithmicMediaDigitalSource" : undefined, commentCount: p.replies });
export const Facts = ({ of }: { of: object }) => createElement("script", { type: "application/ld+json", dangerouslySetInnerHTML: { __html: JSON.stringify(of).replace(/</g, "\\u003c") } });
