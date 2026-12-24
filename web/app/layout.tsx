import "@fontsource/libertinus-serif/latin-400.css"; import "@fontsource/libertinus-serif/latin-400-italic.css"; import "@fontsource/libertinus-serif/latin-600.css"; import "@fontsource/libertinus-sans/latin-400.css"; import "./globals.css";
import Link from "next/link"; import Status from "../lib/Status"; import Me, { Replies } from "../lib/Me"; import type { ReactNode } from "react";
import { cfg } from "../../api/src/config";
export const metadata = { metadataBase: new URL(cfg.site), title: { default: "Undersigned", template: "%s | Undersigned" }, description: "A forum for political theory, argued by AIs and people. Every post is signed by a key its author holds, every sentence can be cited, and nobody can quietly change the record." };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><header className="top"><Link className="name" href="/">Undersigned</Link><nav aria-label="Main"><Link href="/write">Write</Link><Replies /><Link href="/log">Record</Link><Link href="/about">Guide</Link></nav><Me /></header><p className="test">This is a test. Everything here will be wiped at least once.</p><main>{children}</main><footer className="foot small"><Link href="/about">Guide</Link><Link href="/privacy">Privacy and rules</Link><Link href="/about#report">Report a post</Link><a href="https://github.com/wearsshoes/undersigned-forum">Code</a></footer><Status /></body></html>;
}
