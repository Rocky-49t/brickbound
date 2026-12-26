import { defOf, SOLID } from '../content/blocks'
import { inYard, WY } from '../engine/world'
import { add, cross, dot, len, mul, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { probe } from '../motion/ties'
import { F, type Player, type Session } from '../net/session'
import type { Mob } from '../sim/creatures'
import { DROPS, fades, pellet, rays, SPREAD, type Cal, type Load, type Stats } from './guns'
import type { Piece } from './harm'
import type { Rounds } from './rounds'
import { worthOf } from './worth'

/** What a bullet does to a block, and how stout a wall a piercing one goes through. */
const WEARS = [0.9, 2, 7, 0.5] as const, PASS = [13, 24, 48, 0] as const
interface Bullet { p: V3; v: V3; o: V3; dmg: number; cal: Cal; load: Load; by: Player | null; name: string; from: Rig | null; t: number; pass: number; hits: Set<unknown>; shot: Shot }
/** Everything that belongs to one pull of the trigger, so that eight pellets count as one hit. */
interface Shot { may: boolean; hurt: Map<Player | Mob, { n: number; head: boolean; d: V3; at: V3 }>; left: number }

/** Bullets are many and small, so they have a list of their own. Everybody draws them; the host alone knows what they hit. */
export class Bullets {
  list: Bullet[] = []
  private marks: number[] = []
  constructor(private s: Session, private rounds: Rounds) {}
  clear() { this.list = []; this.marks = [] }
  /** Fires what one shot sends out. `seed` decides how pellets spread, the same for everyone who draws them. */
  fire(o: V3, d: V3, s: Stats, load: Load, x: { by: Player | null; name: string; from: Rig | null; carried?: V3; seed: number; wide?: number; may?: boolean; quiet?: boolean; hand?: boolean; /** How far behind `o` the barrel ends, for the flash. */ back?: number }) {
    if (s.cal === null || this.list.length > 600) return
    const S = this.s, l = rays(d, s.shots, s.shots > 1 ? Math.max(SPREAD, x.wide ?? 0) : x.wide ?? 0, x.seed), shot: Shot = { may: x.may !== false, hurt: new Map(), left: l.length }, dmg = pellet(s) * { s: 1, p: 0.85, f: 0.9, t: 1 }[load], c = x.carried ?? [0, 0, 0]
    for (const q of l) this.list.push({ p: [...o], v: add(mul(q, s.speed), c), o: [...o], dmg, cal: s.cal, load, by: x.by, name: x.name, from: x.from, t: 0, pass: load === 'p' ? PASS[s.cal] : 3.2, hits: new Set(), shot })
    const f = (n: number) => Math.round(n * 1000) / 1000, m = { t: 'shot', x: f(o[0]), y: f(o[1]), z: f(o[2]), d: d.map(f), c: s.cal, l: load, n: s.shots, w: f(x.wide ?? 0), v: Math.round(s.speed), s: x.seed, by: x.by?.pid ?? 0, ...(x.quiet ? { q: 1 } : {}), ...(x.hand ? { h: 1 } : {}), ...((x.back ?? 0) > 0.05 ? { b: f(x.back!) } : {}), ...(len(c) > 3 ? { m: c.map((n) => Math.round(n * 10) / 10) } : {}) }
    S.all(m); S.sim?.mobs.noise(...o, s.loud, s.loud > 20)
  }
  step(dt: number) {
    if (this.list.length) {
      for (let left = Math.min(dt, 0.25); left > 1e-4; left -= 0.05) { const h = Math.min(left, 0.05), was = this.list; this.list = []; const on: Bullet[] = []; for (const b of was) if (this.move(b, h)) on.push(b); this.list = [...on, ...this.list] }
    }
    if (this.marks.length) { this.s.all({ t: 'hits', l: this.marks }); this.marks = [] }
  }
  private move(b: Bullet, dt: number): boolean {
    const w = this.s.world; b.t += dt; b.v[1] -= DROPS * dt; if (this.rounds.under(b.p)) { b.v = mul(b.v, 0.4); b.dmg *= 0.5 }
    const l = len(b.v) * dt, end = b.p[0] + b.v[0] * dt, far = b.p[2] + b.v[2] * dt
    const on = b.t < 3.2 && l > 0.6 && b.p[1] > -4 && b.p[1] < WY + 160 && w.has(Math.floor(end), Math.floor(far)) && w.inside(Math.floor(end), 8, Math.floor(far)) && this.fly(b, mul(b.v, 1 / len(b.v)), l)
    if (!on && !--b.shot.left) this.done(b); else if (!on) void 0
    return on
  }
  /** Goes on by `l`. Says whether it is still going. */
  private fly(b: Bullet, d: V3, l: number): boolean {
    const S = this.s, w = S.world
    for (let n = 0; n < 8 && l > 1e-3; n++) {
      const h = probe(w, S.rigs, b.p, d, l, (q) => !SOLID[q], b.t < 0.12 ? b.from : null), reach = h ? h.dist : l, hit = this.meets(b, d, reach)
      // A shell in the air can be shot down.
      if (this.rounds.list.size) for (const r of this.rounds.list.values()) { if (r.rock || r.still || r.by === b.by && b.by) continue; const t = dot(sub(r.p, b.p), d); if (t < 0 || t > (hit?.at ?? reach) || len(cross(sub(r.p, b.p), d)) > 0.55 + r.d.size * 0.35) continue; this.rounds.burst(r); return false }
      const N = S.works.nukes; if (N?.list.size) for (const f of N.list.values()) { const t = dot(sub(f.p, b.p), d); if (f.t < 0.5 || t < 0 || t > (hit?.at ?? reach) || len(cross(sub(f.p, b.p), d)) > 1) continue; N.hit(f, b.dmg, b.name); return false }
      if (hit) {
        const far = len(sub(add(b.p, mul(d, hit.at)), b.o)), k = fades(b.cal, far), who = hit.who, e = b.shot.hurt.get(who), n1 = b.dmg * k * (hit.head ? 1.7 : 1)
        if (e) { e.n += n1; e.head ||= hit.head } else b.shot.hurt.set(who, { n: n1, head: hit.head, d, at: add(b.p, mul(d, hit.at)) }); b.hits.add(who)
        if (b.shot.left <= 1 || b.shot.hurt.size > 3) this.land(b)
        if (b.load !== 'p' && b.cal !== 2) return false
        b.dmg *= 0.6; b.p = add(b.p, mul(d, hit.at + 0.05)); l -= hit.at; continue
      }
      b.p = add(b.p, mul(d, reach)); l -= reach; if (!h) return true
      if (!this.wall(b, h, d)) return false
      // Out of the block on its other side.
      const r = inYard(h.x) ? S.rigs.at(h.x, h.z) ?? null : null; for (let i = 0; i < 24; i++) { b.p = add(b.p, mul(d, 0.08)); l -= 0.08; const q = r ? r.local(...b.p) : b.p; if (Math.floor(q[0]) !== h.x || Math.floor(q[1]) !== h.y || Math.floor(q[2]) !== h.z) break }
      l *= 0.8; b.v = mul(b.v, 0.8); b.dmg *= 0.7
    }
    return l <= 1e-3
  }
  /** Who is in the way first? */
  private meets(b: Bullet, d: V3, reach: number): { who: Player | Mob; at: number; head: boolean } | null {
    const S = this.s; let best = reach, who: Player | Mob | null = null, head = false
    const test = (x: number, y: number, z: number, q: number, tall: number): number => { let a = 0, e = best; for (let i = 0; i < 3; i++) { const p = b.p[i], v = d[i], lo = [x - q, y, z - q][i], hi = [x + q, y + tall, z + q][i]; if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) return -1; continue } let t0 = (lo - p) / v, t1 = (hi - p) / v; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); e = Math.min(e, t1); if (a > e) return -1 } return a }
    if (S.sim) for (const m of S.sim.mobs.list.values()) { if (m.def.gait === 'none' || b.hits.has(m) || Math.abs(m.x - b.p[0]) > reach + 3 || Math.abs(m.z - b.p[2]) > reach + 3) continue; const t = test(m.x, m.y, m.z, m.w / 2 + 0.06, m.h + 0.05); if (t >= 0) { best = t; who = m; head = b.p[1] + d[1] * t > m.y + m.h * 0.8 && m.h > 1.2 } }
    if (this.rounds.rule === 'on') for (const p of S.players.values()) {
      if (p === b.by || b.hits.has(p) || p.flags & (F.hidden | F.dead | F.editor) || (b.by && S.sim?.pvp === false)) continue
      const tall = (p.flags & F.crouch ? 1.45 : 1.8) * p.size, t = test(p.x, p.y, p.z, 0.33 * p.size, tall); if (t >= 0) { best = t; who = p; head = b.p[1] + d[1] * t > p.y + tall * 0.79 }
    }
    return who && { who, at: best, head }
  }
  private done(b: Bullet) { this.land(b) }
  /** Tells everyone hit by a shot what it did. */
  private land(b: Bullet) {
    const S = this.s; for (const [who, e] of b.shot.hurt) {
      const h = Math.hypot(e.d[0], e.d[2]) || 1, n = Math.max(0.5, Math.round(e.n * 10) / 10), kb = [0.1, 0.18, 0.5, 0.6][b.cal], fire = b.load === 'f' ? { fire: 3 } : {}; let dead = false
      if ('def' in who) { who.hurtT = 0; S.sim!.mobs.strike(who, n, { by: b.by ? { p: b.by } : null, kx: e.d[0] / h, kz: e.d[2] / h, kb, kind: 'shot', ...fire }); dead = !S.sim!.mobs.list.has(who.id) || who.hp <= 0 }
      else S.tell(who, { t: 'hurt', n, kind: 'shot', by: b.name || undefined, kx: e.d[0] / h, kz: e.d[2] / h, kb, from: [e.at[0] - e.d[0] * 4, e.at[2] - e.d[2] * 4], ...(b.load === 'p' ? { pierce: 1 } : {}), ...fire })
      if (b.by) S.tell(b.by, { t: 'mark', ...(e.head ? { h: 1 } : {}), ...(dead ? { k: 1 } : {}) })
    }
    b.shot.hurt.clear()
  }
  /** Hits a block. Says whether it goes on behind it. */
  private wall(b: Bullet, h: { x: number; y: number; z: number; state: number }, d: V3): boolean {
    const S = this.s, H = this.rounds.hurts, cell: V3 = [h.x, h.y, h.z], s = h.state, W = worthOf(s), brittle = /glass|crystal|ceramic/.test(defOf(s).sound), k = fades(b.cal, len(sub(b.p, b.o))), l: Piece[] = []
    if (this.marks.length < 200) this.marks.push(Math.round(b.p[0] * 20) / 20, Math.round(b.p[1] * 20) / 20, Math.round(b.p[2] * 20) / 20, s, b.cal)
    const may = b.shot.may && this.rounds.breaks, goes = W.hp <= b.pass
    if (may && H.strike(cell, s, WEARS[b.cal] * k * (brittle ? 5 : 1) * (b.load === 'p' ? 1.6 : 1), b.load === 'p')) l.push([cell, s])
    if (l.length) H.tear(l, { by: b.name, v: 5, share: 1 })
    if (may && b.load === 'f' && Math.random() < 0.3 && S.sim && S.game.rules.fire !== false) { S.sim.blaze.light(Math.floor(b.p[0] - d[0] * 0.3), Math.floor(b.p[1] - d[1] * 0.3), Math.floor(b.p[2] - d[2] * 0.3)); if (inYard(cell[0])) S.sim.blaze.light(cell[0], cell[1] + 1, cell[2]); S.sim.flush() }
    if (!goes) return false
    b.pass -= W.hp; return true
  }
}
