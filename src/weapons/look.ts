import type { ABox } from '../content/avatar'
import { isMine, readShell, SEE, type Shell } from './design'

// What shells look like: one outline from tail to nose, turned around for the model and laid flat for the picture.
/** Height above the tail and radius there, both as parts of the whole, and the color up to the next one. */
type Ring = [y: number, r: number, color: string]
export interface Looks { /** Sixteenths of a block. */ long: number; r: number; rings: Ring[]; /** Boxes around it: across, along, out. */ fins: ABox[]; spin: boolean; horns: string }
const BODY: Record<Shell['fill'], string> = { s: '#737b86', b: '#5d6b4a', f: '#8a4a34', k: '#aab1b8', r: '#6f6a4c', g: '#d8dce0' }
const BRASS = '#c9a04a', DARK = '#3a4049', PALE = '#d5dae0'
/** What the tip tells: how it finds its way, or what sets it off. */
const TIP = (s: Shell) => (s.guide === 'h' ? '#5b1f2b' : s.guide === 'd' ? '#f2f4f6' : s.guide === 'a' ? '#3f8fd8' : s.guide === 's' ? '#22262c' : { i: '#b9c0c8', t: BRASS, a: '#5fc0e8', n: '#e0564f' }[s.fuse])

export function looksOf(s: Shell, falls = false): Looks {
  const r = [2.1, 3.9, 7][s.size], c = BODY[s.fill], band = SEE[s.fill], tip = TIP(s), fin = (y: number, h: number, out: number, w: number, color: string): ABox[] => [[-w, y, -out, w, y + h, out, color, 2], [-out, y, -w, out, y + h, w, color, 2]]
  if (isMine(s)) return { long: r * 2.1, r, spin: false, horns: tip, fins: [], rings: [[0, 0.45, DARK], [0.12, 0.78, DARK], [0.32, 1, DARK], [0.46, 1.03, band], [0.56, 1.03, DARK], [0.7, 0.98, DARK], [0.88, 0.74, DARK], [0.97, 0.42, tip], [1, 0.3, tip]] }
  if (s.drive === 'p') { const l = r * (s.size ? 6.4 : 7.4); return { long: l, r, spin: true, horns: '', fins: fin(l * 0.05, l * 0.12, r * 1.25, r * 0.12, BRASS), rings: [[0, 0.3, DARK], [0.04, 0.5, '#4d5966'], [0.16, 0.92, '#4d5966'], [0.22, 1, '#4d5966'], [0.74, 1, band], [0.8, 1, '#4d5966'], [0.9, 0.9, tip], [0.97, 0.6, tip], [1, 0.28, tip]] } }
  if (s.drive === 'r') { const l = r * (s.size ? 6.6 : 7.6), g = s.guide !== 'n'; return { long: l, r: r * 0.86, spin: false, horns: '', fins: [...fin(l * 0.01, l * 0.17, r * 1.85, r * 0.1, g ? '#8f99a4' : band), ...(g ? fin(l * 0.6, l * 0.1, r * 1.35, r * 0.09, '#8f99a4') : [])], rings: [[0, 0.62, DARK], [0.03, 0.8, DARK], [0.05, 1, s.fill === 'b' ? PALE : c], [0.52, 1, band], [0.58, 1, s.fill === 'b' ? PALE : c], [0.78, 1, g ? '#8f99a4' : c], [0.88, 0.8, tip], [0.96, 0.42, tip], [1, 0.12, tip]] } }
  const l = r * (s.fill === 's' ? 3.6 : 4.4)
  return { long: l, r, spin: false, horns: '', fins: falls && s.fill !== 's' ? fin(-l * 0.16, l * 0.24, r * 1.05, r * 0.1, '#5a626c') : [], rings: [[0, 0.88, BRASS], [0.04, 1, BRASS], [0.14, 1, c], [0.5, 1, band], [0.57, 1, c], [0.68, 0.94, c], [0.84, 0.66, tip], [0.95, 0.34, tip], [1, 0.12, tip]] }
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** The picture of a shell, 16 by 16, nose up. */
export function shellSprite(id: string): Uint8Array {
  const o = new Uint8Array(1024), s = readShell(id); if (!s) return o
  const L = looksOf(s), tall = isMine(s) ? [8, 11, 14][s.size] : [11, 13, 15][s.size], wide = isMine(s) ? tall / 2 : Math.max([1.6, 2.3, 3.4][s.size], (L.r / L.long) * tall), y0 = 15 - ((16 - tall) >> 1), put = (x: number, y: number, c: number[], k: number) => { if (x < 0 || x > 15 || y < 0 || y > 15) return; const i = (y * 16 + x) * 4; for (let j = 0; j < 3; j++) o[i + j] = Math.max(0, Math.min(255, c[j] * k)); o[i + 3] = 255 }
  const finned = L.fins.length > 0
  if (finned) for (let j = 0; j < Math.max(3, tall * 0.26); j++) { const w = wide * (s.drive === 'p' ? 1.35 : 1.75) - (j > 1 ? (j - 1) * 0.8 : 0), c = rgb(L.fins[0][6] as string); for (let x = Math.round(7.5 - w); x <= Math.round(7.5 + w); x++) put(x, y0 - j, c, x < 8 ? 0.95 : 0.66) }
  for (let j = 0; j < tall; j++) {
    const t = (j + 0.5) / tall; let i = 0; while (i < L.rings.length - 2 && L.rings[i + 1][0] <= t) i++
    const [a, ra, c0] = L.rings[i], [b, rb] = L.rings[i + 1], R = Math.max(0.5, (ra + ((rb - ra) * (t - a)) / (b - a || 1)) * wide), c = rgb(c0)
    for (let x = 0; x < 16; x++) { const u = (x - 7.5) / R; if (Math.abs(u) <= 1.02) put(x, y0 - j, c, u < -0.45 ? 1.02 : u < 0.2 ? 1.24 : u < 0.62 ? 0.88 : 0.6) }
  }
  if (L.horns) for (const [x, y] of [[-1, 0], [1, 0], [-0.75, -0.75], [0.75, -0.75], [0, -1]]) put(Math.round(7.5 + x * (wide + 0.6)), Math.round(y0 - tall / 2 + 0.5 + y * (wide + 0.6)), rgb(L.horns), 1.1)
  if (L.spin) for (const x of [-2, -1, 0, 1]) put(8 + x, y0 + 1 > 15 ? 15 : y0 + 1, rgb(BRASS), x < 0 ? 1.15 : 0.8)
  // A dark edge all around.
  const edge: number[] = []; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (!o[(y * 16 + x) * 4 + 3] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < 16 && y + b >= 0 && y + b < 16 && o[((y + b) * 16 + x + a) * 4 + 3] === 255)) edge.push(y * 16 + x)
  for (const i of edge) { o[i * 4] = 28; o[i * 4 + 1] = 31; o[i * 4 + 2] = 37; o[i * 4 + 3] = 254 }
  return o
}
