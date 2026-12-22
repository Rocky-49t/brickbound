import { AIR, defOf, mirrorState, OPAQUE, rotateState } from '../../content/blocks'
import { BatchBuilder, posKey, keyPos, type Batch, type World, batchSize } from '../../engine/world'
import type { Meta, MetaMap } from '../../net/codec'

export type V3 = [number, number, number]
export interface Region { min: V3; max: V3 } // inclusive
export type ShapeKind = 'box' | 'sphere' | 'cylinder' | 'cone' | 'pyramid' | 'wall' | 'line' | 'floor'
export const regionOf = (a: V3, b: V3): Region => ({ min: a.map((v, i) => Math.min(v, b[i])) as V3, max: a.map((v, i) => Math.max(v, b[i])) as V3 })
export const sizeOf = (r: Region): V3 => [0, 1, 2].map((i) => r.max[i] - r.min[i] + 1) as V3
export const volumeOf = (r: Region) => { const [a, b, c] = sizeOf(r); return a * b * c }
export const LIMIT = 2_000_000

export interface ShapeOpts { hollow: boolean; thickness: number; caps: boolean; from?: V3; to?: V3 }
type Emit = (x: number, y: number, z: number) => void

function inside(kind: ShapeKind, r: Region) {
  const [sx, sy, sz] = sizeOf(r), cx = r.min[0] + sx / 2, cy = r.min[1] + sy / 2, cz = r.min[2] + sz / 2
  // The small allowance rounds odd and even sizes the way people expect.
  const e2 = (u: number, v: number, w = 0) => u * u + v * v + w * w <= 1
  return (x: number, y: number, z: number): boolean => {
    if (x < r.min[0] || y < r.min[1] || z < r.min[2] || x > r.max[0] || y > r.max[1] || z > r.max[2]) return false
    const u = (x + 0.5 - cx) / (sx / 2), v = (y + 0.5 - cy) / (sy / 2), w = (z + 0.5 - cz) / (sz / 2)
    switch (kind) {
      case 'sphere': return e2(u, v, w)
      case 'cylinder': return e2(u, w)
      case 'cone': { const k = 1 - (y - r.min[1]) / sy, m = Math.max(k, 1 / Math.max(sx, sz)); return e2(u / m, w / m) }
      case 'pyramid': { const h = y - r.min[1], step = Math.max(sx, sz) / 2 / sy, ix = h * step * (sx / Math.max(sx, sz)), iz = h * step * (sz / Math.max(sx, sz)); return x + 0.5 >= r.min[0] + ix && x + 0.5 <= r.max[0] + 1 - ix && z + 0.5 >= r.min[2] + iz && z + 0.5 <= r.max[2] + 1 - iz }
      default: return true
    }
  }
}
export function lineCells(a: V3, b: V3, emit: Emit) {
  const n = Math.max(...a.map((v, i) => Math.abs(b[i] - v)))
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; emit(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)) }
}
/** Every cell of a shape. */
export function shapeCells(kind: ShapeKind, r: Region, o: ShapeOpts, emit: Emit) {
  if ((kind === 'line' || kind === 'wall') && o.from && o.to) {
    const lo = -Math.floor((o.thickness - 1) / 2), hi = Math.floor(o.thickness / 2)
    if (kind === 'line') return lineCells(o.from, o.to, (x, y, z) => { for (let a = lo; a <= hi; a++) for (let b = lo; b <= hi; b++) for (let c = lo; c <= hi; c++) emit(x + a, y + b, z + c) })
    const alongX = Math.abs(o.to[0] - o.from[0]) >= Math.abs(o.to[2] - o.from[2])
    return lineCells([o.from[0], 0, o.from[2]], [o.to[0], 0, o.to[2]], (x, _, z) => { for (let y = r.min[1]; y <= r.max[1]; y++) for (let t = lo; t <= hi; t++) emit(x + (alongX ? 0 : t), y, z + (alongX ? t : 0)) })
  }
  const f = inside(kind, r), t = Math.max(1, o.thickness)
  for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++) {
    if (!f(x, y, z)) continue
    if (o.hollow && f(x - t, y, z) && f(x + t, y, z) && f(x, y, z - t) && f(x, y, z + t) && (!o.caps || (f(x, y - t, z) && f(x, y + t, z)))) continue
    emit(x, y, z)
  }
}

// ---------------------------------------------------------------- what to place and where
export interface Ingredient { state: number; weight: number }
const hash = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
export function mixer(p: Ingredient[], seed: number) {
  const total = p.reduce((n, i) => n + i.weight, 0) || 1
  return (x: number, y: number, z: number) => { let v = hash(x, y, z, seed) * total; for (const i of p) { v -= i.weight; if (v < 0) return i.state } return p[p.length - 1]?.state ?? AIR }
}
export type Mask = 'all' | 'air' | 'solid'
export interface Symmetry { x: boolean; z: boolean; rot: boolean; sx: number; sz: number } // sx, sz: sum of a cell and its mirror
export const NO_SYM: Symmetry = { x: false, z: false, rot: false, sx: 0, sz: 0 }

/** Writes cells through the mask and symmetry. */
export class Painter {
  b = new BatchBuilder()
  constructor(public w: World, private mask: Mask, private sym: Symmetry) {}
  put = (x: number, y: number, z: number, s: number) => {
    this.one(x, y, z, s)
    const { x: mx, z: mz, rot, sx } = this.sym, sz = (sx + this.sym.sz) & 1 ? this.sym.sz + 1 : this.sym.sz
    if (rot) { let [a, c, t] = [x, z, s]; for (let i = 0; i < 3; i++) { [a, c] = [(sx + sz) / 2 - c, (sz - sx) / 2 + a]; t = rotateState(t); this.one(a, y, c, t) } return }
    if (mx) this.one(sx - x, y, z, mirrorState(s, 0))
    if (mz) this.one(x, y, this.sym.sz - z, mirrorState(s, 2))
    if (mx && mz) this.one(sx - x, y, this.sym.sz - z, mirrorState(mirrorState(s, 0), 2))
  }
  private one(x: number, y: number, z: number, s: number) {
    if (!this.w.inside(x, y, z) || y < 1) return
    if (this.mask !== 'all') { const c = this.w.get(x, y, z); if (this.mask === 'air' ? c !== AIR : c === AIR) return }
    this.b.set(x, y, z, s)
  }
  done() { return this.b.build(this.w) }
}

// ---------------------------------------------------------------- clips
export const SKIP = 0xffff
export interface Clip { size: V3; data: Uint16Array; meta: [number, Meta][] } // meta keys index into data
const ci = (c: { size: V3 }, x: number, y: number, z: number) => (y * c.size[2] + z) * c.size[0] + x
export function copyRegion(w: World, meta: MetaMap, r: Region): Clip {
  const size = sizeOf(r), c: Clip = { size, data: new Uint16Array(size[0] * size[1] * size[2]), meta: [] }
  let i = 0
  for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++, i++) {
    c.data[i] = w.get(x, y, z) || SKIP
    const m = meta.get(posKey(x, y, z))
    if (m) c.meta.push([i, m.links ? { ...m, links: m.links.map((k) => { const [a, b, d] = keyPos(k); return packRel(a - x, b - y, d - z) }) } : m])
  }
  return c
}
// Links travel with a copy as offsets from the switch.
const packRel = (x: number, y: number, z: number) => ((y + 256) * 1024 + (z + 512)) * 1024 + (x + 512)
const unpackRel = (k: number): V3 => [(k % 1024) - 512, Math.floor(k / 1048576) - 256, (Math.floor(k / 1024) % 1024) - 512]
function remap(c: Clip, size: V3, to: (x: number, y: number, z: number) => V3, state: (s: number) => number, rel: (v: V3) => V3): Clip {
  const o: Clip = { size, data: new Uint16Array(c.data.length).fill(SKIP), meta: [] }, m = new Map(c.meta)
  let i = 0
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) {
    const s = c.data[i], j = ci(o, ...to(x, y, z)), e = m.get(i)
    o.data[j] = s === SKIP ? SKIP : state(s)
    if (e) o.meta.push([j, e.links ? { ...e, links: e.links.map((k) => packRel(...rel(unpackRel(k)))) } : e])
  }
  return o
}
export const rotateClip = (c: Clip): Clip => remap(c, [c.size[2], c.size[1], c.size[0]], (x, y, z) => [c.size[2] - 1 - z, y, x], rotateState, ([x, y, z]) => [-z, y, x])
export const mirrorClip = (c: Clip, a: 0 | 1 | 2): Clip => remap(c, c.size, (x, y, z) => { const p: V3 = [x, y, z]; p[a] = c.size[a] - 1 - p[a]; return p }, (s) => mirrorState(s, a), (v) => { const p: V3 = [...v]; p[a] = -p[a]; return p })
export function pasteClip(p: Painter, c: Clip, at: V3): [number, Meta][] {
  let i = 0
  const m = new Map(c.meta), out: [number, Meta][] = []
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) {
    const s = c.data[i]
    if (s === SKIP) continue
    const q: V3 = [at[0] + x, at[1] + y, at[2] + z]
    p.put(...q, s)
    const e = m.get(i)
    if (e && p.w.inside(...q)) out.push([posKey(...q), e.links ? { ...e, links: e.links.map((k) => { const [a, b, d] = unpackRel(k); return posKey(q[0] + a, q[1] + b, q[2] + d) }) } : e])
  }
  return out
}
/** Drops empty margins so a prefab hugs its contents. */
export function trimClip(c: Clip): Clip | null {
  const lo: V3 = [...c.size], hi: V3 = [-1, -1, -1]
  let i = 0
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) if (c.data[i] !== SKIP) [x, y, z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v) })
  if (hi[0] < 0) return null
  const size = [0, 1, 2].map((k) => hi[k] - lo[k] + 1) as V3, o: Clip = { size, data: new Uint16Array(size[0] * size[1] * size[2]), meta: [] }, m = new Map(c.meta)
  for (let y = 0, j = 0; y < size[1]; y++) for (let z = 0; z < size[2]; z++) for (let x = 0; x < size[0]; x++, j++) { const k = ci(c, x + lo[0], y + lo[1], z + lo[2]); o.data[j] = c.data[k]; const e = m.get(k); if (e) o.meta.push([j, e]) }
  return o
}

// ---------------------------------------------------------------- brushes and fills
const N6: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
export type Brush = 'paint' | 'raise' | 'lower' | 'smooth' | 'scatter' | 'erase'
export function brush(kind: Brush, w: World, p: Painter, c: V3, radius: number, cube: boolean, strength: number, mix: (x: number, y: number, z: number) => number, seed: number) {
  const r = radius - 0.5
  for (let y = -radius; y <= radius; y++) for (let z = -radius; z <= radius; z++) for (let x = -radius; x <= radius; x++) {
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > r + 0.5 || (!cube && Math.hypot(x, y, z) > r + 0.3)) continue
    const a = c[0] + x, b = c[1] + y, d = c[2] + z, s = w.get(a, b, d)
    if (!w.inside(a, b, d)) continue
    const near = (f: (n: number) => boolean) => N6.some(([i, j, k]) => f(w.get(a + i, b + j, d + k)))
    if (kind === 'paint') { if (OPAQUE[s] && near((n) => !OPAQUE[n]) && hash(a, b, d, seed) < strength) p.put(a, b, d, mix(a, b, d)) }
    else if (kind === 'erase') { if (s) p.put(a, b, d, AIR) }
    else if (kind === 'raise') { if (!OPAQUE[s] && near((n) => !!OPAQUE[n]) && hash(a, b, d, seed) < strength) p.put(a, b, d, mix(a, b, d)) }
    else if (kind === 'lower') { if (s && near((n) => !OPAQUE[n]) && hash(a, b, d, seed) < strength) p.put(a, b, d, AIR) }
    else if (kind === 'scatter') { if (!s && OPAQUE[w.get(a, b - 1, d)] && hash(a, b, d, seed) < strength * 0.25) p.put(a, b, d, mix(a, b, d)) }
    else { // smooth: follow the majority of the surrounding 26 cells
      let n = 0
      const seen = new Map<number, number>()
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const q = w.get(a + i, b + j, d + k); if (OPAQUE[q]) { n++; seen.set(q, (seen.get(q) ?? 0) + 1) } }
      if (OPAQUE[s] && n < 13) p.put(a, b, d, AIR)
      else if (!OPAQUE[s] && n > 14) p.put(a, b, d, [...seen].sort((q, t) => t[1] - q[1])[0][0])
    }
  }
}
/** Connected cells of the same block. */
export function flood(w: World, at: V3, max = 100_000): V3[] {
  const s = w.get(...at), seen = new Set<number>([posKey(...at)]), out: V3[] = [at]
  for (let i = 0; i < out.length && out.length < max; i++) for (const [a, b, c] of N6) {
    const q: V3 = [out[i][0] + a, out[i][1] + b, out[i][2] + c]
    if (!w.inside(...q) || w.get(...q) !== s) continue
    const k = posKey(...q)
    if (!seen.has(k)) { seen.add(k); out.push(q) }
  }
  return out
}
export const sameBlock = (a: number, b: number) => defOf(a).id === defOf(b).id

// ---------------------------------------------------------------- undo
interface Entry { before: Batch; after: Batch; metaBefore: [number, Meta | null][]; metaAfter: [number, Meta | null][]; size: number; label: string }
/** One player's own history. Undo skips cells somebody else has changed since. */
export class History {
  past: Entry[] = []
  future: Entry[] = []
  private cells = 0
  push(before: Batch, after: Batch, metaBefore: Entry['metaBefore'], metaAfter: Entry['metaAfter'], label: string) {
    const size = batchSize(after)
    this.past.push({ before, after, metaBefore, metaAfter, size, label }); this.future = []; this.cells += size
    while ((this.cells > 8_000_000 || this.past.length > 300) && this.past.length > 1) this.cells -= this.past.shift()!.size
  }
  private flip(w: World, from: Batch, to: Batch): Batch {
    const out: Batch = new Map()
    for (const [c, a] of from) {
      const b = to.get(c)!, cur = w.chunks.get(c), old = w.mods.get(c), idx: number[] = [], val: number[] = []
      for (let i = 0; i < a.idx.length; i++) if ((cur ? cur[a.idx[i]] : (old?.get(a.idx[i]) ?? -1)) === a.val[i]) { idx.push(a.idx[i]); val.push(b.val[i]) }
      if (idx.length) out.set(c, { idx: Uint16Array.from(idx), val: Uint16Array.from(val) })
    }
    return out
  }
  undo(w: World) { const e = this.past.pop(); if (!e) return null; this.cells -= e.size; this.future.push(e); return { batch: this.flip(w, e.after, e.before), meta: e.metaBefore, label: e.label } }
  redo(w: World) { const e = this.future.pop(); if (!e) return null; this.cells += e.size; this.past.push(e); return { batch: this.flip(w, e.before, e.after), meta: e.metaAfter, label: e.label } }
}
