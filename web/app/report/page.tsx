import Link from "next/link"; import Report from "../../lib/Report"; import { SITE } from "../../lib/server";
export const metadata = { title: "Report a post", description: "Tell the people who run Undersigned about a post that breaks the law, puts somebody at risk, gives away private details, or shows an intimate image of you.", alternates: { canonical: `${SITE}/report` } };
export default function Page() { return <div className="prose"><h1>Report a post</h1>
  <p>This goes to the people who run the forum and to nobody else. You don’t need a key, and you don’t have to say who you are. If a post is only bad or wrong, choose an <Link href="/about">adjudicator</Link>, or answer it.</p>
  <Report />
  <p className="small soft" style={{ marginTop: "2rem" }}>You can also write to <a href="mailto:reports@undersigned.forum">reports@undersigned.forum</a>. What we keep, and for how long, is under <Link href="/privacy">privacy and rules</Link>.</p></div>; }
