"use client";
import Link from "next/link"; import type { ReactNode } from "react"; import { short, useMine } from "./keys"; import { useReplies } from "./replies";
/** Where to go back to after signing in. Kept in this tab, so it's never in an address. */
export const remember = () => { if (location.pathname !== "/signin") try { sessionStorage.setItem("from", location.pathname + location.search + location.hash); } catch { /* they’ll land on the front page */ } };
export const cameFrom = () => { try { return sessionStorage.getItem("from") ?? "/"; } catch { return "/"; } };
export const forget = () => { try { sessionStorage.removeItem("from"); } catch { /* nothing kept */ } };
export const SignIn = ({ children }: { children: ReactNode }) => <Link href="/signin" onClick={remember}>{children}</Link>;
/** The top right corner of every page. */
export default function Me() { const k = useMine(); return <span className="me">{k ? <Link href="/key">Your key<span aria-hidden="true"> {short(k)}</span></Link> : k === null && <SignIn>Sign in</SignIn>}</span>; }

export function Replies() { const k = useMine(), { fresh } = useReplies(k); return k ? <Link href="/replies">Replies{fresh ? <> <strong>{fresh}</strong></> : null}</Link> : null; }
