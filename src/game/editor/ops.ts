import { AIR, aquatic, B, byKey, connectMask, defOf, mirrorState, OPAQUE, rotateState, S, stateOf, variantOf } from '../../content/blocks'
import { BY } from '../../engine/gen/biomes'
import { cloneFine, emptyFine, fineOf, isBits, mirrorFine, packFine, readFine, rotateFine, pal as add, simple, stateFor, type Fine } from '../../engine/fine'
import { grow, isLeaf, isSoft } from '../../engine/gen/flora'
import { Noise } from '../../engine/gen/noise'
import { BatchBuilder, inYard, posKey, keyPos, type Batch, type World, batchSize } from '../../engine/world'
import { swapSides, turned } from '../../motion/gather'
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
/** A smooth line through every point, or straight pieces between them. */
export function through(p: V3[], smooth: boolean): V3[] {
  if (p.length < 2) return p
  const out: V3[] = [], q = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))]
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)], n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) * 2))
    for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1, 2].map((j) => (smooth ? 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t) : b[j] + (c[j] - b[j]) * t)) as V3) }
  }
  out.push(p[p.length - 1])
  return out
}
/** A round rope of blocks along a line. */
export function tube(line: V3[], thick: number, emit: Emit) {
  const seen = new Set<number>(), r = thick / 2, lo = -Math.floor((thick - 1) / 2), hi = Math.floor(thick / 2), off = thick % 2 ? 0 : 0.5
  for (const p of line) { const [x, y, z] = p.map(Math.round); for (let a = lo; a <= hi; a++) for (let b = lo; b <= hi; b++) for (let c = lo; c <= hi; c++) { if (thick > 2 && Math.hypot(a - off, b - off, c - off) > r + 0.1) continue; const k = posKey(x + a, y + b, z + c); if (!seen.has(k)) { seen.add(k); emit(x + a, y + b, z + c) } } }
}
/** An arch between two feet. `rise` is how far the crown stands above them. */
export function archLine(a: V3, b: V3, rise: number, kind: 'round' | 'pointed' | 'flat'): V3[] {
  const n = Math.max(8, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + Math.abs(rise) * 2) * 2)), out: V3[] = []
  for (let i = 0; i <= n; i++) {
    let t = i / n, h: number
    if (kind === 'round') { const w = t * Math.PI; t = (1 - Math.cos(w)) / 2; h = Math.sin(w) }
    else if (kind === 'pointed') { const u = Math.min(t, 1 - t) * 2, w = u * Math.PI / 2; h = Math.sin(w); const k = (1 - Math.cos(w)) / 2; t = t <= 0.5 ? k : 1 - k; h = h * 0.86 + u * 0.14 }
    else h = 4 * t * (1 - t)
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h * rise, a[2] + (b[2] - a[2]) * t])
  }
  return out
}
/** Top of the natural ground near a height: plants, wood and leaves do not count. */
export function groundAt(w: World, x: number, y: number, z: number, up = 24, down = 48): number {
  const solid = (s: number) => OPAQUE[s] && !isLeaf(s) && !isSoft(s) && defOf(s).shape !== 'log'
  for (let q = Math.min(383, y + up); q > Math.max(0, y - down); q--) if (solid(w.get(x, q, z)) && !solid(w.get(x, q + 1, z))) { if (q > y + 3 && w.get(x, y, z) === AIR) continue; return q }
  return -1
}
/** A road over the ground: follows it, or with `bank` cuts through bumps and fills hollows for a gentle ride. */
export function pathCells(w: World, line: V3[], width: number, bank: boolean, edge: number, mix: (x: number, y: number, z: number) => number, put: (x: number, y: number, z: number, s: number) => void) {
  const r = width / 2, R = Math.ceil(r + (edge ? 1 : 0)), best = new Map<number, [number, number]>() // column → distance, height
  const h = line.map(([x, y, z]) => { const g = groundAt(w, Math.round(x), Math.round(y), Math.round(z)); return g < 0 ? Math.round(y) : g })
  if (bank) for (let k = 0; k < 3; k++) { const c = [...h]; for (let i = 0; i < h.length; i++) { let n = 0, s = 0; for (let j = Math.max(0, i - 8); j <= Math.min(h.length - 1, i + 8); j++) { s += c[j]; n++ } h[i] = s / n } }
  line.forEach(([x, , z], i) => { const X = Math.round(x), Z = Math.round(z); for (let a = -R - 1; a <= R + 1; a++) for (let c = -R - 1; c <= R + 1; c++) { const d = Math.hypot(X + a - x, Z + c - z), k = posKey(X + a, 0, Z + c), o = best.get(k); if (d <= R + 0.05 && (!o || d < o[0])) best.set(k, [d, h[i]]) } })
  for (const [k, [d, y]] of best) {
    const [x, , z] = keyPos(k), g = groundAt(w, x, Math.round(y), z), Y = bank ? Math.round(y) : g; if (Y < 1) continue
    const rim = d > r + 0.05
    if (rim && !edge) continue
    if (bank && g >= 0 && g < Y) for (let q = g + 1; q < Y; q++) put(x, q, z, B.dirt)
    if (rim) { for (let q = Y + 2; q < Y + 5; q++) if (w.get(x, q, z)) put(x, q, z, AIR); const e = defOf(edge).shape; put(x, e === 'cube' || e === 'log' ? Y : Y + 1, z, edge); if (e !== 'cube' && e !== 'log' && bank) put(x, Y, z, B.dirt); continue }
    put(x, Y, z, mix(x, Y, z)); for (let q = Y + 1; q < Y + 5; q++) if (w.get(x, q, z)) put(x, q, z, AIR)
  }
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
/** Blends the parts one after another along a direction, with a grainy edge between them. */
export function gradient(p: Ingredient[], how: '' | 'up' | 'x' | 'z' | 'out', r: Region, seed: number) {
  if (!how || p.length < 2) return mixer(p, seed)
  const total = p.reduce((n, i) => n + i.weight, 0) || 1, s = sizeOf(r), c = r.min.map((v, i) => v + (s[i] - 1) / 2), far = Math.max(0.5, Math.hypot(...s.map((v) => (v - 1) / 2)) * 0.8)
  const at = (x: number, y: number, z: number) => (how === 'up' ? (y - r.min[1] + 0.5) / s[1] : how === 'x' ? (x - r.min[0] + 0.5) / s[0] : how === 'z' ? (z - r.min[2] + 0.5) / s[2] : Math.hypot(x - c[0], y - c[1], z - c[2]) / far)
  const grain = Math.min(0.5, 0.75 / p.length)
  return (x: number, y: number, z: number) => { let v = Math.max(0, Math.min(0.9999, at(x, y, z) + (hash(x, y, z, seed) - 0.5) * grain)) * total; for (const i of p) { v -= i.weight; if (v < 0) return i.state } return p[p.length - 1].state }
}
/** Swaps the block at a place, or the materials of the small blocks in it. */
export function swapAt(p: Painter, x: number, y: number, z: number, s: number, swap: (x: number, y: number, z: number, s: number) => number) {
  if (!isBits(s)) { const t = swap(x, y, z, s); if (t >= 0 && t !== s) p.put(x, y, z, t); return }
  const f = p.w.fineAt(x, y, z); if (!f) return
  let hit = false
  const g = emptyFine(), at = f.pal.map((q, i) => { if (!i) return 0; const t = swap(x, y, z, q.s), ok = t >= 0 && t !== q.s && (!t || defOf(t).shape === defOf(q.s).shape); hit ||= ok; return ok ? (t ? add(g, t, q.l, q.raw, q.o) : 0) : add(g, q.s, q.l, q.raw, q.o) })
  if (!hit) return
  for (let i = 0; i < 4096; i++) g.vox[i] = at[f.vox[i]]
  p.fine(x, y, z, g)
}
const SHAPED = /_(slab|stairs|slope|pane|fence|door1?|trapdoor1?|gate|log|leaves|planks)$/
const base = (k: string) => k.replace(/_(slab|stairs|slope|pane|fence)$/, '')
const WHOLE = new Set(['cube', 'log', 'farmland', 'front'])
/** Swaps every block for others. `small` takes along what is no building block: plants, doors, torches, water and the like. */
function swapAll(to: Ingredient[], shapes: boolean, seed: number, small: boolean) {
  const pick = mixer(to.length ? to : [{ state: AIR, weight: 1 }], seed)
  return (x: number, y: number, z: number, s: number): number => {
    if (!s) return -1
    const d = defOf(s), k = d.key, cut = SHAPED.test(k) && base(k) !== k
    if (!cut && !small && !WHOLE.has(d.shape)) return -1
    if (cut && !shapes) return -1
    const t = pick(x, y, z); if (!t) return AIR
    if (cut) { const m = byKey.get(base(defOf(t).key) + k.slice(base(k).length)); if (m) return stateOf(m.id, variantOf(s)) }
    return defOf(t).shape === d.shape ? stateOf(t >> 6, variantOf(s)) : t
  }
}
/** Swaps blocks of one set, or with `all` any block, for blocks of another. Stairs and slabs follow their full blocks when `shapes` is on. */
export function swapper(from: number[] | 'all' | 'every', to: Ingredient[], shapes: boolean, seed: number) {
  if (typeof from === 'string') return swapAll(to, shapes, seed, from === 'every')
  const ids = new Set(from.map((s) => s >> 6)), keys = new Set(from.map((s) => defOf(s).key)), pick = mixer(to.length ? to : [{ state: AIR, weight: 1 }], seed)
  return (x: number, y: number, z: number, s: number): number => {
    const d = defOf(s), k = d.key
    if (ids.has(d.id)) { const t = pick(x, y, z); return defOf(t).shape === d.shape && t ? stateOf(t >> 6, variantOf(s)) : t }
    if (!shapes || !s || !SHAPED.test(k) || base(k) === k || !keys.has(base(k))) return -1
    const t = pick(x, y, z); if (!t) return AIR
    const m = byKey.get(base(defOf(t).key) + k.slice(base(k).length))
    return m ? stateOf(m.id, variantOf(s)) : -1
  }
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
  private may(x: number, y: number, z: number) {
    if (!this.w.inside(x, y, z) || y < 1) return false
    if (this.mask !== 'all') { const c = this.w.get(x, y, z); if (this.mask === 'air' ? c !== AIR : c === AIR) return false }
    return true
  }
  private one(x: number, y: number, z: number, s: number) { if (this.may(x, y, z)) { this.b.set(x, y, z, s); this.bits.delete(posKey(x, y, z)) } }
  /** Contents of the split blocks put down so far. */
  bits = new Map<number, Meta>()
  /** Puts down a split block. `how` keeps what is there: `add` fills the filled parts, `cut` empties them. */
  fine(x: number, y: number, z: number, f: Fine, how: '' | 'add' | 'cut' = '') {
    const { x: mx, z: mz, rot, sx } = this.sym, sz = (sx + this.sym.sz) & 1 ? this.sym.sz + 1 : this.sym.sz
    this.oneFine(x, y, z, f, how)
    if (rot) { let [a, c, t] = [x, z, f]; for (let i = 0; i < 3; i++) { [a, c] = [(sx + sz) / 2 - c, (sz - sx) / 2 + a]; t = rotateFine(t); this.oneFine(a, y, c, t, how) } return }
    if (mx) this.oneFine(sx - x, y, z, mirrorFine(f, 0), how)
    if (mz) this.oneFine(x, y, this.sym.sz - z, mirrorFine(f, 2), how)
    if (mx && mz) this.oneFine(sx - x, y, this.sym.sz - z, mirrorFine(mirrorFine(f, 0), 2), how)
  }
  private oneFine(x: number, y: number, z: number, f: Fine, how: '' | 'add' | 'cut') {
    if (!this.may(x, y, z)) return
    if (how) {
      const k = posKey(x, y, z), s = this.w.get(x, y, z), old = readFine(this.bits.get(k)?.bits) ?? (isBits(s) ? this.w.fineAt(x, y, z) : fineOf(s, connectMask(this.w.get, x, y, z, s)))
      if (!old && how === 'cut') return
      const g = cloneFine(old ?? emptyFine()), at = f.pal.map((p, i) => (i ? add(g, p.s, p.l, p.raw, p.o) : 0))
      for (let i = 0; i < 4096; i++) if (f.vox[i]) g.vox[i] = how === 'cut' ? 0 : at[f.vox[i]]
      f = g
    }
    const s = simple(f)
    if (s >= 0) return this.one(x, y, z, s)
    this.b.set(x, y, z, stateFor(f)); this.bits.set(posKey(x, y, z), { bits: packFine(f) })
  }
  done() { return this.b.build(this.w) }
}

// ---------------------------------------------------------------- clips
export const SKIP = 0xffff
export interface Clip { size: V3; data: Uint16Array; meta: [number, Meta][]; sink?: number; base?: boolean; /** Where its corner lay on the drawing board it comes from. */ from?: V3 } // meta keys index into data
const ci = (c: { size: V3 }, x: number, y: number, z: number) => (y * c.size[2] + z) * c.size[0] + x
/** A copy holds on to nothing. */
const still = (m: Meta): Meta => { if (m.tie === undefined) return m; const { tie: _, hook: __, ...rest } = m; return rest }
export function copyRegion(w: World, meta: MetaMap, r: Region): Clip {
  const size = sizeOf(r), c: Clip = { size, data: new Uint16Array(size[0] * size[1] * size[2]), meta: [] }
  let i = 0
  for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++, i++) {
    c.data[i] = w.get(x, y, z) || SKIP
    const m = meta.get(posKey(x, y, z))
    if (m) c.meta.push([i, m.links ? { ...still(m), links: m.links.map((k) => { const [a, b, d] = keyPos(k); return packRel(a - x, b - y, d - z) }) } : still(m)])
  }
  return c
}
// Links travel with a copy as offsets from the switch.
export const packRel = (x: number, y: number, z: number) => ((y + 256) * 1024 + (z + 512)) * 1024 + (x + 512)
export const unpackRel = (k: number): V3 => [(k % 1024) - 512, Math.floor(k / 1048576) - 256, (Math.floor(k / 1024) % 1024) - 512]
function remap(c: Clip, size: V3, to: (x: number, y: number, z: number) => V3, state: (s: number) => number, rel: (v: V3) => V3, small: (f: Fine) => Fine, dir: (d: number) => number): Clip {
  const o: Clip = { size, data: new Uint16Array(c.data.length).fill(SKIP), meta: [], sink: c.sink, base: c.base }, m = new Map(c.meta)
  let i = 0
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) {
    const s = c.data[i], j = ci(o, ...to(x, y, z)), was = m.get(i), e = was && (was.g || was.cfg) ? swapSides(was, dir) : was, g = e?.bits && isBits(s) ? readFine(e.bits) : null
    if (g) { const f = small(g); o.data[j] = stateFor(f); o.meta.push([j, { ...e, bits: packFine(f) }]); continue }
    o.data[j] = s === SKIP ? SKIP : state(s)
    if (e) o.meta.push([j, e.links ? { ...e, links: e.links.map((k) => packRel(...rel(unpackRel(k)))) } : e])
  }
  return o
}
export const rotateClip = (c: Clip): Clip => remap(c, [c.size[2], c.size[1], c.size[0]], (x, y, z) => [c.size[2] - 1 - z, y, x], rotateState, ([x, y, z]) => [-z, y, x], rotateFine, (d) => turned(d, 1))
export const mirrorClip = (c: Clip, a: 0 | 1 | 2): Clip => remap(c, c.size, (x, y, z) => { const p: V3 = [x, y, z]; p[a] = c.size[a] - 1 - p[a]; return p }, (s) => mirrorState(s, a), (v) => { const p: V3 = [...v]; p[a] = -p[a]; return p }, (f) => mirrorFine(f, a), (d) => (d >> 1 === a ? d ^ 1 : d))
/** `add` keeps what is already in the cells that small blocks go into. */
export function pasteClip(p: Painter, c: Clip, at: V3, add = false): [number, Meta][] {
  let i = 0
  const m = new Map(c.meta), out: [number, Meta][] = []
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) {
    const s = c.data[i]
    if (s === SKIP) continue
    const q: V3 = [at[0] + x, at[1] + y, at[2] + z]
    const e = m.get(i), g = isBits(s) ? readFine(e?.bits) : null
    if (g) {
      p.fine(...q, g, add ? 'add' : '')
      // What it is glued to or parted from goes along with small blocks, too.
      const { bits: _, ...rest } = e!, k = posKey(...q), had = p.bits.get(k); if (Object.keys(rest).length && p.w.inside(...q)) { if (had) p.bits.set(k, { ...rest, ...had }); else out.push([k, rest]) }
      continue
    }
    if (isBits(s)) continue
    p.put(...q, s)
    if (e && p.w.inside(...q)) out.push([posKey(...q), e.links ? { ...e, links: e.links.map((k) => { const [a, b, d] = unpackRel(k); return posKey(q[0] + a, q[1] + b, q[2] + d) }) } : e])
  }
  return out
}
/** Carries a building's footing down to the ground it stands on. */
export function footing(p: Painter, c: Clip, at: V3) {
  for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++) { const s = c.data[z * c.size[0] + x]; if (s === SKIP || !OPAQUE[s]) continue; for (let y = at[1] - 1; y > at[1] - 28; y--) { const o = p.w.get(at[0] + x, y, at[2] + z); if (OPAQUE[o]) break; p.put(at[0] + x, y, at[2] + z, s) } }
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
export type Brush = 'paint' | 'raise' | 'lower' | 'smooth' | 'scatter' | 'erase' | 'swap'
export function brush(kind: Brush, w: World, p: Painter, c: V3, radius: number, cube: boolean, strength: number, mix: (x: number, y: number, z: number) => number, seed: number, swap?: (x: number, y: number, z: number, s: number) => number) {
  const r = radius - 0.5
  for (let y = -radius; y <= radius; y++) for (let z = -radius; z <= radius; z++) for (let x = -radius; x <= radius; x++) {
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > r + 0.5 || (!cube && Math.hypot(x, y, z) > r + 0.3)) continue
    const a = c[0] + x, b = c[1] + y, d = c[2] + z, s = w.get(a, b, d)
    if (!w.inside(a, b, d)) continue
    const near = (f: (n: number) => boolean) => N6.some(([i, j, k]) => f(w.get(a + i, b + j, d + k)))
    if (kind === 'swap') { if (hash(a, b, d, seed) < strength) swapAt(p, a, b, d, s, swap!) }
    else if (kind === 'paint') { if (OPAQUE[s] && near((n) => !OPAQUE[n]) && hash(a, b, d, seed) < strength) p.put(a, b, d, mix(a, b, d)) }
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
const LANDY = new Set(['grass', 'dirt', 'snowy_grass', 'podzol', 'coarse', 'moss', 'mud', 'sand', 'redsand', 'gravel', 'clay', 'snow', 'ash', 'stone', 'terra', 'basalt', 'packed_ice', 'path', 'sandstone', 'terra_orange', 'terra_red', 'terra_white', 'terra_yellow', 'terra_brown'])
/** Levels the ground to one height. */
export function flatten(w: World, p: Painter, c: V3, radius: number, cube: boolean, level: number, done: Set<number>) {
  for (let z = -radius; z <= radius; z++) for (let x = -radius; x <= radius; x++) {
    if (!cube && Math.hypot(x, z) > radius - 0.2) continue
    const X = c[0] + x, Z = c[2] + z, k = posKey(X, 0, Z); if (done.has(k) || !w.inside(X, level, Z)) continue
    done.add(k)
    const g = groundAt(w, X, level, Z, 40, 40), top = g < 0 ? B.grass : w.get(X, g, Z), under = g < 1 ? B.dirt : OPAQUE[w.get(X, g - 1, Z)] ? w.get(X, g - 1, Z) : B.dirt
    for (let y = level + 1; y < level + 60 && w.inside(X, y, Z); y++) if (w.get(X, y, Z)) p.put(X, y, Z, AIR)
    for (let y = Math.max(1, g < 0 ? level - 30 : g); y < level; y++) if (!OPAQUE[w.get(X, y, Z)] || y === g) p.put(X, y, Z, under)
    if (level !== g) p.put(X, level, Z, top)
  }
}
const lumps = new Noise(77)
/** The columns under a brush, or inside an area. */
export function* columns(c: V3, radius: number, cube: boolean): Generator<[number, number]> { for (let z = -radius; z <= radius; z++) for (let x = -radius; x <= radius; x++) if (cube || Math.hypot(x, z) <= radius - 0.2) yield [c[0] + x, c[2] + z] }
export function* columnsIn(r: Region): Generator<[number, number]> { for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++) yield [x, z] }
/** Gives the ground of some columns, near a height, the look of a biome: its soil, plants, flowers, snow and, if wanted, its trees. */
export function dressAs(key: string, w: World, p: Painter, where: Iterable<[number, number]>, near0: number, trees: boolean, seed: number, done: Set<number>, stood: V3[]) {
  const m = BY[key]; if (!m) return
  const fresh = new Map<number, number>(), put = (x: number, y: number, z: number, s: number) => { fresh.set(posKey(x, y, z), s); p.put(x, y, z, s) }, get = (x: number, y: number, z: number) => fresh.get(posKey(x, y, z)) ?? w.get(x, y, z), cols: V3[] = []
  for (const [X, Z] of where) {
    const k = posKey(X, 0, Z); if (done.has(k) || !w.inside(X, near0, Z)) continue
    const g = groundAt(w, X, near0, Z); if (g < 1 || !LANDY.has(defOf(w.get(X, g, Z)).key)) continue
    done.add(k)
    const wet = w.get(X, g + 1, Z) === B.water
    put(X, g, Z, wet ? m.under : m.snow && m.top === B.grass ? B.snowy_grass : m.top)
    for (let q = 1; q < 4; q++) if (OPAQUE[w.get(X, g - q, Z)] && LANDY.has(defOf(w.get(X, g - q, Z)).key)) put(X, g - q, Z, wet ? m.under : m.fill)
    for (let q = 1; q < 3; q++) if (isSoft(w.get(X, g + q, Z)) && w.get(X, g + q, Z)) put(X, g + q, Z, AIR)
    if (wet) continue
    cols.push([X, g, Z])
    let v = hash(X, 1, Z, seed)
    const near = lumps.n2(X * 0.13, Z * 0.13)
    if (m.flowers.length && near > 0.42 - m.bloom * 0.16 && hash(X, 2, Z, seed) < 0.35) { put(X, g + 1, Z, m.flowers[Math.abs(Math.floor(lumps.n2(X * 0.05 + 50, Z * 0.05) * 9)) % m.flowers.length]); continue }
    let laid = false
    for (const [s, q] of m.plants) { v -= q; if (v > 0) continue; if (defOf(s).shape === 'fluid' || aquatic(defOf(s).key)) break; put(X, g + 1, Z, s); if (defOf(s).shape === 'tall') put(X, g + 2, Z, stateOf(s >> 6, 1)); laid = true; break }
    if (m.snow && !laid) put(X, g + 1, Z, S('snow_layer', hash(X, 3, Z, seed) < 0.3 ? 1 : 0))
  }
  if (!trees || !m.trees.length) return
  for (const [x, y, z] of cols) {
    if (hash(x, 5, z, seed) > m.density * 0.022 || stood.some((t) => Math.hypot(t[0] - x, t[2] - z) < (m.density > 1 ? 4 : 6))) continue
    let v = hash(x, 6, z, seed) * m.trees.reduce((n, t) => n + t[1], 0), kind = m.trees[0][0]
    for (const t of m.trees) { v -= t[1]; if (v <= 0) { kind = t[0]; break } }
    stood.push([x, y, z])
    grow({ get, set: put, wood: (a, b, d, s) => { const o = get(a, b, d); if (isSoft(o) || isLeaf(o) || o === B.grass || o === B.dirt) put(a, b, d, s) }, leaf: (a, b, d, s) => { if (isSoft(get(a, b, d))) put(a, b, d, s) } }, { x, y: y + 1, z, kind, seed: Math.floor(hash(x, 7, z, seed) * 1e9) })
  }
}
/** Connected cells of the same block. */
export function flood(w: World, at: V3, max = 100_000, same = (s: number) => s === w.get(...at)): V3[] {
  const seen = new Set<number>([posKey(...at)]), out: V3[] = [at]
  for (let i = 0; i < out.length && out.length < max; i++) for (const [a, b, c] of N6) {
    const q: V3 = [out[i][0] + a, out[i][1] + b, out[i][2] + c]
    if ((!w.inside(...q) && !inYard(q[0])) || !same(w.get(...q))) continue
    const k = posKey(...q)
    if (!seen.has(k)) { seen.add(k); out.push(q) }
  }
  return out
}

// ---------------------------------------------------------------- undo
interface Entry { before: Batch; after: Batch; metaBefore: [number, Meta | null][]; metaAfter: [number, Meta | null][]; size: number; label: string; /** What else has to happen, such as a vehicle that was set going. */ also?: Also }
export interface Also { undo: () => void; redo: () => void }
/** One player's own history. Undo skips cells somebody else has changed since. */
export class History {
  past: Entry[] = []
  future: Entry[] = []
  private cells = 0
  push(before: Batch, after: Batch, metaBefore: Entry['metaBefore'], metaAfter: Entry['metaAfter'], label: string, also?: Also) {
    const size = batchSize(after)
    this.past.push({ before, after, metaBefore, metaAfter, size, label, also }); this.future = []; this.cells += size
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
  undo(w: World) { const e = this.past.pop(); if (!e) return null; this.cells -= e.size; this.future.push(e); return { batch: this.flip(w, e.after, e.before), meta: e.metaBefore, label: e.label, first: e.also?.undo } }
  redo(w: World) { const e = this.future.pop(); if (!e) return null; this.cells += e.size; this.past.push(e); return { batch: this.flip(w, e.before, e.after), meta: e.metaAfter, label: e.label, then: e.also?.redo } }
}
