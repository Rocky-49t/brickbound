import type { ABox } from '../content/avatar'
import { readNuke, type NukeKind } from './nuke'

// What nuclear bombs look like: one outline from tail to nose, as with shells, but far larger. The model and the picture are made from it.
/** Height above the tail and radius there, both as parts of the whole, and the color up to the next one. */
type Ring = [y: number, r: number, color: string]
export interface NukeLooks { /** Sixteenths of a block. */ long: number; r: number; rings: Ring[]; /** Boxes around it: across, along, out. */ fins: ABox[]; band: string }
const DARK = '#2f343c', STEEL = '#8d97a2', M = 2
const BODY: Record<NukeKind, [body: string, band: string, long: number, r: number]> = { t: ['#6b7455', '#f2c230', 30, 6.2], f: ['#59616c', '#f2c230', 38, 10], h: ['#d9dde2', '#e0483a', 52, 11.5], n: ['#3e4a5c', '#7dff6a', 34, 7] }
const cache = new Map<NukeKind, NukeLooks>()
export function nukeLooks(kind: NukeKind): NukeLooks {
  let L = cache.get(kind); if (L) return L
  const [c, band, long, r] = BODY[kind], fins: ABox[] = [], fat = kind === 'f', out = r * (fat ? 1.08 : 1.25), t = r * 0.07, h = long * 0.2
  // Four fins, and a box around them that keeps a heavy bomb from tumbling.
  fins.push([-t, 0, -out, t, h, out, STEEL, M], [-out, 0, -t, out, h, t, STEEL, M])
  const w = out * 0.72, a = h * 0.12, b = h * 0.62
  for (const s of [-1, 1]) fins.push([Math.min(s * w, s * (w + t * 1.6)), a, -w, Math.max(s * w, s * (w + t * 1.6)), b, w, c, M], [-w, a, Math.min(s * w, s * (w + t * 1.6)), w, b, Math.max(s * w, s * (w + t * 1.6)), c, M])
  // Eyes that it hangs from.
  for (const y of [0.42, 0.62]) for (const s of [-1, 1]) fins.push([s < 0 ? -r * 1.12 : r * 0.92, long * y, -r * 0.09, s < 0 ? -r * 0.92 : r * 1.12, long * y + r * 0.22, r * 0.09, DARK, M])
  const rings: Ring[] = fat
    ? [[0.02, 0.34, DARK], [0.08, 0.42, c], [0.24, 0.72, c], [0.38, 0.95, c], [0.46, 1, band], [0.51, 1.01, DARK], [0.55, 1.01, band], [0.6, 1, c], [0.76, 0.93, c], [0.89, 0.68, STEEL], [0.96, 0.38, STEEL], [1, 0.12, STEEL]]
    : [[0.02, 0.4, DARK], [0.08, 0.5, c], [0.24, 0.92, c], [0.3, 1, c], [0.52, 1, band], [0.55, 1.01, DARK], [0.58, 1.01, band], [0.61, 1, c], [0.76, 0.99, c], [0.88, 0.78, kind === 'h' ? '#e0483a' : STEEL], [0.95, 0.5, STEEL], [1, 0.16, STEEL]]
  cache.set(kind, (L = { long, r, rings, fins, band })); return L
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** The picture of one, 16 by 16, nose down as it falls. */
export function nukeSprite(id: string): Uint8Array {
  const o = new Uint8Array(1024), n = readNuke(id); if (!n) return o
  const L = nukeLooks(n.kind), tall = 15, wide = { t: 2.6, f: 4.3, h: 3.9, n: 3 }[n.kind], put = (x: number, y: number, c: number[], k: number) => { if (x < 0 || x > 15 || y < 0 || y > 15) return; const i = (y * 16 + x) * 4; for (let j = 0; j < 3; j++) o[i + j] = Math.max(0, Math.min(255, c[j] * k)); o[i + 3] = 255 }
  for (let j = 0; j < 4; j++) { const w = wide * 1.35 - (j === 3 ? 1 : 0); for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) put(x, j, rgb(j === 1 ? BODY[n.kind][0] : STEEL), x < 8 ? 0.95 : 0.66) }
  for (let j = 0; j < tall; j++) {
    const t = (j + 0.5) / tall; let i = 0; while (i < L.rings.length - 2 && L.rings[i + 1][0] <= t) i++
    const [a, ra, c0] = L.rings[i], [b, rb] = L.rings[i + 1], R = Math.max(0.5, (ra + ((rb - ra) * (t - a)) / (b - a || 1)) * wide), c = rgb(c0)
    for (let x = 0; x < 16; x++) { const u = (x - 7.5) / R; if (Math.abs(u) <= 1.02) put(x, j + 1, c, u < -0.45 ? 1.02 : u < 0.2 ? 1.2 : u < 0.62 ? 0.88 : 0.62) }
  }
  // The sign on its side: yellow, with three dark leaves.
  const d = rgb('#191b20'), Y = rgb('#ffd23c'); ['xyyx', 'yxxy', 'yxxy'].forEach((l, j) => [...l].forEach((c, i) => put(6 + i, 6 + j, c === 'x' ? d : Y, 1)))
  const edge: number[] = []; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (!o[(y * 16 + x) * 4 + 3] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < 16 && y + b >= 0 && y + b < 16 && o[((y + b) * 16 + x + a) * 4 + 3] === 255)) edge.push(y * 16 + x)
  for (const i of edge) { o[i * 4] = 28; o[i * 4 + 1] = 31; o[i * 4 + 2] = 37; o[i * 4 + 3] = 254 }
  return o
}
