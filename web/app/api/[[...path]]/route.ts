import { app } from "../../../../api/src/app"; import { preview } from "../../../../api/src/config"; import { live } from "../../../lib/live";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
/** The API sees plain paths (/p/5), which is also what readers sign. */
const h = (r: Request) => { const u = new URL(r.url); u.pathname = u.pathname.replace(/^\/api(?=\/|$)/, "") || "/"; const x = new Request(u, r); return preview ? live(x) : app.fetch(x); };
export { h as GET, h as POST, h as OPTIONS };
