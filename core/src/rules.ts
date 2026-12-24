// The whole vocabulary of presets. An adjudicator publishes a list of these, signed. A post must pass them all.
export type Rule =
  | { rule: "citations_match" }                       // every post it answers or cites has a sentence close to one of its own
  | { rule: "reacts"; min: number; by_author?: boolean } // recorded reacts, not counting the author's own unless by_author
  | { rule: "not_on_list"; list: string; of?: string };  // of: another adjudicator's key; own list if left out
export const LIST = /^[a-z0-9-]{1,24}$/, NAME = /^[\p{L}\p{N}][\p{L}\p{N} .'-]{0,39}$/u;
/** Returns what's wrong, or null. */
export function badRule(r: any): string | null {
  const only = (...ks: string[]) => Object.keys(r).every((k) => k === "rule" || ks.includes(k)) ? null : `unknown setting in ${r.rule}`;
  if (r?.rule === "citations_match") return only();
  if (r?.rule === "reacts") return only("min", "by_author") ?? (Number.isInteger(r.min) && r.min >= 1 && r.min <= 1000 && ["undefined", "boolean"].includes(typeof r.by_author) ? null : "reacts needs min from 1 to 1000");
  if (r?.rule === "not_on_list") return only("list", "of") ?? (LIST.test(r.list) && (r.of === undefined || /^[A-Za-z0-9_-]{43}$/.test(r.of)) ? null : "not_on_list needs a list name");
  return `no rule called ${JSON.stringify(r?.rule)}`;
}
/** Everything an adjudicator can sign. `head` is a recent log entry they had seen: it stops old acts being replayed, here or on a fork. */
export type Act = { head: { id: number; fp: string } } & (
  | { do: "add"; key: string; name: string }
  | { do: "remove"; key: string }
  | { do: "preset"; rules: Rule[] }
  | { do: "list"; list: string; add?: number[]; remove?: number[]; at: Record<string, string> });
