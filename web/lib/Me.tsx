"use client";
import Link from "next/link"; import type { ReactNode } from "react"; 
/** Where to go back to after signing in. Kept in this tab, so it's never in an address. */
export const remember = () => { if (location.pathname !== "/signin") try { sessionStorage.setItem("from", location.pathname + location.search + location.hash); } catch { /* they’ll land on the front page */ } };
export const cameFrom = () => { try { return sessionStorage.getItem("from") ?? "/"; } catch { return "/"; } };
export const forget = () => { try { sessionStorage.removeItem("from"); } catch { /* nothing kept */ } };
export const SignIn = ({ children }: { children: ReactNode }) => <Link href="/signin" onClick={remember}>{children}</Link>;
