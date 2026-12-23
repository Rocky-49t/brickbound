import { B, FLUID, OPAQUE } from '../../content/blocks'
import { colKey, CS, CY, uniform, VOL, WY, type GenOpts, type WorldDef } from '../world'
import { biomes } from './biomes'
import { dress, grow, Pen, REACH, scatter, type Plant } from './flora'
import { hash, hash01, Rng } from '../gen/noise'
import { Structures, type Spawn } from './structures'
import { Terrain, type Ground } from './terrain'

/** The land of worlds made before version 0.1.1. It stays as it was, so that nothing changes under what people built. */
export const GEN0: GenOpts = { v: 1, temp: 0, humid: 0, biomeSize: 1, mountains: 1, hills: 1, drama: 1, sea: 0, rivers: 1, caves: 1, ores: 1, trees: 1, rarity: 1, biomes: {}, structures: {} }
export interface Column { chunks: Uint16Array[]; tint: Uint8Array; biome: Uint8Array; spawns: Spawn[]; top: Int16Array }

const rgb = (h: string) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2)
// Textures are drawn in the colours of an oak forest; climates are ratios to those.
const BASE = [rgb('#64a449'), rgb('#4b8a3d'), rgb('#3c7cc0')]
const TINTS = biomes.map((b) => [b.grass, b.leaf, b.water].flatMap((c, i) => rgb(c).map((v, k) => (v / BASE[i][k]) * 64)))

export class Generator {
  terrain: Terrain
  structures: Structures
  private pen = new Pen()
  private grounds = new Map<number, Ground>()
  private plants = new Map<number, Plant[]>()
  constructor(public def: WorldDef) {
    this.terrain = new Terrain({ ...def, gen: { ...GEN0, ...def.gen, biomes: { ...def.gen?.biomes }, structures: { ...def.gen?.structures } } })
    this.structures = new Structures(this.terrain)
    this.terrain.pads = (x0, z0, x1, z1) => this.structures.around(x0, z0, x1, z1).flatMap((s) => s.pads.filter((p) => p.x1 + p.ease >= x0 && p.x0 - p.ease <= x1 && p.z1 + p.ease >= z0 && p.z0 - p.ease <= z1))
  }
  private ground(cx: number, cz: number): Ground {
    const k = colKey(cx, cz)
    let g = this.grounds.get(k)
    if (g) { this.grounds.delete(k); this.grounds.set(k, g); return g }
    g = this.terrain.ground(cx, cz)
    this.grounds.set(k, g)
    if (this.grounds.size > 40) this.grounds.delete(this.grounds.keys().next().value!)
    return g
  }
  /** Trees standing in a column. Needs its bare ground, so the answer is kept much longer than the ground is. */
  private trees(cx: number, cz: number): Plant[] {
    const k = colKey(cx, cz)
    let p = this.plants.get(k)
    if (!p) {
      const X = cx * CS, Z = cz * CS, clear = this.structures.around(X, Z, X + 31, Z + 31).flatMap((s) => s.clear)
      this.plants.set(k, (p = scatter(this.ground(cx, cz), this.terrain, (x, z) => clear.some((q) => x >= q.x0 - 1 && x <= q.x1 + 1 && z >= q.z0 - 1 && z <= q.z1 + 1))))
      if (this.plants.size > 6000) this.plants.delete(this.plants.keys().next().value!)
    }
    return p
  }

  column(cx: number, cz: number): Column {
    const X = cx * CS, Z = cz * CS
    const near: Plant[] = []
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const p of this.trees(cx + dx, cz + dz)) { const R = REACH[p.kind] ?? 3; if (p.x + R >= X && p.x - R < X + CS && p.z + R >= Z && p.z - R < Z + CS) near.push(p) }
    const g0 = this.ground(cx, cz), g: Ground = { ...g0, blocks: g0.blocks.slice(), top: g0.top }
    this.pen.aim(cx, cz, g.blocks)
    let max = g.max
    const built = this.structures.around(X, Z, X + 31, Z + 31)
    for (const s of built) { s.rec.lay(cx, cz, g.blocks, g.top, this.terrain.sea); if (s.rec.cols.has(colKey(cx, cz))) max = Math.max(max, Math.min(WY - 4, s.y + 30)) }
    for (const p of near) { grow(this.pen, p); max = Math.max(max, Math.min(WY - 4, p.y + 44)) }
    // Structures may have changed the ground: look again before planting.
    if (built.some((s) => s.rec.cols.has(colKey(cx, cz)))) g.top = this.retop(g)
    dress(g, this.terrain, max); bury(g.blocks, max)
    const spawns: Spawn[] = built.flatMap((s) => s.spawns.filter((q) => q.x >> 5 === cx && q.z >> 5 === cz))
    this.herd(g, spawns)
    return { chunks: split(g.blocks), tint: this.tints(cx, cz), biome: g.biome, spawns, top: g.top }
  }
  private retop(g: Ground) {
    const t = g.top.slice()
    for (let q = 0; q < 1024; q++) { let y = Math.min(WY - 2, Math.max(this.terrain.sea, t[q]) + 2); while (y > 1) { const s = g.blocks[(y << 10) | q]; if (s && s !== B.water) break; y-- } t[q] = y > t[q] + 1 ? t[q] : y }
    return t
  }
  /** Animals that live here from the start. */
  private herd(g: Ground, out: Spawn[]) {
    const r = new Rng(hash(g.cx, g.cz, (this.def.seed | 0) + 4242))
    if (!r.chance(0.34)) return
    const x = r.range(4, 27), z = r.range(4, 27), m = biomes[g.biome[z * 32 + x]]
    if (!m.fauna.length) return
    const kind = r.pick(m.fauna), wet = kind === 'fish', n = kind === 'wolf' ? r.range(2, 4) : kind === 'bear' ? 1 : wet ? r.range(3, 6) : r.range(2, 4)
    for (let i = 0; i < n; i++) {
      const X = x + r.range(-4, 4), Z = z + r.range(-4, 4), q = (Z & 31) * 32 + (X & 31), y = g.top[q], s = g.blocks[(y << 10) | q], up = g.blocks[(y + 1 << 10) | q]
      if (X < 0 || Z < 0 || X > 31 || Z > 31) continue
      if (wet ? y < this.terrain.sea - 3 : y >= this.terrain.sea && !(up && up >> 6 === B.water >> 6) && s && s >> 6 !== B.water >> 6) out.push({ kind, x: g.cx * CS + X, y: wet ? y + 2 : y + 1, z: g.cz * CS + Z })
    }
  }
  tints(cx: number, cz: number): Uint8Array {
    const t = new Uint8Array(576)
    for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
      const s = new Float32Array(9)
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const c = TINTS[this.terrain.at4(cx * 8 + x + dx, cz * 8 + z + dz).biome]; for (let i = 0; i < 9; i++) s[i] += c[i] / 25 }
      const v = 1 + (hash01(cx * 8 + x, cz * 8 + z, 7) - 0.5) * 0.1
      for (let l = 0; l < 3; l++) for (let q = 0; q < 3; q++) t[(l * 64 + z * 8 + x) * 3 + q] = Math.max(0, Math.min(255, Math.round(s[l * 3 + q] * (l < 2 ? v : 1))))
    }
    return t
  }
  /** A pleasant place to arrive: dry, gentle land near the centre. */
  spawn(): [number, number, number] {
    const t = this.terrain
    for (let r = 0; r < 900; r += 12) for (let i = 0; i < Math.max(1, r / 6); i++) {
      const a = i / Math.max(1, r / 6) * 6.283, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), h = t.height(x, z), b = t.biomeAt(x, z)
      if (h < t.sea + 2 || h > t.sea + 45 || b.key === 'river' || b.key === 'ashlands' || b.snow) continue
      if (Math.abs(t.height(x + 4, z) - h) > 2 || Math.abs(t.height(x, z + 4) - h) > 2) continue
      const g = this.ground(x >> 5, z >> 5)
      return [x + 0.5, g.top[(z & 31) * 32 + (x & 31)] + 1, z + 0.5]
    }
    return [0.5, Math.max(t.sea, Math.ceil(t.height(0, 0))) + 2, 0.5]
  }
}

/** Grass that something stands on is dirt from the start, or the simulation would change it later and store it as an edit. */
function bury(b: Uint16Array, max: number) { for (let i = 0, n = (max + 1) * CS * CS; i < n; i++) if (b[i] === B.grass) { const up = b[i + CS * CS]; if (OPAQUE[up] || FLUID[up]) b[i] = B.dirt } }
/** Splits a tall column into chunks, sharing the ones that hold a single block. */
export function split(b: Uint16Array): Uint16Array[] {
  const out: Uint16Array[] = []
  for (let cy = 0; cy < CY; cy++) {
    const a = b.subarray(cy * VOL, (cy + 1) * VOL), f = a[0]
    let i = 1
    while (i < VOL && a[i] === f) i++
    out.push(i === VOL ? uniform(f) : a.slice())
  }
  return out
}
