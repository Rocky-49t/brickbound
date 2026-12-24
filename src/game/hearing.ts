import { keyPos } from '../engine/world'
import { clamp, len, type V3 } from '../motion/math'
import { sound, type Hum } from './audio'
import type { Game } from './game'

/** What engines, wheels, propellers and sounders are to be heard doing. Nearest ones first. */
export class Hearing {
  private beat = new Map<number, number>()
  private t = 0
  constructor(private g: Game) {}
  update(dt: number) {
    const g = this.g, S = g.session, W = S.works, R = S.rigs, ear = sound.ear; this.t += dt
    const hum = (id: string, k: Hum, p: V3 | null, f: number, v: number, far?: number) => sound.hum(id, k, p, f, v, far), away = (p: V3) => Math.hypot(p[0] - ear.x, p[1] - ear.y, p[2] - ear.z)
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
      if (s.d > 42) break
      const once = (name: string) => { const id = name + (s.r ? 'r' + R.root(s.r).id : 'n' + (W.power.net(s.k, 0)?.id ?? W.power.net(s.k, 1)?.id ?? s.k)); if (said.has(id)) return ''; said.add(id); return id }
      const at = (): V3 => (s.r ? s.r.real(...s.p) : s.p), rate = () => Math.abs(W.power.turn(s.k))
      if (s.key === 'combustion_engine' && W.effort(s.k, s.key) >= 0) { const id = once('diesel'); if (id) hum(id, 'diesel', at(), 34 + this.load(s.r) * 62, 0.5, 60) }
      else if (s.key === 'steam_engine' && W.effort(s.k, s.key) >= 0) { const id = once('steam'), d = s.r && W.drives.get(R.root(s.r).id); if (id) hum(id, 'steam', at(), d ? 1.1 + Math.abs(d.speed) * 0.55 : 1.4 + rate() * 1.2, 0.42, 60) }
      else if (s.key === 'motor' && rate() > 0.02) { const id = once('motor'); if (id) hum(id, 'motor', at(), 50 + rate() * 40 + this.load(s.r) * 60, 0.4, 36) }
      else if ((s.key === 'drill_head' || s.key === 'saw' || s.key === 'crusher') && rate() > 0.05) { const id = once(s.key); if (id) hum(id, 'drill', at(), (s.key === 'saw' ? 170 : s.key === 'crusher' ? 42 : 66) + rate() * 26, s.key === 'crusher' ? 0.3 : 0.4, 44) }
      else if (s.key === 'winch' || s.key === 'slider' || s.key === 'piston' || s.key === 'hinge') { const b = W.val(s.k + 0.625) ?? 0; if (b) { const id = once('winch'); if (id) hum(id, 'winch', at(), 90 + Math.abs(b) * 0.4, 0.3, 34) } }
    }
    // Vehicles as they go by.
    for (const [id, d] of W.drives) {
      const r = R.get(id); if (!r) continue; const m = r.middle(), a = away(m); if (a > 130) continue
      const v = len(r.v), mine = R.root(R.at(...this.seat()) ?? r) === r && !!g.pilot.at, big = clamp(r.count / 600, 0.35, 1.2)
      let spin = 0, skid = 0; for (const p of d.props) if (p.kind !== 'paddle') spin = Math.max(spin, Math.abs(p.rate) * (p.wet > 0.5 ? 0.25 : 1)); for (const w of d.wheels) if (w.on && w.slip > 0.4) skid = Math.max(skid, Math.min(1, w.slip * 0.35) * Math.min(1, v / 4))
      if (r.live.brake > 0.7 && r.live.driver && v > 5 && d.wheels.some((w) => w.on && !w.rail)) skid = Math.max(skid, Math.min(0.8, v / 24))
      if (spin > 0.6) hum('p' + id, 'prop', m, 9 + spin * 2.2, 0.5 * Math.min(1, spin / 12) * big ** 0.3, 130)
      if (skid > 0.05) hum('k' + id, 'skid', m, 190, 0.5 * skid, 50)
      if (d.afloat && v > 1.2) hum('w' + id, 'water', m, 1, Math.min(0.6, v / 22) * big ** 0.4, 60)
      if (d.wheels.some((w) => w.on) && v > 3) hum('r' + id, 'rails', m, 200 + v * 14, Math.min(0.22, v / 120), 40)
      if (mine && v > 9) hum('a', 'wind', null, 260 + v * 16, Math.min(0.4, ((v - 9) / 80) ** 1.2 + 0.02))
    }
    sound.settle()
  }
  private seat(): [number, number] { const k = this.g.pilot.at; if (!k) return [0, 0]; const p = keyPos(k); return [p[0], p[2]] }
  /** How hard the engines of a vehicle work. */
  load(r: { id: number } | null): number { const S = this.g.session, q = r && S.rigs.root(S.rigs.get(r.id)!); if (!q) return 0.35; const d = S.works.drives.get(q.id); return clamp(Math.abs(q.live.gas) * 0.65 + Math.abs(q.live.up) * 0.3 + Math.min(0.35, Math.abs(d?.speed ?? 0) / 60), 0, 1) }
}
