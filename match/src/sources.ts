// Where the vectors come from. Any function from texts to vectors of the same model will do.
export type Source = (texts: string[]) => Promise<number[][]>;
/** The model wants to be told what the vectors are for. */
export const PREFIX = "task: sentence similarity | query: ";
/** A server that answers {texts} with {vectors}, such as match/server.py. It adds the prefix itself. */
export const server = (url: string): Source => async (texts) => { const r = await fetch(url, { method: "POST", body: JSON.stringify({ texts }), signal: AbortSignal.timeout(180_000) }); if (!r.ok) throw new Error("embedding server " + r.status); return ((await r.json()) as any).vectors; };
/** The same model at Cloudflare, fifty texts at a time. */
export const cloudflare = (account: string, token: string): Source => async (texts) => {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 50) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/google/embeddinggemma-2`, { method: "POST", signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ input: texts.slice(i, i + 50).map((t) => PREFIX + t) }) });
    if (!r.ok) throw new Error(`cloudflare ${r.status} ${(await r.text()).slice(0, 200)}`);
    out.push(...((await r.json()) as any).result.data.sort((a: any, b: any) => a.index - b.index).map((x: any) => x.embedding));
  }
  return out;
};
