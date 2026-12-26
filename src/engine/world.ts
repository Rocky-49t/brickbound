import { B } from '../content/blocks'
import type { Fine } from './fine'

// The world is a set of columns, each 32×32 blocks and twelve 32³ chunks tall.
export const CS = 32
export const VOL = CS * CS * CS
export const CY = 12
export const WY = CY * CS
export const GROUND = 64 // first air layer of a superflat world
export const SEA = 128
/** Furthest block from the centre in an "infinite" world. */
export const FAR = 130_000

/**
 * Beyond the edge lies the yard, a strip nobody can walk to. Everything that moves keeps its blocks there, in a slot of its own,
 * and only its picture and its collisions are carried to where it really is. So a chest on a ship is an ordinary chest at an ordinary place.
 */
export const YARD = 130_048, YARD_END = 131_072
export const inYard = (x: number) => x >= YARD
/** Slots are 256 blocks square, four across. Slot 0 stands for the world itself. Those near z = 0 come first, where numbers are finest. */
export const SLOT = 256, SLOTS = 4000
export const slotAt = (id: number): [number, number] => { const n = id - 1, r = n >> 2; return [YARD + (n & 3) * SLOT, (r & 1 ? -((r + 1) >> 1) : r >> 1) * SLOT] }
export const slotOf = (x: number, z: number) => { if (x < YARD) return 0; const r = Math.floor(z / SLOT); return ((r < 0 ? -r * 2 - 1 : r * 2) << 2) + (Math.floor((x - YARD) / SLOT) & 3) + 1 }
/** Yard columns by chunk. */
export const yardCol = (cx: number) => cx >= YARD >> 5

// A chunk key fits 30 bits: x 13, z 13, y 4. A column key is the same without y.
const KO = 4096
export const chunkKey = (cx: number, cy: number, cz: number) => ((((cx + KO) << 13) | (cz + KO)) << 4) | cy
export const chunkPos = (k: number): [number, number, number] => [(k >> 17) - KO, k & 15, ((k >> 4) & 8191) - KO]
export const colKey = (cx: number, cz: number) => ((cx + KO) << 13) | (cz + KO)
export const colPos = (k: number): [number, number] => [(k >> 13) - KO, (k & 8191) - KO]
/** Position key: x 18 bits, z 18, y 9. Too big for bit operators, exact as a number. */
const PO = 131072
export const posKey = (x: number, y: number, z: number) => ((x + PO) * 262144 + (z + PO)) * 512 + y
export const keyPos = (k: number): [number, number, number] => { const y = k % 512, r = (k - y) / 512, z = r % 262144; return [(r - z) / 262144 - PO, y, z - PO] }

export type WorldType = 'flat' | 'standard'
/** Everything that decides what an untouched world looks like. Fixed when a game is made. */
export interface WorldDef {
  type: WorldType
  scale: 1 | 2 // blocks per metre
  size: number // blocks across, 0 for infinite
  seed: number
  gen?: GenOpts
  /** Worlds from the first version sit at 0–512 instead of around zero. */
  legacy?: boolean
}
export interface GenOpts {
  v: number // generator version, so later improvements never move old worlds
  temp: number; humid: number; biomeSize: number; mountains: number; hills: number; drama: number; sea: number
  rivers: number; caves: number; ores: number; trees: number; rarity: number
  lakes?: number; built?: number // how common lakes and structures are
  oceans?: number; rough?: number // how common and wide seas are, and how broken up the ground is; since the third edition
  biomes: Record<string, number> // frequency, 0–2
  structures: Record<string, boolean>
}
/** What a new world is made with. */
export const GEN0: GenOpts = { v: 5, lakes: 1, built: 1, oceans: 1, rough: 1, temp: 0, humid: 0, biomeSize: 1, mountains: 1, hills: 1, drama: 1, sea: 0, rivers: 1, caves: 1, ores: 1, trees: 1, rarity: 1, biomes: {}, structures: {} }
export const LEGACY: WorldDef = { type: 'flat', scale: 2, size: 512, seed: 0, legacy: true }
export interface Bounds { x0: number; x1: number; z0: number; z1: number } // blocks, end exclusive
export function boundsOf(d: WorldDef): Bounds {
  if (d.legacy) return { x0: 0, x1: 512, z0: 0, z1: 512 }
  const h = d.size ? Math.min(FAR, d.size / 2) : FAR
  return { x0: -h, x1: h, z0: -h, z1: h }
}

/** Cells changed together, grouped by chunk. Cell order: y, z, x. */
export type Batch = Map<number, { idx: Uint16Array; val: Uint16Array }>

// ------------------------------------------------------------ shared chunks
// Chunks made of one block, or of flat layers, are shared instead of stored. They are copied on the first edit.
const shared = new WeakSet<Uint16Array>()
const uniforms = new Map<number, Uint16Array>()
export function uniform(s: number) {
  let a = uniforms.get(s)
  if (!a) { a = new Uint16Array(VOL).fill(s); shared.add(a); uniforms.set(s, a) }
  return a
}
const layered = new Map<string, Uint16Array>()
export function layers(rows: ArrayLike<number>) {
  const k = Array.prototype.join.call(rows, ',')
  let a = layered.get(k)
  if (!a) { a = new Uint16Array(VOL); for (let y = 0; y < CS; y++) a.fill(rows[y], y << 10, (y + 1) << 10); shared.add(a); layered.set(k, a) }
  return a
}
export const isShared = (a: Uint16Array) => shared.has(a)
export const uniformOf = (a: Uint16Array) => (uniforms.get(a[0]) === a ? a[0] : -1)

/** A chunk on its way between threads: one block, 32 layers, or everything. */
export type Packed = number | Uint16Array
export function pack(a: Uint16Array): Packed {
  const f = a[0]
  let i = 0
  while (i < VOL && a[i] === f) i++
  if (i === VOL) return f
  if (i >= 1024) { // maybe layered
    const rows = new Uint16Array(CS)
    let ok = true
    for (let y = 0; y < CS && ok; y++) { const s = (rows[y] = a[y << 10]); for (let j = y << 10, e = j + 1024; j < e; j++) if (a[j] !== s) { ok = false; break } }
    if (ok) return rows
  }
  return a
}
export const unpack = (p: Packed) => (typeof p === 'number' ? uniform(p) : p.length === CS ? layers(p) : p)

let flatCol: Uint16Array[] | null = null
export function flatColumn(legacy = false): Uint16Array[] {
  if (flatCol && !legacy) return flatCol
  const out: Uint16Array[] = []
  for (let cy = 0; cy < CY; cy++) out.push(layers(Array.from({ length: CS }, (_, i) => { const y = cy * CS + i; return y >= GROUND ? 0 : y === GROUND - 1 ? B.grass : y >= GROUND - (legacy ? 7 : 4) ? B.dirt : y === 0 && !legacy ? B.bedrock : B.stone })))
  if (!legacy) flatCol = out
  return out
}

// ------------------------------------------------------------ saved changes
const NONE = 0xffff
/** What players changed in one chunk. Sparse until it is worth a full array. */
export class Mod {
  private m: Map<number, number> | null = new Map()
  private d: Uint16Array | null = null
  size = 0
  set(i: number, v: number) {
    if (this.d) { if (this.d[i] === NONE) this.size++; this.d[i] = v; return }
    this.m!.set(i, v); this.size = this.m!.size
    if (this.size > 1500) { this.d = new Uint16Array(VOL).fill(NONE); for (const [k, x] of this.m!) this.d[k] = x; this.m = null }
  }
  get(i: number) { return this.d ? (this.d[i] === NONE ? -1 : this.d[i]) : this.m!.get(i) ?? -1 }
  delete(i: number) { if (this.d) { if (this.d[i] !== NONE) { this.d[i] = NONE; this.size-- } } else { this.m!.delete(i); this.size = this.m!.size } }
  /** Every changed cell, in no particular order. */
  each(fn: (i: number, v: number) => void) { if (this.d) { for (let i = 0; i < VOL; i++) if (this.d[i] !== NONE) fn(i, this.d[i]) } else for (const [i, v] of this.m!) fn(i, v) }
  /** Sorted cells, ready to send or save. */
  cells(): { idx: Uint16Array; val: Uint16Array } {
    const idx = new Uint16Array(this.size), val = new Uint16Array(this.size)
    let n = 0
    if (this.d) { for (let i = 0; i < VOL; i++) if (this.d[i] !== NONE) { idx[n] = i; val[n++] = this.d[i] } }
    else { idx.set([...this.m!.keys()].sort((a, b) => a - b)); for (; n < idx.length; n++) val[n] = this.m!.get(idx[n])! }
    return { idx, val }
  }
  applyTo(a: Uint16Array) { if (this.d) { for (let i = 0; i < VOL; i++) if (this.d[i] !== NONE) a[i] = this.d[i] } else for (const [i, v] of this.m!) a[i] = v }
}

const EMPTY = Array.from({ length: CY }, () => uniform(0))
export class World {
  /** What a cell of small blocks holds. Kept by whoever owns the world. */
  fineAt: (x: number, y: number, z: number) => Fine | null = () => null
  /** How fast the ground carries whoever stands on it: belts. */
  flow: ((x: number, y: number, z: number) => [number, number] | null) | null = null
  chunks = new Map<number, Uint16Array>()
  mods = new Map<number, Mod>()
  cols = new Set<number>()
  def: WorldDef = LEGACY
  bounds = boundsOf(LEGACY)
  /** Produces an untouched column when something needs one that is not loaded. */
  source: ((cx: number, cz: number) => Uint16Array[]) | null = null
  private lk = -1
  private lc: Uint16Array | undefined

  setup(d: WorldDef) { this.def = d; this.bounds = boundsOf(d); this.chunks.clear(); this.cols.clear(); this.peeked.clear(); this.lk = -1; if (d.type === 'flat') { const c = flatColumn(d.legacy); this.source = () => c } }
  get scale() { return this.def.scale }
  inside = (x: number, y: number, z: number) => y >= 0 && y < WY && (x >= YARD ? x < YARD_END : x >= this.bounds.x0 && x < this.bounds.x1 && z >= this.bounds.z0 && z < this.bounds.z1)
  has(x: number, z: number) { return this.cols.has(colKey(x >> 5, z >> 5)) }
  get = (x: number, y: number, z: number): number => {
    if (y < 0 || y >= WY) return 0
    const k = ((((x >> 5) + KO) << 13 | ((z >> 5) + KO)) << 4) | (y >> 5)
    if (k !== this.lk) { this.lk = k; this.lc = this.chunks.get(k) }
    return this.lc ? this.lc[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)] : 0
  }
  /** Takes in an untouched column and lays the saved changes over it. */
  install(cx: number, cz: number, col: Uint16Array[]) {
    this.cols.add(colKey(cx, cz)); this.lk = -1
    for (let cy = 0; cy < CY; cy++) {
      const k = chunkKey(cx, cy, cz), m = this.mods.get(k)
      let a = col[cy]
      if (m?.size) { if (shared.has(a)) a = a.slice(); m.applyTo(a) }
      this.chunks.set(k, a)
    }
  }
  /** Makes an empty column of the yard ready for use. */
  clear(cx: number, cz: number) { this.install(cx, cz, EMPTY) }
  unload(cx: number, cz: number) { this.cols.delete(colKey(cx, cz)); this.lk = -1; for (let cy = 0; cy < CY; cy++) this.chunks.delete(chunkKey(cx, cy, cz)) }
  /** The chunk's blocks, generated on the spot if it is not loaded. */
  chunk(k: number): Uint16Array {
    const a = this.chunks.get(k)
    if (a) return a
    const [cx, cy, cz] = chunkPos(k), ck = colKey(cx, cz)
    if (yardCol(cx)) { const m = this.mods.get(k); if (!m?.size) return uniform(0); const c = new Uint16Array(VOL); m.applyTo(c); return c }
    if (!this.source) return uniform(0)
    // Not loaded: look at a copy without loading it, so that light and meshes stay in step with the world.
    let col = this.peeked.get(ck)
    if (!col) { col = this.source(cx, cz); this.peeked.set(ck, col); if (this.peeked.size > 24) this.peeked.delete(this.peeked.keys().next().value!) }
    const m = this.mods.get(k)
    if (!m?.size) return col[cy]
    const c = col[cy].slice(); m.applyTo(c)
    return c
  }
  private peeked = new Map<number, Uint16Array[]>()
  loaded(b: Batch) { for (const k of b.keys()) if (!this.chunks.has(k)) return false; return true }
  own(k: number) {
    let a = this.chunk(k)
    if (shared.has(a)) { a = a.slice(); this.chunks.set(k, a); this.lk = -1 }
    return a
  }
  apply(b: Batch) {
    for (const [k, { idx, val }] of b) {
      let m = this.mods.get(k)
      if (!m) this.mods.set(k, (m = new Mod()))
      if (yardCol((k >> 17) - KO)) { for (let i = 0; i < idx.length; i++) if (val[i]) m.set(idx[i], val[i]); else m.delete(idx[i]); if (!m.size) this.mods.delete(k) } // nothing is what the yard is made of
      else for (let i = 0; i < idx.length; i++) m.set(idx[i], val[i])
      if (!this.chunks.has(k)) continue
      const c = this.own(k)
      for (let i = 0; i < idx.length; i++) c[idx[i]] = val[i]
    }
  }
  /** Values currently in the world at the cells of `b`. */
  capture(b: Batch): Batch {
    const out: Batch = new Map()
    for (const [k, { idx }] of b) {
      const c = this.chunk(k), val = new Uint16Array(idx.length)
      for (let i = 0; i < idx.length; i++) val[i] = c[idx[i]]
      out.set(k, { idx, val })
    }
    return out
  }
  /** Highest block that stops a fall, or -1 when the column is not loaded. */
  top(x: number, z: number, solid: ArrayLike<number>, from = WY - 1) {
    if (!this.has(x, z)) return -1
    for (let y = from; y >= 0; y--) {
      const c = this.chunks.get(chunkKey(x >> 5, y >> 5, z >> 5))!
      if (c === uniforms.get(0)) { y = (y >> 5) << 5; continue }
      if (solid[c[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]]) return y
    }
    return 0
  }
  /** Everything saved, as one batch. */
  changes(): Batch { const out: Batch = new Map(); for (const [k, m] of this.mods) if (m.size) out.set(k, m.cells()); return out }
}

export const batchSize = (b: Batch) => { let n = 0; for (const c of b.values()) n += c.idx.length; return n }

/** Collects cells; the last write to a cell wins. */
export class BatchBuilder {
  private map = new Map<number, Map<number, number> | Int32Array>()
  count = 0
  constructor(public world?: World) {}
  set(x: number, y: number, z: number, s: number) {
    if (y < 0 || y >= WY || (this.world && !this.world.inside(x, y, z))) return
    const k = chunkKey(x >> 5, y >> 5, z >> 5), i = ((y & 31) << 10) | ((z & 31) << 5) | (x & 31)
    let c = this.map.get(k)
    if (!c) this.map.set(k, (c = new Map()))
    if (c instanceof Map) {
      if (!c.has(i)) this.count++
      c.set(i, s)
      if (c.size > 3000) { const d = new Int32Array(VOL).fill(-1); for (const [j, v] of c) d[j] = v; this.map.set(k, d) }
    } else { if (c[i] < 0) this.count++; c[i] = s }
  }
  get(x: number, y: number, z: number) { const c = this.map.get(chunkKey(x >> 5, y >> 5, z >> 5)); if (!c) return -1; const i = ((y & 31) << 10) | ((z & 31) << 5) | (x & 31); return c instanceof Map ? c.get(i) ?? -1 : c[i] }
  has(x: number, y: number, z: number) { return this.get(x, y, z) >= 0 }
  /** Finished batch; cells already equal to `world` are dropped. */
  build(world?: World): Batch {
    const out: Batch = new Map()
    for (const [k, c] of this.map) {
      const cur = world?.chunk(k), idx: number[] = [], val: number[] = []
      const add = (i: number, v: number) => { if (!cur || cur[i] !== v) { idx.push(i); val.push(v) } }
      if (c instanceof Map) for (const i of [...c.keys()].sort((a, b) => a - b)) add(i, c.get(i)!)
      else for (let i = 0; i < VOL; i++) if (c[i] >= 0) add(i, c[i])
      if (idx.length) out.set(k, { idx: Uint16Array.from(idx), val: Uint16Array.from(val) })
    }
    return out
  }
}

export function forBatch(b: Batch, fn: (x: number, y: number, z: number, s: number) => void) {
  for (const [k, { idx, val }] of b) {
    const [cx, cy, cz] = chunkPos(k)
    for (let i = 0; i < idx.length; i++) {
      const j = idx[i]
      fn(cx * CS + (j & 31), cy * CS + (j >> 10), cz * CS + ((j >> 5) & 31), val[i])
    }
  }
}
