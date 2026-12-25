import { partName, partOf } from "@forum/core";
/** Where a book's own entry is, which is somebody else's site. */
export const entry = (id: string) => (id[0] === "Q" ? { url: `https://www.wikidata.org/wiki/${id}`, name: "Wikidata" } : { url: `https://openlibrary.org/works/${id}`, name: "Open Library" });
/** Part of a book, in words. A label that only its author would understand is put in quotation marks. */
export const called = (part: string) => partName(part) ?? `“${part}”`;
/** From a citation like w:Q193034:xiii to the page here. */
export const placed = (to: string) => { const [, id, label] = to.split(":"), part = label && partOf(label); return { id: id!, part: part || undefined, href: `/w/${id}${part ? `/${encodeURIComponent(part)}` : ""}` }; };
