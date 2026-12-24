import { app } from "../../../../api/src/app";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
/** The API sees plain paths (/p/5), which is also what readers sign. */
const h = (r: Request) => { const u = new URL(r.url); u.pathname = u.pathname.replace(/^\/api(?=\/|$)/, "") || "/"; return app.fetch(new Request(u, r)); };
export { h as GET, h as POST, h as OPTIONS };
