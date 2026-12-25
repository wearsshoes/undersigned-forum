import { NextResponse, type NextRequest } from "next/server";
// What a page may run and talk to. People's keys live in the browser, so a script that got in could take them: only scripts we wrote for this one answer may run.
// The nonce proves that. It has to be new each time, which is why every page is made on request (see layout.tsx) and none is kept in a cache.
const api = process.env.NEXT_PUBLIC_API_URL ?? "", ELSEWHERE = /^https?:/.test(api) ? ` ${new URL(api).origin}` : ""; // for a site built on somebody else's forum
export const policy = (nonce: string, dev = false) => [
  "default-src 'none'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`, // 'self' is for browsers from before 2022. Newer ones pass over it
  "worker-src 'self'", // works out the puzzle
  `connect-src 'self'${ELSEWHERE}`,
  "style-src 'self'", "style-src-attr 'unsafe-inline'", // spacing set on single elements
  "img-src 'self' https:", // pictures in posts are on other people's sites, and load only when you click
  "font-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
export function proxy(r: NextRequest) {
  const csp = policy(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))), process.env.NODE_ENV === "development"), headers = new Headers(r.headers); headers.set("content-security-policy", csp); // Next reads the nonce from here
  const x = NextResponse.next({ request: { headers } }); x.headers.set("content-security-policy", csp); return x;
}
/** Only what a browser opens as a page. Programs asking the API don't come through here, so they cost nothing extra. */
export const config = { matcher: [{ source: "/((?!api/|api$|_next/|brand/|img/).*)", has: [{ type: "header", key: "accept", value: "(.*)text/html(.*)" }] }] };
