import { moveBody, overlaps, type Body } from '../engine/physics'
import type { World } from '../engine/world'
import { spin, unspin, type V3 } from './math'
import type { Rig, Rigs } from './rigs'

interface On { r: Rig | null; at: V3; rel: Map<number, V3> }
/** Keeps creatures and dropped items on things that move, and lets those things push them. */
export class Carried {
  private on = new WeakMap<object, On>()
  constructor(private w: World, private rigs: Rigs) {}
  /** What someone stands on. */
  of(b: object) { return this.on.get(b)?.r ?? null }
  /** Before it moves by itself: along with whatever it stands on. */
  lift(b: { x: number; y: number; z: number }): V3 {
    const o = this.on.get(b)
    if (o?.r) { if (this.rigs.get(o.r.id) !== o.r) this.on.delete(b); else { const t = o.r.real(...o.at); b.x = t[0]; b.y = t[1]; b.z = t[2] } }
    return [b.x, b.y, b.z]
  }
  /** After it moved from `from`: against the things nearby. */
  land(b: Body, from: V3, dt: number, step: number) {
    if (!this.rigs.size) return
    let o = this.on.get(b); const near = this.rigs.near(b.x, b.y + b.h / 2, b.z, 1.5 + b.h).filter((r) => !r.cfg.own)
    if (!near.length) { if (o) this.on.delete(b); return }
    if (!o) this.on.set(b, (o = { r: null, at: [0, 0, 0], rel: new Map() }))
    let on: Rig | null = null
    for (const r of near) {
      const was = o.r === r ? r.local(...from) : o.rel.get(r.id) ?? r.local(...from), now = r.local(b.x, b.y, b.z), q: Body = { x: was[0], y: was[1], z: was[2], vx: (now[0] - was[0]) / dt, vy: (now[1] - was[1]) / dt - 0.02, vz: (now[2] - was[2]) / dt, w: b.w, h: b.h, ground: b.ground || o.r === r }
      const [vx, vy, vz] = [q.vx, q.vy, q.vz], v = Math.hypot(vx, vy, vz); if (v > 120) { o.rel.set(r.id, now); continue }
      const n = Math.max(1, Math.ceil((v * dt) / 0.4)); for (let i = 0; i < n; i++) moveBody(this.w, q, dt / n, step)
      o.rel.set(r.id, [q.x, q.y, q.z])
      if (Math.hypot(q.x - now[0], q.y - now[1], q.z - now[2]) > 0.002) {
        const t = r.real(q.x, q.y, q.z), c = r.speedAt(...t), l = unspin(r.O, [b.vx - c[0], b.vy - c[1], b.vz - c[2]])
        if (vx && !q.vx) l[0] = 0; if (vy && !q.vy) l[1] = 0; if (vz && !q.vz) l[2] = 0
        const s = spin(r.O, l); b.x = t[0]; b.y = t[1]; b.z = t[2]
        // On deck, speeds are those over the deck.
        const k = q.ground ? 0 : 1; b.vx = s[0] + c[0] * k; b.vy = s[1] + c[1] * k; b.vz = s[2] + c[2] * k
      }
      if (q.ground && spin(r.O, [0, 1, 0])[1] > 0.7) { on = r; o.at = [q.x, q.y, q.z]; b.ground = true }
    }
    o.r = on
  }
  /** Is anything that moves close by? */
  near(b: { x: number; y: number; z: number }) { return this.rigs.size > 0 && this.rigs.near(b.x, b.y, b.z, 1.5).length > 0 }
  /** Is there something of a rig in this place? */
  blocked(x: number, y: number, z: number, r: number, h: number) { for (const g of this.rigs.near(x, y, z, h + r)) if (overlaps(this.w, ...g.local(x, y, z), r, h)) return true; return false }
}
