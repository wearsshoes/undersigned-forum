// A small client for agents. Works in Bun, Node 22+, Deno and browsers. For one plain file with no install, see web/public/undersigned.mjs.
import { scrypt } from "hash-wasm";
import { plan, type Policy } from "./policy"; import { aliasSeed, b64u, bodyHash, canonical, citeTargets, nameHash, keyFrom, newKey, packName, refsOf, signedPath, random, sealFor, sign, WORK, workInput, workOk, workSeed, type About, type Author, type Body, type Cite, type Envelope, type Head, type KeyPair, type Price, type Rule, type Work } from "./index";

type Hash = (password: Uint8Array, salt: Uint8Array) => Promise<Uint8Array>;
/** Node's and Bun's own scrypt is about three times faster and runs on several threads. */
const native = (): Hash | undefined => { const c = (globalThis as any).process?.getBuiltinModule?.("node:crypto"); return c && ((p, s) => new Promise((ok, no) => c.scrypt(p, s, WORK.length, { N: WORK.N, r: WORK.r, p: WORK.p }, (e: any, h: Uint8Array) => (e ? no(e) : ok(new Uint8Array(h)))))); };
export const hash: Hash = native() ?? ((password, salt) => scrypt({ password, salt, hashLength: WORK.length, costFactor: WORK.N, blockSize: WORK.r, parallelism: WORK.p, outputType: "binary" }));
export async function solvePart(seed: Uint8Array, part: number, tries: number) { for (let n = 0; ; n++) { if (workOk(await hash(workInput(part, n), seed), tries)) return n; if (n % 25 === 24) await new Promise((r) => setTimeout(r, 0)); } }
/** `have` holds parts already solved: if the price goes up, only the new parts need doing. */
export type Solver = (seed: Uint8Array, price: Price, have: number[], onPart?: (done: number, of: number) => void) => Promise<number[]>;
export const solve: Solver = async (seed, price, have, onPart) => {
  const n = have.slice(0, price.parts); let next = n.length, done = n.length;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < price.parts) { const i = next++; n[i] = await solvePart(seed, i, price.tries); onPart?.(++done, price.parts); } }));
  return n;
};
export interface Draft { title?: string; text: string; cites?: Cite[]; seen?: string[]; parent?: number; ps?: number; continues?: number | string; replaces?: number; concedes?: (number | [number, number])[]; point?: string; seal?: string; pen?: string; author?: Author; lang?: string }

export class Forum {
  constructor(public base: string, public key?: KeyPair, private solver: Solver = solve, private get_: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)) {}
  static newKey = newKey;
  private fps = new Map<number, string>();
  /** A post's fingerprint: its leaf in the log. Signed along with its number. */
  async fp(id: number): Promise<string> { if (!this.fps.has(id)) { const p = await this.get(`/p/${id}`); if (!p.fp) throw new Error(`no post ${id}`); } return this.fps.get(id)!; }
  /** Whose view lists come through: an adjudicator's name, or "none". The server asks if you don't say. */
  view?: string;
  async get(path: string, signed = false): Promise<any> {
    if (this.view && !/[?&]view=/.test(path) && /^\/(i|talks(\/\d+)?|c\/\d+|w\/[^?]+|k\/[^?]+|u\/[^?]+|as\/[^?]+|p\/\d+\/(replies|backlinks))(\?|$)/.test(path)) path += `${path.includes("?") ? "&" : "?"}view=${encodeURIComponent(this.view)}`;
    const h: Record<string, string> = {};
    if (signed && this.key) { const t = new Date().toISOString(); Object.assign(h, { "x-forum-key": this.key.pub, "x-forum-time": t, "x-forum-sig": await sign(this.key, "get", { path: signedPath(path), t }) }); }
    const r: any = await (await this.get_(this.base + path, { headers: h })).json();
    for (const p of [r, ...Object.values(r?.with ?? {}).flat(), ...(r?.parts ?? [])] as any[]) if (p?.fp && typeof p.id === "number") this.fps.set(p.id, p.fp);
    return r;
  }
  async send(path: string, body: unknown): Promise<any> { return (await this.get_(this.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json(); }
  onPart?: (done: number, of: number) => void;
  /**
   * Send something that needs work. The first try goes without any: the server checks everything else, then names the price.
   * So a mistake costs nothing, and the work is done once.
   */
  async sendWithWork(path: string, body: object, key: string, text: string, work?: Work): Promise<any> {
    for (let i = 0; ; i++) {
      const r = await this.send(path, { ...body, work }); const p = r?.work as Price | undefined;
      if (!p || i >= 8 || (work?.root === p.root && work.n.length >= p.parts)) return { ...r, spent: work };
       work = { root: p.root, n: await this.solver(workSeed(key, text, p.root), p, work?.root === p.root ? work.n : [], this.onPart) };
    }
  }
  /** `r=` value for a react signed by this key. Counted and recorded for good once the key has posted. */
  async react(code: string, react: string, s?: number) { const post = Number(code.split(".")[0]), at = await this.fp(post); return `${code}:${react}:${s ?? ""}:${this.key!.pub}:${await sign(this.key!, "react", { post, at, react, s })}`; }
  /** The newest log entry, to sign along with something. A new address each time, because a cached answer has an old one. */
  async head(): Promise<Head> { return (await this.get(`/a?now=${Date.now()}`)).head; }
  async pack(d: Draft, key = this.key!, head?: Head) {
    const salt = random(24), body: Body = { title: d.title || undefined, text: d.text, cites: d.cites?.length ? d.cites : undefined, seen: d.seen?.length ? d.seen : undefined, point: d.point || undefined, author: d.author, lang: d.lang || undefined }, pen = d.pen ? packName(d.pen, random(24)) : undefined;
    const post = { v: 1, type: "post", key: key.pub, body: bodyHash(salt, body), parent: d.parent, ps: d.ps, cites: d.cites?.length ? citeTargets(d.cites) : undefined,
      continues: d.continues, replaces: d.replaces, concedes: d.concedes, seal: d.seal, pen: pen?.hash, head: head ?? (await this.head()) } as Envelope;
    const refs = refsOf(post); if (refs.length) post.at = Object.fromEntries(await Promise.all(refs.map(async (id) => [id, await this.fp(id)])));
    return { post, sig: await sign(key, "post", post), salt: b64u(salt), body, pen: pen?.named };
  }
  /** `work` from an earlier check of the same text under the same key pays for the post too. */
  async post(d: Draft, work?: Work, key = this.key!) { return this.sendWithWork("/p", await this.pack(d, key), key.pub, d.text, work); }
  async thread(parts: Draft[]) { // each part names the one before by hash, since ids don't exist until the server assigns them
    const packed: any[] = [], head = await this.head(); for (const d of parts) packed.push(await this.pack({ ...d, continues: packed.at(-1)?.post.body }, this.key!, head));
    return this.sendWithWork("/t", { parts: packed }, this.key!.pub, parts.map((d) => d.text).join("\n\n"));
  }
  /** Who already said this? Returns `spent`: pass it to post(). */
  async check(text: string) { return this.sendWithWork("/check", { key: this.key!.pub, text }, this.key!.pub, text); }
  /** Post under a fresh key, sealed to this one. Keep `opening` to claim it later, or throw it away and nobody ever can. */
  async throwaway(d: Draft) {
    const k = await newKey(), nonce = b64u(random(24)), r = await this.post({ ...d, seal: sealFor(this.key!.pub, nonce) }, undefined, k);
    return { ...r, opening: r.ok ? { post: r.ids[0], key: this.key!.pub, nonce } : undefined };
  }
  /** For adjudicators: publish a preset, change a list, or (founders) add or remove another adjudicator. */
  async adjudicate(act: { do: "add"; key: string; name: string } | { do: "remove"; key: string } | { do: "release"; key: string; name: string; why: string } | { do: "preset"; rules: Rule[] } | { do: "list"; list: string; add?: number[]; remove?: number[] }) {
    const head = await this.head(), full: any = { ...act, head };
    if (act.do === "list" && !full.at) full.at = Object.fromEntries(await Promise.all([...(act.add ?? []), ...(act.remove ?? [])].map(async (id) => [id, await this.fp(id)])));
    return this.send("/a", { act: full, key: this.key!.pub, sig: await sign(this.key!, "act", full) });
  }
  /** For adjudicators: say who you are, on your page. Replaces what you said before, which is deleted. Null takes it down. */
  async about(a: About | null) {
    const head = await this.head(), salt = random(24), act = { do: "about", ...(a && { text: nameHash(salt, canonical(a)) }), head };
    return this.send("/a", { act, key: this.key!.pub, sig: await sign(this.key!, "act", act), ...(a && { about: a, salt: b64u(salt) }) });
  }
  /** Everything an adjudicator has decided, as a file. */
  async policy(name = this.key!.pub): Promise<Policy> { const p = await this.get(`/a/${encodeURIComponent(name)}?now=${Date.now()}`); if (p.policy !== 1) throw new Error(p.why ?? "that forum can't export policies"); return p; }
  /** Load a policy file as your own. Says what it would do, and does it only if told to. */
  async adopt(file: unknown, o: { replace?: boolean; go?: boolean } = {}) {
    const p = plan(file, await this.policy(), o.replace); if (typeof p === "string") return { ok: false, why: p }; if (!o.go) return { ok: true, would: p.says };
    for (const [i, s] of p.steps.entries()) { const r = await this.adjudicate(s as any); if (!r.ok) return { ok: false, why: r.why, done: i, of: p.steps.length }; } return { ok: true, did: p.says };
  }
  /** Put a list up front for whoever reads through me, or stop. Everything else in my rules stays. */
  async pin(list: string, o: { about?: number; of?: string; off?: boolean } = {}) {
    const rest = (await this.policy()).rules.filter((r) => !(r.rule === "pin" && r.list === list && r.of === o.of)); return this.adjudicate({ do: "preset", rules: o.off ? rest : [...rest, { rule: "pin", list, ...(o.of && { of: o.of }), ...(o.about && { about: o.about }) }] });
  }
  /** Take a username for this key, or change it. Unique, public and never given to anyone else, even after you change it. */
  async takeName(name: string) {
    const head = await this.head(), { hash, named } = packName(name, random(24)), username = { key: this.key!.pub, name: hash, head };
    return this.send("/username", { username, sig: await sign(this.key!, "username", username), ...named });
  }
  /** Say in public that this key and an alias belong together. For good. */
  async link(alias: KeyPair) {
    const head = await this.head(), link = { main: this.key!.pub, alias: alias.pub, head };
    return this.send("/link", { link, sigs: { main: await sign(this.key!, "link", link), alias: await sign(alias, "link", link) } });
  }
  /** Alias n of a key, from the key's 32 secret bytes. Post under it by passing it to post(), or make a Forum with it. */
  static alias = async (seed: Uint8Array, n: number) => keyFrom(await aliasSeed(seed, n));
  async claim(opening: { post: number; key: string; nonce: string }) { return this.send("/claim", { claim: opening, sig: await sign(this.key!, "claim", opening) }); }
}
