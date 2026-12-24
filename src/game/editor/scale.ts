import { AIR, boxesOf, connectMask, CUBE, defOf, FLUID, OPAQUE } from '../../content/blocks'
import { paintTiles } from '../../content/textures'
import { emptyFine, fineBoxes, isBits, packFine, packTag, pal, propsOf, readFine, readTag, shrinks, simple, stateFor, tagged, type Fine, type Space, type Tag } from '../../engine/fine'
import { faceTile } from '../../engine/mesher'
import type { Meta } from '../../net/codec'
import { LIMIT, SKIP, type Clip, type V3 } from './ops'

const at = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x
/** A copied piece as something that can be looked into like a world. */
export function clipSpace(c: Clip): Space {
  const [sx, sy, sz] = c.size, inside = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz, i = (x: number, y: number, z: number) => (y * sz + z) * sx + x
  let m: Map<number, Meta> | null = null
  return { inside, get: (x, y, z) => { if (!inside(x, y, z)) return 0; const s = c.data[i(x, y, z)]; return s === SKIP ? 0 : s }, fineAt: (x, y, z) => (inside(x, y, z) ? readFine((m ??= new Map(c.meta)).get(i(x, y, z))?.bits) : null) }
}
/** Puts a cell of small pieces into a clip, as an ordinary block if that is all it amounts to. */
function store(o: Clip, i: number, f: Fine) { const s = simple(f); if (s === 0) return; if (s > 0) { o.data[i] = s; const t = f.pal[f.vox[0]].t; if (t) o.meta.push([i, readTag(t)]); return } o.data[i] = stateFor(f); o.meta.push([i, { bits: packFine(f) }]) }
const put = (f: Fine, x: number, y: number, z: number, n: number, v: number) => { for (let b = y; b < y + n; b++) for (let c = z; c < z + n; c++) f.vox.fill(v, at(x, b, c), at(x, b, c) + n) }
/** Fills boxes given in sixteenths of the thing, for a thing `n` sixteenths wide at x, y, z. Only what lies in the cell. */
function raster(f: Fine, boxes: readonly (readonly number[])[], x: number, y: number, z: number, n: number, v: number) {
  const k = n / 16, lo = (a: number, b: number) => Math.max(0, Math.round(a + b * k)), hi = (a: number, b: number) => Math.min(16, Math.max(Math.round(a + b * k), Math.round(a) + Math.ceil(b * k - 0.499)))
  for (const b of boxes) for (let j = lo(y, b[1]); j < hi(y, b[4]); j++) for (let c = lo(z, b[2]); c < hi(z, b[5]); c++) for (let a = lo(x, b[0]); a < hi(x, b[3]); a++) f.vox[at(a, j, c)] = v
}

/** The same thing 2, 4 or 8 times as small. `off` moves it by that many small blocks within its first cell. */
export function shrinkClip(c: Clip, l: number, off: V3 = [0, 0, 0]): Clip {
  const k = 1 << l, n = 16 >> l, size = c.size.map((v, i) => Math.ceil((v + off[i]) / k)) as V3, o: Clip = { size, data: new Uint16Array(size[0] * size[1] * size[2]).fill(SKIP), meta: [] }, sp = clipSpace(c), meta = new Map(c.meta), tagAt = (x: number, y: number, z: number): Tag | undefined => meta.get((y * c.size[2] + z) * c.size[0] + x)
  let i = 0
  for (let y = 0; y < size[1]; y++) for (let z = 0; z < size[2]; z++) for (let x = 0; x < size[0]; x++, i++) {
    const f = emptyFine()
    let some = false
    for (let b = 0; b < k; b++) for (let d = 0; d < k; d++) for (let a = 0; a < k; a++) {
      const X = x * k + a - off[0], Y = y * k + b - off[1], Z = z * k + d - off[2], s = sp.get(X, Y, Z), px = a * n, py = b * n, pz = d * n
      if (!s) continue
      if (isBits(s)) {
        const g = sp.fineAt(X, Y, Z); if (!g) continue
        const map = g.pal.map((p, q) => (q ? pal(f, p.s, Math.min(4, p.l + l), p.raw || p.l + l > 4, 0, p.l + l > 4 ? '' : p.t) : 0)), props = propsOf(g).filter((q) => q.p.l + l > 4), hide = new Set(props.map((q) => q.i))
        // of every group of parts that becomes one, the most common wins
        for (let v = 0; v < n; v++) for (let w = 0; w < n; w++) for (let u = 0; u < n; u++) {
          const seen = new Map<number, number>(); let best = 0, top = 0, full = 0
          for (let e = 0; e < k * k * k; e++) { const q = g.vox[at(u * k + (e % k), v * k + (Math.floor(e / k) % k), w * k + Math.floor(e / k / k))]; if (!q || hide.has(q)) continue; full++; const t = (seen.get(q) ?? 0) + 1; seen.set(q, t); if (t > top) { top = t; best = q } }
          if (full * 2 >= k * k * k) { f.vox[at(px + u, py + v, pz + w)] = map[best]; some = true }
        }
        for (const q of props) { raster(f, boxesOf(q.p.s, 0), px + q.x / k, py + q.y / k, pz + q.z / k, q.n / k, map[q.i]); some = true }
        continue
      }
      if (FLUID[s] ? s & 7 && defOf(s).shape === 'fluid' && (s & 63) < 8 : !shrinks(s)) continue // running water stays behind
      const e = tagged(s) ? tagAt(X, Y, Z) : undefined
      put(f, px, py, pz, n, pal(f, FLUID[s] ? s & ~63 : s, l, !!CUBE[s] || !!FLUID[s], 0, e && (e.text || e.flag) ? packTag(e) : '')); some = true
    }
    if (some) store(o, i, f)
  }
  return o
}

const PLANT = new Set(['cross', 'tall', 'crop'])
/** The cells of a block made `G` times as large, with what each of them holds. */
export function giantCells(s: number, G: number, mask = 0): [number, number, number, Fine][] {
  const out: [number, number, number, Fine][] = [], l = -Math.log2(G), boxes = boxesOf(s, mask), plant = PLANT.has(defOf(s).shape), pic = plant ? paintTiles()[faceTile(s, 4)[0]] : null
  for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) {
    const f = emptyFine(), v = pal(f, s, l, true, i | (j << 2) | (k << 4))
    let some = false
    if (CUBE[s] || FLUID[s]) { f.vox.fill(v); some = true }
    else if (pic) { // two crossed pictures, given thickness
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const X = i * 16 + x, Y = j * 16 + y, row = (15 - Math.floor(Y / G)) * 16
        for (const Z of [X, G * 16 - 1 - X]) if (Z >> 4 === k && pic[(row + Math.floor(X / G)) * 4 + 3] > 100) { f.vox[at(x, y, Z & 15)] = v; some = true }
      }
    } else for (const b of boxes) {
      const [x0, y0, z0, x1, y1, z1] = [b[0] * G - i * 16, b[1] * G - j * 16, b[2] * G - k * 16, b[3] * G - i * 16, b[4] * G - j * 16, b[5] * G - k * 16].map((q, n) => (n < 3 ? Math.max(0, q) : Math.min(16, q)))
      for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { f.vox[at(x, y, z)] = v; some = true }
    }
    if (some) out.push([i, j, k, f])
  }
  return out
}
/** The same thing 2 or 4 times as large, or null when it would be too big. */
export function growClip(c: Clip, G: number): Clip | null {
  const [sx, sy, sz] = c.size, size: V3 = [sx * G, sy * G, sz * G], n = size[0] * size[1] * size[2]
  if (n > LIMIT) return null
  const o: Clip = { size, data: new Uint16Array(n).fill(SKIP), meta: [], ...(c.sink ? { sink: c.sink * G } : {}) }, sp = clipSpace(c), g = Math.log2(G), idx = (x: number, y: number, z: number) => (y * size[2] + z) * size[0] + x
  for (let y = 0, q = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, q++) {
    const s = c.data[q]
    if (s === SKIP) continue
    const cell = (i: number, j: number, k: number) => idx(x * G + i, y * G + j, z * G + k), each = (f: (i: number, j: number, k: number) => void) => { for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) f(i, j, k) }
    if (!s) { each((i, j, k) => (o.data[cell(i, j, k)] = AIR)); continue }
    if (isBits(s)) {
      const f = sp.fineAt(x, y, z); if (!f) continue
      const props = propsOf(f), prop = new Set(props.map((p) => p.i))
      each((i, j, k) => {
        const h = emptyFine(), map = f.pal.map((p, w) => (w && !prop.has(w) ? pal(h, p.s, Math.max(-2, p.l - g), true) : 0)), m = 16 / G
        for (let a = 0; a < 4096; a++) h.vox[a] = map[f.vox[at(i * m + Math.floor((a & 15) / G), j * m + Math.floor((a >> 8) / G), k * m + Math.floor(((a >> 4) & 15) / G))]]
        for (const p of props) {
          const N = p.n * G, X = p.x * G - i * 16, Y = p.y * G - j * 16, Z = p.z * G - k * 16
          if (X >= 16 || Y >= 16 || Z >= 16 || X + N <= 0 || Y + N <= 0 || Z + N <= 0) continue
          if (N <= 16) put(h, X, Y, Z, N, pal(h, p.p.s, p.p.l - g, false, 0, p.p.t))
          else if (!tagged(p.p.s)) { const v = pal(h, p.p.s, Math.max(-2, p.p.l - g), true); raster(h, boxesOf(p.p.s, 0), X, Y, Z, N, v) }
        }
        store(o, cell(i, j, k), h)
      })
      continue
    }
    if ((!shrinks(s) || tagged(s)) && !FLUID[s]) continue // there are no giant signs and flags
    if (FLUID[s] && (s & 63)) continue
    // What nobody can see stays an ordinary block, which costs nothing.
    if ((CUBE[s] && [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([a, b, d]) => OPAQUE[sp.get(x + a, y + b, z + d)])) || FLUID[s]) { each((i, j, k) => (o.data[cell(i, j, k)] = s)); continue }
    for (const [i, j, k, f] of giantCells(s, G, connectMask(sp.get, x, y, z, s))) store(o, cell(i, j, k), f)
  }
  return o
}
/** `l` as for blocks: 1 is half the size, -1 twice. */
export const scaleClip = (c: Clip, l: number): Clip | null => (l > 0 ? shrinkClip(c, l) : l < 0 ? growClip(c, 1 << -l) : c)

/** Boxes of a cell, whatever is in it. */
export const boxesIn = (sp: Space, x: number, y: number, z: number, s: number) => { const f = isBits(s) ? sp.fineAt(x, y, z) : null; return f ? fineBoxes(sp, f, x, y, z, false) : boxesOf(s, connectMask(sp.get, x, y, z, s)) }
