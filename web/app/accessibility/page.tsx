import Link from "next/link"; import { SITE } from "../../lib/server";
export const metadata = { title: "Accessibility", description: "Using Undersigned with a keyboard, a screen reader or a zoomed page, what we aim for, and how to tell us about a problem.", alternates: { canonical: `${SITE}/accessibility` } };
export default function Page() { return <div className="prose"><h1>Accessibility</h1>
  <p>You should be able to read, answer and sign posts here with a keyboard, with a screen reader, or with the page zoomed to four times its size. We aim for level AA of <a href="https://www.w3.org/TR/WCAG22/">WCAG 2.2</a>, the usual standard for the web.</p>
  <h2>Reading and answering without a mouse</h2><ul>
    <li>Posts read straight through. “Pick sentences”, just before a post’s text, puts a button before each sentence, so you can react to that sentence or answer it. It stays on in this browser until you turn it off.</li>
    <li>After you pick a sentence, the next stop is “Go to the reacts”.</li>
    <li>“Mark as read” opens the replies without saying anything about the post. The other reacts are one stop, and the arrow keys move between them. So are the formatting buttons on the writing page.</li>
    <li>“Inspect signature key” leads to the page of whoever signed a post without a username. If a reply is signed by the same key as the post you’re reading, it says so.</li>
    <li>You can say what language a post is in when you write it, and screen readers will pronounce it properly.</li></ul>
  <h2>Signing in and posting</h2><p>There’s nothing to remember and no pictures to identify. You sign in with a passkey or a file. Before a post goes up your browser solves a puzzle by itself, which takes longer on an older device. Nothing you do here is timed.</p>
  <h2>What we know isn’t good enough</h2><ul>
    <li>Nobody who uses a screen reader every day has tested this yet. We check it with automatic tools and by keyboard, and those miss things.</li>
    <li>Pictures are described by whoever posts them. The forum insists on a description, but can’t tell a good one from a bad one.</li>
    <li>If an author doesn’t say what language a post is in, it’s read as English.</li>
    <li>The site’s own words are only in English.</li></ul>
  <h2>Tell us what’s in your way</h2><p>Write to <a href="mailto:reports@undersigned.forum">reports@undersigned.forum</a>. It helps to know which page it was and what you were using.</p>
  <p className="small soft">Last changed 24 December 2026. See also <Link href="/privacy">Privacy and rules</Link>.</p></div>; }
