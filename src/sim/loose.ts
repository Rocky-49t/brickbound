import { flowAt, fluidAt, overlaps } from '../engine/physics'
import type { World } from '../engine/world'
import type { Carried } from '../motion/carry'
import type { Drop } from '../net/session'

export const STEP = 1 / 60
/** One pile of items: where it was thrown from, where it is, and how long it has been there. */
export interface Pile { d: Drop; from: [number, number, number]; rest: boolean; t: number; due: number }
/** Items lying in the world. Everyone simulates the same throw, whether they draw it or not. */
export class Loose {
  v = new Map<number, Pile>()
  /** Items lying on things that move. */
  carried: Carried | null = null
  clear() { this.v.clear() }
  step(dt: number, drops: Map<number, Drop>, w: World) {
    const S = w.scale
    for (const k of this.v.keys()) if (!drops.has(k)) this.v.delete(k)
    for (const [k, d] of drops) {
      if (Date.now() - d.at > 300000) { drops.delete(k); continue }
      let e = this.v.get(k); if (!e) this.v.set(k, (e = { d: { ...d }, from: [d.x, d.y, d.z], rest: false, t: 0, due: 0 }))
      e.t += dt; e.d.n = d.n
      const q = e.d
      if (!e.rest) {
        if (!w.has(Math.floor(q.x), Math.floor(q.z))) continue
        // Steps of equal length: an item has to come to rest at the same spot for everyone, however fast their computer draws.
        for (e.due = Math.min(e.due + dt, 0.5); e.due >= STEP && !e.rest; e.due -= STEP) { e.from = [q.x, q.y, q.z]; e.rest = this.slide(q, w, S) }
      } else if (this.carried?.of(q)) { this.carried.lift(q); if (!this.carried.blocked(q.x, q.y - 0.05, q.z, 0.1 * S, 0.2 * S)) e.rest = false; e.from = [q.x, q.y, q.z] }
      else if (!overlaps(w, q.x, q.y - 0.05, q.z, 0.1 * S, 0.2 * S) || this.carried?.near(q)) e.rest = false
    }
  }
  /** A blast sends what lies around flying, the same way for everyone. */
  push(x: number, y: number, z: number, p: number) { for (const e of this.v.values()) { const d = e.d, a = d.x - x, b = d.y + 0.4 - y, c = d.z - z, l = Math.hypot(a, b, c), far = p * 2.4 + 1; if (l > far) continue; const k = ((1 - l / far) * (4 + p * 2.4)) / (l || 1); d.vx += a * k; d.vy += Math.abs(b) * k + (1 - l / far) * 4; d.vz += c * k; if (e.rest) { e.rest = false; e.from = [d.x, d.y, d.z] } } }
  /** One step of a thrown item. Returns whether it has come to rest. */
  private slide(q: Drop, w: World, S: number) {
    const dt = STEP, from = this.carried?.lift(q)
    let rest = false
    const wet = fluidAt(w, q.x, q.y + 0.1 * S, q.z)
    if (wet) { const [fx, fz] = flowAt(w, q.x, q.y + 0.1, q.z); q.vy += ((fluidAt(w, q.x, q.y + 0.3 * S, q.z) ? 1.6 : 0) * S - q.vy) * Math.min(1, dt * 4); q.vx += (fx * 1.4 * S - q.vx) * Math.min(1, dt * 2); q.vz += (fz * 1.4 * S - q.vz) * Math.min(1, dt * 2) } else q.vy -= 20 * S * dt
    for (const a of ['x', 'z', 'y'] as const) { const n = { x: q.x, y: q.y, z: q.z }; n[a] += (a === 'x' ? q.vx : a === 'y' ? q.vy : q.vz) * dt; if (!overlaps(w, n.x, n.y, n.z, 0.1 * S, 0.2 * S)) q[a] = n[a]; else if (a === 'y') { if (q.vy < 0) { q.vx *= 0.8; q.vz *= 0.8; if (Math.hypot(q.vx, q.vz) < 0.3) rest = true } q.vy = 0 } else if (a === 'x') q.vx = 0; else q.vz = 0 }
    if (from && this.carried!.near(q)) { const b = Object.assign(q, { w: 0.2 * S, h: 0.2 * S, ground: false }); this.carried!.land(b, from, dt, 0); if (this.carried!.of(q)) { q.vx *= 0.8; q.vz *= 0.8; return b.ground && Math.hypot(q.vx, q.vz) < 0.3 } }
    return rest
  }
}
