// For whoever runs the forum: read the reports people have sent, and say when one is dealt with. Reports are private, and nothing here goes on the public record.
//   API=https://your-forum bun tools/reports.ts                               every open report, oldest first. Reading them turns the alarm off for a day
//   API=https://your-forum bun tools/reports.ts done q7Xz "taken down"        dealt with, by the start of its reference. The note is for you. It's all deleted 90 days later
// To take a post down, see remove.ts. Signs with OPERATOR_KEY from keys/vercel.env.
import { api, send } from "./operator";
const [cmd, id, note] = process.argv.slice(2); if (!api || (cmd && (cmd !== "done" || !id))) { console.log('usage: API=https://your-forum bun tools/reports.ts [done REFERENCE "note"]'); process.exit(1); }
const SAYS: Record<string, string> = { law: "Breaks the law", risk: "Puts somebody at risk", private: "Gives away private details", image: "INTIMATE IMAGE", removal: "Argues with a removal", other: "Something else" };
const clean = (s: string) => s.replace(/[^\P{C}\n]/gu, ""), when = (t: string | number) => new Date(t).toLocaleString(); // strangers wrote these, so nothing in them may drive the terminal
if (cmd) { const r = await send({ type: "report-done", id, note }); console.log(r.ok ? "Done." : `Not done: ${r.why}`); process.exit(r.ok ? 0 : 1); }
const r = await send({ type: "reports" }); if (!r.ok) { console.log(r.why); process.exit(1); }
for (const x of r.reports) console.log(`${"-".repeat(60)}\n${x.id.slice(0, 8)}  ${SAYS[x.kind] ?? x.kind}  ${when(x.t)}${x.kind === "image" ? `\n          Promised by ${when(Date.parse(x.t) + 48 * 36e5)}. Good faith: ${x.good_faith ? "yes" : "not ticked"}. Signed: ${clean(x.name ?? "no name")}` : ""}${x.post == null ? "" : `\n          ${api}/p/${x.post}`}\n          Reach them: ${clean(x.contact ?? "no address given")}\n\n${clean(x.text ?? "(no words)")}\n`);
console.log(r.reports.length ? `${r.reports.length} open.` : "Nothing open.");
