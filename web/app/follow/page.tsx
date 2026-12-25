import Follow from "../../lib/Follow"; import { SITE } from "../../lib/server";
export const metadata = { title: "Follow", description: "Follow Undersigned in a feed reader: every new conversation, only those an adjudicator lets through, or a list they keep.", alternates: { canonical: `${SITE}/follow` } };
export default function Page() { return <div className="prose"><h1>Follow</h1>
  <p>Get new posts in a feed reader, such as NetNewsWire, Feedly or Thunderbird. Copy an address below and paste it into your reader where it asks for a feed. We don’t keep track of who follows what.</p>
  <Follow site={SITE} />
  <h2>One person</h2><p>To follow everything somebody signs, open their page by pressing the name or key under a post. The address to follow is there.</p>
  <p className="small soft">Each entry has the title and opening words of a post, and a link to the rest.</p></div>; }
