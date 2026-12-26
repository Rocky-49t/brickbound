import { B, DIR6, FLUID, SOLID } from '../content/blocks'
import { dropsOf } from '../content/survival'
import { BatchBuilder, inYard, posKey, WY } from '../engine/world'
import { add, clamp, cross, dot, len, mul, norm, spin, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { probe } from '../motion/ties'
import { F, type Player, type Session } from '../net/session'
import type { Mob } from '../sim/creatures'
import { PULL } from './barrel'
import { BLAST, FLAMES, NEAR, PUNCH, readShell, SMOKES, SPLINTERS, type Shell } from './design'
import { burnOf, fall, FISH, ROCKET, sink, thrust, towards } from './flight'
import type { Harm, Piece } from './harm'
import { worthOf } from './worth'

const R = Math.random
/** How deep below the surface a torpedo swims, unless its fuse says otherwise. */
const DEEP = 1.4
/** How long a flare burns while it sinks. */
export const FLARE = 11, SMOKE = 16
/** How a thrown block flies. */
const ROCK: Shell = { size: 1, fill: 's', fuse: 'i', at: 0, drive: 'n', guide: 'n' }
export interface Aim { o: V3; d: V3; n: number; /** Nothing is there but sky. */ sky?: boolean; at: number }
/** What a missile runs after. */
export interface Quarry { id: string; at: () => V3 | null; v: () => V3 }
export interface Round {
  id: number; key: string; d: Shell; p: V3; v: V3; /** Where its nose points. */ nose: V3; t: number; by: Player | null; name: string
  /** What it was fired from. It cannot hit that at first. */ from: Rig | null
  /** Seconds of push left. */ burn: number
  /** Strength left in a solid shot. */ punch: number
  /** Whose aim it follows, or what it is after. */ led: number; prey: Quarry | null; lost: number; look: number
  wait: number; /** A block that a blast threw out of a hole. */ rock: number; still: boolean; wet: boolean; /** Fired from a tube, so its near fuse is meant for the air. */ shot: boolean; told: number; /** How near it has come to something. */ gap: number; hits: Set<unknown>
}
/** Things that burn brightly, and clouds that hide. */
export interface Glow { id: number; p: V3; v: V3; t: number }
export interface Cloud { p: V3; r: number; t: number }
/** How far a place is from the box of something that moves. */
export function gap(r: Rig, p: V3): number { const q = r.local(...p), b = r.box; let s = 0; for (let i = 0; i < 3; i++) { const d = Math.max(b[i] - q[i], 0, q[i] - b[i + 3]); s += d * d } return Math.sqrt(s) }

/** Everything that flies and goes off, on the host. The others see the same flight, worked out from the same start. */
export class Rounds {
  list = new Map<number, Round>()
  glows: Glow[] = []
  clouds: Cloud[] = []
  aims = new Map<number, Aim>()
  private n = 1; private tellT = 0
  constructor(private s: Session, private harm: Harm) {}
  get hurts() { return this.harm }
  clear() { this.list.clear(); this.glows = []; this.clouds = []; this.aims.clear() }
  /** What weapons may do in this world. */
  get rule(): 'on' | 'creatures' | 'off' { const r = this.s.game.rules.weapons; return r === 'off' || r === 'creatures' ? r : 'on' }
  get breaks() { return this.rule === 'on' && this.harm.breaks }

  launch(key: string, p: V3, v: V3, o: { by?: Player | null; name?: string; from?: Rig | null; nose?: V3; led?: number; prey?: Quarry | null; shot?: boolean } = {}): Round | null {
    const rock = key.startsWith('rock:') ? Number(key.slice(5)) | 0 : 0, d = rock ? ROCK : readShell(key); if (!d || this.rule === 'off' || this.list.size > 240 || ![...p, ...v].every(Number.isFinite)) return null
    const l = len(v), r: Round = { id: this.n++, key, d, p: [...p], v: [...v], nose: o.nose ? norm(o.nose) : l > 0.1 ? mul(v, 1 / l) : [0, -1, 0], t: 0, by: o.by ?? null, name: o.name ?? o.by?.name ?? '', from: o.from ?? null, rock, burn: burnOf(d), punch: rock ? 30 : PUNCH[d.size], led: o.led ?? 0, prey: o.prey ?? null, lost: 0, look: 0, wait: 0, still: false, wet: false, shot: !!o.shot, told: 0, gap: 99, hits: new Set() }
    this.list.set(r.id, r); const f = (n: number) => Math.round(n * 1000) / 1000
    this.s.all({ t: 'round', id: r.id, d: key, p: r.p.map(f), v: r.v.map(f), n: r.nose.map(f), by: r.by?.pid ?? 0, ...(r.shot ? { c: 1 } : {}) })
    return r
  }
  /** Places around which the land has to be there, because something is on its way to them. */
  far(): V3[] { const l: V3[] = []; for (const r of this.list.values()) if (!r.still && !r.d.drive.includes('p')) l.push(add(r.p, mul(r.v, r.wait ? 0.3 : 1.2))); return l }
  dry(p: V3) { return this.s.rigs.size > 0 && this.s.works.dry(...p) }
  /** Is this place under water, and not inside a hull? */
  under(p: V3) { return FLUID[this.s.world.get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]))] === 1 && !this.dry(p) }

  step(dt: number) {
    for (const g of this.glows) { g.t -= dt; sink(g, dt); const q = add(g.p, mul(g.v, dt)); if (!SOLID[this.s.world.get(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2]))]) g.p = q; else g.v = [0, 0, 0] }
    for (const c of this.clouds) c.t -= dt
    this.glows = this.glows.filter((g) => g.t > 0); this.clouds = this.clouds.filter((c) => c.t > 0)
    if (!this.list.size) return
    for (const r of [...this.list.values()]) for (let left = Math.min(dt, 0.25); left > 1e-4 && this.list.has(r.id); left -= 0.05) this.move(r, Math.min(left, 0.05))
    if ((this.tellT += dt) >= 0.125) { this.tellT = 0; const l: number[] = []; for (const r of this.list.values()) if (r.told) { l.push(r.id, ...r.p.map((n) => Math.round(n * 100) / 100), ...r.v.map((n) => Math.round(n * 100) / 100)); if (r.told < 2) r.told = 0 } if (l.length) this.s.all({ t: 'rounds', l }) }
  }
  /** Where a guided round wants to go. */
  private goal(r: Round): V3 | null {
    if (r.d.guide === 'a') { const a = this.aims.get(r.led); if (!a || performance.now() - a.at > 1500) return null; const t = clamp(dot(sub(r.p, a.o), a.d) + 24, 0, a.n); return add(a.o, mul(a.d, t)) }
    const q = r.prey?.at(); if (!q) return null
    // It aims ahead of what moves.
    const far = len(sub(q, r.p)), v = r.prey!.v(); return add(q, mul(v, Math.min(2.5, far / Math.max(8, len(r.v))) * 0.85))
  }
  /** What a seeker sees right now. Filled in by whoever knows where things are. */
  seek: (r: Round) => void = () => {}
  private move(r: Round, dt: number) {
    const S = this.s, w = S.world, k = r.d.size, was = r.wet; r.t += dt
    if (r.still) { this.lie(r); return }
    r.wet = this.under(r.p); r.told = 0
    if (r.wet !== was) { const v = Math.abs(r.v[1]) + len(r.v) * 0.2; if (v > 2) S.all({ t: 'splash', x: r.p[0], y: r.p[1], z: r.p[2], n: Math.min(3, 0.6 + k * 0.5 + v / 60) }) }
    if (r.d.drive === 'p' && r.wet) this.swim(r, dt)
    else if (r.d.drive === 'r' && r.burn > 0) {
      const led = r.d.guide !== 'n'
      if (led && r.t > 0.25) { if ((r.look -= dt) <= 0) { r.look = 0.15; if (r.d.guide !== 'a') this.seek(r) } const g = this.goal(r); if (g) { r.nose = towards(r.nose, norm(sub(g, r.p)), (ROCKET.turn[k] * Math.PI * dt) / 180); r.lost = 0 } else r.lost += dt }
      thrust(r, dt, r.wet)
      r.told = led ? 2 : 0
    } else {
      fall(r, dt, r.wet)
    }
    const l = len(r.v) * dt; if (r.t > 90 || r.p[1] < -8) return this.spent(r)
    if (l < 1e-6) return
    const next = add(r.p, mul(r.v, dt)); if (!w.inside(Math.floor(next[0]), 8, Math.floor(next[2]))) return this.spent(r)
    if (!w.has(Math.floor(next[0]), Math.floor(next[2]))) { r.wait += dt; r.told = 2; if (r.wait > 4) this.spent(r); return }
    if (r.wait) { r.wait = 0; r.told = 2 }
    this.fuse(r); if (!this.list.has(r.id)) return
    this.fly(r, mul(r.v, 1 / len(r.v)), l)
  }
  /** Goes on by `l` and looks what is in the way. */
  private fly(r: Round, d: V3, l: number) {
    const S = this.s, w = S.world
    for (let n = 0; n < 24 && l > 1e-4; n++) {
      const h = probe(w, S.rigs, r.p, d, l, (q) => !SOLID[q], r.t < 0.35 ? r.from : null); let best = h ? h.dist : l, who: Player | Mob | null = null
      const test = (o: { x: number; y: number; z: number }, q: number, tall: number) => { let a = 0, b = best; for (let i = 0; i < 3; i++) { const p = r.p[i], v = d[i], lo = [o.x - q, o.y - 0.1, o.z - q][i], hi = [o.x + q, o.y + tall + 0.1, o.z + q][i]; if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) return false; continue } let t0 = (lo - p) / v, t1 = (hi - p) / v; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return false } best = a; return true }
      if (S.sim) for (const m of S.sim.mobs.list.values()) if (m.def.gait !== 'none' && !r.hits.has(m) && Math.abs(m.x - r.p[0]) < l + 3 && Math.abs(m.z - r.p[2]) < l + 3 && test(m, m.w / 2 + 0.2, m.h)) who = m
      if (this.rule === 'on') for (const p of S.players.values()) if ((p !== r.by || r.t > 0.5) && !r.hits.has(p) && !(p.flags & (F.hidden | F.dead | F.editor)) && test(p, 0.45, 1.8)) who = p
      const wet = !r.wet && !r.still ? this.surface(r.p, d, best) : -1
      if (wet >= 0 && r.d.drive !== 'p' && r.d.fuse === 'i' && r.d.fill !== 's' && len(r.v) > 9) { r.p = add(r.p, mul(d, wet + 0.6)); return this.burst(r) }
      r.p = add(r.p, mul(d, best)); l -= best
      if (who) { if (this.meet(r, who, d)) return; continue }
      if (!h) return
      if (r.d.fill === 's') { if (!this.punch(r, h, d)) return; l *= 0.9; continue }
      if (r.d.fuse === 't' || (r.d.fuse === 'n' && r.d.drive === 'n' && !r.shot)) return this.bounce(r, h, d)
      r.p = add(r.p, mul(d, -0.12)); return this.burst(r, inYard(h.x) ? S.rigs.at(h.x, h.z) : null)
    }
  }
  /** How far along a line water begins, or −1. */
  private surface(o: V3, d: V3, l: number): number { if (d[1] > 0 && l < 8) return -1; for (let t = 0; t <= l; t += 0.4) { const p = add(o, mul(d, t)); if (this.under(p)) return Math.max(0, t - 0.3) } return -1 }
  /** Hits somebody. Says whether that was the end of it. */
  private meet(r: Round, who: Player | Mob, d: V3): boolean {
    const v = len(r.v), n = Math.max(1, Math.round((r.d.fill === 's' ? [12, 24, 44][r.d.size] : [4, 7, 12][r.d.size]) * Math.min(1.3, v / 50))), h = Math.hypot(d[0], d[2]) || 1, S = this.s; r.hits.add(who)
    if ('def' in who) S.sim!.mobs.strike(who, n, { by: r.by ? { p: r.by } : null, kx: d[0] / h, kz: d[2] / h, kb: 1, kind: 'arrow' })
    else if (!r.by || r.by === who || S.sim?.pvp) S.tell(who, { t: 'hurt', n, kind: 'shot', by: r.name || undefined, kx: d[0] / h, kz: d[2] / h, kb: 1, from: [r.p[0] - d[0] * 4, r.p[2] - d[2] * 4] })
    if (r.d.fill === 's') return false
    if (r.d.fuse === 't') { r.v = mul(r.v, -0.15); r.told = 1; return true }
    this.burst(r); return true
  }
  /** A solid shot goes through what it can break. Says whether it goes on. */
  private punch(r: Round, h: { x: number; y: number; z: number; state: number }, d: V3): boolean {
    const S = this.s, w = S.world, cell: V3 = [h.x, h.y, h.z], s = w.get(...cell), E = r.punch * clamp((len(r.v) / 50) ** 1.5, 0.15, 1.8), left = this.harm.left(cell, s), l: Piece[] = []
    const real = (p: V3) => { const g = inYard(p[0]) ? S.rigs.at(p[0], p[2]) : null; return g ? g.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) : p }
    const go = this.breaks && E > left, q = real(cell); S.all({ t: 'puff', x: r.p[0], y: r.p[1], z: r.p[2], k: 'hit', s, n: r.d.size })
    if (this.breaks) {
      if (go) l.push([cell, s]); else if (this.harm.strike(cell, s, E, true)) l.push([cell, s])
      // The larger ones tear a wider hole.
      if (r.d.size) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const p: V3 = [cell[0] + i, cell[1] + j, cell[2] + k], u = w.get(...p); if ((i || j || k) && Math.abs(i) + Math.abs(j) + Math.abs(k) <= r.d.size && u && !FLUID[u] && SOLID[u] && this.harm.strike(p, u, E * (r.d.size === 2 ? 0.35 : 0.15), true)) l.push([p, u]) }
      if (inYard(cell[0])) { const g = S.rigs.at(cell[0], cell[2]); if (g) this.harm.kick(g, mul(d, r.punch * len(r.v) * 0.6), q, 6) }
    }
    if (l.length) this.harm.tear(l, { by: r.name, v: 16 })
    if (!go) { this.spent(r); return false }
    const keep = Math.max(0, 1 - (left + 6) / E); r.punch *= keep ** 0.5; r.v = mul(r.v, keep ** 0.33); r.told = 1; r.from = null
    if (len(r.v) < 6) { this.spent(r); return false }
    return true
  }
  private bounce(r: Round, h: { dir: number; x: number; z: number }, d: V3) {
    const S = this.s, g = inYard(h.x) ? S.rigs.at(h.x, h.z) : null, f = [...DIR6[h.dir]] as V3, n: V3 = g ? spin(g.O, f) : f, v = dot(r.v, n); r.told = 1
    r.p = add(add(r.p, mul(d, -0.05)), mul(n, 0.08)); r.v = mul(add(r.v, mul(n, -v * 1.38)), 0.72); r.v = mul(r.v, Math.abs(v) > 3 ? 1 : 0.6)
    if (n[1] > 0.6 && Math.abs(v) < 2.8 && len(r.v) < 2.5) { r.v = [0, 0, 0]; r.still = true }
    else if (Math.abs(v) > 4) S.all({ t: 'puff', x: r.p[0], y: r.p[1], z: r.p[2], k: 'clink' })
  }
  /** Lies about until its time comes. A mine becomes a block, so that it is still there tomorrow. */
  private lie(r: Round) {
    const S = this.s, w = S.world, X = Math.floor(r.p[0]), Y = Math.floor(r.p[1]), Z = Math.floor(r.p[2])
    if (r.d.fuse === 'n') {
      if (!SOLID[w.get(X, Y, Z)] && SOLID[w.get(X, Y - 1, Z)] && this.breaks) { this.list.delete(r.id); S.all({ t: 'spent', id: r.id }); const b = new BatchBuilder(w); b.set(X, Y, Z, B.shell | 2); S.worldEdit(b.build(w)); S.worldMeta([[posKey(X, Y, Z), { shell: r.key, text: r.name }]]); return }
      this.fuse(r); return
    }
    this.fuse(r); if (!this.list.has(r.id)) return
    if (!probe(w, S.rigs, r.p, [0, -1, 0], 0.4, (q) => !SOLID[q])) { r.still = false; r.told = 1 }
  }
  /** Is it time to go off? */
  private fuse(r: Round) {
    const S = this.s, d = r.d
    if (d.fuse === 't') { if (r.t >= d.at) this.burst(r); return }
    if (d.fuse === 'a' && d.drive !== 'p') {
      if (r.wet) { let n = 0; while (n < d.at + 1 && this.under([r.p[0], r.p[1] + n + 0.5, r.p[2]])) n++; if (n >= d.at) this.burst(r) }
      else if (r.v[1] < 0 && r.t > 0.3) { const h = probe(S.world, S.rigs, r.p, [0, -1, 0], d.at, (q) => !SOLID[q] && FLUID[q] !== 1, r.t < 0.6 ? r.from : null); if (h && !(FLUID[h.state] && this.deep(h))) this.burst(r) }
      return
    }
    if (d.fuse !== 'n' || r.t <= 0.35) return
    const n = this.closest(r.p, NEAR[d.size], r.from, r.by, r.d.drive === 'n' && !r.shot); if (n === Infinity) { if (r.gap < 99) this.burst(r); return }
    // It goes off where it is closest, not as soon as it comes near.
    if (r.still || n > r.gap - 0.02 || n < 0.4) this.burst(r); else r.gap = n
  }
  /** Something meant to go off at a depth passes through the surface, if the water is deep enough. */
  private deep(h: { x: number; y: number; z: number }) { let n = 0; while (n < 3 && FLUID[this.s.world.get(h.x, h.y - n, h.z)] === 1) n++; return n >= 3 }
  /** Is anybody or anything near enough to set off a near fuse? */
  close(p: V3, far: number, but: Rig | null, by: Player | null, mine = false) { return this.closest(p, far, but, by, mine) < Infinity }
  closest(p: V3, far: number, but: Rig | null, by: Player | null, mine = false): number {
    const S = this.s; let best = Infinity; const see = (n: number) => { if (n < far && n < best) best = n }
    if (S.sim) for (const m of S.sim.mobs.list.values()) if (m.def.gait !== 'none' && (m.def.mood === 'hostile' || !mine)) see(Math.hypot(m.x - p[0], m.y + m.h / 2 - p[1], m.z - p[2]))
    if (this.rule !== 'on') return best
    for (const q of S.players.values()) if (q !== by && !(q.flags & (F.hidden | F.dead | F.editor))) see(Math.hypot(q.x - p[0], q.y + 0.9 - p[1], q.z - p[2]))
    for (const g of S.rigs) if (!g.parent && g !== but && g.kind === 'craft' && S.rigs.of(g).n && len(sub(g.middle(), p)) < g.radius + far && (!mine || len(g.v) > 0.4 || g.live.driver)) see(gap(g, p))
    return best
  }
  private swim(r: Round, dt: number) {
    r.burn -= dt; r.told = 2; const k = r.d.size, w = this.s.world
    if (r.burn <= 0) { r.told = 1; r.v[1] = Math.max(-3, r.v[1] - 6 * dt); r.v[0] *= 1 - dt; r.v[2] *= 1 - dt; return }
    if ((r.look -= dt) <= 0) { r.look = 0.25; if (r.d.guide === 's') this.seek(r) }
    let y = Math.floor(r.p[1]); while (y < WY - 1 && FLUID[w.get(Math.floor(r.p[0]), y + 1, Math.floor(r.p[2]))] === 1) y++
    const deep = y + 0.9 - (r.d.fuse === 'a' ? r.d.at : DEEP), g = this.goal(r); let flat = norm([r.nose[0], 0, r.nose[2]] as V3); if (len(flat) < 0.5) flat = [0, 0, -1]
    if (g) { const q: V3 = [g[0] - r.p[0], 0, g[2] - r.p[2]]; if (len(q) > 1) flat = towards(flat, norm(q), (FISH.turn[k] * Math.PI * dt) / 180) }
    r.nose = flat; const top = FISH.top[k], v = Math.min(top, Math.hypot(r.v[0], r.v[2]) + 14 * dt), was = Math.hypot(r.v[0], r.v[2]) > top ? Math.hypot(r.v[0], r.v[2]) * (1 - dt * 1.5) : v
    r.v = [flat[0] * was, clamp((deep - r.p[1]) * 2.2, -4, 4), flat[2] * was]
  }
  private spent(r: Round) { this.list.delete(r.id); if (r.rock) for (const [id, n] of dropsOf(r.rock, {})) this.s.spill(id, n, r.p[0], r.p[1], r.p[2]); this.s.all({ t: 'spent', id: r.id }) }
  /** Goes off. */
  burst(r: Round, on: Rig | null = null) { this.spent(r); this.goOff(r.d, r.p, r.name, r.v, on) }
  /** A block that closes a hole with a blast behind it is thrown out of it. That is how the first cannons came about, and it works about as well. */
  thrown(p: V3, power: number, by: string): number[] {
    const w = this.s.world, o = p.map(Math.floor) as V3, out: number[] = [], stone = (q: V3) => { const s = w.get(...q); return !!s && !!SOLID[s] && !FLUID[s] }
    for (const d of DIR6) {
      const at = (i: number): V3 => [o[0] + d[0] * i, o[1] + d[1] * i, o[2] + d[2] * i], shut = (i: number) => DIR6.every((e) => e[0] * d[0] + e[1] * d[1] + e[2] * d[2] !== 0 || stone([at(i)[0] + e[0], at(i)[1] + e[1], at(i)[2] + e[2]]))
      let i = 1; while (i < 3 && !w.get(...at(i))) i++
      const c = at(i), s = w.get(...c); if (!stone(c) || !shut(i) || worthOf(s).res > 40 || stone(at(i + 1))) continue
      let n = 0; while (n < 5 && !stone(at(i + 1 + n)) && shut(i + 1 + n)) n++
      const v = (9 + power * 3 + n * 4) * (0.8 + R() * 0.4), f = () => (R() - 0.5) * 0.24 / (1 + n * 0.5)
      this.launch('rock:' + s, [c[0] + 0.5 + d[0] * 0.6, c[1] + 0.5 + d[1] * 0.6, c[2] + 0.5 + d[2] * 0.6], [(d[0] + f()) * v, (d[1] + f() + (d[1] ? 0 : 0.12)) * v, (d[2] + f()) * v], { name: by }); out.push(posKey(...c))
    }
    return out
  }
  goOff(d: Shell, p: V3, name: string, v: V3 = [0, 0, 0], _on: Rig | null = null) {
    const S = this.s, k = d.size, spare = this.rule === 'creatures' || (!!name && [...S.players.values()].some((q) => q.name === name) && S.sim?.pvp === false), wet = this.under(p)
    if (wet) S.all({ t: 'splash', x: p[0], y: p[1], z: p[2], n: 2 + k * 1.5, up: 1 })
    if (d.fill === 'b') this.harm.blast(...p, BLAST[k], { by: name, breaks: this.breaks, share: 0.6, spare, push: wet ? 1.8 : 1 })
    else if (d.fill === 'f') { this.harm.blast(...p, BLAST[k] * 0.45, { by: name, breaks: this.breaks, share: 0.6, spare }); if (!wet) this.harm.ignite(p, FLAMES[k]) }
    else if (d.fill === 'r') this.splinter(p, SPLINTERS[k], [13, 18, 27][k], name, spare)
    else if (d.fill === 'k') { this.clouds.push({ p: [...p], r: SMOKES[k], t: SMOKE }); S.all({ t: 'cloud', x: p[0], y: p[1], z: p[2], r: SMOKES[k], s: SMOKE }) }
    else if (d.fill === 'g') { const g: Glow = { id: this.n++, p: [...p], v: mul(v, 0.35), t: FLARE + k * 5 }; this.glows.push(g); S.all({ t: 'flare', id: g.id, p: g.p.map((n) => Math.round(n * 100) / 100), v: g.v.map((n) => Math.round(n * 100) / 100), s: g.t, n: k }) }
    else S.all({ t: 'puff', x: p[0], y: p[1], z: p[2], k: 'clink' })
  }
  /** Splinters fly everywhere, but not through walls. */
  private splinter(p: V3, far: number, n: number, name: string, spare: boolean) {
    const S = this.s, w = S.world; S.all({ t: 'splinters', x: p[0], y: p[1], z: p[2], r: far })
    const at = (x: number, y: number, z: number) => { const d: V3 = [x - p[0], y - p[1], z - p[2]], l = len(d); return l > far || probe(w, S.rigs, p, mul(d, 1 / (l || 1)), l, (q) => !SOLID[q]) ? 0 : Math.round(n * (1 - (l / far) ** 1.5 * 0.85)) }
    if (S.sim) { for (const m of [...S.sim.mobs.list.values()]) { const q = at(m.x, m.y + m.h / 2, m.z), h = Math.hypot(m.x - p[0], m.z - p[2]) || 1; if (q > 0) S.sim.mobs.strike(m, q, { kx: (m.x - p[0]) / h, kz: (m.z - p[2]) / h, kb: 0.4, kind: 'arrow' }) } S.sim.mobs.noise(...p, 32, true) }
    if (!spare) for (const q of S.players.values()) if (!(q.flags & (F.hidden | F.dead | F.editor))) { const c = at(q.x, q.y + 1, q.z), h = Math.hypot(q.x - p[0], q.z - p[2]) || 1; if (c > 0) S.tell(q, { t: 'hurt', n: c, kind: 'shot', by: name || undefined, kx: (q.x - p[0]) / h, kz: (q.z - p[2]) / h, kb: 0.4, from: [p[0], p[2]] }) }
  }
  /** Can one see from here to there? Smoke is in the way, and so are hills. */
  clear2(a: V3, b: V3, but: Rig | null = null, too: Rig | null = null): boolean {
    const d = sub(b, a), l = len(d); if (l < 0.5) return true; const u = mul(d, 1 / l)
    for (const c of this.clouds) { const t = clamp(dot(sub(c.p, a), u), 0, l); if (len(sub(add(a, mul(u, t)), c.p)) < c.r * 0.85) return false }
    const S = this.s, h = probe(S.world, S.rigs, a, u, l, (q) => !SOLID[q], but); if (!h || h.dist > l - 1.5) return true
    const g = inYard(h.x) ? S.rigs.at(h.x, h.z) : null; return !!g && !!too && S.rigs.root(g) === too
  }
}
