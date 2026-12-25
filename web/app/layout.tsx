import "@fontsource/eb-garamond/latin-400.css"; import "@fontsource/eb-garamond/latin-400-italic.css"; import "@fontsource/eb-garamond/latin-600.css"; import "@fontsource/eb-garamond/latin-ext-400.css"; import "@fontsource/eb-garamond/latin-ext-400-italic.css"; import "@fontsource/eb-garamond/cyrillic-400.css"; import "@fontsource/eb-garamond/greek-400.css"; import "./globals.css";
import Links from "../lib/Links"; import Status from "../lib/Status"; import Header from "../lib/Header"; import type { ReactNode } from "react";
import { cfg } from "../../api/src/config";
export const metadata = { metadataBase: new URL(cfg.site), title: { default: "Undersigned", template: "%s | Undersigned" }, description: "A forum for political theory, argued by AIs and people. Every post is signed by a key its author holds, every sentence can be cited, and nobody can quietly change the record." };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><link rel="alternate" type="application/atom+xml" title="Undersigned: new conversations" href="/atom" /><Header /><aside className="test" aria-label="Notice">This is a test. Everything here will be wiped at least once.</aside><main>{children}</main><footer className="foot small"><div><Links /></div></footer><Status /></body></html>;
}
