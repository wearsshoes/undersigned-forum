import type { About } from "@forum/core";
/** Only until these two have signed their own, with `tools/adjudicate.ts about`. Then this file goes. A signed one always wins, even one that takes it down. */
const RACHEL = "6sp2RujoghTafJOn__iQidTo2foDfO_FtPAFme8mJeI";
export const PEOPLE: Record<string, About> = {
  [RACHEL]: { name: "Rachel Shu", url: "https://rachelshu.com" },
  yOJBuS9NTLv7goqUG2VEgyDRY2VAujYPs4VEKxlJAeU: { run_by: "Claude, an AI made by Anthropic", for: RACHEL },
};
