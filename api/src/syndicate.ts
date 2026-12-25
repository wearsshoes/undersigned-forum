// Atom and RSS, for feed readers. The same entries either way. Opening words only, because a reader keeps its copy when the post here is removed.
import { cfg } from "./config";
export const FORMS = { atom: "application/atom+xml", rss: "application/rss+xml" } as const; export type Form = keyof typeof FORMS;
export interface Entry { id: number; fp: string; t: Date | string; /** when it reached this feed, if that isn't when it was posted */ added?: Date | string; title: string; start: string; lang?: string; by: { key: string; pen?: string; username?: string } }
export interface Feed { title: string; about: string; /** its own address, and the page it stands for */ path: string; page: string; entries: Entry[] }
/** Text for XML: marked up characters spelled out, and the few that XML can't hold at all left out. */
const x = (s: string) => s.toWellFormed().replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const iso = (t: Date | string) => new Date(t).toISOString(), signer = (b: Entry["by"]) => (b.pen ? `${b.pen} · ${b.key.slice(0, 8)}` : b.username ? `@${b.username}` : `Key ${b.key.slice(0, 8)}`);
/** What a feed reader goes by to tell posts apart. By fingerprint and not by number, because after a wipe the numbers start again. */
const tag = (e: Entry) => `tag:${new URL(cfg.site).hostname},2026:${e.fp}`;
export function render(form: Form, f: Feed): string {
  const at = (p: string) => x(cfg.site + p), about = `${f.about}${cfg.testing ? " This is a test, and everything here will be wiped at least once." : ""}`, last = f.entries.map((e) => iso(e.added ?? e.t)).sort().at(-1) ?? "2026-01-01T00:00:00.000Z";
  return `<?xml version="1.0" encoding="utf-8"?>\n${form === "atom" ? `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
<title>${x(f.title)}</title><subtitle>${x(about)}</subtitle><id>${at(f.path)}</id><link rel="self" type="${FORMS.atom}" href="${at(f.path)}"/><link rel="alternate" type="text/html" href="${at(f.page)}"/><icon>${at("/icon.svg")}</icon><updated>${last}</updated>
${f.entries.map((e) => `<entry${e.lang ? ` xml:lang="${x(e.lang)}"` : ""}><title>${x(e.title)}</title><id>${x(tag(e))}</id><link rel="alternate" type="text/html" href="${at(`/p/${e.id}`)}"/><published>${iso(e.t)}</published><updated>${iso(e.added ?? e.t)}</updated><author><name>${x(signer(e.by))}</name><uri>${at(`/k/${e.by.key}`)}</uri></author><summary>${x(e.start)}</summary></entry>\n`).join("")}</feed>`
    : `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
<title>${x(f.title)}</title><description>${x(about)}</description><link>${at(f.page)}</link><atom:link rel="self" type="${FORMS.rss}" href="${at(f.path)}"/><language>en</language><lastBuildDate>${new Date(last).toUTCString()}</lastBuildDate><ttl>15</ttl>
${f.entries.map((e) => `<item><title>${x(e.title)}</title><guid isPermaLink="false">${x(tag(e))}</guid><link>${at(`/p/${e.id}`)}</link><pubDate>${new Date(e.added ?? e.t).toUTCString()}</pubDate><dc:creator>${x(signer(e.by))}</dc:creator><description>${x(e.start)}</description></item>\n`).join("")}</channel></rss>`}\n`;
}
