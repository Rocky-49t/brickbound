import { EMIT, FACEMASK } from '../content/blocks'
import { CS, CX, CY, CZ, GROUND, NCHUNK, VOL, WX, WY, WZ, type Batch, type World } from './world'

export const MAXL = 31
/** Sky and lamp light, 0–31 each, packed as sky | lamp << 5. */
const templates: Uint16Array[] = []
for (let cy = 0; cy < CY; cy++) templates.push(new Uint16Array(VOL).fill(cy * CS >= GROUND ? MAXL : 0))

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

export class Light {
  chunks: Uint16Array[] = []
  owned = new Uint8Array(NCHUNK)
  private add = new Queue()
  private rem = new Queue()
  constructor(private world: World, private touch: (x: number, y: number, z: number) => void) {
    for (let i = 0; i < NCHUNK; i++) this.chunks.push(templates[Math.floor(i / (CX * CZ))])
  }
  raw(x: number, y: number, z: number) {
    if (x < 0 || z < 0 || x >= WX || z >= WZ) return y >= GROUND ? MAXL : 0
    if (y >= WY) return MAXL
    if (y < 0) return 0
    return this.chunks[((y >> 5) * CZ + (z >> 5)) * CX + (x >> 5)][((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]
  }
  private put(x: number, y: number, z: number, shift: number, v: number) {
    const ci = ((y >> 5) * CZ + (z >> 5)) * CX + (x >> 5)
    if (!this.owned[ci]) { this.chunks[ci] = this.chunks[ci].slice(); this.owned[ci] = 1 }
    const i = ((y & 31) << 10) | ((z & 31) << 5) | (x & 31)
    this.chunks[ci][i] = (this.chunks[ci][i] & ~(31 << shift)) | (v << shift)
    this.touch(x, y, z)
  }

  /** Call after the world has been changed. */
  update(b: Batch) {
    this.channel(b, 0)
    this.channel(b, 5)
  }

  private channel(b: Batch, sh: number) {
    const { add, rem, world } = this
    add.reset(); rem.reset()
    // Entries pack y8 z9 x9, plus the old level in the removal queue's top 5 bits.
    const cells: number[] = []
    for (const [ci, { idx }] of b) {
      const bx = (ci % CX) << 5, bz = (Math.floor(ci / CX) % CZ) << 5, by = Math.floor(ci / (CX * CZ)) << 5
      for (let i = 0; i < idx.length; i++) {
        const k = idx[i], x = bx + (k & 31), y = by + (k >> 10), z = bz + ((k >> 5) & 31)
        const old = (this.raw(x, y, z) >> sh) & 31, p = (y << 18) | (z << 9) | x
        cells.push(p)
        if (old) { this.put(x, y, z, sh, 0); rem.push((old << 26) | p) }
      }
    }
    while (rem.head < rem.tail) {
      const e = rem.a[rem.head++], lv = (e >>> 26) & 31, x = e & 511, z = (e >> 9) & 511, y = (e >> 18) & 255
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= WX || ny >= WY || nz >= WZ) continue
        const nl = (this.raw(nx, ny, nz) >> sh) & 31
        if (!nl) continue
        const p = (ny << 18) | (nz << 9) | nx
        if (nl < lv || (sh === 0 && d === 3 && lv === MAXL && nl === MAXL)) { this.put(nx, ny, nz, sh, 0); rem.push((nl << 26) | p) }
        else add.push(p)
        if (sh && EMIT[world.get(nx, ny, nz)] && nl < lv) cells.push(p)
      }
    }
    for (const p of cells) {
      const x = p & 511, z = (p >> 9) & 511, y = p >> 18, s = world.get(x, y, z)
      if (sh) {
        const em = EMIT[s]
        if (em > ((this.raw(x, y, z) >> 5) & 31)) { this.put(x, y, z, 5, em); add.push(p) }
      } else if (y === WY - 1 && !(FACEMASK[s] & 4)) { this.put(x, y, z, 0, MAXL); add.push(p) }
      if (FACEMASK[s] === 63) continue
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= WX || ny >= WY || nz >= WZ) continue
        if (((this.raw(nx, ny, nz) >> sh) & 31) > 1) add.push((ny << 18) | (nz << 9) | nx)
      }
    }
    while (add.head < add.tail) {
      const p = add.a[add.head++], x = p & 511, z = (p >> 9) & 511, y = p >> 18
      const lv = (this.raw(x, y, z) >> sh) & 31
      if (lv < 2) continue
      const out = FACEMASK[world.get(x, y, z)]
      const emits = sh && EMIT[world.get(x, y, z)]
      for (let d = 0; d < 6; d++) {
        if (!emits && out & (1 << d)) continue
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d]
        if (nx < 0 || ny < 0 || nz < 0 || nx >= WX || ny >= WY || nz >= WZ) continue
        const ns = world.get(nx, ny, nz)
        if (FACEMASK[ns] & (1 << (d ^ 1))) continue
        const nv = sh === 0 && d === 3 && lv === MAXL ? MAXL : lv - 1
        if (((this.raw(nx, ny, nz) >> sh) & 31) < nv) { this.put(nx, ny, nz, sh, nv); add.push((ny << 18) | (nz << 9) | nx) }
      }
    }
  }
}
