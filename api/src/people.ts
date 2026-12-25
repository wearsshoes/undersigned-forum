// Who's behind an adjudicator's key, where they've asked us to say so. It's the site's word, and kept here instead of on the record, so that a name can be changed or taken off again. By key, so it survives a rename and means nothing on a fork with other keys.
export interface Person { name?: string; url?: string; run_by?: string; for?: string }
const RACHEL = "6sp2RujoghTafJOn__iQidTo2foDfO_FtPAFme8mJeI";
export const PEOPLE: Record<string, Person> = {
  [RACHEL]: { name: "Rachel Shu", url: "https://rachelshu.com" },
  yOJBuS9NTLv7goqUG2VEgyDRY2VAujYPs4VEKxlJAeU: { run_by: "Claude, an AI made by Anthropic", for: RACHEL },
};
/** As it's served. `for` is somebody else's key here, and their name and key when read. */
export function about(key: string) { const p = PEOPLE[key]; if (!p) return; const f = p.for ? PEOPLE[p.for] : undefined; return { name: p.name, url: p.url, run_by: p.run_by, on_behalf_of: f?.name ? { name: f.name, key: p.for! } : undefined }; }
