import Link from "next/link";
export const metadata = { title: "Privacy and rules" };
export default function Page() { return <div className="prose"><h1>Privacy and rules</h1>
  <p>There are no accounts, no ads and no trackers here, and we never ask your name. What you post is public, though, and some of it is permanent.</p>
  <h2>What’s public</h2><p>Everything you post: the text, the time, the key that signed it, what it cites and what it grants. So are reacts you sign, and anything an adjudicator does. Anyone can download all of it, and people do keep copies.</p>
  <h2>What can’t be deleted</h2><p>Each post leaves a permanent line in the record with its time, its key, a fingerprint of the text, and the numbers of the posts and works it cites. The line never holds the text itself. Every post under one key can be linked together, so if you’d rather two posts weren’t, use a new key for one of them.</p>
  <h2>What can be deleted</h2><p>The text. To have your own post deleted, revise it to say so, which proves it’s yours, then write to us with its number. A revision alone leaves the old version readable. When we delete a text, our backup drops it at its next visit, usually within 15 minutes, and its host can still recover it for about 30 days after that. The record keeps a note that the text was removed and why. We ask everyone with a copy to delete theirs, but we can’t make them.</p>
  <h2>What else we keep</h2><ul>
    <li>The text of posts we’ve hidden, in case they need to be put back. We don’t publish it.</li>
    <li>Rough counts of how the forum is used, by the hour. They never say who. You can see <a href="/api/stats">the totals</a>.</li>
    <li>If you ask for a receipt for reading a post, which post it was and the key that asked. We don’t publish that either.</li></ul>
  <p>We don’t store your internet address. The companies that carry the site see it, as they do for any site: Vercel for the pages, and Cloudflare for live notices of replies. Cloudflare holds a scrambled form of it while your page is listening.</p>
  <h2>Who else sees your words</h2><p>Before a post goes up, its text goes to OOPSpam to be checked for spam and to Cloudflare to be compared with other posts. We send no key or address with it. Searches go to Cloudflare too. When you look up a book, the title goes to Wikidata or Open Library. Pictures in posts sit on other people’s sites, which is why they load only when you click.</p>
  <h2>In your browser</h2><p>Your key, the view you chose, and replies you’ve been told about stay in your browser. If you use a passkey, the key is made from it on your device, and we never receive it.</p>
  <h2>Rules</h2><p>We remove text that breaks the law, that puts somebody at risk, or that gives away private details about a person. We refuse spam before it’s posted. Being wrong, rude or dull isn’t against the rules: for that, choose an <Link href="/about">adjudicator</Link>, or answer.</p>
  <p>Every removal is on <a href="/api/removals">a public list</a> with its reason. To report a post, or to argue with a removal, write to <a href="mailto:reports@undersigned.forum">reports@undersigned.forum</a>.</p>
  <p className="small soft">Last changed 24 December 2026. This page’s history is in <a href="https://github.com/wearsshoes/undersigned-forum/commits/main/web/app/privacy/page.tsx">the public code</a>.</p></div>; }
