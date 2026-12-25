import { FLUID, SOLID } from '../content/blocks'
import type { World } from '../engine/world'
import { REST, type Ctl, type Drive } from './drive'
import { waterAt } from './hull'
import { clamp, len, mad, norm, spin, sub, type V3 } from './math'
import type { Rig, Rigs } from './rigs'
import { probe } from './ties'

/** What an autopilot has been told. It lies with the vehicle, so everybody knows it. */
export interface Auto {
  on?: boolean
  /** Goes from place to place instead of straight on. */
  route?: boolean
  /** Course in degrees from north, height, and blocks a second. */
  yaw?: number; y?: number; v?: number
  to?: [number, number][]; i?: number; loop?: boolean
}
/** What keeps it from going on. */
export type Snag = '' | 'wall' | 'drop' | 'land' | 'there'
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), RAD = Math.PI / 180
/** How fast each kind goes when nobody said. */
export const PACE: Record<string, number> = { land: 12, water: 10, air: 24, heli: 16, ship: 8, none: 0 }
/** How near is near enough, besides the size of the vehicle. */
const NEAR: Record<string, number> = { land: 4, water: 7, air: 45, heli: 4, ship: 8, none: 4 }

/** Steers a vehicle the way a driver would, with the same pedals. */
export class Autopilot {
  snag: Snag = ''
  private push = 0; private lookT = 0; private floor = -1e9; private stop = false; private ahead: Snag = ''; private was = 1e9
  constructor(private d: Drive, private w: World, private rigs: Rigs, gas = 0) { this.push = clamp(gas, 0, 1) }
  /** Which way it heads now, in radians from north, to the right. */
  static heading(d: Drive) { const f = spin(d.r.O, d.fwd); return Math.atan2(f[0], -f[2]) }
  /** What it should hold when it is switched on without being told anything. */
  static now(d: Drive, a: Auto = {}): Auto {
    const v = Math.round(Math.abs(d.speed)), fly = d.kind === 'air' || d.kind === 'heli' || d.kind === 'ship', m = d.r.middle()
    return { ...a, on: true, yaw: Math.round((Autopilot.heading(d) / RAD + 360) % 360), v: a.route ? (a.v ?? Math.max(v, PACE[d.kind])) : d.kind === 'air' ? Math.max(v, PACE.air) : v, ...(fly || (d.tanks.length && d.deep > 1) ? { y: a.route && a.y !== undefined ? a.y : Math.round(d.kind === 'air' && d.grounded ? m[1] + 40 : m[1]) } : {}) }
  }
  /** What the pedals and the wheel should do now. `next` is called when a place of the route is reached. */
  step(a: Auto, dt: number, next: (i: number) => void): Ctl {
    const d = this.d, r = d.r, kind = d.kind, m = r.middle(), head = Autopilot.heading(d), v = d.speed, fly = kind === 'air' || kind === 'heli' || kind === 'ship', vy = r.v[1]
    let yaw = (a.yaw ?? head / RAD) * RAD, pace = a.v ?? PACE[kind], there = false
    // ---- the route
    const l = a.route ? a.to ?? [] : [], i = Math.min(a.i ?? 0, l.length - 1), to = l[i], end = i === l.length - 1 && !a.loop, near = (NEAR[kind] + r.radius * (kind === 'air' ? 1 : 0.6)) * (this.snag === 'there' ? 4 : 1) // once there, it stays there
    if (to) {
      const dx = to[0] + 0.5 - m[0], dz = to[1] + 0.5 - m[2], far = Math.hypot(dx, dz), way = Math.atan2(dx, -dz); yaw = way
      if (kind === 'air' && end) { if (far < 150) { yaw = way - (Math.PI / 2) * clamp(1 - (far - 70) / 80, 0, 1.35); there = true } } // circles above the last place
      else if (far < near || (far < near * 2.5 && far > this.was + 0.02 && Math.abs(wrap(way - head)) > 1.4)) { if (!end) { this.was = 1e9; next((i + 1) % l.length) } else { pace = 0; there = true } }
      else if (end && kind !== 'air') pace = Math.min(pace, (kind === 'water' ? 3 : 1.5) + (far - near) * 0.35)
      this.was = far
    } else if (a.route) { pace = kind === 'air' ? pace : 0; yaw = head }
    const err = wrap(yaw - head)
    // ---- looking ahead
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.2; this.look(kind, head, v, m) }
    if (this.stop) pace = 0
    this.snag = there ? 'there' : this.ahead
    // ---- the pedal
    if (kind !== 'air') pace *= clamp(1.15 - Math.abs(err) * 0.6, kind === 'water' ? 0.7 : 0.25, 1)
    const off = pace - v; let gas: number
    if (kind === 'heli') gas = clamp(pace / 28 + off * 0.03, -1, 1)
    else { this.push = clamp(this.push + clamp(off, -4, 4) * dt * (kind === 'water' || kind === 'ship' ? 0.12 : 0.25), 0, 1); gas = clamp(this.push + off * 0.18, kind === 'air' ? 0 : kind === 'land' ? 0 : -0.7, 1); if (pace < 0.3) { gas = v < 0.5 ? 0 : clamp(off * 0.3, kind === 'land' ? 0 : -0.7, 0); this.push = 0 } }
    const c: Ctl = { ...REST, driver: true, gas, steer: clamp(err * (kind === 'land' ? 1.7 : 1.4) + dotUp(d) * 0.5, -1, 1), brake: kind === 'land' ? clamp(-off * 0.22 - 0.25, 0, 1) || (pace < 0.3 ? 1 : 0) : 0 }
    if (kind === 'land' && d.wheels.some((w) => w.rail)) c.steer = 0
    if (kind !== 'air' && kind !== 'heli' && Math.abs(v) < 0.4 && pace < 0.3) c.steer = 0
    // ---- height
    if (kind === 'air') {
      const rolls = d.grounded || d.afloat; if (rolls) { c.gas = 1; this.push = 1 }
      const y = Math.max(a.y ?? m[1], this.floor), low = rolls || m[1] < this.floor - 3
      c.aim = [-(rolls ? head : head + clamp(err, -0.9, 0.9)), rolls ? 0.35 : clamp((y - m[1]) * 0.013 - vy * 0.004, -0.28, 0.4)]; c.steer = rolls ? clamp(wrap((a.route ? head : yaw) - head) * 2, -1, 1) : 0; if (low) c.gas = 1
    } else if (fly) { const y = Math.max(a.y ?? m[1], this.floor), e = y - m[1]; c.up = Math.abs(e) < 0.4 && Math.abs(vy) < 0.4 ? 0 : clamp(kind === 'heli' ? e * 0.22 : e * 0.16 - vy * 0.05, -1, 1); if (e > 6 && this.floor > m[1]) c.gas = Math.min(c.gas, 0.1) }
    else if (a.y !== undefined && d.tanks.length) { const e = a.y - m[1]; c.up = Math.abs(e) < 0.7 ? 0 : clamp(e * 0.5, -1, 1) }
    return c
  }
  /** A wall, a cliff or the shore ahead, and how high the land there is. */
  private look(kind: string, head: number, v: number, m: V3) {
    const w = this.w, r = this.d.r, f: V3 = [Math.sin(head), 0, -Math.cos(head)], half = this.d.size[2] / 2, high = this.d.size[1] / 2; this.stop = false; this.ahead = ''; this.floor = -1e9
    if (kind === 'air' || kind === 'heli' || kind === 'ship') {
      for (const s of kind === 'air' ? [1, 2, 3.2, 4.5] : [0, 1, 2, 3]) { const q = mad(m, f, half + s * Math.max(8, v)), x = Math.floor(q[0]), z = Math.floor(q[2]); if (!w.has(x, z)) { this.ahead = 'land'; continue } for (let y = Math.min(383, Math.floor(m[1]) + 44); y > m[1] - 30 && y > 0; y--) { const c = w.get(x, y, z); if (SOLID[c] || FLUID[c]) { this.floor = Math.max(this.floor, y + 1 + high + (kind === 'air' ? 14 : 6)); break } } }
      return
    }
    const far = half + 2 + Math.max(0, v) * (kind === 'land' ? 1.1 : 2.2), skip = (s: number) => !SOLID[s], own = (q: Rig) => this.rigs.root(q) === r || len(sub(q.middle(), m)) < r.radius // and what it carries
    if (kind === 'land') {
      const base = m[1] - high, q = mad(m, f, far); if (probe(w, this.rigs, [m[0], base + 2.4, m[2]], f, far, skip, own) || probe(w, this.rigs, [m[0], base + 1.7, m[2]], norm([f[0], 0.12, f[2]]), far, skip, own)) { this.stop = true; this.ahead = 'wall'; return }
      const x = Math.floor(q[0]), z = Math.floor(q[2]); if (!w.has(x, z)) { if (w.inside(x, 8, z)) { this.stop = true; this.ahead = 'land' } return }
      if (this.d.wheels.some((e) => e.rail)) return; let y = Math.floor(base + 1.5 + far * 0.5), deep = 0; while (y > base - 40 && !SOLID[w.get(x, y, z)] && !FLUID[w.get(x, y, z)]) y--; deep = base - y - 1; if (deep > 5 + far * 0.4 || (FLUID[w.get(x, y, z)] && !this.d.hull.sunk)) { this.stop = true; this.ahead = 'drop' }
    } else if (kind === 'water') {
      const y = this.d.hull.level > -1e8 ? this.d.hull.level - 0.6 : m[1], s: V3 = [-f[2], 0, f[0]], wide = this.d.size[0] / 2
      for (const o of [-wide * 0.8, 0, wide * 0.8]) if (probe(w, this.rigs, [m[0] + s[0] * o, this.d.deep > 1 ? m[1] : y, m[2] + s[2] * o], f, far + 2, skip, own)) { this.stop = true; this.ahead = 'wall'; return }
      const q = mad(m, f, far + 3); if (!w.has(Math.floor(q[0]), Math.floor(q[2]))) { this.stop = true; this.ahead = 'land' } else if (waterAt(w, q[0], q[2], y, 12, 8) < -1e8) { this.stop = true; this.ahead = 'wall' }
    }
  }
}
/** How fast it turns to the left already, so that it does not swing past its course. */
function dotUp(d: Drive) { return d.r.w[1] }
