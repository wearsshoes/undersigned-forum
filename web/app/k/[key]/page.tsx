import { notFound, redirect } from "next/navigation"; import { cache } from "react"; import Person from "../../../lib/Person"; import { ask, SITE } from "../../../lib/server";
export const dynamic = "force-dynamic";
const load = cache(async (k: string) => (/^[A-Za-z0-9_-]{43}$/.test(k) ? ask(`/k/${k}?view=none&n=1`) : {})); type P = { params: Promise<{ key: string }> };
export const generateMetadata = async ({ params }: P) => { const w = await load((await params).key); return { title: w.key ? (w.username ? `@${w.username}` : `Key ${w.key.slice(0, 8)}`) : "No such key", robots: { index: false, follow: true } }; }; // a key is not something people search for, and one with a username has a page under that
export default async function Page({ params }: P) { const w = await load((await params).key); if (!w.key) notFound(); if (w.username) redirect(`/u/${w.username}`); return <Person who={w} site={SITE} />; }
