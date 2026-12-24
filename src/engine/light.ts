import { DIM, EMIT, FACEMASK } from '../content/blocks'
import { chunkKey, chunkPos, colKey, CS, CY, isShared, uniform, VOL, WY, type Batch, type World } from './world'

export const MAXL = 31
/** Sky and lamp light, 0–31 each, packed as sky | lamp << 5. */
class Queue {
  a = new Int32Array(1 << 14)
  head = 0
  tail = 0
  push(v: number) {
    if (this.tail === this.a.length) {
      if (this.head > this.a.length >> 1) { this.a.copyWithin(0, this.head, this.tail); this.tail -= this.head; this.head = 0 }
      else { const n = new Int32Array(this.a.length * 2); n.set(this.a); this.a = n }
    }
    this.a[this.tail++] = v
  }
  reset() { this.head = this.tail = 0 }
}
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1]
const SKY = MAXL // sky 31, lamp 0

export class Light {
  chunks = new Map<number, Uint16Array>()
  cols = new Set<number>()
  /** Level lost per block. Light reaches the same distance in metres at both scales. */
  step = 2
  private add = new Queue()
  private rem = new Queue()
  private lev = new Queue()
  private lk = -1
  private lc: Uint16Array | undefined
  // queue entries hold x, z relative to this corner: 11 bits each, and 9 for y
  private ox = 0
  private oz = 0
  constructor(private world: World, private touch: (x: number, y: number, z: number) => void) {}

  raw(x: number, y: number, z: number) {
    if (y >= WY) return SKY
    if (y < 0) return 0
    const k = chunkKey(x >> 5, y >> 5, z >> 5)
    if (k !== this.lk) { this.lk = k; this.lc = this.chunks.get(k) }
    return this.lc ? this.lc[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)] : 0
  }
  private put(x: number, y: number, z: number, shift: number, v: number) {
    const k = chunkKey(x >> 5, y >> 5, z >> 5)
    if (k !== this.lk) { this.lk = k; this.lc = this.chunks.get(k) }
    if (!this.lc) return
    if (isShared(this.lc)) { this.lc = this.lc.slice(); this.chunks.set(k, this.lc) }
    const i = ((y & 31) << 10) | ((z & 31) << 5) | (x & 31)
    this.lc[i] = (this.lc[i] & ~(31 << shift)) | (v << shift)
    this.touch(x, y, z)
  }
  private packed(x: number, y: number, z: number) { return ((x - this.ox) << 20) | ((z - this.oz) << 9) | y }

  unload(cx: number, cz: number) { this.cols.delete(colKey(cx, cz)); this.lk = -1; for (let cy = 0; cy < CY; cy++) this.chunks.delete(chunkKey(cx, cy, cz)) }

  /** First light for a column that has just been installed in the world. */
  load(cx: number, cz: number) {
    const w = this.world, mine: Uint16Array[] = [], air = uniform(0), open = uniform(SKY)
    this.lk = -1
    const col = new Uint8Array(1024).fill(MAXL) // sky level entering from above
    let full = true, top = 0
    for (let cy = CY - 1; cy >= 0; cy--) {
      const b = w.chunks.get(chunkKey(cx, cy, cz))!
      if (full && b === air) { mine[cy] = open; continue }
      if (!top) top = (cy + 1) * CS - 1
      if (col.every((v) => !v)) { mine[cy] = air; continue }
      const l = new Uint16Array(VOL); full = false
      for (let y = 31; y >= 0; y--) for (let j = 0, i = y << 10; j < 1024; j++, i++) {
        let v = col[j]
        if (!v) continue
        const s = b[i]
        if (s) { const m = FACEMASK[s]; if (m & 4) { col[j] = 0; continue } const d = DIM[s]; if (d) v = Math.max(0, v - d); l[i] = v; col[j] = m & 8 ? 0 : v }
        else l[i] = v === MAXL ? v : (col[j] = Math.max(0, v - this.step))
      }
      mine[cy] = l
    }
    for (let cy = 0; cy < CY; cy++) this.chunks.set(chunkKey(cx, cy, cz), mine[cy])
    this.cols.add(colKey(cx, cz))
    const x0 = cx * CS, z0 = cz * CS, add = this.add, st = this.step
    this.ox = x0 - 1024; this.oz = z0 - 1024
    // Sky: spread from every lit cell beside a noticeably darker one.
    add.reset()
    for (let cy = CY - 1; cy >= 0; cy--) {
      const l = mine[cy], b = w.chunks.get(chunkKey(cx, cy, cz))!
      if (l === open || l === air) continue
      for (let i = 0; i < VOL; i++) {
        const v = l[i]
        if (v <= st) continue
        const x = i & 31, z = (i >> 5) & 31
        if ((x < 31 && l[i + 1] < v - st) || (x > 0 && l[i - 1] < v - st) || (z < 31 && l[i + 32] < v - st) || (z > 0 && l[i - 32] < v - st)) { if (FACEMASK[b[i]] !== 63) add.push(this.packed(x0 + x, cy * CS + (i >> 10), z0 + z)) }
      }
    }
    this.borders(cx, cz, 0, top)
    this.spread(0)
    add.reset()
    for (let cy = 0; cy < CY; cy++) {
      const b = w.chunks.get(chunkKey(cx, cy, cz))!
      if (isShared(b)) continue
      for (let i = 0; i < VOL; i++) if (EMIT[b[i]]) { const x = x0 + (i & 31), y = cy * CS + (i >> 10), z = z0 + ((i >> 5) & 31), e = EMIT[b[i]]; if (((this.raw(x, y, z) >> 5) & 31) < e) this.put(x, y, z, 5, e); add.push(this.packed(x, y, z)) }
    }
    this.borders(cx, cz, 5, WY - 1)
    this.spread(5)
  }
  /** Lets light cross between a new column and the ones already around it, in both directions. */
  private borders(cx: number, cz: number, sh: number, top: number) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!this.cols.has(colKey(cx + dx, cz + dz))) continue
      for (let cy = Math.min(CY - 1, (sh ? CY - 1 : CY - 1)); cy >= 0; cy--) {
        const a = this.chunks.get(chunkKey(cx, cy, cz))!, b = this.chunks.get(chunkKey(cx + dx, cy, cz + dz))!
        if (a === b) continue // both dark or both open
        for (let y = 0; y < 32; y++) for (let t = 0; t < 32; t++) {
          const ax = dx ? (dx > 0 ? 31 : 0) : t, az = dz ? (dz > 0 ? 31 : 0) : t, bx = dx ? 31 - ax : t, bz = dz ? 31 - az : t
          const p = (a[(y << 10) | (az << 5) | ax] >> sh) & 31, q = (b[(y << 10) | (bz << 5) | bx] >> sh) & 31
          if (p > q + this.step) this.add.push(this.packed(cx * CS + ax, cy * CS + y, cz * CS + az))
          else if (q > p + this.step) this.add.push(this.packed((cx + dx) * CS + bx, cy * CS + y, (cz + dz) * CS + bz))
        }
      }
    }
    void top
  }

  /** Call after the world has been changed. */
  update(b: Batch) {
    let lx = Infinity, lz = Infinity, hx = -Infinity, hz = -Infinity
    for (const k of b.keys()) { const [cx, , cz] = chunkPos(k); lx = Math.min(lx, cx); lz = Math.min(lz, cz); hx = Math.max(hx, cx); hz = Math.max(hz, cz) }
    // Places far apart, such as the land and the yard, are more than the queue's short coordinates can hold together.
    if (hx - lx > 40 || hz - lz > 40) {
      const part = new Map<string, Batch>()
      for (const [k, v] of b) { const [cx, , cz] = chunkPos(k), id = (cx >> 5) + ',' + (cz >> 5); let m = part.get(id); if (!m) part.set(id, (m = new Map())); m.set(k, v) }
      for (const m of part.values()) this.update(m)
      return
    }
    this.ox = lx * CS - 256; this.oz = lz * CS - 256
    this.lk = -1
    this.channel(b, 0)
    this.channel(b, 5)
  }

  private channel(b: Batch, sh: number) {
    const { add, rem, lev, world } = this
    add.reset(); rem.reset(); lev.reset()
    const cells: number[] = []
    for (const [k, { idx }] of b) {
      if (!this.chunks.has(k)) continue
      const [cx, cy, cz] = chunkPos(k), bx = cx << 5, by = cy << 5, bz = cz << 5
      for (let i = 0; i < idx.length; i++) {
        const j = idx[i], x = bx + (j & 31), y = by + (j >> 10), z = bz + ((j >> 5) & 31)
        const old = (this.raw(x, y, z) >> sh) & 31, p = this.packed(x, y, z)
        cells.push(p)
        if (old) { this.put(x, y, z, sh, 0); rem.push(p); lev.push(old) }
      }
    }
    while (rem.head < rem.tail) {
      const p = rem.a[rem.head++], lv = lev.a[lev.head++], x = ((p >> 20) & 2047) + this.ox, z = ((p >> 9) & 2047) + this.oz, y = p & 511
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (ny < 0 || ny >= WY) continue
        const nl = (this.raw(nx, ny, nz) >> sh) & 31
        if (!nl) continue
        const q = this.packed(nx, ny, nz)
        if (nl < lv || (sh === 0 && d === 3 && lv === MAXL && nl === MAXL)) { this.put(nx, ny, nz, sh, 0); rem.push(q); lev.push(nl) }
        else add.push(q)
        if (sh && EMIT[world.get(nx, ny, nz)] && nl < lv) cells.push(q)
      }
    }
    for (const p of cells) {
      const x = ((p >> 20) & 2047) + this.ox, z = ((p >> 9) & 2047) + this.oz, y = p & 511, s = world.get(x, y, z)
      if (sh) {
        const em = EMIT[s]
        if (em > ((this.raw(x, y, z) >> 5) & 31)) { this.put(x, y, z, 5, em); add.push(p) }
      } else if (y === WY - 1 && !(FACEMASK[s] & 4)) { this.put(x, y, z, 0, MAXL); add.push(p) }
      if (FACEMASK[s] === 63) continue
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (ny < 0 || ny >= WY) continue
        if (((this.raw(nx, ny, nz) >> sh) & 31) > 1) add.push(this.packed(nx, ny, nz))
      }
    }
    this.spread(sh)
  }
  private spread(sh: number) {
    const { add, world, step } = this
    while (add.head < add.tail) {
      const p = add.a[add.head++], x = ((p >> 20) & 2047) + this.ox, z = ((p >> 9) & 2047) + this.oz, y = p & 511
      const lv = (this.raw(x, y, z) >> sh) & 31
      if (lv <= 1) continue
      const s = world.get(x, y, z), out = FACEMASK[s], emits = sh && EMIT[s]
      for (let d = 0; d < 6; d++) {
        if (!emits && out & (1 << d)) continue
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (ny < 0 || ny >= WY) continue
        const ns = world.get(nx, ny, nz)
        if (FACEMASK[ns] & (1 << (d ^ 1))) continue
        const dim = DIM[ns], nv = sh === 0 && d === 3 && lv === MAXL ? MAXL - dim : lv - (dim > step ? dim : step)
        if (nv > ((this.raw(nx, ny, nz) >> sh) & 31)) { this.put(nx, ny, nz, sh, nv); add.push(this.packed(nx, ny, nz)) }
      }
    }
  }
}
