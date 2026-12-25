import Link from "next/link";
/** Each page once, for the foot of every page and for the menu on a narrow screen. First what there is to read and how it works, then the rules and help: four of each, because the menu puts them in two columns. */
const PAGES = [["/posts", "All posts"], ["/follow", "RSS feeds"], ["/about", "How this works"], ["/log", "Public record"], ["/privacy", "Privacy and rules"], ["/report", "Report a post"], ["/accessibility", "Accessibility"]] as const;
export default function Links({ at, onGo }: { at?: string; onGo?: () => void }) { return <>{PAGES.map(([href, name]) => <Link key={href} href={href} aria-current={at === href ? "page" : undefined} onClick={onGo}>{name}</Link>)}<a href="https://github.com/wearsshoes/undersigned-forum">Source code</a></>; }
