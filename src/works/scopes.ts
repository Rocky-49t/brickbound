import { DIR6, SOLID, variantOf } from '../content/blocks'
import { raycast } from '../engine/physics'
import { keyPos } from '../engine/world'
import { waterAt } from '../motion/hull'
import { clamp, len, mad, spin, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Session } from '../net/session'
import { BUSY, type Works } from './works'

/** Something on a radar or a sonar: 0 in the air, 1 on land, 2 on or under water, 3 a rocket, a bomb or a torpedo, 4 a nuclear bomb. */
export interface Blip { kind: 0 | 1 | 2 | 3 | 4; p: V3; id: number; /** Faint ones are only just heard. */ loud: number }
/** The last round of a radar or a sonar, and when it came in. */
export interface Scan { k: number; sonar: boolean; range: number; l: Blip[]; at: number; ping: boolean }
export const RADAR = 300, SONAR = 160
/** Seconds between two rounds. */
export const ROUND = 1

/** What radars and sonars find. The host does the looking and tells those near them. */
export class Scopes {
  /** The last round of each. */
  heard = new Map<number, Scan>()
  /** What each radar on the host has found, for missiles that go after it. */
  private seen = new Map<number, Set<Rig>>()
  /** Hulls that just gave themselves away with a ping. */
  private loud = new Map<number, number>()
  private t = 0; private n = 0
  constructor(private W: Works, private s: Session) {}
  clear() { this.heard.clear(); this.seen.clear(); this.loud.clear() }

  /** Everyone: a round came in. */
  take(m: { k: number; s: number; r: number; g?: number; l: number[] }) {
    const l: Blip[] = []; for (let i = 0; i + 5 < m.l.length; i += 6) l.push({ kind: m.l[i] as Blip['kind'], p: [m.l[i + 1], m.l[i + 2], m.l[i + 3]], id: m.l[i + 4], loud: m.l[i + 5] / 100 })
    const old = this.heard.get(m.k); this.heard.set(m.k, { k: m.k, sonar: !!m.s, range: m.r, l, at: performance.now(), ping: !!m.g }); return old
  }
  /** Is this one working? Its last round is not long ago. */
  live(k: number): Scan | null { const s = this.heard.get(k); return s && performance.now() - s.at < 2600 ? s : null }

  /** The host: a quarter of them at a time. */
  step(dt: number) {
    if ((this.t += dt) < ROUND / 4) return; this.t = 0; this.n = (this.n + 1) & 3; let i = 0
    for (const key of ['radar', 'sonar'] as const) for (const k of this.W.finds.of(key)) if ((i++ & 3) === this.n) this.look(k, key === 'sonar')
    for (const k of this.seen.keys()) if (!this.W.finds.is(k, 'radar')) this.seen.delete(k)
    for (const k of this.heard.keys()) if (!this.W.finds.at.has(k)) this.heard.delete(k)
  }
  private look(k: number, sonar: boolean) {
    const S = this.s, W = this.W, G = W.signals!, p = keyPos(k); if (!S.world.has(p[0], p[2])) return
    const v = G.read(k), c = S.meta.get(k)?.cfg ?? {}, on = v === undefined || Math.abs(v) >= 0.5; G.show(k + BUSY, on ? 100 : 0)
    if (!on || W.power.share(k) < 0.3) { this.seen.delete(k); this.heard.delete(k); G.give(k, 0, { seen: 0, way: 0, nuke: 0 }); return }
    const r = S.rigs.at(p[0], p[2]) ?? null, root = r && S.rigs.root(r), real = (q: V3): V3 => (r ? r.real(...q) : q), nose = DIR6[variantOf(S.world.get(...p)) & 7] ?? DIR6[2], me = real([p[0] + 0.5, p[1] + 0.8, p[2] + 0.5])
    const most = sonar ? SONAR : RADAR, l = sonar ? this.listen(root, real([p[0] + 0.5 + nose[0] * 0.9, p[1] + 0.5 + nose[1] * 0.9, p[2] + 0.5 + nose[2] * 0.9]), c.mode === 'ping', most) : this.sweep(root, me, most)
    if (!sonar) this.seen.set(k, new Set(l.filter((b) => b.id).map((b) => S.rigs.get(b.id)!).filter(Boolean)))
    // How near the nearest one is, and where: 0 ahead, −50 to the left, 50 to the right, 100 behind.
    let best = 1e9, way = 0; const f = root ? spin(root.O, W.drives.get(root.id)?.fwd ?? [0, 0, -1]) : [0, 0, -1]
    for (const b of l) { const d = len(sub(b.p, me)); if (d < best) { best = d; const x = b.p[0] - me[0], z = b.p[2] - me[2]; way = (Math.atan2(f[0] * z - f[2] * x, f[0] * x + f[2] * z) / Math.PI) * 100 } }
    G.give(k, l.length ? clamp(Math.round((1 - best / most) * 100), 1, 100) : 0, { seen: l.length ? 100 : 0, way: l.length ? Math.round(way) : 0, ...(sonar ? {} : { nuke: l.some((b) => b.kind === 4) ? 100 : 0 }) })
    const ping = sonar && c.mode === 'ping', msg = { t: 'blips', k, s: sonar ? 1 : 0, r: most, ...(ping ? { g: 1, at: me.map(Math.round) } : {}), l: l.flatMap((b) => [b.kind, ...b.p.map((q) => Math.round(q * 10) / 10), b.id, Math.round(b.loud * 100)]) }
    this.take(msg as Parameters<Scopes['take']>[0])
    for (const q of S.players.values()) if (Math.hypot(q.x - me[0], q.z - me[2]) < (ping ? 130 : 90)) S.tell(q, msg)
  }
  /** A radar sees what flies, drives and swims, as far as nothing stands between. */
  private sweep(own: Rig | null, me: V3, most: number): Blip[] {
    const S = this.s, l: Blip[] = [], free = (to: V3) => { const d = sub(to, me), n = len(d); return n < 3 || !raycast(S.world, ...mad(me, d, 1 / n), d[0] / n, d[1] / n, d[2] / n, n - 2.2, (q) => !SOLID[q]) } // from beside its own block
    for (const r of S.rigs) {
      if (r.parent || r === own || r.kind !== 'craft' || !r.count) continue; const m = r.middle(), d = len(sub(m, me)); if (d > most) continue
      const D = this.W.drives.get(r.id), top: V3 = [m[0], m[1] + (r.box[4] - r.box[1]) / 2, m[2]], W = waterAt(S.world, m[0], m[2], m[1], 12, 24); if (W > top[1] + 0.2) continue
      if (free(top) || free(m)) l.push({ kind: D?.afloat ? 2 : !D || D.grounded || r.still || this.low(r, m) ? 1 : 0, p: m, id: r.id, loud: 1 })
    }
    for (const q of this.W.arms?.rounds.list.values() ?? []) if (!q.still && len(sub(q.p, me)) < most && !this.W.arms!.rounds.under(q.p) && free(q.p)) l.push({ kind: 3, p: [...q.p], id: 0, loud: 1 })
    // Something this large shows from half as far again.
    for (const f of this.W.nukes?.list.values() ?? []) if (!f.wet && !(f.from && f.from === own) && len(sub(f.p, me)) < most * 1.5 && free(f.p)) l.push({ kind: 4, p: [...f.p], id: 0, loud: 1 })
    return l
  }
  /** Does it lie on the ground? */
  private low(r: Rig, m: V3) { const w = this.s.world, y = Math.floor(m[1] - (r.box[4] - r.box[1]) / 2 - 0.4), x = Math.floor(m[0]), z = Math.floor(m[2]); return !!SOLID[w.get(x, y, z)] || !!SOLID[w.get(x, y - 1, z)] }
  /** A sonar hears engines in the water. With a ping it finds silent hulls too, but everyone else hears the ping. */
  private listen(own: Rig | null, me: V3, ping: boolean, most: number): Blip[] {
    const S = this.s, A = this.W.arms!, l: Blip[] = [], now = performance.now(); if (!A.rounds.under(me)) return l
    // Your own engines drown out the others.
    const noise = own ? Math.min(1, A.heat(own, true) / 2) : 0; if (ping && own) this.loud.set(own.id, now)
    const free = (to: V3) => { const d = sub(to, me), n = len(d); return n < 3 || !raycast(S.world, ...me, d[0] / n, d[1] / n, d[2] / n, n - 1.5, (q) => !SOLID[q]) }
    for (const r of S.rigs) {
      if (r.parent || r === own || r.kind !== 'craft' || !r.count) continue; const m = r.middle(), d = len(sub(m, me)); if (d > most) continue
      const low = r.real((r.box[0] + r.box[3]) / 2, r.box[1] + 0.5, (r.box[2] + r.box[5]) / 2); if (!A.rounds.under(low)) continue
      const s = Math.min(1, A.heat(r, true)), gave = now - (this.loud.get(r.id) ?? -1e9) < 2500, at = Math.max(ping ? 1 : 0, gave ? 2 : 0, s * (1 - noise * 0.5)); if (d < most * Math.min(1, at) && at > 0.05 && free(low)) l.push({ kind: 2, p: m, id: r.id, loud: clamp(1 - d / (most * Math.min(1, at)), 0.15, 1) })
    }
    for (const q of A.rounds.list.values()) if (q.d.drive === 'p' && !q.still && A.rounds.under(q.p) && len(sub(q.p, me)) < most * (1 - noise * 0.5)) l.push({ kind: 3, p: [...q.p], id: 0, loud: 1 })
    return l
  }
  /** What a missile launched there can go after: everything the radars of the vehicle see, or those near a launcher on land. */
  marks(from: Rig | null, at: V3): Set<Rig> {
    const o = new Set<Rig>(), R = this.s.rigs
    for (const [k, l] of this.seen) { const p = keyPos(k), r = R.at(p[0], p[2]), root = r && R.root(r); if (from ? root === from || (!root && len(sub(p as V3, at)) < 60) : !root && len(sub([p[0], p[1], p[2]], at)) < 120) for (const q of l) if (R.get(q.id) === q) o.add(q) }
    return o
  }
  /** Where a machine looks and where its eye is, in the world. */
  static eye(s: Session, k: number, out = 0.5): { p: V3; d: V3; r: Rig | null } { const p = keyPos(k), r = s.rigs.at(p[0], p[2]) ?? null, n = DIR6[variantOf(s.world.get(...p)) & 7] ?? DIR6[2], c: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], q = r ? r.real(...c) : c, d = (r ? spin(r.O, n as V3) : [...n]) as V3; return { p: mad(q, d, out), d, r } }
}
