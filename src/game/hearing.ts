import { keyPos } from '../engine/world'
import { defOf } from '../content/blocks'
import { floorAt, grip } from '../motion/land'
import type { Drive } from '../motion/drive'
import { clamp, len, mad, spin, type V3 } from '../motion/math'
import { sound, type Hum } from './audio'
import type { Game } from './game'

interface Feel { kind: Hum; wait: number; rolled: number; metal: boolean; n: number; bend: number; was: V3 }
/** What engines, wheels, propellers and sounders are to be heard doing. Nearest ones first. */
export class Hearing {
  private beat = new Map<number, number>()
  private feel = new Map<number, Feel>()
  private t = 0
  constructor(private g: Game) {}
  update(dt: number) {
    const g = this.g, S = g.session, W = S.works, R = S.rigs, ear = sound.ear; this.t += dt
    const hum = (id: string, k: Hum, p: V3 | null, f: number, v: number, far?: number) => sound.hum(id, k, p, f, v, far), away = (p: V3) => Math.hypot(p[0] - ear.x, p[1] - ear.y, p[2] - ear.z)
    // The camera stands far behind a large vehicle, but who sits in it hears it from inside.
    const own = this.own(), inside = (p: V3): V3 => { const d = away(p), k = d > 8 ? (8 + (d - 8) * 0.25) / d : 1; return [ear.x + (p[0] - ear.x) * k, ear.y + (p[1] - ear.y) * k, ear.z + (p[2] - ear.z) * k] }
    // Horns, bells and sirens.
    for (const k of W.finds.of('sounder')) {
      const v = W.val(k), n = this.beat.get(k); if (v === undefined || Math.abs(v) < 0.5) { if (n !== undefined) this.beat.delete(k); continue }
      const [x, y, z] = keyPos(k), q = R.real(x + 0.5, y + 0.5, z + 0.5), c = S.meta.get(k)?.cfg ?? {}, far = clamp(Number(c.far ?? 48), 8, 160); if (away(q) > far) continue
      const kind = String(c.sound ?? 'horn'), step = c.bend ? (clamp(v, 0, 100) / 100) * 24 : clamp(Number(c.note ?? 12), 0, 24), f = (kind === 'horn' ? 294 : kind === 'whistle' ? 587 : kind === 'siren' ? 640 : kind === 'beep' ? 988 : 262) * 2 ** ((kind === 'horn' || kind === 'note' || kind === 'bell' || c.bend ? step - 12 : 0) / 12)
      if (kind === 'bell') { if (n === undefined || this.t - n > 1.15) { this.beat.set(k, this.t); sound.bell({ x: q[0], y: q[1], z: q[2] }, f * 2, 0.9) } } else hum('s' + k, kind as Hum, q, f, 0.85, far)
    }
    // Machines that stand close by: one sound for each kind of thing on one net.
    const said = new Set<string>()
    for (const s of g.gadgets.spots) {
      const home = !!own && !!s.r && R.root(s.r) === own; if (s.d > 42 && !home) { if (own) continue; break }
      const once = (name: string) => { const id = name + (s.r ? 'r' + R.root(s.r).id : 'n' + (W.power.net(s.k, 0)?.id ?? W.power.net(s.k, 1)?.id ?? s.k)); if (said.has(id)) return ''; said.add(id); return id }
      const at = (): V3 => { const p: V3 = s.r ? s.r.real(...s.p) : s.p; return home ? inside(p) : p }, rate = () => Math.abs(W.power.turn(s.k))
      if (s.key === 'combustion_engine' && W.effort(s.k, s.key) >= 0) { const id = once('diesel'); if (id) hum(id, 'diesel', at(), 34 + this.load(s.r) * 62, 0.5, 60) }
      else if (s.key === 'steam_engine' && W.effort(s.k, s.key) >= 0) { const id = once('steam'), d = s.r && W.drives.get(R.root(s.r).id); if (id) hum(id, 'steam', at(), d ? 1.1 + Math.abs(d.speed) * 0.55 : 1.4 + rate() * 1.2, 0.42, 60) }
      else if (s.key === 'motor' && rate() > 0.02) { const id = once('motor'); if (id) hum(id, 'motor', at(), 50 + rate() * 40 + this.load(s.r) * 60, 0.4, 36) }
      else if ((s.key === 'drill_head' || s.key === 'saw' || s.key === 'crusher') && rate() > 0.05) { const id = once(s.key); if (id) hum(id, 'drill', at(), (s.key === 'saw' ? 170 : s.key === 'crusher' ? 42 : 66) + rate() * 26, s.key === 'crusher' ? 0.3 : 0.4, 44) }
      else if (s.key === 'centrifuge' && rate() > 0.05) { const id = once('centrifuge'); if (id) hum(id, 'motor', at(), 250 + rate() * 60, 0.22, 34) }
      else if (s.key === 'reactor' && (this.g.session.meta.get(s.k)?.fire ?? 0) > 12) { const T = this.g.session.meta.get(s.k)!.fire!; hum('n' + s.k, 'motor', at(), 38 + T * 0.3, 0.45, 44); if (T > 58) hum('N' + s.k, 'siren', at(), 1, 0.7, 90) }
      else if (s.key === 'winch' || s.key === 'slider' || s.key === 'piston' || s.key === 'hinge') { const b = W.val(s.k + 0.625) ?? 0; if (b) { const id = once('winch'); if (id) hum(id, 'winch', at(), 90 + Math.abs(b) * 0.4, 0.3, 34) } }
    }
    // Vehicles as they go by.
    for (const [id, d] of W.drives) {
      const r = R.get(id); if (!r) continue; const mine = r === own, m = mine ? inside(r.middle()) : r.middle(), a = away(m); if (a > 130) continue
      const v = len(r.v), big = clamp(r.count / 600, 0.35, 1.2)
      let spin = 0, skid = 0, chop = 0, wide = 0, jet = 0; for (const j of d.jets) jet = Math.max(jet, j.burn); for (const p of d.props) if (p.kind === 'rotor') { if (Math.abs(p.rate) > chop) { chop = Math.abs(p.rate); wide = p.R } } else if (p.kind !== 'paddle') spin = Math.max(spin, Math.abs(p.rate) * (p.wet > 0.5 ? 0.25 : 1)); for (const w of d.wheels) if (w.on && w.slip > 0.4) skid = Math.max(skid, Math.min(1, w.slip * 0.35) * Math.min(1, v / 4))
      if (r.live.brake > 0.7 && r.live.driver && v > 5 && d.wheels.some((w) => w.on && !w.rail)) skid = Math.max(skid, Math.min(0.8, v / 24))
      if (spin > 0.6) hum('p' + id, 'prop', m, 9 + spin * 2.2, 0.5 * Math.min(1, spin / 12) * big ** 0.3, 130)
      // Each blade that comes past is a beat of its own.
      if (chop > 0.8) hum('c' + id, 'chop', m, Math.min(17, chop * 0.64 * (wide > 5 ? 1 : 1.3)), 0.85 * Math.min(1, chop / 6) * (0.75 + Math.abs(r.live.up) * 0.25) * big ** 0.3, 170)
      if (jet > 0.03) hum('j' + id, 'jet', m, 500 + jet * 900, (0.25 + jet * 0.6) * (mine ? 0.75 : 1), 190)
      if (skid > 0.05) hum('k' + id, 'skid', m, 190, 0.5 * skid, 50)
      if (d.afloat && v > 1.2) hum('w' + id, 'water', m, 1, Math.min(0.6, v / 22) * big ** 0.4, 60)
      // Wheels sound like the ground they roll on, and hulls and frames work when something bends them.
      let F = this.feel.get(id); if (!F) this.feel.set(id, (F = { kind: 'road', wait: 0, rolled: Math.random() * 9, metal: false, n: -1, bend: 0, was: [0, 0, 0] }))
      const on = d.wheels.find((w) => w.on)
      if (on && v > 1.5) {
        if ((F.wait -= dt) < 0) { F.wait = 0.2; F.kind = this.ground(on) }
        const k = F.kind; hum('r' + id, k, m, k === 'rails' ? 200 + v * 14 : k === 'road' ? 260 + v * 22 : 420 + v * 24, Math.min(k === 'road' ? 0.2 : 0.26, v / (k === 'road' ? 130 : 60)) * big ** 0.3, 44)
        if (k === 'rails' && (F.rolled += v * dt) > 12) { F.rolled = 0; sound.clack({ x: m[0], y: m[1] - 1, z: m[2] }, 0.7 * Math.min(1, v / 12), clamp(1.6 / v, 0.06, 0.4)) }
      }
      if (F.n !== r.count) { const c = R.of(r); let a = 0, b = 0; for (let i = 0; i < c.n; i += 1 + (c.n >> 9)) { const s = defOf(c.st[i]).sound; if (s === 'metal') a++; else if (s === 'wood') b++ } F.metal = a > b; F.n = r.count }
      if (r.count > 60) {
        const bent = Math.hypot(r.w[0] - F.was[0], r.w[1] - F.was[1], r.w[2] - F.was[2]) * 14 + (d.afloat ? Math.hypot(r.w[0], r.w[2]) * dt * 9 : 0); F.was = [r.w[0], r.w[1], r.w[2]]; F.bend = Math.min(3, F.bend + Math.min(bent, 0.4)); if (F.bend > (F.metal ? 2.6 : 1.4) + (id % 7) * 0.05 && a < 50) { F.bend = -Math.random(); sound.creak({ x: m[0], y: m[1], z: m[2] }, F.metal, r.count / 1500, 0.8) }
      }
      if (mine && v > 9) hum('a', 'wind', null, 260 + v * 16, Math.min(0.4, ((v - 9) / 80) ** 1.2 + 0.02))
    }
    for (const id of this.feel.keys()) if (!W.drives.has(id)) this.feel.delete(id)
    sound.settle()
  }
  /** What a wheel is rolling on. */
  private ground(w: Drive['wheels'][number]): Hum {
    if (w.rail) return 'rails'; if (w.track) return 'tracks'
    const up = spin(w.r.O, [0, 1, 0]), p = mad(w.r.real(...w.p), up, -w.drop), hit = floorAt(this.g.session.world, p[0], p[1] + 0.2, p[2], w.R + 0.55); if (!hit) return 'road'
    return grip(hit[1])[1] > 0.2 ? 'loose' : defOf(hit[1]).sound === 'wood' ? 'planks' : 'road'
  }
  /** The vehicle the player sits in. */
  private own() { const k = this.g.pilot.at; if (!k) return null; const p = keyPos(k), R = this.g.session.rigs, r = R.at(p[0], p[2]); return r ? R.root(r) : null }
  /** How hard the engines of a vehicle work. */
  load(r: { id: number } | null): number { const S = this.g.session, q = r && S.rigs.root(S.rigs.get(r.id)!); if (!q) return 0.35; const d = S.works.drives.get(q.id); return clamp(Math.abs(q.live.gas) * 0.65 + Math.abs(q.live.up) * 0.3 + Math.min(0.35, Math.abs(d?.speed ?? 0) / 60), 0, 1) }
}
