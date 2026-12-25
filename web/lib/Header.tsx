"use client";
import Link from "next/link"; import { usePathname } from "next/navigation"; import Logo from "./Logo"; import Me, { Replies } from "./Me";
/** Larger on the front page, where it's the title. */
export default function Header() {
  const at = usePathname(), to = (href: string, name: string) => <Link href={href} aria-current={at === href ? "page" : undefined}>{name}</Link>;
  return <header className={at === "/" ? "top big" : "top"}><div><Link className="name" href="/"><Logo />Undersigned</Link><nav aria-label="Main">{to("/write", "Write")}<Replies />{to("/log", "Record")}{to("/about", "Guide")}</nav><Me /></div></header>;
}
