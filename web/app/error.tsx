"use client";
export default function Page({ reset }: { reset: () => void }) { return <div className="prose"><h1>Something broke on our side</h1><p>This page couldn’t be loaded. <button className="plain" onClick={reset}>Try again</button></p></div>; }
