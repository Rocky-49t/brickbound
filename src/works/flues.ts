import { defOf } from '../content/blocks'
import { machineOf } from '../content/machines'
import type { World } from '../engine/world'
import type { Census } from '../motion/census'
import type { V3 } from '../motion/math'

/** Where the smoke of engines leaves a vehicle: a hollow shaft, a block of stone or metal that stands two clear of its neighbors, or three and more fence posts or pipes on top of each other. It has to end above the engines. */
const HARD = new Set(['stone', 'brick', 'deep', 'metal', 'ceramic', 'concrete'])
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
export function flues(w: World, c: Census): V3[] {
  const low = Math.min(...c.list('steam_engine', 'combustion_engine').map((i) => c.pos(i)[1])) + 1; if (!(low < 1e6)) return []
  const top = new Map<number, number>(), key = (x: number, z: number) => x * 4096 + z, hollow: V3[] = [], posts: V3[] = [], pipes: V3[] = []
  for (let i = 0; i < c.n; i++) { const k = key(c.at[i * 3], c.at[i * 3 + 2]), y = c.at[i * 3 + 1]; if ((top.get(k) ?? -1) < y) top.set(k, y) }
  const hard = (x: number, y: number, z: number) => { const d = defOf(w.get(x, y, z)); return HARD.has(d.sound) && !machineOf.has(d.key) && !/^(wing|flap|balloon)/.test(d.key) }, seen = new Set<number>()
  for (const [k, y] of top) {
    const x = Math.floor(k / 4096), z = k % 4096, d = defOf(w.get(x, y, z)), at = (a: number, b: number) => top.get(key(a, b)) ?? -1
    // A shaft: six cells at most, with hard walls all around that reach at least two higher than its floor.
    if (!seen.has(k)) {
      const l = [[x, z]], in1 = new Set([k]); let wall = 1e9, ok = !(machineOf.has(d.key) && !/engine$/.test(d.key))
      for (let i = 0; i < l.length && ok; i++) for (const [a, b] of N4) {
        const X = l[i][0] + a, Z = l[i][1] + b, q = key(X, Z), t = at(X, Z); if (in1.has(q)) continue
        if (t >= y + 2) { wall = Math.min(wall, t); if (!hard(X, y + 2, Z)) ok = false } else if (l.length >= 6 || t < 0 || (machineOf.has(defOf(w.get(X, t, Z)).key) && !/engine$/.test(defOf(w.get(X, t, Z)).key))) ok = false; else { in1.add(q); l.push([X, Z]) }
      }
      if (ok && wall < 1e9) { for (const q of in1) seen.add(q); hollow.push([l.reduce((a, q) => a + q[0], 0) / l.length + 0.5, wall + 1, l.reduce((a, q) => a + q[1], 0) / l.length + 0.5]); continue }
    }
    const h = d.shape === 'slab' ? 0.5 : 1
    if (d.shape === 'fence' || d.key === 'pipe') { let n = 1; while (defOf(w.get(x, y - n, z)).key === d.key) n++; if (n >= 3 && (d.key === 'pipe' || HARD.has(d.sound))) pipes.push([x + 0.5, y + 1, z + 0.5]); continue }
    if (hard(x, y, z) && hard(x, y - 1, z) && N4.every(([a, b]) => at(x + a, z + b) <= y - 2)) posts.push([x + 0.5, y + h, z + 0.5])
  }
  const up = (p: V3) => p[1] > low, l = hollow.some(up) ? hollow.filter(up) : [...posts, ...pipes].filter(up), high = Math.max(...l.map((p) => p[1]))
  return l.filter((p) => p[1] > high - 0.4).slice(0, 6)
}
