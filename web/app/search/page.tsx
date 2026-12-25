import { Suspense } from "react"; import Search from "../../lib/Search"; import { OUT, SITE } from "../../lib/server";
export const metadata = { title: "Search", description: "Search posts on Undersigned by their words or by what they say.", robots: OUT, alternates: { canonical: `${SITE}/search` } };
export default function Page() { return <Suspense><Search /></Suspense>; }
