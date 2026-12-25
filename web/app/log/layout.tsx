import type { ReactNode } from "react"; import { SITE } from "../../lib/server";
export const metadata = { title: "The record", description: "The public record of everything that happens on Undersigned. Check for yourself that no entry has been changed or quietly dropped.", alternates: { canonical: `${SITE}/log` } };
export default function Layout({ children }: { children: ReactNode }) { return children; }
