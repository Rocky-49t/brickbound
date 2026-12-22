import { B, byKey, defOf, FLUID, SOLID, variantOf } from '../content/blocks'
import { keyPos, posKey, WY } from '../engine/world'
import type { Draft } from './grid'

const WATER = B.water >> 6, LAVA = B.lava >> 6
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Things a stream washes away. */
const WASH = new Uint8Array(65536)
for (const [, d] of byKey) if (['cross', 'crop', 'tall', 'torch', 'layer', 'button', 'lever', 'flat'].includes(d.shape) && !d.key.startsWith('sea') && d.key !== 'lily' && d.key !== 'kelp') WASH.fill(1, d.id << 6, (d.id + 1) << 6)
const kind = (s: number) => (s >> 6 === WATER ? 1 : s >> 6 === LAVA ? 2 : 0)

/** Water spreads 7 blocks and lava 3, two water sources make a third, and the two together turn to stone. */
export class Fluids {
  private due = new Map<number, number>()
  private t = 0
  constructor(private g: Draft, private o: { washed: (x: number, y: number, z: number, s: number) => void; hiss: (x: number, y: number, z: number) => void }) {}
  get busy() { return this.due.size }
  clear() { this.due.clear() }
  /** Looks at a changed block and whatever flows next to it. */
  touch(x: number, y: number, z: number) {
    this.plan(x, y, z)
    for (const [i, k] of SIDES) this.plan(x + i, y, z + k)
    this.plan(x, y + 1, z); this.plan(x, y - 1, z)
  }
  private plan(x: number, y: number, z: number) {
    const f = kind(this.g.get(x, y, z))
    if (!f || y < 0 || y >= WY) return
    const k = posKey(x, y, z)
    if (!this.due.has(k)) this.due.set(k, this.t + (f === 1 ? 0.24 : 1.45))
  }
  step(dt: number, max = 900) {
    this.t += dt
    if (!this.due.size) return
    let n = 0
    const now: number[] = []
    for (const [k, t] of this.due) if (t <= this.t) { now.push(k); if (++n >= max) break }
    for (const k of now) { this.due.delete(k); const [x, y, z] = keyPos(k); if (this.g.w.has(x, z)) this.flow(x, y, z) }
  }
  private open(x: number, y: number, z: number, f: number) {
    if (!this.g.w.inside(x, y, z) || !this.g.w.has(x, z)) return false
    const s = this.g.get(x, y, z)
    return s === 0 || WASH[s] === 1 || (kind(s) !== 0 && kind(s) === f && variantOf(s) > 0) || (kind(s) !== 0 && kind(s) !== f)
  }
  private put(x: number, y: number, z: number, s: number) {
    const old = this.g.get(x, y, z)
    if (old === s) return
    if (WASH[old] && kind(s)) this.o.washed(x, y, z, old)
    this.g.set(x, y, z, s); this.touch(x, y, z)
  }
  private flow(x: number, y: number, z: number) {
    const g = this.g, s = g.get(x, y, z), f = kind(s)
    if (!f) return
    const id = f === 1 ? B.water : B.lava, drop = f === 1 ? 1 : 2, up = g.get(x, y + 1, z)
    let v = variantOf(s)
    // Lava that meets water hardens.
    if (f === 2) {
      let wet = FLUID[up] === 1
      for (const [i, k] of SIDES) if (FLUID[g.get(x + i, y, z + k)] === 1) wet = true
      if (wet) { this.put(x, y, z, v === 0 ? B.obsidian : B.cobble); this.o.hiss(x, y, z); return }
    }
    if (v) {
      let want = 99, sources = 0
      if (kind(up) === f) want = 8
      for (const [i, k] of SIDES) { const q = g.get(x + i, y, z + k); if (kind(q) !== f) continue; const l = variantOf(q); if (l === 0) sources++; if (want !== 8) want = Math.min(want, (l >= 8 ? 0 : l) + drop) }
      const under = g.get(x, y - 1, z)
      if (f === 1 && sources >= 2 && (SOLID[under] || under === B.water)) want = 0
      if (want !== 0 && want !== 8 && want > 7) { this.put(x, y, z, 0); return }
      if (want !== v) { this.put(x, y, z, id | want); v = want }
    }
    // Down first
    const under = g.get(x, y - 1, z)
    if (y > 0 && this.open(x, y - 1, z, f)) {
      if (kind(under) && kind(under) !== f) { this.put(x, y - 1, z, B.stone); this.o.hiss(x, y - 1, z); return }
      if (kind(under) !== f || variantOf(under) !== 8) this.put(x, y - 1, z, id | 8)
      if (v !== 0) return
    } else if (kind(under) === f && v !== 0) return
    const next = v === 0 || v === 8 ? drop : v + drop
    if (next > 7) return
    // Then towards the nearest drop, or everywhere when there is none.
    const far = f === 1 ? 4 : 2
    let best = 99
    const ways: [number, number, number][] = []
    for (const [i, k] of SIDES) {
      if (!this.open(x + i, y, z + k, f)) continue
      const d = this.fall(x + i, y, z + k, f, far, -i, -k)
      ways.push([i, k, d]); best = Math.min(best, d)
    }
    for (const [i, k, d] of ways) {
      if (d !== best) continue
      const q = g.get(x + i, y, z + k)
      if (kind(q) && kind(q) !== f) { this.put(x + i, y, z + k, f === 1 ? (variantOf(q) === 0 ? B.obsidian : B.cobble) : B.cobble); this.o.hiss(x + i, y, z + k); continue }
      if (kind(q) === f && variantOf(q) !== 8 && variantOf(q) <= next) continue
      if (kind(q) === f && variantOf(q) === 8) continue
      this.put(x + i, y, z + k, id | next)
    }
  }
  /** Steps to the nearest place the fluid could fall. */
  private fall(x: number, y: number, z: number, f: number, left: number, bi: number, bk: number): number {
    if (this.open(x, y - 1, z, f) || kind(this.g.get(x, y - 1, z)) === f) return 0
    if (left <= 1) return 50
    let best = 50
    for (const [i, k] of SIDES) { if (i === bi && k === bk) continue; if (this.open(x + i, y, z + k, f)) best = Math.min(best, 1 + this.fall(x + i, y, z + k, f, left - 1, -i, -k)) }
    return best
  }
}
export const solidTop = (s: number) => !!SOLID[s] && (defOf(s).shape === 'cube' || defOf(s).shape === 'log' || defOf(s).shape === 'farmland' || (defOf(s).shape === 'slab' && [1, 6].includes(variantOf(s))) || (defOf(s).shape === 'stairs' && !!(variantOf(s) & 4)))
