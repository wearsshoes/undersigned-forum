import { canonical, hex, leafHash, nodeHash, sign, utf8, type Range } from "@forum/core";
import { logKey, sql, type Tx } from "./config";

export const LOG = 0, VIEWS = 1;
const buf = (b: Uint8Array) => Buffer.from(b);

/** Add one leaf and every subtree it completes: O(log n) rows. Caller holds the lock. */
export async function addLeaves(tx: Tx, tree: number, from: number, leaves: Uint8Array[]) {
  const fresh = new Map<string, Uint8Array>(), rows: any[] = [];
  const put = (l: number, i: number, h: Uint8Array) => { fresh.set(l + ":" + i, h); rows.push({ tree, lvl: l, idx: i, h: buf(h) }); };
  for (let j = 0; j < leaves.length; j++) {
    let i = from + j, l = 0, h = leaves[j]!; put(0, i, h);
    while (i % 2 === 1) {
      let left = fresh.get(l + ":" + (i - 1));
      if (!left) left = (await tx`select h from nodes where tree=${tree} and lvl=${l} and idx=${i - 1}`)[0]!.h as Uint8Array;
      h = nodeHash(left, h); i = (i - 1) / 2; l++; put(l, i, h);
    }
  }
  for (let k = 0; k < rows.length; k += 5000) await tx`insert into nodes ${(tx as any)(rows.slice(k, k + 5000))}`;
}

/** Append to the permanent log. The lock makes ids gapless and in order: one writer at a time, everywhere. */
export async function append(tx: Tx, kind: string, data: Record<string, unknown>) {
  await tx`select pg_advisory_xact_lock(4711)`;
  const id = Number((await tx`select coalesce(max(id), -1) + 1 as n from log`)[0]!.n);
  const t = new Date().toISOString(), entry = canonical({ id, t, kind, ...data }), leaf = leafHash(utf8(entry));
  await tx`insert into log (id, t, kind, entry, leaf) values (${id}, ${t}, ${kind}, ${entry}, ${buf(leaf)})`;
  await addLeaves(tx, LOG, id, [leaf]);
  return { id, t, leaf: hex(leaf) };
}

/** Hash of leaves [a, b): one row for a complete subtree, otherwise split. */
export const range = (tree: number, tx: Tx = sql): Range => {
  const h: Range = async (a, b) => {
    const n = b - a, l = Math.log2(n);
    if (Number.isInteger(l) && a % n === 0) {
      const r = await tx`select h from nodes where tree=${tree} and lvl=${l} and idx=${a / n}`;
      if (!r[0]) throw new Error(`missing node ${tree}/${l}/${a / n}`);
      return new Uint8Array(r[0].h);
    }
    let k = 1; while (k * 2 < n) k *= 2;
    return nodeHash(await h(a, a + k), await h(a + k, b));
  };
  return h;
};

/** Give waiting receipts a place in the views tree. */
export async function foldReceipts() {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4712)`;
    const at = Number((await tx`select coalesce(max(idx), -1) + 1 as n from receipts`)[0]!.n);
    const rows = await tx`select n, leaf from receipts where idx is null order by n limit 20000`;
    if (!rows.length) return 0;
    await addLeaves(tx, VIEWS, at, rows.map((r) => leafHash(new Uint8Array(r.leaf))));
    await tx`update receipts r set idx = v.i from (select unnest(${rows.map((r) => Number(r.n))}::bigint[]) n, unnest(${rows.map((_, i) => at + i)}::bigint[]) i) v where r.n = v.n`;
    return rows.length;
  });
}

export async function checkpoint() {
  while (await foldReceipts());
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(4711)`;
    const size = Number((await tx`select count(*) n from log`)[0]!.n), rsize = Number((await tx`select coalesce(max(idx), -1) + 1 as n from receipts`)[0]!.n);
    const [last] = await tx`select * from checkpoints order by size desc, rsize desc limit 1`;
    if (!size || (last && Number(last.size) === size && Number(last.rsize) === rsize)) return last ?? null;
    const root = hex(await range(LOG, tx)(0, size)), rroot = rsize ? hex(await range(VIEWS, tx)(0, rsize)) : "";
    const t = new Date().toISOString(), sig = await sign(logKey, "checkpoint", { size, root, rsize, rroot, t });
    return (await tx`insert into checkpoints ${(tx as any)({ size, root, rsize, rroot, t, sig })} returning *`)[0]!;
  });
}
