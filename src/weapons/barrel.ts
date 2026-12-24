import { B, defOf, DIR6, FLUID, SOLID } from '../content/blocks'
import { isBits } from '../engine/fine'
import { posKey, type World } from '../engine/world'
import { clamp, type V3 } from '../motion/math'
import { volumeOf } from '../motion/weights'
import type { Size } from './design'
import { holds } from './worth'

// A cannon is a straight tube of solid blocks with a Breech at its closed end. Nothing else says that it is one:
// the game looks along the tube, sees how wide and long it is and what its walls are made of, and that is what it can do.
export interface Barrel { size: Size; /** Blocks from the breech to the mouth. */ len: number; /** Charges its weakest wall stands. */ safe: number; /** That wall. */ weak: number; /** Middle of the mouth, and the way it points. */ mouth: V3; way: V3; /** The breech that counts, and all that belong to it. */ main: number; all: number[] }
export interface NoBarrel { why: string }
export const MOST = 24
/** This long a tube gives a shell all the speed it can get. */
export const FULL = [4, 6, 9] as const
export const isBreech = (s: number) => s >> 6 === B.breech >> 6
const wall = (s: number) => !!SOLID[s] && !isBits(s) && volumeOf(s) > 0.9 && !isBreech(s)

export function barrelOf(w: World, x: number, y: number, z: number): Barrel | NoBarrel {
  const s = w.get(x, y, z); if (!isBreech(s)) return { why: 'This is no breech' }
  const n = Math.min(5, s & 7), d = DIR6[n] as V3, a = n >> 1, u = (a + 1) % 3, v = (a + 2) % 3, at = (o: V3, i: number, j: number, t: number): V3 => { const p: V3 = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; p[u] += i; p[v] += j; return p }
  const o: V3 = [x, y, z], same = (p: V3) => { const q = w.get(...p); return isBreech(q) && Math.min(5, q & 7) === n }
  // Four breeches side by side close a bore of two blocks.
  let main = o, wide = 1
  for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const c = at(o, i, j, 0); if (same(c) && same(at(c, 1, 0, 0)) && same(at(c, 0, 1, 0)) && same(at(c, 1, 1, 0))) { main = c; wide = 2; break } }
  const bore: [number, number][] = wide === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]], around: [number, number][] = wide === 2 ? [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]] : [[-1, 0], [1, 0], [0, -1], [0, 1]]
  const all = bore.map(([i, j]) => posKey(...at(main, i, j, 0))), light = wide === 1 && isBits(w.get(...at(main, 0, 0, 1)))
  let len = 0, safe = 9, weak = 0
  const weigh = (q: number) => { const h = holds(q); if (h < safe) { safe = h; weak = q } }
  for (let t = 1; t <= MOST; t++) {
    if (light) {
      const c = at(main, 0, 0, t), f = isBits(w.get(...c)) ? w.fineAt(...c) : null; if (!f) break
      const get = (i: number, j: number, k: number) => { const p = [0, 0, 0]; p[a] = k; p[u] = i; p[v] = j; return f.vox[(p[1] << 8) | (p[2] << 4) | p[0]] }
      let open = true, shut = 0, n0 = 0; const what = new Map<number, number>()
      for (let k = 1; k < 16 && open; k += 4) { for (let i = 4; i < 12; i += 3) for (let j = 4; j < 12; j += 3) if (get(i, j, k)) open = false; for (const [i, j] of [[8, 3], [8, 12], [3, 8], [12, 8]]) { n0++; const q = get(i, j, k); if (q) { shut++; const e = f.pal[q].s; what.set(e, (what.get(e) ?? 0) + 1) } } }
      if (!open || shut < n0 * 0.9) break
      for (const e of what.keys()) weigh(e)
    } else {
      if (!bore.every(([i, j]) => { const q = w.get(...at(main, i, j, t)); return !q || !!FLUID[q] })) break
      const l = around.map(([i, j]) => w.get(...at(main, i, j, t))); if (!l.every(wall)) break
      for (const q of l) weigh(q)
    }
    len = t
  }
  if (len < (light ? 1 : 2)) return { why: light || isBits(w.get(...at(main, 0, 0, 1))) ? 'The hole through the small blocks must be half a block wide, with walls on all four sides' : wide === 2 ? 'Build a tube at least 2 blocks long around it: a hole of 2 by 2, with walls on all sides' : 'Build a tube at least 2 blocks long in front of it: a hole one block wide, with walls on all four sides' }
  // Is something stuck in the mouth?
  if (bore.some(([i, j]) => { const q = w.get(...at(main, i, j, len + 1)); return SOLID[q] && !(light && isBits(q)) })) return { why: 'Something blocks the mouth of the tube' }
  const m = at(main, 0, 0, len), h = wide === 2 ? 1 : 0.5, mouth: V3 = [m[0], m[1], m[2]]; mouth[u] += h; mouth[v] += h; mouth[a] += d[a] > 0 ? 1 : 0
  return { size: light ? 0 : wide === 2 ? 2 : 1, len, safe: Math.min(6, safe), weak, mouth, way: [...d], main: posKey(...main), all }
}
/** Ranges on flat ground with a long barrel and six charges. */
export const REACH = [150, 250, 400] as const
export const PULL = 20
/** Blocks a second at the mouth. */
export function speedOf(size: Size, len: number, charges: number): number { return Math.sqrt(REACH[size] * PULL) * Math.sqrt(clamp(charges, 1, 6) / 6) * (0.55 + 0.45 * Math.min(1, (len - 1) / (FULL[size] - 1))) }
/** How far a shot strays, in radians. Longer tubes shoot straighter, up to twice the length that gives full speed. */
export const strayOf = (size: Size, len: number) => 0.045 / (1 + (len / FULL[size]) * 5)
export const rangeOf = (v: number) => (v * v) / PULL
export const RELOAD = [1.2, 2.6, 6] as const
/** How long this breech takes to load, and what the window says about it. */
export function about(b: Barrel, charges: number): { speed: number; range: number; stray: number; name: string; wall: string } {
  const v = speedOf(b.size, b.len, charges); return { speed: v, range: rangeOf(v), stray: strayOf(b.size, b.len), name: `${['Light', 'Medium', 'Heavy'][b.size]} cannon`, wall: defOf(b.weak).name }
}
/** The height to aim at so that something fired at `v` comes down on a point, or null when it is out of reach. The flat way, not the high one. */
export function lob(d: V3, v: number, pull = PULL): V3 | null {
  const h = Math.hypot(d[0], d[2]); if (h < 1e-3) return [0, Math.sign(d[1]) || 1, 0]
  const q = v ** 4 - pull * (pull * h * h + 2 * d[1] * v * v); if (q < 0) return null
  const t = Math.atan2(v * v - Math.sqrt(q), pull * h), c = Math.cos(t); return [(d[0] / h) * c, Math.sin(t), (d[2] / h) * c]
}
