import { BOXES, defOf, FLUID, SOLID } from '../content/blocks'
import { BatchBuilder, forBatch, inYard, keyPos, posKey, type Batch } from '../engine/world'
import { len, spin, sub, unspin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { probe } from '../motion/ties'
import type { Meta, Slots } from '../net/codec'
import { F, type Session } from '../net/session'
import { TANK } from '../works/power'
import { BLAST, FLAMES, readShell } from './design'
import { worthOf } from './worth'

/** A cell, in the land or in the yard, with what stands there. */
export type Piece = [V3, number]
export interface Blast { by?: string; /** May it break anything? */ breaks: boolean; /** How much of what it breaks can be picked up. */ share?: number; /** Leaves players alone. */ spare?: boolean; /** Pushes harder than its size says. */ push?: number }
const R = Math.random
/** Wear on the land is forgotten after this long. A vehicle stays the way it is until somebody mends it. */
const FADE = 90
const own = (m: Meta) => Object.keys(m).length

/** Keeps count of what every block has taken, and does what blasts do. Only the host has one. */
export class Harm {
  /** Share of what a block can take that is gone, when it was last hit, and what kind of block it is. */
  private worn = new Map<number, { f: number; t: number; d: string }>()
  private told = new Set<number>()
  private t = 0; private tellT = 0; private fadeT = 0
  private soon: { t: number; f: () => void }[] = []
  constructor(private s: Session) {}
  load() { this.worn.clear(); this.told.clear(); this.soon = []; for (const [k, m] of this.s.meta) if (m.hurt && !inYard(keyPos(k)[0])) this.worn.set(k, { f: m.hurt / 10, t: this.t, d: this.kind(k) }) }
  private kind(k: number) { return defOf(this.s.world.get(...keyPos(k))).key }
  /** A new block in the place of a worn one is whole. */
  change(b: Batch) { if (this.worn.size) forBatch(b, (x, y, z, s) => { const k = posKey(x, y, z), q = this.worn.get(k); if (q && q.d !== defOf(s).key) { this.worn.delete(k); this.told.add(k) } }) }
  later(t: number, f: () => void) { if (this.soon.length < 400) this.soon.push({ t: this.t + t, f }) }
  step(dt: number) {
    this.t += dt
    if (this.soon.length) { const now = this.soon.filter((q) => q.t <= this.t); if (now.length) { this.soon = this.soon.filter((q) => q.t > this.t); for (const q of now) q.f() } }
    if ((this.tellT += dt) > 0.15) { this.tellT = 0; this.tell() }
    if ((this.fadeT += dt) > 5) { this.fadeT = 0; for (const [k, q] of this.worn) if (this.t - q.t > FADE) { if (!inYard(keyPos(k)[0])) { q.f = 0; this.told.add(k) } this.worn.delete(k) } }
  }
  /** Cracks are only told when they look different. */
  private tell() {
    if (!this.told.size) return
    const l: [number, Meta | null][] = []
    for (const k of this.told) {
      const p = keyPos(k), m = this.s.meta.get(k) ?? {}, n = this.s.world.get(...p) ? Math.min(9, Math.floor((this.worn.get(k)?.f ?? 0) * 10)) : 0; if ((m.hurt ?? 0) === n) continue
      const { hurt: _, ...o } = m; if (n) (o as Meta).hurt = n; l.push([k, own(o) ? o : null])
    }
    this.told.clear(); if (l.length) this.s.worldMeta(l)
  }

  // ------------------------------------------------------------ single hits
  part(k: number) { return this.worn.get(k)?.f ?? (this.s.meta.get(k)?.hurt ?? 0) / 10 }
  /** Can nothing break it? */
  private never(p: V3, s: number) { return worthOf(s).hp === Infinity || (defOf(s).key === 'grave' && !!this.s.meta.get(posKey(...p))?.items) }
  /** Points it can still take. */
  left(p: V3, s: number) { return this.never(p, s) ? Infinity : worthOf(s).hp * (1 - this.part(posKey(...p))) }
  /** One hit on a block. Says whether it broke; taking it away is left to `tear`, which takes many at once. */
  strike(p: V3, s: number, n: number, pierce = false): boolean {
    const w = worthOf(s), a = pierce ? n : n - w.armor; if (!s || FLUID[s] || a <= 0 || this.never(p, s)) return false
    return this.wear(p, a / w.hp)
  }
  private wear(p: V3, f: number): boolean { const k = posKey(...p), q = Math.min(1, this.part(k) + f); if (q >= 0.999) { this.worn.delete(k); return true } this.worn.set(k, { f: q, t: this.t, d: this.kind(k) }); this.told.add(k); return false }
  /** Makes a cracked block and those around it whole again. */
  mend(k: number): number {
    const [x, y, z] = keyPos(k); let n = 0
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) { const q = posKey(x + i, y + j, z + l); if (this.part(q) > 0) { this.worn.delete(q); this.told.add(q); n++ } }
    this.tellT = 1; return n
  }
  /** Takes blocks away that broke, wherever they are, with everything that follows: fuel burns, powder blows up, wings fall off. */
  tear(l: Piece[], o: { by?: string; v?: number; share?: number } = {}) {
    if (!l.length) return
    const S = this.s, land: [number, number, number, number][] = [], rigs = new Map<Rig, Piece[]>()
    for (const [p, s] of l) { this.worn.delete(posKey(...p)); if (!inYard(p[0])) land.push([...p, s]); else { const r = S.rigs.at(p[0], p[2]); if (r) { const q = rigs.get(r); if (q) q.push([p, s]); else rigs.set(r, [[p, s]]) } } }
    for (const [p, s] of l) this.cook(p, s, o.by ?? '')
    if (land.length) { if (S.sim) S.sim.wreck(land, o.by ?? '', o.share ?? 1); else { const b = new BatchBuilder(S.world); for (const q of land) b.set(q[0], q[1], q[2], 0); S.worldEdit(b.build(S.world)) } }
    for (const [r, q] of rigs) if (S.rigs.get(r.id) === r) S.crashes.pluck(r, q, o.v ?? 12, o.share ?? 1)
  }
  /** What is inside something that breaks: fuel burns, powder and shells go off. */
  private cook(p: V3, s: number, by: string) {
    const S = this.s, key = defOf(s).key, m = S.meta.get(posKey(...p)), at = () => { const r = inYard(p[0]) ? S.rigs.at(p[0], p[2]) : null; return r ? r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) : ([p[0] + 0.5, p[1] + 0.5, p[2] + 0.5] as V3) }
    const here = at(), may = this.breaks, go = (t: number, n: number, fire = 0) => { const r = inYard(p[0]) ? S.rigs.at(p[0], p[2]) : null; this.later(t, () => { const q = r && S.rigs.get(r.id) === r ? r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) : here; if (n) this.blast(...q, n, { by, breaks: may }); if (fire) this.ignite(q, fire) }) }
    if (key === 'tnt' && inYard(p[0])) return go(0.15 + R() * 0.45, 5)
    if (key === 'tank' && m?.tank?.[0] === 'fuel' && m.tank[1] > 0.5) return go(0.05 + R() * 0.2, Math.min(2.4, 0.9 + (m.tank[1] / TANK) * 1.6), 3)
    if (key === 'shell' && m?.shell) { const d = readShell(m.shell); if (d) go(0.1 + R() * 0.3, d.fill === 's' ? 0 : BLAST[d.size] * (d.fill === 'b' ? 1 : 0.5), d.fill === 'f' ? FLAMES[d.size] : 0); return }
    if (!m?.items || !BOXES.has(key)) return
    let n = 0, fire = 0; const rest: Slots = m.items.map((e) => { if (!e) return e; const d = readShell(e[0]), v = d ? (d.fill === 's' ? 0 : [0.6, 1.8, 5][d.size]) : e[0] === 'blast_powder' ? 0.08 : e[0] === 'tnt' ? 5 : 0; if (d?.fill === 'f') fire = 3; if (!v) return e; n += v * e[1]; return null })
    if (n > 0.3) { S.worldMeta([[posKey(...p), { ...m, items: rest }]]); go(0.1 + R() * 0.3, Math.min(6.5, 1.3 * Math.cbrt(n)), fire) }
  }
  /** Says which blocks a blast throws instead of breaking them. */
  throws: (p: V3, power: number, by: string) => number[] = () => []
  /** Do blasts and shots break blocks in this world? */
  get breaks() { return this.s.game.rules.grief !== false && !this.s.env.locked }

  // ------------------------------------------------------------ blasts
  /** Rays outwards from the middle, each losing strength to what it passes through, in the land and in whatever moves about there. */
  blast(x: number, y: number, z: number, power: number, o: Blast) {
    const S = this.s, w = S.world, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), wet = !!FLUID[w.get(X, Y, Z)] && !S.works.dry(x, y, z), gone = new Map<number, Piece>(), hurt = new Map<number, [V3, number]>()
    const near = [...S.rigs].filter((r) => S.rigs.of(r).n && len(sub(r.middle(), [x, y, z])) < r.radius + power * 1.9)
    const out = o.breaks && power >= 2.4 && !inYard(x) && !wet ? this.throws([x, y, z], power, o.by ?? '') : []
    if (o.breaks) for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) for (let c = 0; c < 12; c++) {
      if (a && a < 11 && b && b < 11 && c && c < 11) continue
      let dx = a / 5.5 - 1, dy = b / 5.5 - 1, dz = c / 5.5 - 1, f = power * (0.7 + R() * 0.6), land = !wet
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l
      const hit = (p: V3, s: number) => { const cost = (this.never(p, s) ? 1e9 : worthOf(s).res + 0.3) * 0.3, had = f; f -= cost; const k = posKey(...p); if (f > 0) gone.set(k, [p, s]); else { const q = had / cost, e = hurt.get(k); if (q > 0.08 && (!e || e[1] < q)) hurt.set(k, [p, q]) } }
      const rays = near.map((r) => ({ r, o: r.local(x, y, z), d: unspin(r.O, [dx, dy, dz]) }))
      for (let t = 0; f > 0; f -= 0.225, t += 0.3) {
        const i = Math.floor(x + dx * t), j = Math.floor(y + dy * t), k = Math.floor(z + dz * t), s = w.get(i, j, k)
        if (s && w.inside(i, j, k)) { if (FLUID[s]) land = false; else if (land) hit([i, j, k], s); else f -= (worthOf(s).res + 0.3) * 0.3 }
        for (const q of rays) { const p: V3 = [Math.floor(q.o[0] + q.d[0] * t), Math.floor(q.o[1] + q.d[1] * t), Math.floor(q.o[2] + q.d[2] * t)], e = q.r.box; if (p[0] < e[0] || p[1] < e[1] || p[2] < e[2] || p[0] >= e[3] || p[1] >= e[4] || p[2] >= e[5]) continue; const u = w.get(...p); if (u && !FLUID[u]) hit(p, u); if (f <= 0) break }
      }
    }
    for (const [k, [p, q]] of hurt) if (!gone.has(k) && this.wear(p, q * 0.8)) gone.set(k, [p, w.get(...p)])
    S.all({ t: 'boom', x, y, z, p: power, ...(wet ? { w: 1 } : {}) }); S.works.nukes?.struck(x, y, z, power * 0.9, o.by)
    if (out.length) { const b = new BatchBuilder(w); for (const k of out) { gone.delete(k); b.set(...(keyPos(k) as V3), 0) } S.worldEdit(b.build(w)) }
    this.shake(x, y, z, power, o, near)
    this.tear([...gone.values()], { by: o.by, v: 14 + power * 3, share: o.share ?? 1 })
  }
  /** What a blast does to those who stand around it, and to what can be moved. */
  private shake(x: number, y: number, z: number, power: number, o: Blast, near: Rig[]) {
    const S = this.s, w = S.world, sim = S.sim, reach = power * 2, pushed = new Set<Rig>()
    const cover = (q: { x: number; y: number; z: number }, h: number) => { let n = 0; for (const e of [0.1, 0.5, 0.95]) { const d = Math.hypot(q.x - x, q.y + h * e - y, q.z - z) || 1e-6; if (!probe(w, S.rigs, [x, y, z], [(q.x - x) / d, (q.y + h * e - y) / d, (q.z - z) / d], d, (s) => !SOLID[s])) n++ } return n / 3 }
    const points = (d: number, c: number) => { const i = Math.max(0, 1 - d / reach) * c; return Math.floor(((i * i + i) / 2) * 7 * reach + (i > 0 ? 1 : 0)) }
    if (sim) {
      if (!o.spare) for (const p of S.players.values()) { const d = Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z); if (d < reach && !(p.flags & (F.hidden | F.dead))) { const n = points(d, cover(p, 1.8)), h = Math.hypot(p.x - x, p.z - z) || 1; if (n) S.tell(p, { t: 'hurt', n, kind: 'blast', by: o.by || undefined, kx: (p.x - x) / h, kz: (p.z - z) / h, kb: 1 + (1 - d / reach), from: [x, z] }) } }
      for (const m of [...sim.mobs.list.values()]) { const d = Math.hypot(m.x - x, m.y + m.h / 2 - y, m.z - z); if (d < reach) { const n = points(d, cover(m, m.h)), h = Math.hypot(m.x - x, m.z - z) || 1; m.hurtT = 0; if (n) sim.mobs.strike(m, n, { kx: (m.x - x) / h, kz: (m.z - z) / h, kb: 1.3, kind: 'blast' }) } }
      sim.mobs.noise(x, y, z, 32, true)
    }
    for (const q of near) {
      const r = S.rigs.root(q); if (r.kind === 'part' || pushed.has(r)) continue; pushed.add(r)
      const m = r.middle(), d = sub(m, [x, y, z]), l = len(d) || 1, f = 1 - Math.max(0, l - r.radius * 0.6) / (power * 2.4); if (f <= 0) continue
      const J = 5200 * power * power * (o.push ?? 1) * f, n: V3 = [d[0] / l, d[1] / l + 0.35, d[2] / l], e = len(n)
      this.kick(r, [(n[0] / e) * J, (n[1] / e) * J, (n[2] / e) * J], [x, y, z])
    }
  }
  /** Pushes something that moves, at a real place. Its own computer does the moving, so that is told. */
  kick(r: Rig, j: V3, at: V3, most = 14) {
    const S = this.s; r = S.rigs.root(r); if (r.kind === 'part') return
    let mass = 0; for (const q of S.rigs.family(r)) mass += S.rigs.of(q).mass; if (!(mass > 1)) return
    const v: V3 = [j[0] / mass, j[1] / mass, j[2] / mass], l = len(v); if (l < 0.02) return; if (l > most) for (let i = 0; i < 3; i++) v[i] *= most / l
    // As if its weight were spread over a box of its size.
    const a = sub(at, r.middle()), b = r.box, h: V3 = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], t = unspin(r.O, [a[1] * j[2] - a[2] * j[1], a[2] * j[0] - a[0] * j[2], a[0] * j[1] - a[1] * j[0]]), w: V3 = [0, 0, 0]
    for (let i = 0; i < 3; i++) { const p = h[(i + 1) % 3], q = h[(i + 2) % 3]; w[i] = t[i] / ((mass * (p * p + q * q)) / 12 + 1) }
    const g = len(w); if (g > 2.2) for (let i = 0; i < 3; i++) w[i] *= 2.2 / g
    const m = { t: 'shove', id: r.id, v: v.map((n) => Math.round(n * 1000) / 1000), w: spin(r.O, w).map((n) => Math.round(n * 1000) / 1000) }, p = r.owner ? S.players.get(r.owner) : null
    if (p && r.owner !== S.pid) S.tell(p, m); else S.shove(r, m.v as V3, m.w as V3)
  }
  /** Sets fire to what is around a real place. */
  ignite([x, y, z]: V3, size: number) {
    const S = this.s, sim = S.sim; S.all({ t: 'puff', x, y, z, k: 'fire', n: size })
    if (sim) { for (const m of [...sim.mobs.list.values()]) if (Math.hypot(m.x - x, m.y + m.h / 2 - y, m.z - z) < size + 0.5) sim.mobs.strike(m, 2, { kind: 'fire', fire: 5 }); for (const p of S.players.values()) if (Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z) < size + 0.3) S.tell(p, { t: 'hurt', n: 2, kind: 'fire', fire: 5 }) }
    if (!sim || !this.breaks || S.game.rules.fire === false) return
    const near = [...S.rigs].filter((r) => S.rigs.of(r).n && len(sub(r.middle(), [x, y, z])) < r.radius + size)
    for (let i = 0; i < size * size * 5; i++) {
      const a = R() * 6.283, h = R() * 2 - 1, d = Math.cbrt(R()) * size, c = Math.sqrt(1 - h * h), q: V3 = [x + Math.cos(a) * c * d, y + h * d * 0.7, z + Math.sin(a) * c * d]
      sim.blaze.light(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])); for (const r of near) { const p = r.local(...q); sim.blaze.light(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])) }
    }
    sim.flush()
  }
}
