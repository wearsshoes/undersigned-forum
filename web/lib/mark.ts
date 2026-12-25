// Draws a key's signature. It's worked out from the public key alone, so it's the same everywhere and says nothing the key doesn't.
// It helps people tell keys apart at a glance. It proves nothing: somebody with patience can find a key that signs a bit like yours.
type P = [number, number];
/** Pen strokes, as points along the way. x runs on from the last stroke, y goes up from the line (0) to a capital's height (1). */
const CAPITALS: P[][] = [
  [[0, .1], [.12, .6], [.34, 1], [.4, .7], [.26, .1], [.3, .02], [.52, .6], [.72, .92], [.72, .5], [.66, .06], [.86, .1]],
  [[.1, .95], [.08, .5], [.02, .02], [.06, .5], [.2, .98], [.48, .92], [.44, .6], [.16, .5], [.5, .44], [.54, .12], [.2, 0], [.04, .1], [.5, .02], [.8, .12]],
  [[.62, .82], [.46, 1], [.14, .78], [.04, .36], [.22, .02], [.5, .06], [.8, .3]],
  [[0, .84], [.2, 1], [.22, .5], [.18, .04], [.24, .4], [.5, .62], [.56, .3], [.54, .04], [.76, .14]],
  [[.56, .88], [.36, 1], [.18, .8], [.34, .54], [.52, .3], [.34, 0], [.06, .1], [.3, .16], [.76, .16]],
  [[0, .9], [.14, 1], [.18, .5], [.3, .04], [.52, .3], [.62, .94], [.6, .3], [.72, .02], [.94, .16]],
  [[.04, .06], [.3, .3], [.5, .86], [.38, 1], [.24, .7], [.24, .16], [.4, 0], [.76, .16]],
  [[0, .7], [.24, .98], [.6, .96], [.4, .9], [.3, .4], [.16, 0], [.04, .1], [.34, .3], [.7, .14]],
  [[.36, .98], [.06, .7], [.08, .16], [.42, 0], [.7, .38], [.56, .92], [.28, .96], [.36, .7], [.7, .66], [1, .8]],
  [[.02, 1], [.12, .4], [.18, .02], [.2, .5], [.4, .98], [.44, .5], [.46, .04], [.52, .54], [.76, 1], [.8, .4], [.9, .04], [1.08, .16]],
];
const LETTERS: P[][] = [
  [[.16, .34], [.26, .38], [.32, .04], [.42, .3], [.54, .36], [.58, .06], [.72, .1]],
  [[.1, .36], [.16, .06], [.32, .04], [.42, .36], [.44, .06], [.62, .12]],
  [[.2, .3], [.26, .4], [.12, .36], [.12, .06], [.32, .04], [.5, .16]],
  [[.18, .4], [.34, .94], [.26, 1], [.2, .5], [.24, .04], [.44, .12]],
  [[.3, .34], [.12, .32], [.12, .04], [.3, .1], [.34, .36], [.36, .06], [.54, .12]],
  [[.1, .3], [.2, .4], [.24, .04], [.36, .3], [.46, .4], [.48, .05], [.6, .3], [.7, .38], [.74, .06], [.9, .12]],
  [[.26, .34], [.1, .28], [.14, .04], [.3, .12], [.32, .36], [.28, -.4], [.14, -.5], [.18, -.2], [.5, .14]],
  [[.12, .3], [.2, .42], [.3, .34], [.26, .06], [.44, .1]],
  [[.14, .1], [.24, .36], [.3, .1], [.5, .14]],
  [[.12, .3], [.18, .02], [.3, .34], [.4, .3], [.56, .26]],
];
const ENDINGS: P[][] = [
  [[.3, .1], [.8, .2], [1.5, .3]], [[.2, .06], [.6, .22], [1, .7]], [[.2, .04], [.5, -.16], [1.1, -.08], [1.8, .12]],
  [[.2, .3], [.4, .34], [.3, .04], [.7, .02], [1.5, .22]], [[.16, .4], [.3, .9], [.24, .9], [.22, .1], [.5, .02], [1.1, .16]],
];
const curve = (p: P[]) => { const f = (n: number) => +n.toFixed(1); let d = `M${f(p[0]![0])} ${f(p[0]![1])}`; for (let i = 0; i < p.length - 1; i++) { const [a, b, c, e] = [p[i - 1] ?? p[i]!, p[i]!, p[i + 1]!, p[i + 2] ?? p[i + 1]!]; d += `C${f(b[0] + (c[0] - a[0]) / 5.4)} ${f(b[1] + (c[1] - a[1]) / 5.4)} ${f(c[0] - (e[0] - b[0]) / 5.4)} ${f(c[1] - (e[1] - b[1]) / 5.4)} ${f(c[0])} ${f(c[1])}`; } return d; };
const known = new Map<string, string>();
/** The path of a key's signature, in a box 210 wide and 58 high with the line at the bottom. */
export function mark(key: string): string {
  const had = known.get(key); if (had) return had;
  let [a, b, c, d] = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x71374491]; for (let i = 0; i < key.length; i++) { const x = key.charCodeAt(i); a = Math.imul(a ^ x, 0x85ebca6b); b = Math.imul(b ^ (x + i), 0xc2b2ae35); c = Math.imul(c ^ a, 0x27d4eb2f); d = (d ^ b ^ (c >>> 13)) | 0; }
  const r = () => { const t = (a + b + (d = (d + 1) | 0)) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = ((c << 21) | (c >>> 11)) + t | 0; return (t >>> 0) / 4294967296; }, pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!, about = (n: number, by: number) => n + (r() * 2 - 1) * by; for (let i = 0; i < 12; i++) r();
  const line: P[] = [], slant = about(.2, .22), wide = about(1, .22), fade = .5 + r() * .35; let x = 0; // letters shrink as they go, or it reads like somebody's name
  const write = (s: P[], w: number, h: number, shake: number) => { const at = x; for (const [px, py] of s) line.push([at + px * w + about(0, shake), py * h + about(0, shake)]); x = at + s.at(-1)![0] * w; };
  write(pick(CAPITALS), 34 * about(1, .15), 36, .9); const second = r() < .22, n = second ? 1 : 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) write(pick(LETTERS), 24 * wide * (1 + (.5 * i) / n), 32 * about(1, .15) * (1 - fade * Math.min(1, (i + .6) / (n - .4))), 1);
  if (second) { write(pick(CAPITALS), 30, 33, .9); for (let i = 0; i < 2; i++) write(pick(LETTERS), 28 * wide, 14 - i * 5, 1); }
  write(pick(ENDINGS), 26 * about(1, .25), 32, .5);
  // Lean it, then fit it into the box
  const pts = line.map(([u, v]): P => [u + v * slant, v]), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), low = Math.min(...ys), k = Math.min(186 / (Math.max(...xs) - Math.min(...xs)), 46 / (Math.max(...ys) - Math.min(low, -3)), 1.35), left = Math.min(...xs), base = 49 + Math.min(0, low) * k * .55, put = ([u, v]: P): P => [10 + (u - left) * k, base - v * k];
  let path = curve(pts.map(put)); const end = Math.max(...xs), extra = r();
  if (extra < .2) path += curve(([[left + about(8, 4), -5], [left + (end - left) * .5, about(-8, 1)], [end * about(.9, .08), -4]] as P[]).map(put)); else if (extra < .38) { const at = left + (end - left) * about(.55, .15), h = about(27, 4); path += curve(([[at - 10, h - 1], [at + 4, h + 1], [at + 17, h + 3]] as P[]).map(put)); } else if (extra < .5) { const [u, v] = put([left + (end - left) * about(.5, .12), about(24, 3)]); path += `M${u.toFixed(1)} ${v.toFixed(1)}l.6.4`; }
  if (known.size > 2000) known.clear(); known.set(key, path); return path;
}
