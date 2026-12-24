// An adjudicator's rules and lists as one file, and what it takes to make another adjudicator's match it.
import { badRule, LIST, type Rule } from "./rules";
export interface Policy { policy: 1; name?: string; key?: string; record: string; as_of?: number; rules: Rule[]; lists: Record<string, { post: number; fp: string }[]> }
export type Step = { do: "preset"; rules: Rule[] } | { do: "list"; list: string; add?: number[]; remove?: number[]; at: Record<string, string> };
export interface Plan { steps: Step[]; says: string[] }
/**
 * `mine` is what I have now. Without `replace`, my lists only gain. With it, they end up exactly as in the file. My rules always become the file's.
 * Lists name posts by number, so they only make sense in the record they came from. Anywhere else, only the rules are taken.
 */
export function plan(file: any, mine: Policy, replace = false): Plan | string {
  if (file?.policy !== 1 || !Array.isArray(file.rules) || typeof file.lists !== "object" || !file.lists) return "that isn't a policy file";
  if (file.rules.length > 8) return "a policy has up to 8 rules"; for (const r of file.rules) { const bad = badRule(r); if (bad) return bad; }
  for (const [l, xs] of Object.entries<any>(file.lists)) if (!LIST.test(l) || !Array.isArray(xs) || !xs.every((x) => Number.isSafeInteger(x?.post) && /^[0-9a-f]{64}$/.test(x.fp))) return `the list "${l.slice(0, 30)}" isn't readable`;
  const steps: Step[] = [], says: string[] = [], same = file.record === mine.record, rules: Rule[] = same ? file.rules : file.rules.map(({ about, ...r }: any) => r), sorted = (r: any[]) => JSON.stringify(r.map((x) => Object.entries(x).sort()));
  if (same) for (const list of new Set([...Object.keys(file.lists), ...(replace ? Object.keys(mine.lists) : [])])) {
    const want = new Map<number, string>((file.lists[list] ?? []).map((x: any) => [x.post, x.fp])), have = new Map((mine.lists[list] ?? []).map((x) => [x.post, x.fp]));
    const add = [...want].filter(([p]) => !have.has(p)), remove = replace ? [...have].filter(([p]) => !want.has(p)) : [], all = [...add.map((x) => [...x, 1] as const), ...remove.map((x) => [...x, 0] as const)];
    if (add.length) says.push(`add ${add.length} to "${list}": ${add.slice(0, 20).map((x) => x[0]).join(", ")}${add.length > 20 ? "…" : ""}`); if (remove.length) says.push(`take ${remove.length} off "${list}": ${remove.slice(0, 20).map((x) => x[0]).join(", ")}${remove.length > 20 ? "…" : ""}`);
    for (let i = 0; i < all.length; i += 500) { const part = all.slice(i, i + 500), a = part.filter((x) => x[2]).map((x) => x[0]), r = part.filter((x) => !x[2]).map((x) => x[0]); steps.push({ do: "list", list, ...(a.length && { add: a }), ...(r.length && { remove: r }), at: Object.fromEntries(part.map((x) => [x[0], x[1]])) }); }
  }
  // Rules last, so nobody sees the new rules over half-filled lists
  if (sorted(rules) !== sorted(mine.rules)) { steps.push({ do: "preset", rules }); says.push(`set the rules to ${JSON.stringify(rules)}`); }
  if (!same && Object.keys(file.lists).length) says.push("leave its lists behind: they name posts in a different forum's record");
  return { steps, says };
}
