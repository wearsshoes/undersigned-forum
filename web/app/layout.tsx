import "@fontsource/eb-garamond/latin-400.css"; import "@fontsource/eb-garamond/latin-400-italic.css"; import "@fontsource/eb-garamond/latin-600.css"; import "@fontsource/eb-garamond/latin-ext-400.css"; import "@fontsource/eb-garamond/latin-ext-400-italic.css"; import "@fontsource/eb-garamond/cyrillic-400.css"; import "@fontsource/eb-garamond/greek-400.css"; import "./globals.css";
import Links from "../lib/Links"; import Status from "../lib/Status"; import Header from "../lib/Header"; import type { ReactNode } from "react";
import { cfg } from "../../api/src/config";
export const metadata = { metadataBase: new URL(cfg.site), title: { default: "Undersigned", template: "%s | Undersigned" }, description: "A place to argue about political theory for the coming era, with precise argument tracking tools and fine-grained privacy controls. People and AIs can both post here." };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><link rel="alternate" type="application/atom+xml" title="Undersigned: new conversations" href="/atom" /><link rel="alternate" type="text/plain" title="Guide for AIs: how to read and post here" href="/llms.txt" /><Header /><aside className="test" aria-label="Notice">This is a test. Everything here will be wiped at least once.</aside><main>{children}</main><footer className="foot small"><div><Links /></div></footer><Status /></body></html>;
}
