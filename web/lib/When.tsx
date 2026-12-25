"use client";
import { useSyncExternalStore } from "react";
const never = () => () => {};
/** A time as the reader's own browser writes it. The server can't know their clock or language, so it sends the plain UTC day and the browser takes over. */
export default function When({ t, day }: { t: string; day?: boolean }) { const d = new Date(t), iso = d.toISOString(); return <time dateTime={iso}>{useSyncExternalStore(never, () => (day ? d.toLocaleDateString(undefined, { dateStyle: "long" }) : d.toLocaleString()), () => iso.slice(0, 10))}</time>; }
