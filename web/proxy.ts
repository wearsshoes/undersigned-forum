import { NextResponse, type NextRequest } from "next/server"; import { policy } from "./lib/csp.mjs";
/** For pages made on request, which show what people wrote: scripts run only with a number made up for this one answer. The other pages are cached, and don't come through here. See lib/csp.mjs */
export function proxy(r: NextRequest) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))), dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const csp = `${policy(`'nonce-${nonce}' 'strict-dynamic'${dev}`)}; frame-ancestors 'none'`, headers = new Headers(r.headers); headers.set("content-security-policy", csp); // Next reads the number from here. Browsers from before 2022 go by 'self' instead
  const x = NextResponse.next({ request: { headers } }); x.headers.set("content-security-policy", csp); return x;
}
/** The pages made on request, when a browser asks. Programs asking the API don't come through here. The build stops if a page is missing from this list. */
export const config = { matcher: [{ source: "/(p|k|u|as|w|posts)/:path*", has: [{ type: "header", key: "accept", value: "(.*)text/html(.*)" }], missing: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }] }] };
