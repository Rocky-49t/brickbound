import type Rapier from '@dimforge/rapier3d-compat'
import type { Collider, ImpulseJoint, RigidBody, World as Room } from '@dimforge/rapier3d-compat'
import { CUBE, defOf, SOLID } from '../content/blocks'
import { shapeAt } from '../engine/physics'
import { chunkKey, forBatch, inYard, WY, type Batch, type World } from '../engine/world'
import { combine, type Census } from './census'
import { add, cross, len, mul, NOTURN, qinv, qmul, spin, sub, unspin, type Quat, type V3 } from './math'
import type { Rig, Rigs } from './rigs'
import type { Tie } from './ties'

const ROUND = new Set(['wheel', 'rail_truck'])
export const GRAVITY = 20
/** Who bumps into whom: everything into everything, but the low edge of something on wheels rolls over land and ramps. */
const LAND = 0x0001ffff, BODY = 0x0002ffff, EDGE = 0x00040000
/** Land goes in and out in cubes of this size. */
const SQ = 16
const sq = (x: number, y: number, z: number) => ((x + 8192) * 16384 + (z + 8192)) * 64 + y
let R: typeof Rapier | null = null
let coming: Promise<void> | null = null
/** Fetches the collision engine the first time something moves. */
export const loadRapier = () => (coming ??= import('@dimforge/rapier3d-compat').then(async (m) => { const r = ((m as { default?: typeof Rapier }).default ?? m) as typeof Rapier; await r.init(); R = r }))
export const rapierReady = () => !!R

/** A rig as the collision engine knows it: one body, with the blocks of everything that hangs on it. */
export interface Held {
  r: Rig; body: RigidBody; free: boolean
  /** Shapes by rig: a crane's arm is a part of the crane. */
  shapes: Map<number, { rev: number; packed: number; list: { c: Collider; at: V3; low?: boolean }[]; p: V3; q: Quat }>
  /** Its wheels carry it over steps, so its low edge does not catch on them. */
  rolls: boolean
  mass: number; com: V3; inertia: number[]; stale: boolean
  /** Forces of this step, around the centre of weight. */
  f: V3; t: V3
  /** Real position of the centre of weight. */
  cw: V3
  waiting: boolean
  /** How it moved when the land under it went missing. */
  kept?: V3
  /** Speed before the step, to tell how hard something hit. */
  was: V3
}

/** Joins boxes that lie in a row and fit onto each other into longer ones. */
export function weld<T extends number[]>(l: T[]): T[] {
  for (const a of [0, 2, 1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, rows = new Map<string, T[]>()
    for (const q of l) { const k = `${q[b]},${q[b + 3]},${q[c]},${q[c + 3]}`, r = rows.get(k); if (r) r.push(q); else rows.set(k, [q]) }
    l = []; for (const r of rows.values()) { r.sort((p, q) => p[a] - q[a]); let last: T | null = null; for (const q of r) { if (last && q[a] <= last[a + 3] + 1e-6) last[a + 3] = Math.max(last[a + 3], q[a + 3]); else l.push((last = [...q] as T)) } }
  }
  return l
}

export class Physics {
  room: Room
  held = new Map<number, Held>()
  private land = new Map<number, { c: Collider[]; vox: Collider | null; at: number; full: boolean }>()
  private origin: V3 = [0, 0, 0]
  private tick = 0
  /** Fills in weight, lift, wheels and so on before each step. */
  forces: (h: Held, dt: number) => void = () => {}
  /** Called when two things meet hard: how much speed was lost, and which way it was pushed. */
  onCrash: (h: Held, loss: number, way: V3) => void = () => {}
  /** Below this height, in the yard, a body gives way to the land while its wheels carry it. */
  under: (r: Rig) => ((x: number, z: number) => number) | null = () => null
  /** Couplings and ropes between things. */
  ties: () => Tie[] = () => []
  private joints = new Map<number, { j: ImpulseJoint; a: RigidBody; b: RigidBody; sig: string }>()
  private base: RigidBody | null = null

  constructor(private w: World, private rigs: Rigs) {
    this.room = new R!.World({ x: 0, y: -GRAVITY, z: 0 }); this.room.timestep = 1 / 60
  }
  free() { this.room.free(); this.held.clear(); this.land.clear(); this.joints.clear(); this.base = null }

  // ------------------------------------------------------------ land
  /** Blocks changed: those pieces of land are made anew. */
  touched(b: Batch) {
    if (!this.land.size) return
    let n = 0
    forBatch(b, (x, y, z) => { if (inYard(x) || n > 20000) return; n++; const k = sq(Math.floor(x / SQ), y >> 4, Math.floor(z / SQ)), l = this.land.get(k); if (l) this.dropLand(k) })
  }
  private dropLand(k: number) { const l = this.land.get(k); if (!l) return; for (const c of l.c) this.room.removeCollider(c, false); this.land.delete(k) }
  private makeLand(X: number, Y: number, Z: number) {
    const x0 = X * SQ, y0 = Y * SQ, z0 = Z * SQ, O = this.origin, w = this.w, vox: number[] = [], out: Collider[] = [], a = w.chunks.get(chunkKey(x0 >> 5, y0 >> 5, z0 >> 5))
    let v: Collider | null = null
    if (a && a.length) {
      const odd: [number, number, number, number][] = []
      for (let y = y0; y < y0 + SQ; y++) for (let z = z0; z < z0 + SQ; z++) for (let x = x0; x < x0 + SQ; x++) { const s = a[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]; if (!SOLID[s]) continue; if (CUBE[s]) vox.push(x - O[0], y - O[1], z - O[2]); else odd.push([x, y, z, s]) }
      if (vox.length) out.push((v = this.room.createCollider(R!.ColliderDesc.voxels(new Int32Array(vox), { x: 1, y: 1, z: 1 }).setFriction(0.6).setCollisionGroups(LAND))))
      for (const b of weld(boxesIn(w, odd))) out.push(this.room.createCollider(R!.ColliderDesc.cuboid((b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2).setTranslation((b[0] + b[3]) / 2 - O[0], (b[1] + b[4]) / 2 - O[1], (b[2] + b[5]) / 2 - O[2]).setFriction(0.6).setCollisionGroups(LAND)))
    }
    if (v) for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const o = this.land.get(sq(X + i, Y + j, Z + k)); if (o?.vox) v.combineVoxelStates(o.vox, 0, 0, 0) }
    this.land.set(sq(X, Y, Z), { c: out, vox: v, at: this.tick, full: vox.length === SQ ** 3 * 3 })
  }
  /** Makes sure there is ground around a body. False when the land there has not arrived yet. */
  private around(h: Held, dt: number): boolean {
    let ok = true
    const g = this.rigs.family(h.r)
    for (const r of g) {
      const c = this.rigs.of(r); if (!c.n) continue
      // The box of a turned box, a little ahead of where it is going.
      const m = r.middle(), b = r.box, hx = (b[3] - b[0]) / 2, hy = (b[4] - b[1]) / 2, hz = (b[5] - b[2]) / 2, ax = spin(r.O, [1, 0, 0]), ay = spin(r.O, [0, 1, 0]), az = spin(r.O, [0, 0, 1]), v = h.r.v, lo: V3 = [0, 0, 0], hi: V3 = [0, 0, 0]
      for (let i = 0; i < 3; i++) { const e = Math.abs(ax[i]) * hx + Math.abs(ay[i]) * hy + Math.abs(az[i]) * hz + 1.2, go = v[i] * (dt * 4 + 0.1); lo[i] = m[i] - e + Math.min(0, go); hi[i] = m[i] + e + Math.max(0, go) }
      for (let X = Math.floor(lo[0] / SQ); X <= Math.floor(hi[0] / SQ); X++) for (let Z = Math.floor(lo[2] / SQ); Z <= Math.floor(hi[2] / SQ); Z++) {
        if (!this.w.has(X * SQ, Z * SQ)) { if (this.w.inside(X * SQ, 8, Z * SQ)) ok = false; continue }
        for (let Y = Math.max(0, Math.floor(lo[1] / SQ)); Y <= Math.min((WY >> 4) - 1, Math.floor(hi[1] / SQ)); Y++) { const l = this.land.get(sq(X, Y, Z)); if (l) l.at = this.tick; else this.makeLand(X, Y, Z) }
      }
    }
    return ok
  }

  // ------------------------------------------------------------ bodies
  /** Takes in a rig that stands on its own, with everything that hangs on it. */
  private hold(r: Rig, free: boolean): Held {
    let h = this.held.get(r.id); const fresh = !h
    if (!h) {
      const O = this.origin, d = (free ? R!.RigidBodyDesc.dynamic() : R!.RigidBodyDesc.kinematicPositionBased()).setTranslation(r.P[0] - O[0], r.P[1] - O[1], r.P[2] - O[2]).setRotation({ x: r.O[0], y: r.O[1], z: r.O[2], w: r.O[3] }).setLinvel(...r.v).setAngvel({ x: r.w[0], y: r.w[1], z: r.w[2] }).setCanSleep(false).setLinearDamping(0).setAngularDamping(0)
      h = { r, body: this.room.createRigidBody(d), free, shapes: new Map(), mass: 1, com: [0, 0, 0], inertia: [1, 1, 1, 0, 0, 0], stale: true, f: [0, 0, 0], t: [0, 0, 0], cw: [...r.P], waiting: false, was: [...r.v], rolls: false }
      this.held.set(r.id, h)
    } else if (h.free !== free) { h.free = free; h.body.setBodyType(free ? R!.RigidBodyType.Dynamic : R!.RigidBodyType.KinematicPositionBased, true); if (free) this.throw(h) }
    this.shape(h); if (fresh) this.throw(h)
    return h
  }
  drop(id: number) { const h = this.held.get(id); if (!h) return; for (const [k, j] of this.joints) if (j.a === h.body || j.b === h.body) { this.room.removeImpulseJoint(j.j, true); this.joints.delete(k) } this.room.removeRigidBody(h.body); this.held.delete(id) }
  /** Joins couplings that hold on to each other. The land counts as a body that never moves. */
  private couple() {
    const O = this.origin, seen = new Set<number>()
    for (const t of this.ties()) {
      if (t.kind === 'rope') continue
      const A = t.ra && this.held.get(this.rigs.root(t.ra).id), B = t.rb && this.held.get(this.rigs.root(t.rb).id); if ((t.ra && !A) || (t.rb && !B) || !(A?.free || B?.free)) continue
      const base = (this.base ??= this.room.createRigidBody(R!.RigidBodyDesc.fixed())), on = (h: Held | null | undefined, r: Rig | null, p: V3): V3 => { const q = r ? r.real(...p) : p; return h ? unspin(h.r.O, sub(q, h.r.P)) : sub(q, O) }
      const a = A?.body ?? base, b = B?.body ?? base, pa = on(A, t.ra, t.pa), pb = on(B, t.rb, t.pb), sig = [...pa, ...pb].map((v) => v.toFixed(2)).join() + t.kind + !!t.rail; seen.add(t.id)
      const old = this.joints.get(t.id); if (old && old.a === a && old.b === b && old.sig === sig) continue
      if (old) this.room.removeImpulseJoint(old.j, true)
      const v = (p: V3) => ({ x: p[0], y: p[1], z: p[2] }), qa: Quat = A?.r.O ?? NOTURN, qb: Quat = B?.r.O ?? NOTURN, rel = straight(qmul(qinv(qb), qa))
      // Wagons in a tight bend may overlap at the corners; nothing but that is said about them here.
      if (t.rail) { const j = this.room.createImpulseJoint(R!.JointData.generic(v(pa), v(pb), { x: 1, y: 0, z: 0 }, 0 as Rapier.JointAxesMask), a, b, true); j.setContactsEnabled(false); this.joints.set(t.id, { j, a, b, sig }); continue }
      const d = t.kind === 'bar' ? R!.JointData.fixed(v(pa), { x: 0, y: 0, z: 0, w: 1 }, v(pb), { x: rel[0], y: rel[1], z: rel[2], w: rel[3] }) : R!.JointData.spherical(v(pa), v(pb))
      this.joints.set(t.id, { j: this.room.createImpulseJoint(d, a, b, true), a, b, sig })
    }
    for (const [k, j] of this.joints) if (!seen.has(k)) { this.room.removeImpulseJoint(j.j, true); this.joints.delete(k) }
    this.room.numSolverIterations = this.joints.size ? 8 : 4
  }
  /** Ropes pull when they are taut, a little like springs. */
  private pull() {
    for (const t of this.ties()) {
      if (t.rail && t.ra && t.rb) {
        const ra = this.rigs.root(t.ra), rb = this.rigs.root(t.rb), A = this.held.get(ra.id), B = this.held.get(rb.id); if (!A?.free || !B?.free) continue
        const a = t.ra.real(...t.pa), b = t.rb.real(...t.pb), da = spin(t.ra.O, t.rail[0]), db = spin(t.rb.O, t.rail[1]), T = sub(db, da), l = len(T); if (l < 0.3) continue
        const gap = ((a[0] - b[0]) * T[0] + (a[1] - b[1]) * T[1] + (a[2] - b[2]) * T[2]) / l, dot = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], m = 1 / (1 / A.mass + 1 / B.mass), v = -dot(ra.v, da) - dot(rb.v, db), F = Math.max(-m * 90, Math.min(m * 90, m * (150 * gap + 17 * v)))
        const f = (h: Held, d: V3, s: number) => { if (!h.waiting) { h.f[0] += d[0] * s; h.f[1] += d[1] * s; h.f[2] += d[2] * s } }; f(A, da, F); f(B, db, F); continue
      }
      if (t.kind !== 'rope') continue
      const A = t.ra && this.held.get(this.rigs.root(t.ra).id), B = t.rb && this.held.get(this.rigs.root(t.rb).id); if (!A?.free && !B?.free) continue
      const a = t.ra ? t.ra.real(...t.pa) : t.pa, b = t.rb ? t.rb.real(...t.pb) : t.pb, d = sub(b, a), l = len(d); if (l <= t.len || l < 0.05) continue
      const n: V3 = [d[0] / l, d[1] / l, d[2] / l], ma = A?.free ? A.mass : 1e9, mb = B?.free ? B.mass : 1e9, m = 1 / (1 / ma + 1 / mb), va = t.ra ? this.rigs.root(t.ra).speedAt(...a) : ([0, 0, 0] as V3), vb = t.rb ? this.rigs.root(t.rb).speedAt(...b) : ([0, 0, 0] as V3)
      const away = (vb[0] - va[0]) * n[0] + (vb[1] - va[1]) * n[1] + (vb[2] - va[2]) * n[2], F = Math.max(0, Math.min(m * 260, m * 130 * (l - t.len) + m * 9 * away)), f: V3 = [n[0] * F, n[1] * F, n[2] * F]
      if (A?.free && !A.waiting) this.push(A, f, a); if (B?.free && !B.waiting) this.push(B, [-f[0], -f[1], -f[2]], b)
    }
  }
  /** Puts a body where its rig says it is, with its speed. */
  throw(h: Held) {
    const r = h.r, O = this.origin
    h.body.setTranslation({ x: r.P[0] - O[0], y: r.P[1] - O[1], z: r.P[2] - O[2] }, true); h.body.setRotation({ x: r.O[0], y: r.O[1], z: r.O[2], w: r.O[3] }, true)
    const c = cross(r.w, spin(r.O, h.com)); h.body.setLinvel({ x: r.v[0] + c[0], y: r.v[1] + c[1], z: r.v[2] + c[2] }, true); h.body.setAngvel({ x: r.w[0], y: r.w[1], z: r.w[2] }, true)
  }
  /** Keeps the shapes of a body in step with its blocks and with the parts that moved. */
  private shape(h: Held) {
    const fam = this.rigs.family(h.r), ids = new Set(fam.map((r) => r.id)), inv = qinv(h.r.O)
    for (const [id, s] of h.shapes) if (!ids.has(id)) { for (const l of s.list) this.room.removeCollider(l.c, true); h.shapes.delete(id); h.stale = true }
    for (const r of fam) {
      const c = this.rigs.of(r), p: V3 = r === h.r ? [0, 0, 0] : spin(inv, sub(r.P, h.r.P)), q: Quat = r === h.r ? [0, 0, 0, 1] : qmul(inv, r.O)
      let s = h.shapes.get(r.id)
      if (!s || s.rev !== r.rev) {
        for (const l of s?.list ?? []) this.room.removeCollider(l.c, true)
        s = { rev: r.rev, packed: r.packed, list: r.cfg.own ? [] : this.build(h, r, c), p: r.cfg.own ? p : [1e9, 0, 0], q }; h.shapes.set(r.id, s); h.stale = true
      }
      if (s.packed !== r.packed) { s.packed = r.packed; h.stale = true }
      if (r.cfg.own) continue // propellers and wheels made of blocks turn freely and bump into nothing
      if (len(sub(s.p, p)) > 1e-4 || Math.abs(s.q[0] - q[0]) + Math.abs(s.q[1] - q[1]) + Math.abs(s.q[2] - q[2]) + Math.abs(s.q[3] - q[3]) > 1e-5) {
        for (const l of s.list) { const t = add(p, spin(q, l.at)); l.c.setTranslationWrtParent({ x: t[0], y: t[1], z: t[2] }); l.c.setRotationWrtParent({ x: q[0], y: q[1], z: q[2], w: q[3] }) }
        if (fam.length > 1) h.stale = true
        s.p = p; s.q = q
      }
    }
    if (!h.stale) return
    h.stale = false
    const m = combine(fam.map((r) => ({ c: this.rigs.of(r), at: r === h.r ? (v: V3) => sub(v, r.pv) : (v: V3) => spin(inv, sub(r.real(...v), h.r.P)) })))
    h.mass = m.mass; h.com = m.com; h.inertia = m.inertia
    const [I, f] = principal(m.inertia)
    h.body.setAdditionalMassProperties(m.mass, { x: m.com[0], y: m.com[1], z: m.com[2] }, { x: I[0], y: I[1], z: I[2] }, { x: f[0], y: f[1], z: f[2], w: f[3] }, true)
  }
  private build(h: Held, r: Rig, c: Census) {
    const under = r === h.r ? this.under(r) : null, low: number[][] = [], vox: number[] = [], core: V3[] = [], odd: [number, number, number, number][] = [], list: { c: Collider; at: V3; low?: boolean }[] = [], fx = Math.floor(r.pv[0]), fy = Math.floor(r.pv[1]), fz = Math.floor(r.pv[2])
    for (let i = 0; i < c.n; i++) { const s = c.st[i]; if (!SOLID[s]) continue; const [x, y, z] = c.pos(i); if (ROUND.has(defOf(s).key)) { core.push([x + 0.5 - r.pv[0], y + 0.5 - r.pv[1], z + 0.5 - r.pv[2]]); continue } if (under && y < under(x + 0.5, z + 0.5) - 0.02) { for (const b of CUBE[s] ? [[x, y, z, x + 1, y + 1, z + 1]] : boxesIn(this.w, [[x, y, z, s]])) low.push(b); continue } if (CUBE[s]) vox.push(x - fx, y - fy, z - fz); else odd.push([x, y, z, s]) }
    // Slabs, panes and the like keep their true shape: a car has to fit through a doorway. Rows of them become one long box.
    let bs = weld(boxesIn(this.w, odd))
    // What is low is cut in two: the lower part gives way to the land. At the outer edge, where nothing stands above it far and wide, a thin strip stays on top, to stop at walls.
    const give: number[][] = [], keep: number[][] = []
    for (const b of low) { const x = Math.floor(b[0] + 0.01), y = Math.floor(b[1] + 0.01) + 1, z = Math.floor(b[2] + 0.01); let up = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, k]) => SOLID[this.w.get(x + i, y - 1, z + k)]); for (let i = -2; i < 3 && !up; i++) for (let k = -2; k < 3 && !up; k++) up = !!SOLID[this.w.get(x + i, y, z + k)]
      const t = Math.max(b[1], Math.min(under!(x + 0.5, z + 0.5), up ? b[4] : b[4] - 0.15)); if (t > b[1] + 0.02) give.push([b[0], b[1], b[2], b[3], t, b[5]]); if (b[4] > t + 0.02) keep.push([b[0], t > b[1] + 0.02 ? t : b[1], b[2], b[3], b[4], b[5]]) }
    if (bs.length > 1200) { for (const o of odd) vox.push(o[0] - fx, o[1] - fy, o[2] - fz); bs = [] }
    // Two centimetres narrower on every side than it looks: a train fits its platform and a lift its shaft without a gap, and must not catch on them.
    const o = c.box, kx = 1 - 0.04 / Math.max(1, o[3] - o[0]), kz = 1 - 0.04 / Math.max(1, o[5] - o[2]), mx = (o[0] + o[3]) / 2 - r.pv[0], mz = (o[2] + o[5]) / 2 - r.pv[2], X = (x: number) => mx + (x - mx) * kx, Z = (z: number) => mz + (z - mz) * kz
    const put = (d: Rapier.ColliderDesc, at: V3, low = false) => list.push({ c: this.room.createCollider(d.setTranslation(...at).setDensity(0).setFriction(0.5).setCollisionGroups(low && h.rolls ? EDGE : BODY), h.body), at, low })
    if (vox.length) put(R!.ColliderDesc.voxels(new Int32Array(vox), { x: kx, y: 1, z: kz }), [X(fx - r.pv[0]), fy - r.pv[1], Z(fz - r.pv[2])])
    // Wheels feel their way over the ground themselves; only their middle is hard.
    for (const p of core) put(R!.ColliderDesc.ball(0.2), p, true)
    for (const [l, soft] of [[bs, false], [weld(keep), false], [weld(give), true]] as const) for (const b of l) put(R!.ColliderDesc.cuboid(((b[3] - b[0]) / 2) * kx, (b[4] - b[1]) / 2, ((b[5] - b[2]) / 2) * kz), [X((b[0] + b[3]) / 2 - r.pv[0]), (b[1] + b[4]) / 2 - r.pv[1], Z((b[2] + b[5]) / 2 - r.pv[2])], soft)
    return list
  }

  /** Lets the low edge of something give way to the land, or not. */
  rolls(h: Held, on: boolean) { if (h.rolls === on) return; h.rolls = on; for (const s of h.shapes.values()) for (const l of s.list) if (l.low) l.c.setCollisionGroups(on ? EDGE : BODY) }

  // ------------------------------------------------------------ a step
  /** Adds a force (in newtons) at a real place. */
  push(h: Held, f: V3, at: V3) { h.f[0] += f[0]; h.f[1] += f[1]; h.f[2] += f[2]; const x = at[0] - h.cw[0], y = at[1] - h.cw[1], z = at[2] - h.cw[2]; h.t[0] += y * f[2] - z * f[1]; h.t[1] += z * f[0] - x * f[2]; h.t[2] += x * f[1] - y * f[0] }
  /** How far one can go from a real place before the land is missing, up to `far`. */
  clear(x: number, z: number, dx: number, dz: number, far: number) { for (let d = 0; d < far; d += 8) if (!this.w.has(Math.floor(x + dx * d), Math.floor(z + dz * d)) && this.w.inside(Math.floor(x + dx * d), 8, Math.floor(z + dz * d))) return d; return far }
  /** Moves everything on. `free` lists the rigs this computer moves, `fixed` those it only bumps into. */
  step(dt: number, free: Rig[], fixed: Rig[]) {
    this.tick++; this.room.timestep = dt
    if (free.length) { const p = free[0].P; if (Math.hypot(p[0] - this.origin[0], p[2] - this.origin[2]) > 2500) this.move([Math.round(p[0] / 256) * 256, 0, Math.round(p[2] / 256) * 256]) }
    const all = new Set<number>()
    for (const r of free) { all.add(r.id); this.hold(r, true) }
    for (const r of fixed) { all.add(r.id); const h = this.hold(r, false), O = this.origin; h.body.setNextKinematicTranslation({ x: r.P[0] - O[0], y: r.P[1] - O[1], z: r.P[2] - O[2] }); h.body.setNextKinematicRotation({ x: r.O[0], y: r.O[1], z: r.O[2], w: r.O[3] }) }
    for (const id of [...this.held.keys()]) if (!all.has(id)) this.drop(id)
    for (const r of free) {
      const h = this.held.get(r.id)!, b = h.body, ok = this.around(h, dt)
      if (ok === h.waiting) { h.waiting = !ok; b.setEnabled(ok); if (ok) { if (h.kept) r.v = h.kept; h.kept = undefined; this.throw(h) } else h.kept = [...r.v] }
      if (h.waiting) continue
      h.f = [0, 0, 0]; h.t = [0, 0, 0]; h.cw = add(r.P, spin(r.O, h.com)); { const v = b.linvel(); h.was = [v.x, v.y, v.z] }
      this.forces(h, dt)
    }
    this.couple(); this.pull()
    for (const r of free) { const h = this.held.get(r.id)!, b = h.body; if (h.waiting) continue; b.resetForces(false); b.resetTorques(false); b.addForce({ x: h.f[0], y: h.f[1], z: h.f[2] }, true); b.addTorque({ x: h.t[0], y: h.t[1], z: h.t[2] }, true) }
    this.room.step()
    for (const r of free) {
      const h = this.held.get(r.id)!; if (h.waiting) { r.v = [0, 0, 0]; r.w = [0, 0, 0]; continue }
      const p = h.body.translation(), q = h.body.rotation(), v = h.body.linvel(), w = h.body.angvel()
      if (!Number.isFinite(p.x + p.y + p.z + q.x + v.x)) { r.v = [0, 0, 0]; r.w = [0, 0, 0]; this.throw(h); continue }
      r.p = [p.x + this.origin[0], p.y + this.origin[1], p.z + this.origin[2]]; r.q = [q.x, q.y, q.z, q.w]
      // Rapier gives the speed of the centre of weight; rigs keep that of their pivot.
      const wv: V3 = [w.x, w.y, w.z], c = spin(r.q, h.com)
      r.w = wv; r.v = [v.x - (wv[1] * c[2] - wv[2] * c[1]), v.y - (wv[2] * c[0] - wv[0] * c[2]), v.z - (wv[0] * c[1] - wv[1] * c[0])]
      const jolt: V3 = [v.x - h.was[0] - (h.f[0] / h.mass) * dt, v.y - h.was[1] - (h.f[1] / h.mass - GRAVITY) * dt, v.z - h.was[2] - (h.f[2] / h.mass) * dt], lost = len(jolt)
      if (lost > 3) this.onCrash(h, lost, mul(jolt, 1 / lost))
    }
    // Land nobody has been near for two seconds.
    if (this.tick % 30 === 0) for (const [k, l] of this.land) if (this.tick - l.at > 120) this.dropLand(k)
  }
  private move(to: V3) { this.origin = to; for (const k of [...this.land.keys()]) this.dropLand(k); for (const id of [...this.held.keys()]) this.drop(id) }
  /** Would these boxes (real corners) touch anything other than `not`? */
  get stats() { return { bodies: this.held.size, land: this.land.size } }
}

/** A turn that is nearly a whole number of quarters becomes just that, so that stiffly joined things stand in line. */
function straight(q: Quat): Quat { const y = 2 * Math.atan2(q[1], q[3]), n = (Math.round(y / (Math.PI / 2)) * Math.PI) / 4, s: Quat = [0, Math.sin(n), 0, Math.cos(n)]; return Math.abs(q[0] * s[0] + q[1] * s[1] + q[2] * s[2] + q[3] * s[3]) > 0.985 ? s : q }
/** Boxes of cells that are not whole cubes, joined along x where they line up. */
export function boxesIn(w: World, cells: [number, number, number, number][]): number[][] {
  const out: number[][] = [], open = new Map<string, number[]>()
  cells.sort((a, b) => a[0] - b[0])
  for (const [x, y, z, s] of cells) for (const b of shapeAt(w, x, y, z, s, true)) {
    const key = `${y + b[1] / 16},${y + b[4] / 16},${z + b[2] / 16},${z + b[5] / 16},${x + b[0] / 16}`, had = open.get(key)
    if (had) { open.delete(key); had[3] = x + b[3] / 16; open.set(key.slice(0, key.lastIndexOf(',') + 1) + had[3], had); continue }
    const n = [x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16]
    out.push(n); open.set(key.slice(0, key.lastIndexOf(',') + 1) + n[3], n)
  }
  return out
}
/** The three main axes of an inertia tensor: how hard it is to turn around each, and how they lie. */
export function principal(t: number[]): [V3, Quat] {
  const a = [[t[0], t[3], t[4]], [t[3], t[1], t[5]], [t[4], t[5], t[2]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (let n = 0; n < 24; n++) {
    let p = 0, q = 1
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2 }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2 }
    if (Math.abs(a[p][q]) < 1e-6 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]) + 1e-9)) break
    const h = (a[q][q] - a[p][p]) / (2 * a[p][q]), tn = Math.sign(h || 1) / (Math.abs(h) + Math.sqrt(h * h + 1)), c = 1 / Math.sqrt(tn * tn + 1), s = tn * c
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y }
  }
  // Columns of v are the axes; make them right-handed before turning them into a rotation.
  const det = v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) - v[0][1] * (v[1][0] * v[2][2] - v[1][2] * v[2][0]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])
  if (det < 0) for (let k = 0; k < 3; k++) v[k][2] = -v[k][2]
  const m = v, tr = m[0][0] + m[1][1] + m[2][2]
  let q: Quat
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4] }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s] }
  else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s] }
  else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s] }
  return [[Math.max(1, a[0][0]), Math.max(1, a[1][1]), Math.max(1, a[2][2])], q]
}
