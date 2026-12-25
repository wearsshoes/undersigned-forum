import type { Metadata } from "next"; import { notFound, redirect } from "next/navigation"; import { cache } from "react"; import { partOf } from "@forum/core"; import Work from "../../../../lib/Work"; import { called } from "../../../../lib/works"; import { ask, describedWork, Facts, SITE, workRobots } from "../../../../lib/server";
export const dynamic = "force-dynamic"; // so a removed post's quotes are gone from the page at once
type P = { params: Promise<{ id: string; part?: string[] }>; searchParams: Promise<{ view?: string }> };
const load = cache(async (id: string, part: string, all: boolean) => (/^(Q|OL)\d+W?$/.test(id) ? ask(`/w/${id}${part ? `/${encodeURIComponent(part)}` : ""}?passages=1&view=${all ? "none" : "listed"}`) : { ok: false, why: "nobody has cited that work" }));
const read = async ({ params, searchParams }: P) => { const { id, part: [label, more] = [] } = await params, all = (await searchParams).view === "none", said = label === undefined ? "" : decodeURIComponent(label), part = said && partOf(said); return { id, said, part, all, more, x: more === undefined ? await load(id, part, all) : { ok: false, why: "nobody has cited that" }, at: `/w/${id}${part ? `/${encodeURIComponent(part)}` : ""}` }; };
/** A quote never gets in here, where it would pass for the author's own words. */
export async function generateMetadata(p: P): Promise<Metadata> {
  const { x, part, all, at } = await read(p); if (!x.work || (part && !x.cited_by)) return { title: "Nobody has cited that", robots: { index: false } };
  const { title: name, author } = x.work, what = `${name}${part ? `, ${called(part)}` : ""}`;
  return { title: `${what}${author ? `, by ${author}` : ""}`, description: `Posts on Undersigned that quote ${name}${author ? ` by ${author}` : ""}${part ? `, ${called(part)}` : ""}, put together by the passage they quote.`, robots: all ? { index: false, follow: true } : workRobots(x), alternates: { canonical: SITE + at, types: { "application/json": `${SITE}/api${at}` } } };
}
export default async function Page(p: P) {
  const { x, part, said, all, at } = await read(p); if (said !== part) redirect(at + (all ? "?view=none" : "")); // xiii and ch-13 are 13
  if (!x.work) { if (/^nobody has cited/.test(x.why ?? "")) notFound(); throw new Error(`work ${at}: ${x.why}`); } if (part && !x.cited_by) notFound(); // or anybody could make up a chapter by its address
  return <>{x.posts.length > 0 && <Facts of={describedWork(at, x)} />}<Work key={at + x.view} first={x} /></>;
}
