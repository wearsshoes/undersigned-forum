import Link from "next/link";
/** Each page once, for the foot of every page and for the menu on a narrow screen. */
const PAGES = [["/posts", "All posts"], ["/follow", "Follow"], ["/about", "Guide"], ["/log", "Record"], ["/privacy", "Privacy and rules"], ["/accessibility", "Accessibility"], ["/report", "Report a post"]] as const;
export default function Links({ at, onGo }: { at?: string; onGo?: () => void }) { return <>{PAGES.map(([href, name]) => <Link key={href} href={href} aria-current={at === href ? "page" : undefined} onClick={onGo}>{name}</Link>)}<a href="https://github.com/wearsshoes/undersigned-forum">Code</a></>; }
