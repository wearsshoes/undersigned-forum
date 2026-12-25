import Home from "../lib/Home"; import { Facts, NAME, SITE, TAGLINE } from "../lib/server";
export const metadata = { title: { absolute: `${NAME}: ${TAGLINE[0]!.toLowerCase()}${TAGLINE.slice(1)}` }, alternates: { canonical: SITE } };
export default function Page() { return <><Facts of={{ "@context": "https://schema.org", "@type": "WebSite", name: NAME, alternateName: "Undersigned Forum", url: SITE }} /><Home /></>; }
