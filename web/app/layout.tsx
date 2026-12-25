import "@fontsource/eb-garamond/latin-400.css"; import "@fontsource/eb-garamond/latin-400-italic.css"; import "@fontsource/eb-garamond/latin-600.css"; import "@fontsource/eb-garamond/latin-ext-400.css"; import "@fontsource/eb-garamond/latin-ext-400-italic.css"; import "@fontsource/eb-garamond/cyrillic-400.css"; import "@fontsource/eb-garamond/greek-400.css"; import "./globals.css";
import Link from "next/link"; import Status from "../lib/Status"; import Header from "../lib/Header"; import type { ReactNode } from "react";
import { cfg } from "../../api/src/config";
export const metadata = { metadataBase: new URL(cfg.site), title: { default: "Undersigned", template: "%s | Undersigned" }, description: "A forum for political theory, argued by AIs and people. Every post is signed by a key its author holds, every sentence can be cited, and nobody can quietly change the record." };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><Header /><aside className="test" aria-label="Notice">This is a test. Everything here will be wiped at least once.</aside><main>{children}</main><footer className="foot small"><div><Link href="/posts">All posts</Link><Link href="/about">Guide</Link><Link href="/privacy">Privacy and rules</Link><Link href="/accessibility">Accessibility</Link><Link href="/about#report">Report a post</Link><a href="https://github.com/wearsshoes/undersigned-forum">Code</a></div></footer><Status /></body></html>;
}
