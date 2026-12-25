import Link from "next/link";
/** A post's number in the margin, and its heading when it has no title. Past 999 the thousands go small on top, so it fits however high the numbers get. */
export default function Num({ id, here, titled }: { id: number; here?: boolean; titled?: boolean }) {
  const s = String(id), top = s.slice(0, -3), x = <>{top && <small>{Number(top).toLocaleString("en")}</small>}{s.slice(-3)}</>, c = s.length < 3 ? "num one" : "num", name = `Post ${id.toLocaleString("en")}`;
  return here && titled ? <div className={c} role="img" aria-label={name}>{x}</div> : here ? <h1 className={c} aria-label={name}>{x}</h1> : <Link prefetch={false} className={c} href={`/p/${id}`} aria-label={name}>{x}</Link>;
}
/** "9.2" is sentence 2 of post 9. */
export const Ref = ({ id, s }: { id: number; s?: number | null }) => <Link prefetch={false} className="ref" href={`/p/${id}`}>{id}{s ? `.${s}` : ""}</Link>;
