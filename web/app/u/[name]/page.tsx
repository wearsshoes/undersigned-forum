import type { Metadata } from "next"; import { notFound, redirect } from "next/navigation"; import { cache } from "react"; import Person from "../../../lib/Person"; import { ask, keyRobots, SITE } from "../../../lib/server";
export const dynamic = "force-dynamic";
const load = cache(async (n: string) => ask(`/u/${encodeURIComponent(n)}?view=none&n=1`)); type P = { params: Promise<{ name: string }> }; const nameOf = async (p: P["params"]) => decodeURIComponent((await p).name);
export const generateMetadata = async ({ params }: P): Promise<Metadata> => { const w = await load(await nameOf(params)); return w.key ? { title: `@${w.username}`, description: `Posts signed by @${w.username} on Undersigned, a forum for political theory.`, robots: await keyRobots(w.key), alternates: { canonical: `${SITE}/u/${w.username}` } } : { title: "Nobody by that name", robots: { index: false } }; };
/** A name somebody used to have leads to the one they have now. */
export default async function Page({ params }: P) { const n = await nameOf(params), w = await load(n); if (!w.key) notFound(); if (w.username && w.username !== n) redirect(`/u/${w.username}`); return <Person who={w} site={SITE} />; }
