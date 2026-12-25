"use client";
import { useEffect, useRef, useState } from "react"; import { sendReport } from "./forum";
const KINDS = { law: "It breaks the law", risk: "It puts somebody at risk", private: "It gives away private details about a person", image: "It shows an intimate image of me, or of somebody I speak for", removal: "A post was removed and shouldn’t have been", other: "Something else" } as const; type Kind = keyof typeof KINDS;
/** A post's number, from the number itself or from its address. */
export const numberIn = (s: string) => { const m = /^\s*(?:post\s*|#)?(\d{1,12})\s*$/i.exec(s) ?? /\/p\/(\d{1,12})(?:\D|$)/.exec(s); return m ? Number(m[1]) : undefined; };
export default function Report() {
  const [kind, setKind] = useState<Kind>(), [post, setPost] = useState(""), [text, setText] = useState(""), [contact, setContact] = useState(""), [name, setName] = useState(""), [faith, setFaith] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [sent, setSent] = useState(""), top = useRef<HTMLHeadingElement>(null), id = useRef("");
  useEffect(() => { const q = new URLSearchParams(location.search), k = q.get("kind"); if (q.get("post")) setPost(q.get("post")!); if (k && k in KINDS) setKind(k as Kind); }, []); // the page is the same for everyone and kept in a cache, so it finds these out here
  useEffect(() => { if (sent) top.current?.focus(); }, [sent]);
  const image = kind === "image", send = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; const n = numberIn(post); if (!kind) return setErr("Choose what’s wrong."); if (post.trim() && n === undefined) return setErr("That isn’t a post’s number or address. The number is in red beside the post."); if (n === undefined && kind !== "other") return setErr("Say which post. Its number is in red beside it."); if (!image && !text.trim()) return setErr("Tell us what’s wrong with it.");
    setErr(""); setBusy(true); id.current ||= btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/\+/g, "-").replace(/\//g, "_"); // the same one if they press again, so nothing arrives twice
    try { const r = await sendReport({ id: id.current, kind, post: n, text: text.trim() || undefined, contact: contact.trim() || undefined, name: (image && name.trim()) || undefined, good_faith: image ? faith : undefined }); if (r.ok) setSent(r.id); else setErr(`${r.why[0].toUpperCase()}${r.why.slice(1)}.`); } catch { setErr("Can’t reach the forum. What you wrote is still here, so try again, or send it by email."); }
    setBusy(false);
  };
  if (sent) return <div className="note"><h2 ref={top} tabIndex={-1}>Thank you. We have your report</h2><p>{image ? "We’ll take the image down as soon as we can, and always within 48 hours." : "We’ll read it as soon as we can."} {contact.trim() ? "We’ll write to you to say what we did." : "You didn’t leave a way to reach you, so watch the post to see what happens."}</p><p>Its reference is <span className="mono">{sent.slice(0, 8)}</span>, if you need to write to us about it.</p></div>;
  return <form className="report" onSubmit={send} noValidate>
    <fieldset><legend>What’s wrong?</legend>{(Object.keys(KINDS) as Kind[]).map((k) => <label className="pick" key={k}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /><span>{KINDS[k]}</span></label>)}</fieldset>
    {kind === "risk" && <p className="note">If somebody is in danger now, call the emergency services first.</p>}
    {image && <p className="note">We’ll take it down within 48 hours, and look for copies here. Please don’t send us the picture. The law asks for the last three things on this form. If you can’t give one of them, send the report anyway, and we’ll still look.</p>}
    <label htmlFor="r-post">The post’s number or address{kind === "other" && <span className="soft"> (if it’s about a post)</span>}</label><input id="r-post" type="text" value={post} onChange={(e) => setPost(e.target.value)} autoComplete="off" />
    <label htmlFor="r-text">{image ? "Anything that helps us find it, or see that it was shared without consent" : "Tell us about it"}{image && <span className="soft"> (optional)</span>}</label><textarea id="r-text" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} />
    <label htmlFor="r-contact">How to reach you<span className="soft">{image ? ", such as an email address" : " (optional). Without it, we can’t tell you what we did"}</span></label><input id="r-contact" type="text" value={contact} maxLength={200} autoComplete="email" onChange={(e) => setContact(e.target.value)} />
    {image && <><label htmlFor="r-name">Your name, as a signature<span className="soft">. We won’t publish it</span></label><input id="r-name" type="text" value={name} maxLength={200} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      <label className="pick"><input type="checkbox" checked={faith} onChange={(e) => setFaith(e.target.checked)} /><span>I believe in good faith that this was shared without the consent of the person it shows, and I’m that person or they’ve asked me to act for them</span></label></>}
    <p className="row" style={{ marginTop: "1.5rem" }}><button className="btn" disabled={busy}>{busy ? "Sending" : "Send the report"}</button><span role="status" className="small soft">{busy && "This takes a few seconds. Your browser is working out a small puzzle, which keeps floods out."}</span></p>
    {err && <p className="red" role="alert">{err}</p>}</form>;
}
