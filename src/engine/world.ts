import { B } from '../content/blocks'

export const CS = 32
export const CX = 16, CY = 8, CZ = 16
export const WX = CX * CS, WY = CY * CS, WZ = CZ * CS
export const NCHUNK = CX * CY * CZ
export const VOL = CS * CS * CS
export const GROUND = 64 // first air layer

export const chunkIndex = (cx: number, cy: number, cz: number) => (cy * CZ + cz) * CX + cx
export const chunkPos = (i: number): [number, number, number] => [i % CX, Math.floor(i / (CX * CZ)), Math.floor(i / CX) % CZ]
export const inWorld = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < WX && y < WY && z < WZ
/** 26-bit position key: x 9, z 9, y 8. */
export const posKey = (x: number, y: number, z: number) => (((y << 9) | z) << 9) | x
export const keyPos = (k: number): [number, number, number] => [k & 511, k >> 18, (k >> 9) & 511]

/** Cells changed together, grouped by chunk. */
export type Batch = Map<number, { idx: Uint16Array; val: Uint16Array }>

const templates: Uint16Array[] = []
for (let cy = 0; cy < CY; cy++) {
  const a = new Uint16Array(VOL)
  for (let y = 0; y < CS; y++) {
    const wy = cy * CS + y
    a.fill(wy >= GROUND ? 0 : wy === GROUND - 1 ? B.grass : wy >= GROUND - 7 ? B.dirt : B.stone, y * 1024, (y + 1) * 1024)
  }
  templates.push(a)
}
export const templateOf = (ci: number) => templates[Math.floor(ci / (CX * CZ))]

export class World {
  chunks: Uint16Array[] = []
  owned = new Uint8Array(NCHUNK)
  constructor() {
    for (let i = 0; i < NCHUNK; i++) this.chunks.push(templateOf(i))
  }
  get = (x: number, y: number, z: number): number => {
    if (x < 0 || y < 0 || z < 0 || x >= WX || y >= WY || z >= WZ) return 0
    return this.chunks[((y >> 5) * CZ + (z >> 5)) * CX + (x >> 5)][((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]
  }
  own(ci: number) {
    if (!this.owned[ci]) {
      this.chunks[ci] = this.chunks[ci].slice()
      this.owned[ci] = 1
    }
    return this.chunks[ci]
  }
  apply(b: Batch) {
    for (const [ci, { idx, val }] of b) {
      const c = this.own(ci)
      for (let i = 0; i < idx.length; i++) c[idx[i]] = val[i]
    }
  }
  /** Values currently in the world at the cells of `b`. */
  capture(b: Batch): Batch {
    const out: Batch = new Map()
    for (const [ci, { idx }] of b) {
      const c = this.chunks[ci], val = new Uint16Array(idx.length)
      for (let i = 0; i < idx.length; i++) val[i] = c[idx[i]]
      out.set(ci, { idx, val })
    }
    return out
  }
}

export const batchSize = (b: Batch) => { let n = 0; for (const c of b.values()) n += c.idx.length; return n }

/** Collects cells; the last write to a cell wins. */
export class BatchBuilder {
  private map = new Map<number, { data: Int32Array; n: number }>()
  count = 0
  set(x: number, y: number, z: number, s: number) {
    if (!inWorld(x, y, z)) return
    const ci = chunkIndex(x >> 5, y >> 5, z >> 5)
    let c = this.map.get(ci)
    if (!c) this.map.set(ci, (c = { data: new Int32Array(VOL).fill(-1), n: 0 }))
    const i = ((y & 31) << 10) | ((z & 31) << 5) | (x & 31)
    if (c.data[i] < 0) { c.n++; this.count++ }
    c.data[i] = s
  }
  has(x: number, y: number, z: number) {
    const c = this.map.get(chunkIndex(x >> 5, y >> 5, z >> 5))
    return !!c && c.data[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)] >= 0
  }
  /** Finished batch; cells already equal to `world` are dropped. */
  build(world?: World): Batch {
    const out: Batch = new Map()
    for (const [ci, c] of this.map) {
      const idx = new Uint16Array(c.n), val = new Uint16Array(c.n)
      const cur = world?.chunks[ci]
      let n = 0
      for (let i = 0; i < VOL; i++) {
        const v = c.data[i]
        if (v >= 0 && (!cur || cur[i] !== v)) { idx[n] = i; val[n++] = v }
      }
      if (n) out.set(ci, { idx: idx.slice(0, n), val: val.slice(0, n) })
    }
    return out
  }
}

export function forBatch(b: Batch, fn: (x: number, y: number, z: number, s: number) => void) {
  for (const [ci, { idx, val }] of b) {
    const [cx, cy, cz] = chunkPos(ci)
    for (let i = 0; i < idx.length; i++) {
      const k = idx[i]
      fn(cx * CS + (k & 31), cy * CS + (k >> 10), cz * CS + ((k >> 5) & 31), val[i])
    }
  }
}
