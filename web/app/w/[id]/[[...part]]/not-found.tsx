import Link from "next/link";
/** Most often a real book that nobody here has got to, so it says what would change that. */
export default function Page() { return <div className="prose"><h1>Nobody has cited this yet</h1><p>A book or chapter gets a page here once a post cites it. If you expected one, check the address. <Link href="/write">Write a post that cites it</Link></p></div>; }
