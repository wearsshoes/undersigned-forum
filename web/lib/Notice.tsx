"use client";
import { useEffect, useState } from "react";
/** A small alert in the corner, for as long as this is a test. Closing it lasts for the visit, because what it says matters to anybody who comes back to post. */
export default function Notice() {
  const [shut, setShut] = useState(false); useEffect(() => { try { if (sessionStorage.getItem("told")) setShut(true); } catch { /* shown again on the next page */ } }, []);
  return shut ? null : <aside className="test" aria-label="Notice"><p>This is a test. Everything here will be wiped at least once.</p><button type="button" aria-label="Close this notice" onClick={() => { try { sessionStorage.setItem("told", "1"); } catch { /* closed on this page only */ } setShut(true); }}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M5.500 5.500l13 13M18.500 5.500l-13 13" /></svg></button></aside>;
}
