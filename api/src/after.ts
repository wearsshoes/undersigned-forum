import { waitUntil } from "@vercel/functions";
/** Keep working after the reply has gone out. On Vercel that needs asking for; elsewhere the process just carries on. */
export const later = (f: () => Promise<unknown>) => { const p = f().catch((e) => console.error("later", e)); if (process.env.VERCEL) waitUntil(p); };
