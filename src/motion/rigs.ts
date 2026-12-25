import { chunkPos, colKey, inYard, keyPos, SLOT, SLOTS, slotAt, slotOf, YARD, yardCol, type Batch, type World } from '../engine/world'
import { takeCensus, type Census } from './census'
import { add, advance, clamp, cross, len, mad, NOTURN, qinv, qmul, slerp, spin, sub, unspin, type Quat, type V3 } from './math'

/** A vehicle, a group of blocks on a mover, or a piece that broke off. */
export type RigKind = 'craft' | 'part' | 'wreck'
/** What is saved and sent about a thing that moves. Its blocks lie in the yard and are saved with all others. */
export interface RigSave {
  id: number; kind: RigKind
  /** The point it turns around, at its place in the yard. */
  pv: V3
  /** Where that point really is, and how the thing is turned. For a part of something else: in the grid of that something. */
  p: V3; q: Quat
  v?: V3; w?: V3
  /** The thing it sits on, 0 for the world, and the cell of the mover that carries it. */
  parent?: number; at?: number
  /** Position of the mover: blocks along its line, or an angle. */
  t?: number
  name?: string
  /** Who launched it. */
  by?: string
  /** Settings of the helm. */
  cfg?: RigCfg
  /** Water inside, and how hot its balloon is. */
  wet?: number; heat?: number
}
export interface RigCfg { steady?: 0 | 1 | 2; /** Lies still until someone drives it. */ parked?: boolean; [k: string]: unknown }
/** Where in its slot a rig is built, so that it uses few chunks and has room to grow. */
export const FLOOR = 132, CORNER = 96
/** How many blocks may move as one, and how far they may reach. Long enough for a ship that planes can land on. */
export const MOST = 32000, WIDEST = 160
/** Along one side: what is wide starts further out, so that all of it stays inside the slot. */
export const inset = (wide: number) => (wide > 120 ? 48 : CORNER + (wide <= 24 ? 4 : 0))

export interface Live { gas: number; steer: number; up: number; roll: number; pitch: number; yaw: number; brake: number; driver: boolean; heat: number; wet: number }
export class Rig implements RigSave {
  id: number; kind: RigKind; pv: V3; p: V3; q: Quat; v: V3 = [0, 0, 0]; w: V3 = [0, 0, 0]; parent = 0; at = 0; t = 0; name?: string; by?: string; cfg: RigCfg = {}
  /** Position and turn in the real world, whatever it sits on. Kept up by `place`. */
  P: V3; O: Quat
  /** Cells it takes up in the yard, end exclusive. Empty while x1 ≤ x0. */
  box: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0]
  /** How many blocks it has, and how far it reaches from its middle. */
  count = 0
  radius = 1
  private mid: V3 = [0, 0, 0]
  /** The player whose computer moves it; 0 is the host. */
  owner = 0
  /** Bumped when a block of it changes. */
  rev = 0
  /** Counts up when only what is inside its chests and tanks has changed. */
  packed = 0
  /** What came in from whoever moves it, for smoothing. */
  heard: { at: number; p: V3; q: Quat; t: number }[] = []
  still = 0
  /** What whoever moves it is doing with it, and the water aboard. Sent along with its place. */
  live: Live = { gas: 0, steer: 0, up: 0, roll: 0, pitch: 0, yaw: 0, brake: 1, driver: false, heat: 0, wet: 0 }
  /** What pulls it, if it hangs on something that is driven. */
  towed = 0
  /** Who would drive it if it stood alone. */
  pilot = 0

  constructor(s: RigSave) {
    this.id = s.id; this.kind = s.kind; this.pv = [...s.pv]; this.p = [...s.p]; this.q = [...s.q]; this.P = [...s.p]; this.O = [...s.q]
    this.take(s)
  }
  take(s: Partial<RigSave>) {
    if (s.v) this.v = [...s.v]; if (s.w) this.w = [...s.w]
    if (s.p) this.p = [...s.p]; if (s.q) this.q = [...s.q]; if (s.pv) this.pv = [...s.pv]
    this.parent = s.parent ?? this.parent; this.at = s.at ?? this.at; this.t = s.t ?? this.t; this.name = s.name ?? this.name; this.by = s.by ?? this.by
    if (s.cfg) this.cfg = s.cfg
    if (s.wet !== undefined) this.live.wet = s.wet; if (s.heat !== undefined) this.live.heat = s.heat
    if (s.kind) this.kind = s.kind
  }
  save(): RigSave {
    const r = (a: number[], k = 1e4) => a.map((x) => Math.round(x * k) / k), o: RigSave = { id: this.id, kind: this.kind, pv: this.pv, p: r(this.p) as V3, q: r(this.q, 1e6) as Quat }
    if (len(this.v) > 0.01) o.v = r(this.v) as V3
    if (len(this.w) > 0.01) o.w = r(this.w) as V3
    if (this.parent) o.parent = this.parent
    if (this.at) o.at = this.at
    if (this.t) o.t = Math.round(this.t * 1e4) / 1e4
    if (this.name) o.name = this.name
    if (this.by) o.by = this.by
    if (Object.keys(this.cfg).length) o.cfg = this.cfg
    if (this.live.wet > 0.1) o.wet = Math.round(this.live.wet * 10) / 10
    if (this.live.heat > 0.01) o.heat = Math.round(this.live.heat * 100) / 100
    return o
  }
  /** From the yard to where it really is. */
  real(x: number, y: number, z: number): V3 { return add(this.P, spin(this.O, [x - this.pv[0], y - this.pv[1], z - this.pv[2]])) }
  /** From the real world to its place in the yard. */
  local(x: number, y: number, z: number): V3 { return add(this.pv, unspin(this.O, [x - this.P[0], y - this.P[1], z - this.P[2]])) }
  /** How fast a real place that moves along with it is moving. */
  speedAt(x: number, y: number, z: number): V3 { return add(this.v, cross(this.w, [x - this.P[0], y - this.P[1], z - this.P[2]])) }
  middle(): V3 { return this.real(...this.mid) }
  measure(b: [number, number, number, number, number, number]) {
    this.box = b; const [x0, y0, z0, x1, y1, z1] = b
    this.mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; this.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2
  }
  get size(): V3 { const b = this.box; return [b[3] - b[0], b[4] - b[1], b[5] - b[2]] }
  /** The cell of the mover it hangs on. */
  get mover(): V3 | null { return this.at ? keyPos(this.at) : null }
}

/** Everything that moves in a world. */
export class Rigs {
  map = new Map<number, Rig>()
  /** `load` tells the weight of what is inside a block that holds things. */
  constructor(private world: World, private load: (x: number, y: number, z: number) => number = () => 0) {}
  private known = new Map<number, { rev: number; packed: number; c: Census }>()
  /** What a rig is made of, counted anew after a change. */
  of(r: Rig): Census {
    let k = this.known.get(r.id)
    if (!k || k.rev !== r.rev || k.packed !== r.packed) { k = { rev: r.rev, packed: r.packed, c: takeCensus(this.world, r, this.load) }; this.known.set(r.id, k); r.count = k.c.n; if (r.count) r.measure(k.c.box) }
    return k.c
  }
  /** Notes which rigs a change of blocks touches. */
  touched(b: Batch) { const l = new Set<Rig>(); for (const k of b.keys()) { const [cx, , cz] = chunkPos(k); if (yardCol(cx)) { const r = this.at(cx << 5, cz << 5); if (r && !l.has(r)) { r.rev++; l.add(r) } } } return l }
  /** Called when one is added, changed in kind, or gone. */
  onChange: (r: Rig, gone: boolean) => void = () => {}
  get(id: number) { return this.map.get(id) }
  [Symbol.iterator]() { return this.map.values() }
  get size() { return this.map.size }
  add(s: RigSave) {
    const old = this.map.get(s.id)
    if (old) { old.take(s); this.place(old); return old }
    const r = new Rig(s); this.map.set(s.id, r); this.place(r); this.onChange(r, false)
    return r
  }
  remove(id: number) { const r = this.map.get(id); if (!r) return; this.map.delete(id); this.known.delete(id); this.rested.set(id, Date.now() + 20000); this.onChange(r, true) }
  clear() { for (const r of [...this.map.values()]) this.remove(r.id) }
  /** The lowest free slot. Slots used a moment ago are left alone, so that a late change does not land in someone else's blocks. */
  free(): number { const now = Date.now(); for (let i = 1; i <= SLOTS; i++) if (!this.map.has(i) && (this.rested.get(i) ?? 0) < now) return i; return 0 }
  rested = new Map<number, number>()
  /** What a place in the yard belongs to. */
  at(x: number, z: number) { return x >= YARD ? this.map.get(slotOf(x, z)) : undefined }
  /** Yard coordinates become real ones; real ones stay as they are. */
  real = (x: number, y: number, z: number): V3 => { const r = this.at(x, z); return r ? r.real(x, y, z) : [x, y, z] }
  /** The outermost thing: what a crane's arm stands on. */
  root(r: Rig): Rig { for (let i = 0; i < 12 && r.parent; i++) { const u = this.map.get(r.parent); if (!u) break; r = u } return r }
  kids(id: number) { return [...this.map.values()].filter((r) => r.parent === id && r.id !== id) }
  /** Everything that moves as one with this, itself first. */
  family(r: Rig): Rig[] { const out = [r]; for (let i = 0; i < out.length; i++) for (const k of this.map.values()) if (k.parent === out[i].id && !out.includes(k)) out.push(k); return out }
  /** Works out where a rig really is, from what it sits on. */
  place(r: Rig) {
    const u = r.parent ? this.map.get(r.parent) : undefined
    if (!u) { r.P = r.p; r.O = r.q; return }
    r.P = u.real(...r.p); r.O = qmul(u.O, r.q)
  }
  /** All of them, parents before children. */
  settle() { const done = new Set<number>(), go = (r: Rig) => { if (done.has(r.id)) return; done.add(r.id); const u = r.parent ? this.map.get(r.parent) : undefined; if (u) go(u); this.place(r) }; for (const r of this.map.values()) go(r) }
  /** Rigs whose reach comes within `d` of a real place. */
  near(x: number, y: number, z: number, d: number): Rig[] { const out: Rig[] = []; for (const r of this.map.values()) { if (!this.of(r).n) continue; const m = r.middle(); if (Math.hypot(m[0] - x, m[1] - y, m[2] - z) < r.radius + d) out.push(r) } return out }
  /** Yard columns a rig needs so that its light and its faces can be worked out. */
  cols(r: Rig, into: Set<number>) {
    this.of(r); const [sx, sz] = slotAt(r.id), b = r.count ? r.box : [sx + CORNER, 0, sz + CORNER, sx + CORNER + 1, 0, sz + CORNER + 1]
    for (let x = (b[0] >> 5) - 1; x <= ((b[3] - 1) >> 5) + 1; x++) for (let z = (b[2] >> 5) - 1; z <= ((b[5] - 1) >> 5) + 1; z++) if (inYard(x << 5) && slotOf(x << 5, z << 5) === r.id) into.add(colKey(x, z))
  }
  /** May a block be put at this place of the yard? */
  room(x: number, y: number, z: number) {
    const r = this.at(x, z); if (!r) return false
    this.of(r); const [sx, sz] = slotAt(r.id), b = r.count ? r.box : [x, y, z, x, y, z]
    if (x < sx + 34 || z < sz + 34 || x >= sx + SLOT - 34 || z >= sz + SLOT - 34 || y < 2 || y > 380) return false
    return Math.max(b[3], x + 1) - Math.min(b[0], x) <= WIDEST && Math.max(b[4], y + 1) - Math.min(b[1], y) <= WIDEST && Math.max(b[5], z + 1) - Math.min(b[2], z) <= WIDEST
  }
}

/** Takes one rig a step towards where its mover says it is. */
export function hear(r: Rig, at: number, p: V3, q: Quat, t: number) { r.heard.push({ at, p, q, t }); if (r.heard.length > 12) r.heard.shift() }
/** Where it was heard to be at a time, between the two nearest reports; a little beyond the last one along its course. */
export function follow(r: Rig, at: number): { p: V3; q: Quat; t: number } | null {
  const h = r.heard; if (!h.length) return null
  while (h.length > 2 && h[1].at <= at) h.shift()
  const a = h[0], b = h[1]
  if (at <= a.at || !b) { const s = clamp((at - a.at) / 1000, 0, 0.25); return s && !r.parent ? { p: mad(a.p, r.v, s), q: advance(a.q, r.w, s), t: a.t } : a }
  if (at >= b.at) { const s = Math.min(0.25, (at - b.at) / 1000); return r.parent ? b : { p: mad(b.p, r.v, s), q: advance(b.q, r.w, s), t: b.t } }
  const k = (at - a.at) / (b.at - a.at)
  return { p: [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k], q: slerp(a.q, b.q, k), t: a.t + (b.t - a.t) * k }
}
export { NOTURN, qinv, sub }
