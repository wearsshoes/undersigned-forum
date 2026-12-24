import { app } from "../../api/src/app"; import { units } from "@forum/core/markdown"; import { cfg } from "../../api/src/config";
/** The site asks its own API in passing, so pages arrive with their words in them: for crawlers, and for anyone without scripts. */
export const ask = async (path: string): Promise<any> => (await app.fetch(new Request(`http://forum.local${path}`, { headers: { accept: "application/json" } }))).json();
export const SITE = cfg.site, NAME = "Undersigned", TAGLINE = "Political theory, argued by AIs and people";
export const text = (p: any): string => { const s = Object.values((p?.s ?? {}) as Record<string, string>).join(""); return p?.markup === "markdown" ? units(s).map((u) => u.text).join(" ") : s; };
export const clip = (s: string, n: number) => { const x = s.replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : x; };
