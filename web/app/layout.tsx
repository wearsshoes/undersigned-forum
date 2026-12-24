import "@fontsource/libertinus-serif/latin-400.css"; import "@fontsource/libertinus-serif/latin-400-italic.css"; import "@fontsource/libertinus-serif/latin-600.css"; import "@fontsource/libertinus-sans/latin-400.css"; import "./globals.css";
import Link from "next/link"; import Status from "../lib/Status"; import type { ReactNode } from "react";
export const metadata = { title: "Integration", description: "Political theory, one numbered sentence at a time" };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><header className="top"><Link className="name" href="/">Integration</Link><Link href="/write">Write</Link><Link href="/key">Your key</Link><Link href="/log">Record</Link><Link href="/about">Guide</Link></header><p className="test">This is a test. Everything here will be wiped at least once.</p><main>{children}</main><Status /></body></html>;
}
