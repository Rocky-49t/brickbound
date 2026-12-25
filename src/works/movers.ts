import { B, defOf, DIR6, FLUID, pinOf, SOLID, tipState, variantOf } from '../content/blocks'
import { machineOf, ON } from '../content/machines'
import { BatchBuilder, keyPos, posKey, type World } from '../engine/world'
import { soft } from '../game/placing'
import { bond, carry, setBond, swapSides, turnMeta, type Shift } from '../motion/gather'
import { around, groupOf, moverAxis, moverDir, MOVERS, plateAt } from '../motion/groups'
import { about, add, clamp, dot, len, mad, mul, NOTURN, qmul, spin, sub, type Quat, type V3 } from '../motion/math'
import type { Rig, Rigs, RigSave } from '../motion/rigs'
import type { Cfg, Meta } from '../net/codec'
import type { Session } from '../net/session'
import { overlaps } from '../engine/physics'

/** Settings of a mover with everything filled in. */
export interface Track { kind: 'piston' | 'slider' | 'hinge' | 'hub'; /** Far end: blocks, or degrees. */ to: number; from: number; /** Blocks or degrees a second. */ speed: number; /** 'on': a signal sends it to its far end. 'set': the signal says how far. 'spin': it keeps turning. 'aim': it points where somebody looks. */ mode: 'on' | 'set' | 'spin' | 'aim' }
export const LONGEST: Record<string, number> = { piston: 8, slider: 64 }
export function trackOf(key: string, c: Cfg): Track {
  const n = (v: unknown, d: number, a: number, b: number) => clamp(Number(v ?? d) || (v === 0 ? 0 : d), a, b), kind = key as Track['kind']
  if (c.mode === 'aim' && (kind === 'hinge' || kind === 'hub')) { const w = kind === 'hub' ? 180 : 60; return { kind, from: n(c.from, -w, -180, 180), to: n(c.to, w, -180, 180), speed: n(c.speed, 90, 5, 720), mode: 'aim' } }
  if (kind === 'hinge') return { kind, from: n(c.from, 0, -180, 180), to: n(c.to, 90, -180, 180), speed: n(c.speed, 90, 5, 720), mode: c.mode === 'set' ? 'set' : 'on' }
  if (kind === 'hub') return { kind, from: n(c.from, 0, -360, 360), to: n(c.to, 90, -360, 360), speed: n(c.speed, c.mode === 'spin' || !c.mode ? 60 : 90, 5, 1080), mode: c.mode === 'set' ? 'set' : c.mode === 'on' ? 'on' : 'spin' }
  return { kind, from: 0, to: n(c.to, kind === 'piston' ? 1 : 4, 1, LONGEST[kind]), speed: n(c.speed, kind === 'piston' ? 5 : 3, 0.25, 20), mode: c.mode === 'set' ? 'set' : 'on' }
}
const RAD = Math.PI / 180
/** Where the group on a mover is, when the mover stands at `t`: its pivot in the grid of whatever the mover belongs to, and how it is turned. */
export function poseAt(s: number, at: V3, t: number): { p: V3; q: Quat } {
  const d = moverDir(s), key = defOf(s).key, mid: V3 = [at[0] + 0.5, at[1] + 0.5, at[2] + 0.5]
  return key === 'hinge' || key === 'hub' ? { p: mid, q: t ? about(moverAxis(s), t * RAD) : [...NOTURN] } : { p: mad(mid, d, t), q: [...NOTURN] }
}

interface Move { k: number; t: number; goal: number; v: number; /** Hit something: how long it waits until it tries again. */ stuck: number; rig: number; spin: number; /** It is being pointed: it stays off the grid for so long. */ held?: number }
/** Runs pistons, sliders, hinges and hubs. Only the host decides; the others see where things are. */
export class Movers {
  private run = new Map<number, Move>()
  constructor(private s: Session) {}
  private get w() { return this.s.world }
  private get rigs() { return this.s.rigs }
  /** What drives a hub that keeps turning: turns a second from −1 to 1, given the machine. */
  drive: (k: number) => number | null = () => null
  /** Tells what a mover has to say: whether it moves, stands at one of its ends or is stuck. */
  say: (k: number, o: Record<string, number>) => void = () => {}
  /** Is this hub a wheel or a propeller of a vehicle? Then the vehicle turns it. */
  own: (k: number) => boolean = () => false

  load() { this.run.clear(); for (const r of this.rigs) if (r.at) this.run.set(r.at, { k: r.at, t: r.t, goal: r.t, v: 0, stuck: 0, rig: r.id, spin: 0 }) }
  kid(k: number): Rig | undefined { for (const r of this.rigs.map.values()) if (r.at === k) return r }
  /** Where a mover stands. */
  at(k: number): number { return this.run.get(k)?.t ?? this.kid(k)?.t ?? (Number(this.s.meta.get(k)?.cfg?.t ?? 0) || 0) }

  /** A new signal, or new settings. */
  value(k: number, key: string, v: number | undefined) {
    if (!MOVERS.has(key)) return
    const c = this.s.meta.get(k)?.cfg ?? {}, tr = trackOf(key, c)
    const m = this.run.get(k) ?? { k, t: this.at(k), goal: 0, v: 0, stuck: 0, rig: this.kid(k)?.id ?? 0, spin: 0 }
    if (tr.mode === 'aim') return
    if (tr.mode === 'spin') { m.spin = (v ?? 0) / 100; m.goal = m.t; if (m.spin || m.rig) this.run.set(k, m); return }
    m.spin = 0
    if (v === undefined && !(k in c)) { if (!this.run.has(k)) return; v = 0 }
    const x = (v ?? 0) / 100; m.goal = tr.mode === 'set' ? (tr.kind === 'hinge' || tr.kind === 'hub' ? (x >= 0 ? tr.from + (tr.to - tr.from) * x : tr.from + (tr.from - tr.to) * -x) : tr.to * Math.max(0, x)) : Math.abs(x) >= 0.005 ? tr.to : tr.from
    m.stuck = 0
    if (Math.abs(m.goal - m.t) > 1e-3 || m.rig) this.run.set(k, m)
  }

  /** Something other than a signal turns this hub. */
  start(k: number) { if (!this.run.has(k)) { const t = this.at(k); this.run.set(k, { k, t, goal: t, v: 0, stuck: 0, rig: this.kid(k)?.id ?? 0, spin: 0 }) } }
  /** Points a mover: takes what is on it off the grid and turns it there. */
  point(k: number, goal: number): boolean {
    let m = this.run.get(k)
    if (!m || !m.rig) { const t = this.at(k), r = this.kid(k) ?? this.lift(k, t); if (!r) return false; delete r.cfg.held; m = { k, t, goal: t, v: 0, stuck: 0, rig: r.id, spin: 0 }; this.run.set(k, m) }
    m.goal = goal; m.held = 1.5; if (m.stuck > 0.1) m.stuck = 0.1; return true
  }
  /** Takes the group on a mover off the grid, so that it can move. */
  lift(k: number, t: number, own = false): Rig | null {
    const at = keyPos(k), s = this.w.get(...at), key = defOf(s).key; if (!MOVERS.has(key) || !this.s.fleet) return null
    const c = this.s.meta.get(k)?.cfg ?? {}, d = moverDir(s), axis = moverAxis(s), turnsRound = key === 'hinge' || key === 'hub'
    // The plate: where the first block of the group is right now.
    const n = turnsRound ? Math.round(t / 90) : 0, plate = plateAt(s, at, t)
    const g = groupOf(this.w, this.s.meta, ...at, s, plate, Number(c.n ?? 0)); if (!g.cells.length) return null
    const here = this.rigs.at(at[0], at[2]), corner = g.box, more: [number, Meta | null][] = []
    void more
    const id = this.rigs.free(); if (!id) return null
    const o = this.s.fleet.corner(id, corner[3] - corner[0] + 2, corner[5] - corner[2] + 2), off: V3 = [o[0] - corner[0], o[1] - corner[1], o[2] - corner[2]]
    // Its pivot in its own slot: the mover's middle, as if the group had never moved.
    const base = poseAt(s, at, t), pv: V3 = turnsRound ? add(base.p, off) : add([at[0] + 0.5, at[1] + 0.5, at[2] + 0.5], add(mul(d, Math.round(t)), off))
    // Groups that were set down turned are carried as they lie; what was turned already is remembered.
    const q0: Quat = turnsRound ? about(axis, n * 90 * RAD) : [...NOTURN]
    const to = (x: number, y: number, z: number): V3 => [x + off[0], y + off[1], z + off[2]]
    const x = carry(this.w, this.s.meta, g.cells, to, 0)
    // From now on these belong together, whatever they touch elsewhere.
    this.glue(g.cells, x)
    const m0 = this.s.meta.get(k); x.meta.push([k, { ...m0, cfg: { ...c, n: g.cells.length, t: 0 } }])
    const r: RigSave = { id, kind: 'part', parent: here?.id ?? 0, at: k, t, pv, p: base.p, q: [...NOTURN], cfg: { plate: posKey(...to(...plate)), n0: n, ...(own ? { own: 1 } : {}) } }
    r.q = this.turned(base.q, q0)
    this.s.shift({ add: [r] }, x)
    const rig = this.rigs.get(id) ?? null
    if (rig) this.lit(at, s, true)
    return rig
  }
  /** The turn that is left once the quarters it was set down with are taken off. */
  private turned(q: Quat, q0: Quat): Quat { return qmul(q, [-q0[0], -q0[1], -q0[2], q0[3]]) }
  private lit(at: V3, s: number, on: boolean) { const m = machineOf.get(defOf(s).key), bit = m?.lit ? ON[m.turns] : 0; if (!bit || !!(s & bit) === on) return; const b = new BatchBuilder(this.w); b.set(...at, on ? s | bit : s & ~bit); this.s.worldEdit(b.build(this.w)) }
  private glue(cells: number[], x: Shift) {
    if (cells.length < 2) return
    // What another piston or hinge in there carries stays free of the rest, or that one could never move again.
    const loads = cells.flatMap((k) => { const p = keyPos(k) as V3, s = this.w.get(...p); if (!MOVERS.has(defOf(s).key)) return []; const c = this.s.meta.get(k)?.cfg; return [new Set(groupOf(this.w, this.s.meta, ...p, s, plateAt(s, p, Number(c?.t ?? 0) || 0), Number(c?.n ?? 0)).cells)] })
    const set = new Set(cells), meta = new Map(x.meta), view = { get: (k: number) => (meta.has(k) ? meta.get(k) ?? undefined : undefined) }
    for (const k of cells) { const p = keyPos(k), n = x.to.get(k)!, m = view.get(n); let g = m?.g ?? 0; for (let d = 0; d < 6; d++) { const [i, j, l] = DIR6[d], e = posKey(p[0] + i, p[1] + j, p[2] + l); if (set.has(e) && !(g & (64 << d)) && !loads.some((q) => q.has(k) !== q.has(e))) g |= 1 << d } if (g !== (m?.g ?? 0)) meta.set(n, { ...m, g }) }
    x.meta = [...meta]
  }
  /** Puts a group that stands in line with the grid back as ordinary blocks. */
  settle(r: Rig, t: number): boolean {
    const at = keyPos(r.at), s = this.w.get(...at), h = homeOf(this.w, this.rigs, r, t); if (!h) return false
    const { cells, to, st, nx, quarters } = h
    for (const k of cells) {
      const q = to.get(k)!, have = this.w.get(...q), kind = (this.rigs.at(q[0], q[2])?.id ?? 0) === r.parent
      if (!kind || !(soft(have) || FLUID[have] || !have) || (r.parent && !this.rigs.room(...q)) || (!r.parent && !this.w.inside(...q))) return false
      if (nx !== 1 && quarters && this.s.meta.get(k)?.bits) return false
    }
    const x = carry(this.w, this.s.meta, cells, (a, b, e) => to.get(posKey(a, b, e))!, 0)
    if (quarters) {
      for (const k of cells) x.cells.set(...to.get(k)!, st.get(k)!)
      x.meta = x.meta.map(([k, m]) => [k, m ? tipMeta(m, nx, quarters) : m])
    }
    const m = this.s.meta.get(r.at); x.meta.push([r.at, { ...m, cfg: { ...m?.cfg, t: Math.round(t * 1000) / 1000 } }])
    this.s.shift({ gone: [r.id] }, x)
    if (!t) this.lit(at, this.w.get(...at), false)
    // What it belongs to was waiting for it, if that stands in line as well.
    const u = r.parent ? this.rigs.get(r.parent) : undefined; if (u?.kind === 'part' && u.at && !this.run.has(u.at)) this.run.set(u.at, { k: u.at, t: u.t, goal: u.t, v: 0, stuck: 0, rig: u.id, spin: 0 })
    return true
  }

  private round = new Map<number, { rev: number; l: Set<number> }>()
  /** Layers of a turning group that are as round as blocks can be. They fit a round hole however they stand. */
  private discs(r: Rig, n: number): Set<number> {
    const had = this.round.get(r.id); if (had?.rev === r.rev) return had.l
    const c = this.rigs.of(r), a = (n + 1) % 3, b = (n + 2) % 3, by = new Map<number, { far: number; wide: number; n: number }>(), l = new Set<number>()
    for (let i = 0; i < c.n; i++) { const p = c.mid(i), u = Math.abs(p[a] - r.pv[a]), v = Math.abs(p[b] - r.pv[b]), y = Math.floor(p[n]); let e = by.get(y); if (!e) by.set(y, (e = { far: 0, wide: 0, n: 0 })); e.n++; e.far = Math.max(e.far, Math.hypot(u, v)); e.wide = Math.max(e.wide, u, v) }
    for (const [y, e] of by) if (e.far <= e.wide + 0.55 && e.n >= Math.PI * (e.wide + 0.5) ** 2 * 0.8) l.add(y)
    this.round.set(r.id, { rev: r.rev, l }); return l
  }

  /** Is there room for the group a little further on? Looks at the land, at whatever the mover belongs to, and at players. */
  private free(r: Rig, s: number, at: V3, t: number, was: number): boolean {
    const c = this.rigs.of(r), a = poseAt(s, at, t), q0 = r.cfg.n0 ? about(moverAxis(s), Number(r.cfg.n0) * 90 * RAD) : null, q = q0 ? this.turned(a.q, q0) : a.q, u = r.parent ? this.rigs.get(r.parent) : undefined, turnsRound = q[3] < 0.99999, d = moverDir(s)
    const w = this.w, mine = r.id, block = (x: number, y: number, z: number) => { const v = w.get(x, y, z); return SOLID[v] ? !(x === at[0] && y === at[1] && z === at[2]) : false }
    const H = 0.44, spots: V3[] = turnsRound ? CORNERS.map((v) => mul(v, H)) : [], tight: V3[] = turnsRound ? CORNERS.map((v) => mul(v, 0.34)) : [], axis = moverAxis(s)
    void mine
    const discs = turnsRound ? this.discs(r, axis.findIndex((e) => e !== 0)) : null
    for (let i = 0; i < c.n; i++) {
      if (!SOLID[c.st[i]] || discs?.has(c.pos(i)[axis.findIndex((e) => e !== 0)])) continue
      const p = c.mid(i), rel = sub(p, r.pv), v = add(a.p, spin(q, rel))
      // Blocks right on the pin turn on the spot, as if their edges were round.
      if (turnsRound) { const on = len(mad(rel, axis, -dot(rel, axis))) < 0.5; for (const e of on ? tight : spots) { const g = add(v, spin(q, e)); if (block(Math.floor(g[0]), Math.floor(g[1]), Math.floor(g[2]))) return false } }
      else for (const e of [-0.49, 0.49]) { const g = mad(v, d, e); if (block(Math.floor(g[0]), Math.floor(g[1]), Math.floor(g[2]))) return false }
    }
    // Nobody is squeezed. Whoever stands on top is lifted instead.
    const P0 = r.P, O0 = r.O, ways = Math.sign(t - was)
    for (const pl of this.s.players.values()) {
      const P: V3 = u ? u.real(...a.p) : a.p, O: Quat = u ? qmul(u.O, q) : q, m = r.middle(); if (Math.hypot(pl.x - m[0], pl.y - m[1], pl.z - m[2]) > r.radius + 3 || pl.flags & 2048) continue
      const loc = (h: number, Pq: V3, Oq: Quat): V3 => add(r.pv, spin([-Oq[0], -Oq[1], -Oq[2], Oq[3]], sub([pl.x, pl.y + h, pl.z], Pq)))
      const hit = (Pq: V3, Oq: Quat) => { const l = loc(0.35, Pq, Oq); return overlaps(w, l[0], l[1], l[2], 0.2, 1.1) }
      if (hit(P, O) && !hit(P0, O0)) {
        // Is there a way out along the movement? Then it pushes gently.
        const push = turnsRound ? null : mul(d, ways * 0.35), away: V3 = u && push ? spin(u.O, push) : push ?? [0, 0, 0]
        if (!push || overlaps(w, pl.x + away[0], pl.y + away[1] + 0.02, pl.z + away[2], 0.29, 1.78) || (d[1] && ways * d[1] < 0)) return false
      }
    }
    return true
  }

  /** Moves everything on by `dt`. */
  step(dt: number) {
    for (const m of [...this.run.values()]) {
      const at = keyPos(m.k); if (!this.w.has(at[0], at[2])) continue
      const s = this.w.get(...at), key = defOf(s).key
      let r = m.rig ? this.rigs.get(m.rig) : undefined
      if (!MOVERS.has(key)) { this.run.delete(m.k); if (r) this.loose(r); continue }
      if (m.rig && !r) { m.rig = 0; m.v = 0 }
      const c = this.s.meta.get(m.k)?.cfg ?? {}, tr = trackOf(key, c), was = m.t
      if (this.s.works.signals?.stopped(m.k)) { m.v = 0; if (r) this.put(r, s, at, m.t, 0, dt); continue }
      if (tr.mode === 'spin') {
        const own = this.own(m.k), v = own ? 0 : this.drive(m.k) ?? m.spin
        if (!r && (Math.abs(v) > 0.004 || own)) { r = this.lift(m.k, m.t, own) ?? undefined; if (!r) { this.run.delete(m.k); continue } m.rig = r.id; r.cfg.free = true }
        if (!r) { this.run.delete(m.k); continue }
        if (own) { r.t = m.t; continue }
        m.v += (v * tr.speed * 6 - m.v) * Math.min(1, dt * 2)
        if (Math.abs(m.v) < 1 && Math.abs(v) < 0.004) { // comes to rest at the next quarter
          const goal = Math.round(m.t / 90) * 90, step = clamp(goal - m.t, -dt * 20, dt * 20); m.t += step; m.v = 0
          if (Math.abs(goal - m.t) < 1e-3) { m.t = goal; if (this.settle(r, ((goal % 360) + 360) % 360)) { m.t = ((goal % 360) + 360) % 360; this.run.delete(m.k); this.say(m.k, { moving: 0, stuck: 0 }); continue } this.run.delete(m.k); this.put(r, s, at, m.t, 0, dt); continue }
        } else m.t += m.v * dt
        if (Math.abs(m.t) > 36000) m.t %= 360
        this.put(r, s, at, m.t, m.t - was, dt); this.say(m.k, { moving: 100, stuck: 0 }); continue
      }
      if (m.stuck > 0) { m.stuck -= dt; if (m.stuck > 0) { if (r) this.put(r, s, at, m.t, 0, dt); continue } }
      if (m.held && m.held > 0) m.held -= dt
      const left = m.goal - m.t
      if (Math.abs(left) < 1e-4) {
        const grid = tr.kind === 'hinge' || tr.kind === 'hub' ? Math.abs(m.t / 90 - Math.round(m.t / 90)) < 1e-4 : Math.abs(m.t - Math.round(m.t)) < 1e-4
        m.v = 0
        if (r) this.put(r, s, at, m.t, 0, dt)
        this.say(m.k, { moving: 0, stuck: 0, start: Math.abs(m.t - tr.from) < 1e-3 ? 100 : 0, end: Math.abs(m.t - tr.to) < 1e-3 ? 100 : 0 })
        if (m.held && m.held > 0) continue
        this.run.delete(m.k)
        // What aims only comes to rest the way it was built.
        if (r && grid && (tr.mode !== 'aim' || m.t % 360 === 0) && !this.rigs.kids(r.id).length) { r.still = 9; if (!this.settle(r, m.t)) r.cfg.held = true }
        continue
      }
      if (!r) { r = this.lift(m.k, m.t) ?? undefined; if (!r) { m.goal = m.t; this.run.delete(m.k); this.say(m.k, { moving: 0, stuck: 100 }); continue } m.rig = r.id }
      // Speeds up and slows down softly, so that nothing starts or stops with a jolt.
      const dir = Math.sign(left), top = tr.speed, soft2 = top * 4, slow = Math.sqrt(2 * soft2 * Math.abs(left)) + top * 0.05
      m.v += clamp(dir * Math.min(top, slow) - m.v, -soft2 * dt * 2, soft2 * dt * 2)
      let next = m.t + m.v * dt; if (Math.sign(m.goal - next) !== dir || Math.abs(m.goal - next) < 1e-3) next = m.goal
      // Long steps are looked at piece by piece.
      const piece = tr.kind === 'hinge' || tr.kind === 'hub' ? 6 : 0.45, n = Math.max(1, Math.ceil(Math.abs(next - m.t) / piece)); let ok = true, t = m.t
      for (let i = 1; i <= n && ok; i++) { const u = m.t + ((next - m.t) * i) / n; if (this.free(r, s, at, u, t)) t = u; else ok = false }
      m.t = t; this.put(r, s, at, m.t, m.t - was, dt)
      if (!ok) { m.v = 0; m.stuck = 0.5; this.say(m.k, { moving: 0, stuck: 100 }) } else this.say(m.k, { moving: 100, stuck: 0, start: 0, end: 0 })
    }
  }
  /** Notes where a part is and how fast it goes, for whoever stands on it. */
  private put(r: Rig, s: number, at: V3, t: number, dt0: number, dt: number) {
    const a = poseAt(s, at, t), q0 = r.cfg.n0 ? about(moverAxis(s), Number(r.cfg.n0) * 90 * RAD) : null
    r.p = a.p; r.q = q0 ? this.turned(a.q, q0) : a.q; r.t = t; this.rigs.place(r); r.still = dt0 ? 0 : Math.max(r.still, 0.1) + dt
    const round = defOf(s).key === 'hinge' || defOf(s).key === 'hub', k = dt > 0 ? dt0 / dt : 0
    if (!r.parent) { r.v = round ? [0, 0, 0] : mul(moverDir(s), k); r.w = round ? mul(moverAxis(s), k * RAD) : [0, 0, 0] }
    else { const u = this.rigs.get(r.parent); if (u) { r.w = add(u.w, round ? spin(u.O, mul(moverAxis(s), k * RAD)) : [0, 0, 0]); r.v = add(u.speedAt(...r.P), round ? [0, 0, 0] : spin(u.O, mul(moverDir(s), k))) } }
  }
  /** Where a part belongs, for those who only heard how far it has moved. */
  follow(r: Rig, t: number, dt: number) { const at = keyPos(r.at), s = this.w.get(...at); if (MOVERS.has(defOf(s).key)) this.put(r, s, at, t, t - r.t, dt) }

  /** The mover is gone: what was on it falls. */
  private loose(r: Rig) { r.parent = 0; r.at = 0; r.kind = 'wreck'; r.p = [...r.P]; r.q = [...r.O]; r.still = 0; this.s.fleet?.tell(r) }
  /** Brings everything on a vehicle back into its grid, so that it can be set down. Says what is in the way. */
  fold(root: Rig): boolean {
    for (let round = 0; round < 8; round++) {
      const kids = this.rigs.family(root).filter((r) => r !== root && !this.rigs.kids(r.id).length); if (!kids.length) return true
      let any = false
      for (const r of kids) { const t = r.cfg.free ? 0 : [0, r.t].find((v) => Math.abs(v - r.t) < 1) ?? 0; if (this.settle(r, r.cfg.free ? Math.round(r.t / 90) * 90 : t) || this.settle(r, 0)) { this.run.delete(r.at); any = true } }
      if (!any) return false
    }
    return this.rigs.family(root).length === 1
  }
  /** Someone broke, launched or set down things: movers that are gone are forgotten. */
  forget(k: number) { const m = this.run.get(k); if (!m) return; const r = m.rig ? this.rigs.get(m.rig) : undefined; this.run.delete(k); if (r) this.loose(r) }
  /** Movers went somewhere else with their vehicle. */
  moved(to: Map<number, number>) {
    for (const [a, b] of to) { const m = this.run.get(a); if (m) { this.run.delete(a); m.k = b; this.run.set(b, m) } }
    for (const r of this.rigs) { const n = r.at && to.get(r.at); if (n) { r.at = n; const u = this.rigs.at(...xz(n)); r.parent = u?.id ?? 0; const p = keyPos(n); this.put(r, this.w.get(...p), p, r.t, 0, 0) } }
  }
  get busy() { return this.run.size }
  moves(k: number) { return this.run.has(k) }
}
/** Where the blocks of a moving part would go if it were put back into the grid at `t`, and how they would lie there. */
export function homeOf(w: World, rigs: Rigs, r: Rig, t: number) {
  const at = keyPos(r.at), s = w.get(...at), c = rigs.of(r), key = defOf(s).key; if (!c.n || !MOVERS.has(key)) return null
  const turnsRound = key === 'hinge' || key === 'hub', axis = moverAxis(s), nx = axis.findIndex((v) => v !== 0), sg = axis[nx] < 0 ? -1 : 1
  const quarters = turnsRound ? (((Math.round(t / 90) - Number(r.cfg.n0 ?? 0)) * sg) % 4 + 4) & 3 : 0, pv = r.pv, o = poseAt(s, at, t).p, cells: number[] = [], to = new Map<number, V3>(), st = new Map<number, number>()
  for (let i = 0; i < c.n; i++) {
    const p = c.pos(i), e = around([p[0] + 0.5 - pv[0], p[1] + 0.5 - pv[1], p[2] + 0.5 - pv[2]], [0, 0, 0], nx, quarters), k = posKey(...p)
    let v = c.st[i]; for (let j = 0; j < quarters && v >= 0; j++) v = tipState(v, nx)
    if (v < 0) return null
    cells.push(k); to.set(k, [Math.round(o[0] + e[0] - 0.5), Math.round(o[1] + e[1] - 0.5), Math.round(o[2] + e[2] - 0.5)]); st.set(k, v)
  }
  return { cells, to, st, nx, quarters }
}
const xz = (k: number): [number, number] => { const p = keyPos(k); return [p[0], p[2]] }
const CORNERS: V3[] = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]]
/** Turns what is written about a block along with it, around any axis. */
export function tipMeta(m: Meta, axis: number, n: number): Meta {
  if (axis === 1) return turnMeta(m, (4 - n) & 3)
  let o = m; for (let i = 0; i < n; i++) o = one(o, axis); return o
}
function one(m: Meta, axis: number): Meta {
  return swapSides(m, (d) => { const v = [...DIR6[d]] as V3, w: V3 = [...v], a = (axis + 1) % 3, b = (axis + 2) % 3; w[a] = -v[b] || 0; w[b] = v[a]; return DIR6.findIndex((q) => q[0] === w[0] && q[1] === w[1] && q[2] === w[2]) })
}
export { B, bond, len, pinOf, setBond, variantOf }
