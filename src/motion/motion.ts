import { raycast, type Hit } from '../engine/physics'
import type { Bodies } from '../engine/render/bodies'
import { forBatch, inYard, type Batch } from '../engine/world'
import type { Session } from '../net/session'
import { len, unspin, type V3 } from './math'
import { loadRapier, Physics, rapierReady } from './physics'
import { follow, type Rig } from './rigs'

/** What the moving things need from the game around them. */
export interface Around {
  bodies: Bodies | null
  /** Light of the land at a real place: sky and lamps, 0–1. */
  light(x: number, y: number, z: number): [number, number]
  eye(): { x: number; y: number; z: number; far: number }
}
/** After this long without moving a thing is left alone until something happens to it. */
const REST = 1.5

/** Runs everything that moves: works out what this computer is responsible for, follows the rest, and shows it all. */
export class Motion {
  phys: Physics | null = null
  /** Before and after each step, for engines, wheels, water and the like. */
  before: ((dt: number, free: Rig[]) => void)[] = []
  after: ((dt: number, free: Rig[]) => void)[] = []
  /** Something is being done to it, so it may not rest. */
  busy: (r: Rig) => boolean = (r) => { const d = this.s.works.drives.get(r.id); return !!d && (d.ctl.driver || d.wants.size > 0 || d.hull.inflow > 0.05 || this.rigs.kids(r.id).some((k) => !k.cfg.own && k.still < 0.3)) }
  constructor(private s: Session, private g: Around) {
    s.works.eye = () => { const e = g.eye(); return [e.x, e.y, e.z] }
    s.rigs.onChange = (r, gone) => { if (gone) { this.g.bodies?.drop(r.id); this.phys?.drop(r.id) } }
  }
  get rigs() { return this.s.rigs }
  private failed = 0
  private ready() {
    if (this.phys) return true
    if (rapierReady()) { this.phys = new Physics(this.s.world, this.rigs); this.phys.forces = (h, dt) => this.forces(h, dt); this.phys.onCrash = (h, v) => this.crash(h, v); return true }
    if (performance.now() - this.failed > 5000) { this.failed = performance.now(); void loadRapier().catch(() => { this.failed = performance.now() }) }
    return false
  }
  forces: Physics['forces'] = (h, dt) => this.s.works.drive(h.r).forces(h, dt, this.phys!)
  crash: Physics['onCrash'] = () => {}
  /** Blocks changed: land is made anew, and whatever stands or floats there wakes up. */
  touched(b: Batch) {
    if (!this.rigs.size) return
    this.phys?.touched(b)
    let n = 0, lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9]
    const own = this.rigs.touched(b); for (const r of own) r.still = this.rigs.root(r).still = 0
    forBatch(b, (x, y, z) => { if (n++ > 5000 || inYard(x)) return; lo = [Math.min(lo[0], x), Math.min(lo[1], y), Math.min(lo[2], z)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y), Math.max(hi[2], z)] })
    if (hi[0] >= lo[0]) for (const r of this.rigs) if (!r.parent) { const m = r.middle(), d = r.radius + 2; if (m[0] > lo[0] - d && m[0] < hi[0] + d && m[1] > lo[1] - d && m[1] < hi[1] + d && m[2] > lo[2] - d && m[2] < hi[2] + d) r.still = 0 }
  }
  wake(r: Rig) { this.rigs.root(r).still = 0 }

  update(dt: number) {
    const R = this.rigs
    this.s.works.update(dt)
    if (!R.size) { if (this.phys?.held.size) this.phys.step(1 / 60, [], []); return }
    const now = performance.now(), late = this.s.relayed ? 420 : 110, mine: Rig[] = [], rest: Rig[] = []
    for (const r of R) {
      const own = this.s.mine(r)
      if (!own) { const f = follow(r, now - late); if (f) { r.p = f.p; r.q = f.q; r.t = f.t } }
      if (r.parent) continue
      if (own && r.kind !== 'part') { if (r.owner || this.busy(r)) r.still = 0; mine.push(r) } else rest.push(r)
    }
    R.settle()
    // Whatever moves wakes what is in its way.
    for (const a of [...mine, ...rest]) if (a.still < REST && len(a.v) + len(a.w) > 0.2) for (const b of mine) if (b !== a && b.still >= REST) { const p = a.middle(), q = b.middle(); if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < a.radius + b.radius + 2 + len(a.v) * 0.3) b.still = 0 }
    const free = mine.filter((r) => r.still < REST && R.of(r).n)
    if (free.length && this.ready()) {
      const near = (r: Rig) => { const m = r.middle(); return free.some((f) => { const q = f.middle(); return Math.hypot(m[0] - q[0], m[1] - q[1], m[2] - q[2]) < f.radius + r.radius + 6 }) }, fixed = [...rest, ...mine.filter((r) => r.still >= REST)].filter((r) => R.of(r).n && near(r))
      const n = Math.min(4, Math.max(1, Math.ceil(dt / 0.0201))), h = Math.min(dt / n, 0.025)
      for (let i = 0; i < n; i++) {
        for (const f of this.before) f(h, free)
        this.phys!.step(h, free, fixed); R.settle()
        for (const f of this.after) f(h, free)
      }
      for (const r of free) r.still = len(r.v) < 0.06 && len(r.w) < 0.04 ? r.still + dt : Math.min(r.still, 0)
      for (const r of mine) if (r.still >= REST) { r.v = [0, 0, 0]; r.w = [0, 0, 0] }
    } else if (this.phys?.held.size) this.phys.step(1 / 60, [], [])
  }
  /** Puts the pictures where the things are. */
  draw(dt = 0) {
    const B = this.g.bodies; if (!B) return
    for (const d of this.s.works.drives.values()) if (d.props.length || d.wheels.some((w) => w.kid)) { for (const q of this.rigs.family(d.r)) if (q.cfg.own) this.rigs.place(q); d.whirl(dt) }
    const e = this.g.eye()
    for (const r of this.rigs) {
      this.rigs.of(r); const m = r.middle()
      if (Math.hypot(m[0] - e.x, m[2] - e.z) > e.far * 1.15 + r.radius) { B.hide(r.id); continue }
      const top = r.real((r.box[0] + r.box[3]) / 2, r.box[4] + 0.5, (r.box[2] + r.box[5]) / 2), a = this.g.light(...m), b = this.g.light(...top)
      B.pivot(r.id, r.pv); B.place(r.id, r.P, r.O, Math.max(a[0], b[0]), Math.max(a[1], b[1]))
    }
  }

  /** The nearest thing along a line, in the land or on something that moves. Cells and points on a rig are given in the yard. */
  aim(o: V3, d: V3, max: number, skip?: (s: number) => boolean, but?: Rig): Hit | null {
    let best = raycast(this.s.world, ...o, ...d, max, skip)
    if (!this.rigs.size) return best
    for (const r of this.rigs) {
      if (!this.rigs.of(r).n || (but && this.rigs.root(r) === but)) continue
      const m = r.middle(), t = Math.max(0, Math.min(max, (m[0] - o[0]) * d[0] + (m[1] - o[1]) * d[1] + (m[2] - o[2]) * d[2]))
      if (Math.hypot(o[0] + d[0] * t - m[0], o[1] + d[1] * t - m[1], o[2] + d[2] * t - m[2]) > r.radius + 0.1) continue
      const h = raycast(this.s.world, ...r.local(...o), ...unspin(r.O, d), Math.min(max, best?.dist ?? max), skip)
      if (h && (!best || h.dist < best.dist)) best = h
    }
    return best
  }
  /** Light at a real place, with the shade and the lamps of whatever is around it. */
  light(x: number, y: number, z: number, at: (x: number, y: number, z: number) => [number, number]): [number, number] {
    let [s, l] = at(x, y, z)
    if (this.rigs.size) for (const r of this.rigs) {
      const m = r.middle(); if (Math.hypot(m[0] - x, m[1] - y, m[2] - z) > r.radius + 1) continue
      const p = r.local(x, y, z), b = r.box; if (p[0] < b[0] - 2 || p[1] < b[1] || p[2] < b[2] - 2 || p[0] > b[3] + 2 || p[1] > b[4] + 2 || p[2] > b[5] + 2) continue
      const q = at(...p); s = Math.min(1, Math.max(s, at(...m)[0])) * q[0]; l = Math.max(l, q[1])
    }
    return [s, l]
  }
  dispose() { this.phys?.free(); this.phys = null }
}
