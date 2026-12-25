import type { ReactNode } from "react"; import { mark } from "./mark";
/** A key's signature, drawn from the key itself. Small beside a name, full size at the foot of a post. The letters after it are what identify the key, so the drawing is left out for screen readers. */
export const Sig = ({ k, big }: { k: string; big?: boolean }) => <svg className={big ? "sig big" : "sig"} viewBox="0 0 210 58" width={big ? 232 : 58} height={big ? 64 : 16} aria-hidden="true"><path d={mark(k)} fill="none" stroke="currentColor" strokeWidth={big ? 1.9 : 4.2} strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const By = ({ k }: { k: string }) => <span className="by"><Sig k={k} />{k.slice(0, 8)}</span>;
export const Signed = ({ k, children }: { k: string; children?: ReactNode }) => <div className="signed"><Sig k={k} big /><p>{k.slice(0, 8)}{children}</p></div>;
