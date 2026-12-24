import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { B, blocks, boxesOf, byKey, connectMask, CUBE, defOf, EMIT, FLUID, GLOW, mirrorState, rotateState, SOLID, type Box } from '../content/blocks'
import { b64, unb64 } from '../net/b64'
import { posKey } from './world'

/**
 * Blocks smaller and larger than usual. A cell of the world can be split into 16×16×16 parts, each filled
 * with one entry of the cell's palette: a material (`raw`), or a thing with a shape of its own such as a door,
 * which takes up a whole small block. Level 1 is half size, 2 a quarter, down to 4; -1 is double size and -2 four times.
 * The picture on a block of level l is drawn 2^l times as small, so a half-size brick looks like a real brick from half as far.
 */
export interface Pal { s: number; l: number; raw: boolean; /** Which part of a giant block this cell is: two bits each for x, y and z. */ o?: number; /** What a small sign says or a small flag shows; see `Tag`. */ t?: string }
export interface Fine { pal: Pal[]; vox: Uint8Array }
type Get = (x: number, y: number, z: number) => number
/** Anything small blocks can be looked up in. */
export interface Space { get: Get; fineAt: (x: number, y: number, z: number) => Fine | null; inside: (x: number, y: number, z: number) => boolean }

export const LEVELS = [-2, -1, 0, 1, 2, 3, 4]
export const isBits = (s: number) => s >> 6 === B.bits >> 6
/** Something is there, but not one whole block of the size asked for. */
export const MIXED = B.bits
const N3 = 4096
const at = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x
export const emptyFine = (): Fine => ({ pal: [{ s: 0, l: 0, raw: true }], vox: new Uint8Array(N3) })
export const cloneFine = (f: Fine): Fine => ({ pal: f.pal.map((p) => ({ ...p })), vox: f.vox.slice() })
/** Size of a small block in sixteenths. */
export const sizeOf = (l: number) => 16 >> Math.max(0, l)

// ------------------------------------------------------------ as text
/** `material;material|cells`. Materials are named, so saves survive changes to the block list. */
export function packFine(f: Fine): string {
  // only what is used, in order of appearance
  const seen = new Map<number, number>([[0, 0]]), out = new Uint8Array(N3), names: string[] = []
  for (let i = 0; i < N3; i++) {
    const v = f.vox[i]
    let k = seen.get(v)
    if (k === undefined) { const p = f.pal[v], d = defOf(p.s); names.push(`${d.key}${p.s & 63 ? '.' + (p.s & 63) : ''}${p.l ? '@' + p.l : ''}${p.o ? '+' + p.o : ''}${p.raw ? '' : '!'}${p.t ? '~' + p.t : ''}`); k = names.length; seen.set(v, k) }
    out[i] = k
  }
  const first = out[0], even = out.every((v) => v === first)
  return `${names.join(';')}|${even ? '' : b64(deflateSync(out, { level: 9 }))}`
}
const cache = new Map<string, Fine | null>()
/** Reads a cell; the result is shared, so it must not be changed. Null for nonsense. */
export function readFine(t: string | undefined): Fine | null {
  if (!t) return null
  const had = cache.get(t)
  if (had !== undefined) { if (cache.size > 3000) { cache.delete(t); cache.set(t, had) } return had }
  let f: Fine | null = null
  try {
    const [a, b] = t.split('|'), pal: Pal[] = [{ s: 0, l: 0, raw: true }]
    for (const n of a ? a.split(';') : []) {
      const m = /^(\w+)(?:\.(\d+))?(?:@(-?\d))?(?:\+(\d+))?(!)?(?:~([\w-]{1,6000}))?$/.exec(n), d = m && byKey.get(m[1])
      pal.push(d ? { s: (d.id << 6) | (+(m![2] ?? 0) & 63), l: Math.max(-2, Math.min(4, +(m![3] ?? 0))), raw: !m![5], ...(m![4] ? { o: +m![4] & 63 } : {}), ...(m![6] ? { t: m![6] } : {}) } : { s: B.stone, l: 0, raw: true })
    }
    let vox = new Uint8Array(N3)
    if (b) { const u = inflateSync(unb64(b), { out: vox }); if (u.length !== N3) throw 0; vox = u.slice(); for (let i = 0; i < N3; i++) if (vox[i] >= pal.length) vox[i] = 0 } else vox.fill(pal.length > 1 ? 1 : 0)
    if (pal.length <= 256) f = { pal, vox }
  } catch { f = null }
  cache.set(t, f)
  if (cache.size > 4000) for (const k of cache.keys()) { cache.delete(k); if (cache.size <= 3500) break }
  return f
}

// ------------------------------------------------------------ what a cell is like as a whole
/** Shapes that can be cut into, because they are made of boxes and nothing more. */
const RASTER = new Set(['cube', 'log', 'front', 'slab', 'stairs', 'slope', 'pane', 'fence', 'farmland', 'layer', 'cactus'])
const WHOLE = new Set(['chest', 'chest2', 'barrel', 'furnace', 'furnace_lit', 'loom', 'craft'])
export const carvable = (s: number) => RASTER.has(defOf(s).shape) && !WHOLE.has(defOf(s).key)
/** Things that give way when a small block is put where they stand. */
const SOFT = new Set(['cross', 'tall', 'crop', 'rocks', 'fire'])
const softAt = (s: number) => !s || !!FLUID[s] || (SOFT.has(defOf(s).shape) && defOf(s).key !== 'web') || defOf(s).key === 'leaf_litter'
const cubeOf = (s: number) => { if (CUBE[s]) return s; const d = defOf(s), b = byKey.get(d.base); return b && CUBE[b.id << 6] ? b.id << 6 : B.stone }
/** Blocks that have a small version. */
export const shrinks = (s: number) => !['fluid', 'bits', 'fire'].includes(defOf(s).shape)

// ------------------------------------------------------------ words and pictures on small things
/** What a sign says or which design a flag has. Large ones keep it beside the block, small ones within the cell they stand in. */
export interface Tag { text?: string; color?: string; size?: number; flag?: string; turn?: number }
const TAGGED = new Set(['sign', 'text', 'flag', 'grave'])
export const tagged = (s: number) => TAGGED.has(defOf(s).shape)
export const packTag = (t: Tag): string => b64(strToU8(JSON.stringify({ text: t.text, color: t.color, size: t.size, flag: t.flag, turn: t.turn }))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const tagMemo = new Map<string, Tag>()
export function readTag(t: string | undefined): Tag {
  if (!t) return {}
  let r = tagMemo.get(t)
  if (r) return r
  r = {}
  try {
    const q = JSON.parse(strFromU8(unb64(t.replace(/-/g, '+').replace(/_/g, '/')))), str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined), num = (v: unknown, a: number, b: number) => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : undefined)
    r = Object.fromEntries(Object.entries({ text: str(q.text, 400), color: /^#[0-9a-f]{6}$/i.test(q.color) ? q.color : undefined, size: num(q.size, 0.25, 8), flag: str(q.flag, 4000), turn: num(q.turn, 0, 3) }).filter((e) => e[1] !== undefined))
  } catch { /* nonsense says nothing */ }
  if (tagMemo.size > 2000) tagMemo.clear()
  tagMemo.set(t, r)
  return r
}

/** The state of the block that stands for a cell: how much it glows and which ways light cannot pass. */
export function stateFor(f: Fine): number {
  const n = new Uint32Array(f.pal.length), x = new Uint8Array(256), y = new Uint8Array(256), z = new Uint8Array(256), solid = f.pal.map((p) => p.s !== 0 && p.raw && blocks[p.s >> 6].pass === 0)
  let cx = 0, cy = 0, cz = 0
  for (let i = 0; i < N3; i++) {
    const v = f.vox[i]
    if (!v) continue
    n[v]++
    if (!solid[v]) continue
    const X = i & 15, Z = (i >> 4) & 15, Y = i >> 8
    if (!x[(Y << 4) | Z]) { x[(Y << 4) | Z] = 1; cx++ }
    if (!y[(Z << 4) | X]) { y[(Z << 4) | X] = 1; cy++ }
    if (!z[(Y << 4) | X]) { z[(Y << 4) | X] = 1; cz++ }
  }
  let glow = 0
  f.pal.forEach((p, i) => { if (n[i] && EMIT[p.s]) glow = Math.max(glow, EMIT[p.s] * (n[i] / N3) ** 0.15) })
  let g = 0
  if (glow) { g = 1; for (let i = 2; i < 8; i++) if (Math.abs(GLOW[i] - glow) < Math.abs(GLOW[g] - glow)) g = i }
  return B.bits | g | (cy === 256 ? 8 : 0) | (cx === 256 ? 16 : 0) | (cz === 256 ? 32 : 0)
}

export interface Prop { i: number; p: Pal; x: number; y: number; z: number; n: number }
const propsMemo = new WeakMap<Fine, Prop[]>()
/** The shaped things in a cell, with their corner and size in sixteenths. */
export function propsOf(f: Fine): Prop[] {
  let l = propsMemo.get(f)
  if (l) return l
  l = []
  if (f.pal.some((p) => !p.raw)) for (let i = 0; i < N3; i++) {
    const v = f.vox[i], p = f.pal[v]
    if (!v || p.raw) continue
    const n = sizeOf(p.l), x = i & 15, z = (i >> 4) & 15, y = i >> 8
    if (x % n || y % n || z % n) continue
    l.push({ i: v, p, x, y, z, n })
  }
  propsMemo.set(f, l)
  return l
}
const rawMemo = new WeakMap<Fine, Box[]>()
/** The solid parts of a cell joined into as few boxes as a simple sweep finds. */
function rawBoxes(f: Fine): Box[] {
  let out = rawMemo.get(f)
  if (out) return out
  out = []
  const left = new Uint8Array(N3)
  for (let i = 0; i < N3; i++) left[i] = f.vox[i] && f.pal[f.vox[i]].raw ? 1 : 0
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    if (!left[at(x, y, z)]) continue
    let a = x + 1, b = z + 1, c = y + 1
    while (a < 16 && left[at(a, y, z)]) a++
    grow: while (b < 16) { for (let i = x; i < a; i++) if (!left[at(i, y, b)]) break grow; b++ }
    rise: while (c < 16) { for (let k = z; k < b; k++) for (let i = x; i < a; i++) if (!left[at(i, c, k)]) break rise; c++ }
    for (let j = y; j < c; j++) for (let k = z; k < b; k++) for (let i = x; i < a; i++) left[at(i, j, k)] = 0
    out.push([x, y, z, a, c, b])
  }
  rawMemo.set(f, out)
  return out
}
/** Boxes of everything in the cell at x, y, z, in sixteenths; only what stops a body if `solid`. */
export function fineBoxes(sp: Space, f: Fine, x: number, y: number, z: number, solid: boolean): Box[] {
  const props = propsOf(f), raw = rawBoxes(f)
  if (!props.length) return raw
  const out = raw.slice()
  for (const q of props) {
    if (solid && !SOLID[q.p.s]) continue
    const k = q.n / 16, m = new Mini(sp, q.p.l), X = (x << q.p.l) + q.x / q.n, Y = (y << q.p.l) + q.y / q.n, Z = (z << q.p.l) + q.z / q.n
    for (const b of boxesOf(q.p.s, connectMask(m.get, X, Y, Z, q.p.s))) out.push([q.x + b[0] * k, q.y + b[1] * k, q.z + b[2] * k, q.x + b[3] * k, q.y + b[4] * k, q.z + b[5] * k])
  }
  return out
}

// ------------------------------------------------------------ the world as a grid of small blocks
/** Lets everything written for ordinary blocks (placing, joining fences, doors) work on blocks of one small size. */
export class Mini {
  scale = 2 // spares small plants the question of what they grow on
  private n: number
  constructor(private sp: Space, public l: number) { this.n = 16 >> l }
  inside = (X: number, Y: number, Z: number) => this.sp.inside(X >> this.l, Y >> this.l, Z >> this.l)
  get = (X: number, Y: number, Z: number): number => {
    const l = this.l, n = this.n, x = X >> l, y = Y >> l, z = Z >> l, s = this.sp.get(x, y, z)
    if (!s) return 0
    const m = (1 << l) - 1, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n
    if (!isBits(s)) {
      if (CUBE[s] || FLUID[s]) return s
      if (softAt(s)) return 0
      let some = false
      for (const b of boxesOf(s, connectMask(this.sp.get, x, y, z, s))) {
        if (b[0] <= i && b[1] <= j && b[2] <= k && b[3] >= i + n && b[4] >= j + n && b[5] >= k + n) return SOLID[s] ? cubeOf(s) : MIXED
        if (b[0] < i + n && b[1] < j + n && b[2] < k + n && b[3] > i && b[4] > j && b[5] > k) some = true
      }
      return some ? MIXED : carvable(s) ? 0 : MIXED
    }
    const f = this.sp.fineAt(x, y, z)
    if (!f) return 0
    const v = f.vox[at(i, j, k)]
    for (let b = j; b < j + n; b++) for (let c = k; c < k + n; c++) for (let a = i; a < i + n; a++) if (f.vox[at(a, b, c)] !== v) return MIXED
    if (!v) return 0
    const p = f.pal[v]
    if (p.raw) return cubeOf(p.s)
    if (p.l === l || p.l > l) return p.l === l ? p.s : MIXED
    // part of something bigger: there may be room beside it, as in the corner of a stair
    const N = 16 >> p.l, X0 = i - (i % N), Y0 = j - (j % N), Z0 = k - (k % N), q = N / 16, big = new Mini(this.sp, p.l)
    let some = false
    for (const b of boxesOf(p.s, connectMask(big.get, (x << p.l) + X0 / N, (y << p.l) + Y0 / N, (z << p.l) + Z0 / N, p.s))) {
      const c = [X0 + b[0] * q, Y0 + b[1] * q, Z0 + b[2] * q, X0 + b[3] * q, Y0 + b[4] * q, Z0 + b[5] * q]
      if (c[0] <= i && c[1] <= j && c[2] <= k && c[3] >= i + n && c[4] >= j + n && c[5] >= k + n) return SOLID[p.s] ? cubeOf(p.s) : MIXED
      if (c[0] < i + n && c[1] < j + n && c[2] < k + n && c[3] > i && c[4] > j && c[5] > k) some = true
    }
    return some || !carvable(p.s) ? MIXED : 0
  }
}

// ------------------------------------------------------------ changing cells
type Draft = { x: number; y: number; z: number; f: Fine; whole: number; was: number }
export const pal = (f: Fine, s: number, l: number, raw: boolean, o = 0, t = ''): number => {
  const p = { s, l, raw, ...(o ? { o } : {}), ...(t ? { t } : {}) }
  let i = f.pal.findIndex((p, k) => k > 0 && p.s === s && p.l === l && p.raw === raw && (p.o ?? 0) === o && (p.t ?? '') === t)
  if (i > 0) return i
  if (f.pal.length > 255) { const used = new Set(f.vox); i = f.pal.findIndex((_, k) => k > 0 && !used.has(k)); if (i > 0) { f.pal[i] = p; return i } return 0 }
  return f.pal.push(p) - 1
}
const fill = (f: Fine, x: number, y: number, z: number, n: number, v: number) => { for (let j = y; j < y + n; j++) for (let k = z; k < z + n; k++) f.vox.fill(v, at(x, j, k), at(x, j, k) + n) }
/** Turns boxes into filled parts, keeping the look they had. */
function carve(f: Fine, s: number, l: number, x: number, y: number, z: number, n: number, mask: number) {
  const v = pal(f, s, l, true), k = n / 16
  fill(f, x, y, z, n, 0)
  for (const b of boxesOf(s, mask)) for (let j = Math.floor(b[1] * k); j < Math.ceil(b[4] * k); j++) for (let c = Math.floor(b[2] * k); c < Math.ceil(b[5] * k); c++) for (let a = Math.floor(b[0] * k); a < Math.ceil(b[3] * k); a++) f.vox[at(x + a, y + j, z + c)] = v
}
/** An ordinary block as a cell that can be cut, or null when it cannot. */
export function fineOf(s: number, mask = 0): Fine | null {
  const f = emptyFine()
  if (softAt(s)) return f
  if (!carvable(s)) return null
  carve(f, s, 0, 0, 0, 0, 16, mask)
  return f
}

/** Collects changes to small blocks before they are made for real. Can be read like a world, changes included. */
export class Sculpt implements Space {
  drafts = new Map<number, Draft>()
  constructor(private sp: Space) {}
  inside = (x: number, y: number, z: number) => this.sp.inside(x, y, z)
  get = (x: number, y: number, z: number) => { const d = this.drafts.get(posKey(x, y, z)); return d ? d.whole >= 0 ? d.whole : MIXED : this.sp.get(x, y, z) }
  fineAt = (x: number, y: number, z: number) => { const d = this.drafts.get(posKey(x, y, z)); return d ? (d.whole >= 0 ? null : d.f) : this.sp.fineAt(x, y, z) }
  /** A cell to change, or null when what stands there cannot be split. */
  open(x: number, y: number, z: number): Fine | null {
    const k = posKey(x, y, z), had = this.drafts.get(k)
    if (had && had.whole < 0) return this.fresh(had)
    if (!this.inside(x, y, z)) return null
    const s = had ? had.whole : this.sp.get(x, y, z), f = isBits(s) ? cloneFine(this.sp.fineAt(x, y, z) ?? emptyFine()) : fineOf(s, connectMask(this.get, x, y, z, s))
    if (!f) return null
    this.drafts.set(k, { x, y, z, f, whole: -1, was: had?.was ?? s })
    return f
  }
  /** What was worked out about a cell no longer holds once it is changed again. */
  private fresh(d: Draft) { propsMemo.delete(d.f); rawMemo.delete(d.f); return d.f }
  /** Replaces a whole cell by an ordinary block. */
  whole(x: number, y: number, z: number, s: number) { const k = posKey(x, y, z), had = this.drafts.get(k); if (this.inside(x, y, z)) this.drafts.set(k, { x, y, z, f: emptyFine(), whole: s, was: had?.was ?? this.sp.get(x, y, z) }) }
  /** Replaces a whole cell by the contents of another. */
  put(x: number, y: number, z: number, f: Fine) { const k = posKey(x, y, z), had = this.drafts.get(k); if (this.inside(x, y, z)) this.drafts.set(k, { x, y, z, f: cloneFine(f), whole: -1, was: had?.was ?? this.sp.get(x, y, z) }) }

  /** Puts one block of level `l` at X, Y, Z in that level's own grid. `t` goes with small signs and flags. */
  set(l: number, X: number, Y: number, Z: number, s: number, t = ''): boolean {
    if (l === 0) { this.whole(X, Y, Z, s); return true }
    if (l < 0) {
      const G = 1 << -l
      if (!CUBE[s]) return false
      for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) { const x = X * G + i, y = Y * G + j, z = Z * G + k; if (!this.inside(x, y, z)) continue; const f = emptyFine(); f.vox.fill(pal(f, s, l, true, i | (j << 2) | (k << 4))); this.put(x, y, z, f) }
      return true
    }
    if (!s) { this.clear(l, X, Y, Z); return true }
    const f = this.open(X >> l, Y >> l, Z >> l)
    if (!f) return false
    const m = (1 << l) - 1, n = 16 >> l, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n
    this.split(f, X >> l, Y >> l, Z >> l, i, j, k, n)
    fill(f, i, j, k, n, pal(f, s, l, !!CUBE[s], 0, CUBE[s] ? '' : t))
    propsMemo.delete(f); rawMemo.delete(f)
    return true
  }
  /**
   * The material a filled gap would continue: the largest piece of block `id` that is in the space or touches it.
   * Null when nothing of the kind is there, or no room is left.
   */
  private joint(l: number, X: number, Y: number, Z: number, id: number): Pal | null {
    const x = X >> l, y = Y >> l, z = Z >> l, m = (1 << l) - 1, n = 16 >> l, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n, s = this.get(x, y, z), f = isBits(s) ? this.fineAt(x, y, z) : null
    if (!f && (s === 0 ? false : !softAt(s))) return null
    let best: Pal | null = null, room = !f
    const see = (p: Pal | undefined, own: boolean) => { if (p?.raw && p.s >> 6 === id && (own || p.l >= 0) && (!best || p.l < best.l)) best = p }
    if (f) for (let b = j; b < j + n; b++) for (let c = k; c < k + n; c++) for (let a = i; a < i + n; a++) { const v = f.vox[at(a, b, c)]; if (v) see(f.pal[v], true); else room = true }
    if (!room) return null
    if (best && l === 0) return best
    for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) for (const [a, b, c] of [[i - 1, j + u, k + v], [i + n, j + u, k + v], [i + u, j - 1, k + v], [i + u, j + n, k + v], [i + u, j + v, k - 1], [i + u, j + v, k + n]]) {
      if (((a | b | c) & ~15) === 0) { if (f) see(f.pal[f.vox[at(a, b, c)]], true); continue }
      const q = [x + (a >> 4), y + (b >> 4), z + (c >> 4)] as const, t = this.get(...q)
      if (isBits(t)) { const g = this.fineAt(...q); if (g) see(g.pal[g.vox[at(a & 15, b & 15, c & 15)]], false) } else if (CUBE[t]) see({ s: t, l: 0, raw: true }, false)
    }
    return best
  }
  /** Can a gap be closed there with block `id`? */
  joins = (l: number, X: number, Y: number, Z: number, id: number) => !!this.joint(l, X, Y, Z, id)
  /** Closes what is open in one block's worth of space with more of the material beside it, as if it had never been cut. */
  mend(l: number, X: number, Y: number, Z: number, id: number): boolean {
    const p = this.joint(l, X, Y, Z, id), f = p && this.open(X >> l, Y >> l, Z >> l)
    if (!f) return false
    const m = (1 << l) - 1, n = 16 >> l, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n, v = pal(f, p.s, p.l, true, p.o ?? 0)
    for (let b = j; b < j + n; b++) for (let c = k; c < k + n; c++) for (let a = i; a < i + n; a++) if (!f.vox[at(a, b, c)]) f.vox[at(a, b, c)] = v
    propsMemo.delete(f); rawMemo.delete(f)
    return true
  }
  /** Gives a small sign or flag other words or another design. */
  retag(x: number, y: number, z: number, i: number, j: number, k: number, t: Tag): boolean {
    const f = this.open(x, y, z), q = f && propsOf(f).find((q) => q.x <= i && q.y <= j && q.z <= k && q.x + q.n > i && q.y + q.n > j && q.z + q.n > k)
    if (!f || !q) return false
    fill(f, q.x, q.y, q.z, q.n, pal(f, q.p.s, q.p.l, false, 0, Object.values(t).some((v) => v !== undefined && v !== '') ? packTag(t) : ''))
    propsMemo.delete(f); rawMemo.delete(f)
    return true
  }
  /** Cuts up bigger things that reach into a part of the cell, or removes them when they cannot be cut. */
  private split(f: Fine, x: number, y: number, z: number, i: number, j: number, k: number, n: number) {
    for (const q of propsOf(f)) {
      if (q.n <= n || q.x >= i + n || q.y >= j + n || q.z >= k + n || q.x + q.n <= i || q.y + q.n <= j || q.z + q.n <= k) continue
      if (carvable(q.p.s)) carve(f, q.p.s, q.p.l, q.x, q.y, q.z, q.n, connectMask(new Mini(this, q.p.l).get, (x << q.p.l) + q.x / q.n, (y << q.p.l) + q.y / q.n, (z << q.p.l) + q.z / q.n, q.p.s))
      else fill(f, q.x, q.y, q.z, q.n, 0)
    }
  }
  /** Fills one part of a cell, 0–15 each way, with a material drawn at level `l`. */
  dot(x: number, y: number, z: number, s: number, l: number) {
    const f = this.open(x >> 4, y >> 4, z >> 4)
    if (f) f.vox[at(x & 15, y & 15, z & 15)] = s ? pal(f, cubeOf(s), l, true) : 0
  }
  /** Empties one block's worth of space. Bigger things are cut if they can be, and go altogether if they cannot. */
  clear(l: number, X: number, Y: number, Z: number): boolean {
    if (l <= 0) { const G = 1 << -l; for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) this.whole(X * G + i, Y * G + j, Z * G + k, 0); return true }
    const x = X >> l, y = Y >> l, z = Z >> l, f = this.open(x, y, z)
    if (!f) return false
    const m = (1 << l) - 1, n = 16 >> l, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n
    this.split(f, x, y, z, i, j, k, n)
    fill(f, i, j, k, n, 0)
    propsMemo.delete(f); rawMemo.delete(f)
    return true
  }
  /** The ordinary block a cell amounts to, or -1. A stair or slab whose missing parts were filled in again counts too. */
  private healed(d: Draft): number {
    const s = simple(d.f)
    if (s >= 0) return s
    const first = d.f.vox.find((v) => v > 0) ?? 0, p = d.f.pal[first]
    if (!p.raw || p.l || CUBE[p.s] || d.f.vox.some((v) => v && v !== first)) return -1
    const g = fineOf(p.s, connectMask(this.get, d.x, d.y, d.z, p.s))
    return g && g.vox.every((v, i) => !v === !d.f.vox[i]) ? p.s : -1
  }
  /** The changes as blocks and the contents that go with them. Cells that came out whole or empty turn back into ordinary blocks. */
  done(): { cells: [number, number, number, number][]; meta: [number, { bits?: string } & Tag | null][] } {
    const cells: [number, number, number, number][] = [], meta: [number, { bits?: string } & Tag | null][] = []
    for (const [k, d] of this.drafts) {
      const s = d.whole >= 0 ? d.whole : this.healed(d), t = d.whole < 0 && s > 0 ? d.f.pal[d.f.vox[0]].t : ''
      if (s >= 0) { if (s !== d.was) cells.push([d.x, d.y, d.z, s]); if (t) meta.push([k, readTag(t)]); else if (isBits(d.was)) meta.push([k, null]); continue }
      const v = stateFor(d.f)
      if (v !== d.was) cells.push([d.x, d.y, d.z, v])
      meta.push([k, { bits: packFine(d.f) }])
    }
    return { cells, meta }
  }
}
/** What small blocks write into a cell, with the glue that was there before. Only a cell that is empty now forgets it. */
export function keepGlue<M extends { g?: number }>(meta: [number, M | null][], had: (k: number) => { g?: number } | undefined, empty: (k: number) => boolean): [number, M | null][] {
  return meta.map(([k, m]) => { const g = had(k)?.g; return [k, g && !empty(k) ? ({ ...m, g } as M) : m] })
}
/** Small signs and flags in a cell, with what is on them. Quick to say no. */
export const tagsIn = (bits: string | undefined): Prop[] => { if (!bits?.includes('~')) return []; const f = readFine(bits); return f ? propsOf(f).filter((q) => q.p.t) : [] }
/** The ordinary block a cell amounts to, or -1. */
export function simple(f: Fine): number {
  const v = f.vox[0], p = f.pal[v]
  for (let i = 1; i < N3; i++) if (f.vox[i] !== v) return -1
  return !v ? 0 : p.raw && !p.l && CUBE[p.s] ? p.s : !p.raw && !p.l ? p.s : -1
}

// ------------------------------------------------------------ turning
/** A quarter turn about the vertical, matching (x, z) → (-z, x). */
export function rotateFine(f: Fine): Fine {
  const o: Fine = { pal: f.pal.map((p) => { const G = (1 << -p.l) - 1, k = p.o ?? 0; return { ...p, s: rotateState(p.s), ...(p.l < 0 ? { o: (G - (k >> 4)) | (k & 12) | ((k & 3) << 4) } : {}) } }), vox: new Uint8Array(N3) }
  for (let i = 0; i < N3; i++) o.vox[at(15 - ((i >> 4) & 15), i >> 8, i & 15)] = f.vox[i]
  return o
}
export function mirrorFine(f: Fine, axis: 0 | 1 | 2): Fine {
  const o: Fine = { pal: f.pal.map((p) => { const G = (1 << -p.l) - 1, k = p.o ?? 0, q = [k & 3, (k >> 2) & 3, k >> 4]; q[axis] = G - q[axis]; return { ...p, s: mirrorState(p.s, axis), ...(p.l < 0 ? { o: q[0] | (q[1] << 2) | (q[2] << 4) } : {}) } }), vox: new Uint8Array(N3) }
  for (let i = 0; i < N3; i++) { const p = [i & 15, i >> 8, (i >> 4) & 15]; p[axis] = 15 - p[axis]; o.vox[at(p[0], p[1], p[2])] = f.vox[i] }
  return o
}
/** What fills most of a cell, for maps, sounds and dust. */
const mainMemo = new WeakMap<Fine, number>()
export function mainOf(f: Fine | null): number {
  if (!f) return B.stone
  let s = mainMemo.get(f)
  if (s === undefined) { const n = new Uint32Array(f.pal.length); for (const v of f.vox) if (v) n[v]++; let b = 0; n.forEach((c, i) => { if (c > n[b]) b = i }); mainMemo.set(f, (s = f.pal[b].s || B.stone)) }
  return s
}
