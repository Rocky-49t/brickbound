import { B } from '../../content/blocks'
import { CS, SEA, WY, type GenOpts, type WorldDef } from '../world'
import { biomes, BY, CLIMATE, RARE, type Biome } from './biomes'
import { clamp, curve, hash, hash01, lerp, Noise, Rng, smooth } from './noise'

/** Climate and shape at one point, before any detail. */
export interface Place { biome: number; h: number; amp: number; river: number; cont: number; t: number; hum: number; mount: number; jag: number; /** How broken up the ground is, from a lawn at 0 to crags above 1. */ rug: number }
/** Still water above sea level, lying in a dip of the land. */
export interface Lake { x: number; z: number; r: number; y: number; depth: number; long: number; turn: number; frozen: boolean }
/** A winding passage between two caves: x, y, z and radius of each step. */
interface Worm { p: Float32Array; x0: number; x1: number; z0: number; z1: number; out: boolean }
/** Levels the ground for a building: height `y` inside the box, easing back over `ease` blocks. */
export interface Pad { x0: number; z0: number; x1: number; z1: number; y: number; ease: number }
/** A column of bare ground: rock, soil, caves and water, but nothing growing on it. */
export interface Ground { cx: number; cz: number; blocks: Uint16Array; top: Int16Array; biome: Uint8Array; steep: Uint8Array; /** How far each block stands above its lowest neighbour. */ drop: Uint8Array; max: number; /** Height of the water surface here, the sea or a lake. */ level: Int16Array }

const Q = 13 // climate samples per column side: a 4-block grid with a margin of two on each side
/** Width of the squares that hold at most one lake each, and of those that hold one knot of passages. */
const LAKE = 232, KNOT = 78, LAYERS = [[16, 46], [50, 82], [86, 122]]
const DRY = new Set(['desert', 'ashlands', 'badlands', 'wooded_mesa', 'swamp', 'oasis', 'glacier', 'jagged_peaks', 'snowy_peaks', 'stony_peaks'])
const LAND_H = curve([[-1.1, -62], [-0.62, -52], [-0.42, -26], [-0.24, -13], [-0.16, -3], [-0.11, 2.5], [0.05, 6], [0.35, 13], [0.9, 26]])
const STRATA = [B.terra, B.terra, B.terra_orange, B.terra, B.terra_yellow, B.terra, B.terra_red, B.terra, B.terra_white, B.terra_brown, B.terra_orange, B.terra]

export class Terrain {
  sea: number
  private n: Record<'warp' | 'cont' | 'ero' | 'ridge' | 'temp' | 'hum' | 'vary' | 'hill' | 'peak' | 'rough' | 'cheese' | 'sa' | 'sb' | 'strata' | 'bits' | 'dune' | 'isle' | 'jag', Noise>
  private bands: Uint16Array
  /** How far inland the sea reaches: moves with the sea level. */
  private coast = -0.17
  o: GenOpts
  /** Worlds made since version 0.1.2 have rougher land, larger biomes and wider seas. Older ones keep the shape they were made with. */
  third: boolean
  private bs: number
  pads: (x0: number, z0: number, x1: number, z1: number) => Pad[] = () => []
  constructor(public def: WorldDef) {
    this.o = def.gen!; this.third = (this.o.v ?? 2) >= 3; this.bs = this.o.biomeSize * (this.third ? 1.3 : 1)
    this.sea = SEA + Math.round(this.o.sea)
    if (this.o.sea) { let c = -1.1; while (c < 1.2 && LAND_H(c) < this.o.sea - 4) c += 0.01; this.coast = c }
    const keys = ['warp', 'cont', 'ero', 'ridge', 'temp', 'hum', 'vary', 'hill', 'peak', 'rough', 'cheese', 'sa', 'sb', 'strata', 'bits', 'dune', 'isle', 'jag'] as const
    this.n = Object.fromEntries(keys.map((k, i) => [k, new Noise(hash(def.seed | 0, i * 7919 + 13))])) as typeof this.n
    // Coloured rock layers of the badlands
    const r = new Rng(hash(def.seed | 0, 77)); this.bands = new Uint16Array(WY)
    for (let y = 0; y < WY;) { const c = r.pick(STRATA), n = r.chance(0.35) ? 1 : r.range(2, 4); for (let i = 0; i < n && y < WY; i++) this.bands[y++] = c }
  }

  /** Raw climate, without the blending between neighbours. */
  private raw(x: number, z: number, out: Place) {
    const n = this.n, o = this.o, bs = this.bs, third = this.third, wide = o.oceans ?? 1, C = third ? 1250 + 260 * Math.min(1.5, wide) : 1250
    const wx = n.warp.fbm(x / 210, z / 210, 2) * 46, wz = n.warp.fbm(x / 210 + 71, z / 210 - 33, 2) * 46, X = x + wx, Z = z + wz
    // Start on land: the ground around the centre is lifted out of the sea.
    const near = Math.exp(-(x * x + z * z) / (420 * 420))
    let c = n.cont.fbm(X / C, Z / C, 4) * 1.2 + (third ? 0.21 - 0.245 * wide : 0.03)
    if (third && wide < 0.3) c = Math.max(c, lerp(-0.1, -1.2, wide / 0.3)) // no seas at all, if so wished
    c = lerp(c, Math.max(c, 0.16), near)
    // Islands, alone or in chains, out in the open sea
    let isle = 0
    if (c < -0.24) { isle = smooth(0.26, 0.56, n.isle.fbm(X / 300, Z / 300, 3) * 1.25) * smooth(-0.24, -0.38, c); if (isle > 0) c = lerp(c, 0.02 + 0.3 * isle, isle) }
    let e = n.ero.fbm(X / 640, Z / 640, 3) * 1.25
    e = lerp(e, Math.max(e, 0.2), near)
    const w = n.ridge.fbm(X / 460, Z / 460, 3) * 1.15
    const t = clamp(n.temp.fbm(X / (980 * bs), Z / (980 * bs), 2) * 1.55 + o.temp * 0.8, -1.2, 1.2)
    const hum = clamp(n.hum.fbm(X / (800 * bs), Z / (800 * bs), 2) * 1.5 + o.humid * 0.7, -1.2, 1.2)
    const pv = clamp(1 - Math.abs(3 * Math.abs(w) - 2), -1, 1)
    out.cont = c; out.t = t; out.hum = hum
    const m = clamp(smooth(0.16, -0.34, e) * smooth(-0.04, 0.2, c) * Math.min(1.25, 0.35 + o.mountains * 0.65), 0, 1.1) * (o.mountains > 0 ? 1 : 0)
    out.mount = m
    const rw = 0.021 * Math.sqrt(Math.max(0, o.rivers)) * (1 + n.vary.n2(x / 260 - 40, z / 260) * 0.55), inland = smooth(-0.13, -0.05, c)
    out.river = o.rivers > 0 ? (1 - smooth(rw * 0.6, rw * 3.4, Math.abs(w))) * inland * (1 - smooth(0.5, 0.9, m)) : 0

    let b: Biome
    const ti = t < -0.5 ? 0 : t < -0.17 ? 1 : t < 0.2 ? 2 : t < 0.5 ? 3 : 4
    let reef = 0
    if (c < Math.min(-0.17, this.coast)) {
      b = c < -0.5 ? BY.deep_ocean : ti === 0 ? BY.frozen_ocean : ti > 2 ? BY.warm_ocean : BY.ocean
      if (c >= -0.46 && ti) { const v = n.vary.fbm(X / 330, Z / 330, 2) * 1.5; if (ti > 2 ? v > 0.08 : v > 0.24) b = ti > 2 ? BY.coral_reef : BY.kelp_forest; if (ti > 2) reef = smooth(0.05, 0.3, v) * smooth(-0.46, -0.38, c) }
    } else {
      const hi = hum < -0.2 ? 0 : hum < 0.24 ? 1 : 2
      const v0 = n.vary.fbm(X / (400 * bs), Z / (400 * bs), 2) * 1.5, v = clamp(0.5 + v0 * 0.62, 0, 0.9999)
      const list = CLIMATE[ti][hi]
      let sum = 0
      const wt = (q: [string, number]) => q[1] * (o.biomes[q[0]] ?? 1) * (RARE.has(q[0]) ? o.rarity : 1) * (q[0] === 'swamp' || q[0] === 'oasis' ? smooth(0.5, 0.25, m) * smooth(0.5, 0.2, c) : 1)
      for (const q of list) sum += wt(q)
      b = BY.plains
      if (sum > 0) { let k = v * sum; for (const q of list) { k -= wt(q); if (k <= 0) { b = BY[q[0]]; break } } }
      if (isle > 0.35 && ti && v0 > 0.34 && o.rarity > 0) b = BY.mushroom_isle
      const own = b.terrace || b.key === 'ashlands' || b.key === 'glacier'
      if (!own && m > 0.45) {
        const up = m * (pv * 0.5 + 0.5)
        if (up > 0.52) b = t >= 0.3 ? BY.stony_peaks : n.jag.n2(x / 1300 + 9, z / 1300 - 4) > 0.14 ? BY.jagged_peaks : BY.snowy_peaks
        else if (up > 0.36) b = t < -0.12 ? BY.snowy_grove : BY.meadow
        else if (m > 0.72 && v0 > 0.12) b = BY.windswept
      }
      if (out.river > 0.62) b = ti === 0 ? BY.frozen_river : b.key === 'swamp' ? b : BY.river
    }
    out.biome = b.id

    // Height
    let h = LAND_H(c)
    const land = smooth(-0.2, 0, c)
    const hilly = smooth(0.55, -0.15, e) * (1 - b.flat)
    h += (n.hill.fbm(x / 170, z / 170, 4) * (5 + 26 * hilly) * o.hills + hilly * 7) * land
    // Hills with ridges instead of round backs
    if (third) h += ((1 - Math.abs(n.hill.n2(x / 92 + 14, z / 92 - 3)) * 1.7) * 13 - 4) * hilly * hilly * Math.min(1.6, o.hills) * land
    if (m > 0.01) {
      const p = Math.pow(pv * 0.5 + 0.5, 1.35)
      const r1 = 1 - Math.abs(n.peak.fbm(x / 210, z / 210, 3)), r2 = 1 - Math.abs(n.peak.n2(x / 74 + 40, z / 74 - 11))
      h += m * (24 + p * 96 + Math.max(0, r1 * r1 * 62 - 14) * (0.35 + p) + r2 * r2 * (third ? 25 : 16) * p) * (0.45 + 0.55 * o.mountains)
      // Some ranges are cut into blades and needles
      const j = smooth(third ? -0.02 : 0.08, third ? 0.26 : 0.34, n.jag.n2(x / 1300 + 9, z / 1300 - 4)) * Math.min(1.3, 0.3 + o.drama * 0.7) * m * smooth(0.28, 0.7, p)
      out.jag = j
      if (j > 0.01) { const a = 1 - Math.abs(n.jag.n2(x / 58, z / 58)) * 1.5, c = 1 - Math.abs(n.jag.n2(x / 23 + 31, z / 23)) * 1.5; h += j * (Math.max(0, a) ** 3 * 66 + Math.max(0, c) ** 2 * 24 * (0.4 + Math.max(0, a) * 0.6) - 24) }
    } else out.jag = 0
    if (reef > 0) h = lerp(h, Math.min(-2.6, -9 + n.hill.fbm(x / 34, z / 34, 2) * 9), reef)
    h += b.lift * land * (1 - m)
    if (b.dune) { const d = n.dune.n2(x / 58 + n.dune.n2(x / 120, z / 120) * 1.4, z / 25); h += (1 - Math.abs(d)) * 9 * (1 - m) * o.hills }
    if (b.terrace) { // steps and buttes, tall in one canyon and low in the next
      const wild = n.vary.n2(x / 460 + 3, z / 460 - 8), s = n.dune.fbm(x / 150 + 9, z / 150, 3), g = h + Math.max(0, s + 0.12) * (76 + wild * 52), st = 16 + wild * 7, k = Math.floor(g / st), f = g / st - k, a = 0.33 + n.vary.n2(x / 90, z / 90) * 0.16
      h = Math.max(h, (k + smooth(a, a + 0.26, f)) * st * 0.86 + 2)
      h += this.butte(x, z, wild) * (1 - out.river)
    }
    if (out.river > 0) { const f = smooth(0.12, 1, out.river); h = lerp(h, Math.min(h, this.sea - SEA - 4 - 3 * out.river), Math.pow(f, 0.7)) }
    if (this.o.sea > 0 && b.id > 5 && b.key !== 'river' && h < this.o.sea - 5) { b = h < this.o.sea - 38 ? BY.deep_ocean : ti === 0 ? BY.frozen_ocean : ti > 2 ? BY.warm_ocean : BY.ocean; out.biome = b.id }
    out.h = SEA + h // the land stays where it is: a higher sea drowns more of it
    out.amp = (b.rough * 7 + m * 12 + out.jag * 5 + (b.key === 'windswept' ? 13 : 0)) * o.drama * land * (1 - out.river)
    if (third) {
      const dry = smooth(-0.1, 0.12, c) * (1 - smooth(0.05, 0.5, out.river)), calm = b.key === 'swamp' || b.key === 'oasis' ? 0.12 : b.dune ? 0.4 : b.terrace ? 0.55 : 1
      out.rug = c < -0.3 ? 0.5 * smooth(-0.3, -0.42, c) : (0.27 + hilly * 1.05 + m * 1.25 + b.rough * 0.25) * calm * dry * (o.rough ?? 1) * (1 - b.flat * 0.55)
      out.amp += (hilly * hilly * 4 + m * 1.5) * o.drama * dry * calm
    } else out.rug = 0
    if (b.key === 'ashlands') { const v = this.volcano(x, z); if (v > 0) { out.h = Math.max(out.h, v); out.amp *= 0.25; out.rug *= 0.4 } }
  }
  /** Lone rock towers of the badlands: needles, blocks and long fins of very different sizes. */
  private butte(x: number, z: number, wild: number): number {
    const C = 66, gx = Math.floor(x / C), gz = Math.floor(z / C), s = this.def.seed | 0
    let best = 0
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const X = gx + i, Z = gz + j, h = hash(X, Z, s + 61)
      if ((h & 255) / 255 > 0.3 + wild * 0.45) continue
      const a = hash01(X, Z, s + 62), b = hash01(X, Z, s + 63), px = (X + 0.2 + hash01(X, Z, s + 64) * 0.6) * C, pz = (Z + 0.2 + hash01(X, Z, s + 65) * 0.6) * C, th = b * 3.14
      const dx = x - px, dz = z - pz, long = a > 0.6 ? 1 + (a - 0.6) * 5 : 1, u = (dx * Math.cos(th) + dz * Math.sin(th)) / long, v = -dx * Math.sin(th) + dz * Math.cos(th)
      const R = 3 + b * b * 15, H = (12 + ((h >> 8) & 255) / 255 * 50) * (0.7 + b * 0.5), d = Math.hypot(u, v) + this.n.bits.n2(x / 9, z / 9) * 2.2
      if (d > R + 9) continue
      const top = 1 - smooth(R, R + 3.4, d), foot = (1 - smooth(R, R + 9, d)) * 0.24
      best = Math.max(best, H * Math.max(top * (1 - 0.18 * smooth(R * 0.3, R, d)), foot))
    }
    return best
  }
  /** Height of the volcano around here, or 0. Ashlands hold one in each 420-block square. */
  volcano(x: number, z: number): number {
    const gx = Math.floor(x / 420), gz = Math.floor(z / 420), s = this.def.seed | 0, vx = (gx + 0.3 + hash01(gx, gz, s) * 0.4) * 420, vz = (gz + 0.3 + hash01(gx, gz, s + 1) * 0.4) * 420
    const d = Math.hypot(x - vx, z - vz) + this.n.bits.n2(x / 22, z / 22) * 7, R = 95 + hash01(gx, gz, s + 2) * 40, H = 78 + hash01(gx, gz, s + 3) * 46, rim = 17
    if (d > R) return 0
    const k = 1 - d / R
    return SEA + 6 + Math.pow(k, 1.7) * H - (d < rim ? (rim - d) * 2.4 : 0)
  }

  private grid = new Map<number, Place>()
  /** Climate on the four-block grid, remembered for a while. */
  at4(qx: number, qz: number): Place {
    const k = (qx + 40000) * 100000 + (qz + 40000)
    let p = this.grid.get(k)
    if (!p) {
      if (this.grid.size > 60000) { let n = 0; for (const q of this.grid.keys()) { this.grid.delete(q); if (++n > 20000) break } }
      this.raw(qx * 4 + 2, qz * 4 + 2, (p = { biome: 0, h: 0, amp: 0, river: 0, cont: 0, t: 0, hum: 0, mount: 0, jag: 0, rug: 0 })); this.grid.set(k, p)
    }
    return p
  }
  /** Breaks smooth ground up into ridges, gullies, lumps and ledges. `r` is how much of that a place gets. */
  private rugged(x: number, z: number, h: number, r: number): number {
    if (r < 0.04) return h
    const n = this.n, patch = smooth(-0.3, 0.32, n.vary.n2(x / 150 + 50, z / 150 - 20)), k = r * (0.35 + 0.65 * patch), crag = Math.max(0, r - 0.75)
    const ridge = 1 - Math.abs(n.rough.n2(x / 43 + 7, z / 43)) * 1.8, gully = Math.max(0, 1 - Math.abs(n.sa.n2(x / 61 - 9, z / 61 + 30)) * 5), lump = n.peak.n2(x / 18 - 33, z / 18 + 12), chip = n.jag.n2(x / 7.7 + 5, z / 7.7 + 90)
    h += k * (ridge * 6.5 - 2.2 - gully * 4 + lump * (2.4 + Math.max(0, ridge) * 1.6) + chip * 1.3)
    // Mountains also get spurs and deep cuts between them.
    if (crag > 0) { const a = 1 - Math.abs(n.ero.n2(x / 97 + 60, z / 97 - 31)) * 2, b = 1 - Math.abs(n.jag.n2(x / 34 - 70, z / 34 + 8)) * 1.9; h += crag * (a * 13 - 5 + Math.max(0, b) ** 2 * (7 + a * 5) - 3) }
    // Ledges: slopes that climb in steps, each with a small cliff
    const w = Math.min(0.85, k * 1.2) * smooth(-0.2, 0.15, n.dune.n2(x / 96 - 60, z / 96 + 44))
    if (w > 0.03) { const st = 5.5 + n.strata.n2(x / 210, z / 210) * 2.5, g = h / st, i = Math.floor(g); h = lerp(h, (i + smooth(0.34, 0.6, g - i)) * st, w) }
    return h
  }
  private soft = new Map<number, Float32Array>()
  /** Height and roughness at a grid point, averaged with the neighbours so that borders between places slope.
   * After those come the shares of layered rock, basalt and ice in the ground here, how broken up it is, and the share of sandstone. */
  private blended(qx: number, qz: number): Float32Array {
    const k = (qx + 40000) * 100000 + (qz + 40000)
    let r = this.soft.get(k)
    if (r) return r
    let h = 0, a = 0, w = 0, mesa = 0, ash = 0, ice = 0, rug = 0, dune = 0
    const mid = this.at4(qx, qz)
    for (let dz = -4; dz <= 4; dz += 2) for (let dx = -4; dx <= 4; dx += 2) { const p = dx || dz ? this.at4(qx + dx, qz + dz) : mid, g = 1 / (1.6 + dx * dx * 0.5 + dz * dz * 0.5) * (p.river > 0.4 ? 1.3 : 1), b = biomes[p.biome]; h += p.h * g; a += p.amp * g; rug += p.rug * g; w += g; if (b.terrace) mesa += g; else if (b.dune) dune += g; else if (b === BY.ashlands) ash += g; else if (b === BY.glacier) ice += g }
    // Keep riverbeds, buttes, blades and craters crisp: blend less where the place itself is steep.
    const crisp = Math.max(biomes[mid.biome].terrace || biomes[mid.biome].key === 'ashlands' ? 0.75 : mid.river > 0.3 ? 0.55 : this.third ? 0.3 : 0.15, Math.min(0.85, mid.jag * 1.5))
    r = new Float32Array([lerp(h / w, mid.h, crisp), a / w, mesa / w, ash / w, ice / w, rug / w, this.third ? dune / w : 0])
    if (this.soft.size > 40000) { let n = 0; for (const q of this.soft.keys()) { this.soft.delete(q); if (++n > 12000) break } }
    this.soft.set(k, r)
    return r
  }
  /** Ground height without overhangs, for planning and for maps. */
  height(x: number, z: number): number {
    let h = this.land(x, z)
    for (const l of this.lakes(x, z)) { const d = this.rim(l, x, z); if (d < 1.8) h = bowl(l, d, h) }
    return h
  }
  /** Water surface at a place: a lake, or the sea. */
  water(x: number, z: number): number { for (const l of this.lakes(x, z)) if (this.rim(l, x, z) < 1.15) return l.y; return this.sea }
  /** Distance from the middle of a lake: 1 at its shore. */
  rim(l: Lake, x: number, z: number) {
    const dx = x - l.x, dz = z - l.z, c = Math.cos(l.turn), s = Math.sin(l.turn), u = (dx * c + dz * s) / l.long, v = dz * c - dx * s
    const d = Math.hypot(u, v) / l.r
    return d > 2.6 ? d : d / (1 + this.n.hill.n2(x / (8 + l.r * 0.9) + 77, z / (8 + l.r * 0.9)) * 0.34)
  }
  private pools = new Map<number, Lake | null>()
  private about = new Map<number, Lake[]>()
  /** Lakes that may touch a place. */
  lakes(x: number, z: number): Lake[] {
    const tx = Math.floor(x / 64), tz = Math.floor(z / 64), k = (tx + 40000) * 100000 + tz + 40000
    let a = this.about.get(k)
    if (a) return a
    a = []
    const mx = tx * 64 + 32, mz = tz * 64 + 32, gx = Math.floor(mx / LAKE), gz = Math.floor(mz / LAKE)
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const l = this.lake(gx + i, gz + j); if (l && Math.hypot(l.x - mx, l.z - mz) < l.r * l.long * 2.5 + 46) a.push(l) }
    if (this.about.size > 4000) this.about.clear()
    this.about.set(k, a)
    return a
  }
  /** At most one lake in each large square, put where the land dips and the rim holds all the way round. */
  private lake(gx: number, gz: number): Lake | null {
    const k = (gx + 40000) * 100000 + gz + 40000
    let l = this.pools.get(k)
    if (l !== undefined) return l
    l = null
    const r = new Rng(hash(gx, gz, (this.def.seed | 0) + 8817)), want = this.o.lakes ?? 1
    if (r.chance(0.72 * Math.sqrt(want)) && want > 0) {
      const big = r.chance(0.2), R = big ? 24 + r.next() * 22 : 7 + r.next() ** 1.6 * 17, long = 1 + r.next() * 0.7, turn = r.next() * 3.14
      let best = -Infinity
      for (let t = 0; t < 7; t++) {
        const x = Math.round((gx + 0.25 + r.next() * 0.5) * LAKE), z = Math.round((gz + 0.25 + r.next() * 0.5) * LAKE), mid = this.at4(x >> 2, z >> 2), b = biomes[mid.biome]
        if (b.id < 10 || b.terrace || DRY.has(b.key) || mid.amp > 9.5 || mid.river > 0.04) continue
        let lo = 999, hi = -999, sum = 0, bad = false
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, u = Math.cos(a) * R * long * 1.3, v = Math.sin(a) * R * 1.3, X = x + u * Math.cos(turn) - v * Math.sin(turn), Z = z + u * Math.sin(turn) + v * Math.cos(turn), h = this.land(X, Z); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h / 16; if (this.at4(X >> 2, Z >> 2).river > 0.12) bad = true }
        const c = this.land(x, z), dip = sum - c - (hi - lo) * 0.8
        if (bad || lo < this.sea + 3 || hi - lo > 4 + R * 0.22 || c - lo > 3.5 || dip <= best) continue
        best = dip; l = { x, z, r: R, y: Math.floor(lo) - 1, depth: Math.min(13, 2.5 + R * (0.18 + r.next() * 0.16)), long, turn, frozen: b.snow }
      }
    }
    if (this.pools.size > 4000) this.pools.clear()
    this.pools.set(k, l)
    return l
  }
  /** Ground height before lakes. */
  land(x: number, z: number): number {
    const fx = (x - 2) / 4, fz = (z - 2) / 4, qx = Math.floor(fx), qz = Math.floor(fz), u = fx - qx, v = fz - qz
    const a = this.blended(qx, qz), b = this.blended(qx + 1, qz), c = this.blended(qx, qz + 1), d = this.blended(qx + 1, qz + 1), h = lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v)
    return this.third ? this.rugged(x, z, h, lerp(lerp(a[5], b[5], u), lerp(c[5], d[5], u), v)) : h
  }
  /** The place a block belongs to, with ragged borders. On steep ground they run in curves, as single blocks of another kind would show as stripes down the cliff. */
  biomeAt(x: number, z: number, steep = false): Biome {
    for (const l of this.lakes(x, z)) if (this.rim(l, x, z) < 1) return l.frozen ? BY.frozen_lake : BY.lake
    if (steep) { const n = this.n.bits, p = this.at4(Math.floor((x + n.n2(x / 9 + 40, z / 9) * 3.4) / 4), Math.floor((z + n.n2(x / 9, z / 9 - 40) * 3.4) / 4)); return this.shore(biomes[p.biome], p, x, z) }
    const h = hash(x, z, 5), p = this.at4(Math.floor((x + ((h & 7) - 3.5) * 0.7) / 4), Math.floor((z + (((h >> 3) & 7) - 3.5) * 0.7) / 4))
    return this.shore(biomes[p.biome], p, x, z)
  }
  private shore(b: Biome, p: Place, x: number, z: number): Biome {
    if (b.id < 6 || b === BY.coral_reef || b === BY.kelp_forest || p.cont > this.coast + 0.19 || b.key === 'swamp') return b
    const h = this.height(x, z) - this.sea
    if (h > 3.4 + this.n.bits.n2(x / 19, z / 19) * 1.6 || h < -14) return b
    return p.mount > 0.35 || p.amp > 9 ? BY.stony_shore : p.t < -0.5 ? BY.snowy_beach : p.t > 0.3 ? BY.tropical_beach : BY.beach
  }

  ground(cx: number, cz: number): Ground {
    const X0 = cx * CS, Z0 = cz * CS, blocks = new Uint16Array(CS * CS * WY), top = new Int16Array(1024), biome = new Uint8Array(1024), steep = new Uint8Array(1024), drop = new Uint8Array(1024)
    const sea = this.sea, n = this.n, third = this.third
    // heights on a 4-block grid, offset by two
    const H = new Float32Array(1024), A = new Float32Array(1024), rock = new Uint8Array(1024), level = new Int16Array(1024).fill(sea), cover = new Float32Array(1024)
    const lakes = this.pondsFor(X0, Z0)
    const hs: Float32Array[] = []
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) hs.push(this.blended(cx * 8 + i - 2, cz * 8 + j - 2))
    // Heights reach three blocks into the neighbours, so that slopes are judged alike on both sides of a border.
    const wide = this.wide, M = third ? 3 : 1
    let lo = WY, hi = 0
    const pads = this.pads(X0 - 16, Z0 - 16, X0 + 48, Z0 + 48)
    for (let z = -M; z < CS + M; z++) for (let x = -M; x < CS + M; x++) {
      const fx = (x + 6) / 4, fz = (z + 6) / 4, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = hs[j * Q + i], b = hs[j * Q + i + 1], c = hs[(j + 1) * Q + i], d = hs[(j + 1) * Q + i + 1], q = z * 32 + x, inside = x >= 0 && z >= 0 && x < CS && z < CS
      const mixed = (k: number) => lerp(lerp(a[k], b[k], u), lerp(c[k], d[k], u), v)
      let h = mixed(0), m = mixed(1)
      if (third) h = this.rugged(X0 + x, Z0 + z, h, mixed(5))
      if (inside) { const line = 0.3 + n.bits.n2((X0 + x) / 11, (Z0 + z) / 11) * 0.16; rock[q] = mixed(2) > line ? 1 : mixed(3) > line ? 2 : mixed(4) > line + 0.1 ? 3 : mixed(6) > line ? 4 : 0 }
      h += n.bits.n2((X0 + x) / 13, (Z0 + z) / 13) * Math.min(1.6, 0.5 + m * 0.12)
      for (const l of lakes) { const d = this.rim(l, X0 + x, Z0 + z); if (d < 1.9) { h = bowl(l, d, h); m *= smooth(1.25, 1.9, d); if (inside) { if (d < 1.2) level[q] = l.y; if (d < 1.6) cover[q] = 11 } } }
      for (const p of pads) {
        const px = X0 + x, pz = Z0 + z, dx = Math.max(p.x0 - px, 0, px - p.x1), dz = Math.max(p.z0 - pz, 0, pz - p.z1), w = 1 - smooth(0, p.ease, Math.hypot(dx, dz))
        if (w > 0) { h = lerp(h, p.y - 0.5, w); m *= 1 - w; if (inside && p.x1 - p.x0 > 3) cover[q] = Math.max(cover[q], 13 * w) } // solid ground under buildings
      }
      if (h > 300) h = 300 + (h - 300) * 0.55
      h = Math.min(h, WY - 14); wide[(z + 3) * 38 + x + 3] = h
      if (!inside) continue
      H[q] = h; A[q] = m
      lo = Math.min(lo, h - m * 1.2); hi = Math.max(hi, h + m * 1.2)
    }
    for (let q = 0; q < 1024; q++) { const e = ((q >> 5) + 3) * 38 + (q & 31) + 3, h = wide[e]; biome[q] = this.biomeAt(X0 + (q & 31), Z0 + (q >> 5), third && Math.max(Math.abs(h - wide[e - 1]), Math.abs(h - wide[e + 1]), Math.abs(h - wide[e - 38]), Math.abs(h - wide[e + 38])) > 0.62).id }
    const y0 = clamp(Math.floor(lo / 8) * 8, 8, WY - 8), y1 = clamp(Math.ceil(hi / 8) * 8, 16, WY - 8)

    // Overhang noise: 4×8×4 lattice between the lowest and highest possible surface.
    const NY = (y1 - y0) / 8 + 1, lat = new Float32Array(9 * 9 * NY)
    const rough = A.some((v) => v > 1.2)
    if (rough) for (let k = 0; k < NY; k++) for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
      const x = X0 + i * 4, y = y0 + k * 8, z = Z0 + j * 4
      lat[(k * 9 + j) * 9 + i] = n.rough.n3(x / 54, y / 38, z / 54) + n.rough.n3(x / 23 + 50, y / 19, z / 23) * 0.5
    }
    const stone = B.stone, deep = B.deepslate, dusk = B.duskstone
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const q = z * 32 + x, h = H[q], a = A[q], r = hash(X0 + x, Z0 + z, 9)
      // Deepslate gives way to duskstone and that to stone, along a line that rises and falls.
      const dy = third ? 57 + Math.round(n.strata.n2((X0 + x) / 46 + 8, (Z0 + z) / 46) * 5) + (r & 1) : 64 + (r & 7) - 4, dt = third ? dy + 9 + ((r >> 1) & 1) + ((r >> 2) & 1) : dy
      const from = rough ? Math.max(1, Math.floor(h - a * 1.6)) : Math.floor(h) + 1, end = rough ? Math.min(WY - 2, Math.ceil(h + a * 1.6)) : from
      for (let y = 0, i = q; y < Math.max(from, 1); y++, i += 1024) blocks[i] = y < dy ? deep : y < dt ? dusk : stone
      let t = Math.max(from, 1) - 1
      if (rough) {
        const i = x >> 2, j = z >> 2, u = (x & 3) / 4, v = (z & 3) / 4
        for (let y = from; y <= end; y++) {
          const fk = clamp((y - y0) / 8, 0, NY - 1.001), k = Math.floor(fk), w = fk - k, p = (k * 9 + j) * 9 + i, r = p + 81
          const lo4 = lerp(lerp(lat[p], lat[p + 1], u), lerp(lat[p + 9], lat[p + 10], u), v), hi4 = lerp(lerp(lat[r], lat[r + 1], u), lerp(lat[r + 9], lat[r + 10], u), v)
          if (h - y + lerp(lo4, hi4, w) * a > 0) { blocks[(y << 10) | q] = y < dy ? deep : y < dt ? dusk : stone; t = y }
        }
      }
      top[q] = t
    }
    if (rough) trim(blocks, top, level, 0)
    // Puddles of a single block look like mistakes: fill them in.
    for (let z = 1; z < 31; z++) for (let x = 1; x < 31; x++) { const q = z * 32 + x, l = level[q]; if (top[q] < l && top[q] > l - 4 && top[q - 1] >= l && top[q + 1] >= l && top[q - 32] >= l && top[q + 32] >= l) while (top[q] < l) blocks[(++top[q] << 10) | q] = stone }
    // Sea and lakes
    for (let q = 0; q < 1024; q++) for (let y = level[q]; y > top[q]; y--) if (!blocks[(y << 10) | q]) blocks[(y << 10) | q] = B.water
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { const q = z * 32 + x, t = top[q], a = top[z * 32 + Math.min(31, x + 1)], b = top[z * 32 + Math.max(0, x - 1)], c = top[Math.min(31, z + 1) * 32 + x], d = top[Math.max(0, z - 1) * 32 + x]; steep[q] = Math.min(255, Math.max(Math.abs(t - a), Math.abs(t - b), Math.abs(t - c), Math.abs(t - d))) }
    // The drop beside each block; at the edge of the column the neighbours' ground is known without overhangs.
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { const q = z * 32 + x, e = (z + 3) * 38 + x + 3; drop[q] = clamp(top[q] - Math.min(x < 31 ? top[q + 1] : wide[e + 1] | 0, x > 0 ? top[q - 1] : wide[e - 1] | 0, z < 31 ? top[q + 32] : wide[e + 38] | 0, z > 0 ? top[q - 32] : wide[e - 38] | 0), 0, 255) }
    this.skin(X0, Z0, blocks, top, biome, steep, drop, rock, level)
    this.caves(X0, Z0, blocks, top, level, cover)
    let max = 0
    for (let q = 0; q < 1024; q++) max = Math.max(max, top[q])
    this.veins(cx, cz, blocks, biome)
    for (let q = 0; q < 1024; q++) { blocks[q] = B.bedrock; for (let y = 1; y < 4; y++) if ((hash(X0 + (q & 31), Z0 + (q >> 5), y) & 3) >= y) blocks[(y << 10) | q] = B.bedrock }
    return { cx, cz, blocks, top, biome, steep, drop, max, level }
  }
  private wide = new Float32Array(38 * 38)

  private pondsFor(X0: number, Z0: number) { const s = new Set<Lake>(); for (let z = 0; z < 2; z++) for (let x = 0; x < 2; x++) for (const l of this.lakes(X0 + x * 31, Z0 + z * 31)) s.add(l); return [...s] }

  /** What the caves are like around here. */
  deep(x: number, z: number) { return this.n.isle.n2(x / 118 + 40, z / 118) + this.n.bits.n2(x / 16, z / 16) * 0.1 }
  /** Is there room to walk at this point, deep in the rock? Above 0 means open. */
  cave(x: number, y: number, z: number): number {
    const n = this.n, k = this.o.caves
    const ch = n.cheese.n3(x / 74, y / 38, z / 74) + n.cheese.n3(x / 27, y / 21, z / 27) * 0.3 - (0.5 + (Math.max(0, y - 96) / 90) * 0.35) / Math.sqrt(k)
    const wide = 0.082 * Math.sqrt(k) * (1 + n.bits.n2(x / 90 + 9, z / 90) * 0.45)
    let v = ch * 0.5
    const a1 = Math.abs(n.sa.n3(x / 82, y / 54, z / 82)); if (a1 < wide + 0.1) v = Math.max(v, wide - Math.max(a1, Math.abs(n.sb.n3(x / 82, y / 54, z / 82))))
    const b1 = Math.abs(n.sa.n3(x / 41 + 90, y / 32, z / 41)); if (b1 < wide + 0.1) v = Math.max(v, wide * 0.92 - Math.max(b1, Math.abs(n.sb.n3(x / 41 - 60, y / 32, z / 41))) * 0.95 - 0.012)
    return v
  }
  private nodes = new Map<string, [number, number, number] | null>()
  /** The roomiest spot in a block of rock, where passages meet. */
  private node(gx: number, l: number, gz: number): [number, number, number] | null {
    const k = gx + ',' + l + ',' + gz
    let v = this.nodes.get(k)
    if (v !== undefined) return v
    const r = new Rng(hash(gx, gz, (this.def.seed | 0) + 5501 + l)), [a, b] = LAYERS[l]
    let best = -9
    v = null
    for (let i = 0; i < 6; i++) {
      const x = (gx + 0.12 + r.next() * 0.76) * KNOT, z = (gz + 0.12 + r.next() * 0.76) * KNOT, y = a + r.next() * (b - a)
      if (l > 1 && y > this.land(x, z) - 16) continue
      const c = this.cave(x, y, z)
      if (c > best) { best = c; v = [x, y, z] }
    }
    if (this.nodes.size > 3000) this.nodes.clear()
    this.nodes.set(k, v)
    return v
  }
  private worms = new Map<number, Worm[]>()
  /** Passages that begin in one square: to its neighbours, to the level above and now and then out into the open. */
  private passages(gx: number, gz: number): Worm[] {
    const k = (gx + 40000) * 100000 + gz + 40000
    let out = this.worms.get(k)
    if (out) return out
    out = []
    const r = new Rng(hash(gx, gz, (this.def.seed | 0) + 5511)), c = Math.min(1.3, this.o.caves)
    const dig = (a: number[] | null, b: number[] | null, w: number, open = false) => {
      if (!a || !b) return
      const len = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = Math.max(4, Math.ceil(len * 1.25 / 1.3)), p = new Float32Array((n + 1) * 4), ph = [r.next() * 6.28, r.next() * 6.28, r.next() * 6.28, r.next() * 6.28], sw = Math.min(15, len * 0.17)
      const m: Worm = { p, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, out: open }
      for (let i = 0; i <= n; i++) {
        const t = i / n, e = Math.sin(t * 3.1416), R = w * (0.82 + 0.34 * Math.sin(t * 9 + ph[3]) + 0.2 * Math.sin(t * 23 + ph[0]))
        const x = lerp(a[0], b[0], t) + (Math.sin(t * 7 + ph[0]) + Math.sin(t * 15 + ph[1]) * 0.4) * sw * e, z = lerp(a[2], b[2], t) + (Math.sin(t * 6 + ph[2]) + Math.sin(t * 17 + ph[3]) * 0.4) * sw * e, y = lerp(a[1], b[1], t) + Math.sin(t * 8 + ph[1]) * sw * 0.35 * e
        p[i * 4] = x; p[i * 4 + 1] = Math.max(13, y); p[i * 4 + 2] = z; p[i * 4 + 3] = R
        m.x0 = Math.min(m.x0, x - R - 1); m.x1 = Math.max(m.x1, x + R + 1); m.z0 = Math.min(m.z0, z - R - 1); m.z1 = Math.max(m.z1, z + R + 1)
      }
      out!.push(m)
    }
    if (c > 0) for (let l = 0; l < LAYERS.length; l++) {
      const a = this.node(gx, l, gz), w = () => 1.7 + r.next() * 1.4
      for (const b of [[gx + 1, gz], [gx, gz + 1]]) if (r.chance(0.52 * c)) dig(a, this.node(b[0], l, b[1]), w())
      if (l < LAYERS.length - 1 && r.chance(0.62 * c)) dig(a, this.node(gx, l + 1, gz), w())
      if (a && l > 0 && r.chance(0.13 * c)) { // a mouth in the hillside
        const t = r.next() * 6.28, d = 18 + r.next() * 26, x = a[0] + Math.cos(t) * d, z = a[2] + Math.sin(t) * d, h = this.height(x, z)
        if (h > this.water(x, z) + 5 && h - a[1] < 70) dig(a, [x, h + 1, z], 2.1 + r.next() * 1.1, true)
      }
    }
    if (this.worms.size > 1500) this.worms.clear()
    this.worms.set(k, out)
    return out
  }

  /** Large caverns, winding tunnels, passages between them and the odd ravine. */
  private caves(X0: number, Z0: number, blocks: Uint16Array, top: Int16Array, level: Int16Array, cover: Float32Array) {
    const k = this.o.caves
    if (k <= 0) return
    const n = this.n, sea = this.sea
    let tall = 0
    // How much rock has to stay between a cave and the surface. It falls below zero where a cave may open to the sky.
    for (let q = 0; q < 1024; q++) {
      tall = Math.max(tall, top[q])
      if (top[q] < level[q] + 3 && (level[q] > sea || top[q] < sea + 3)) cover[q] = Math.max(cover[q], 11)
    }
    const NY = Math.min(95, Math.ceil(tall / 4) + 2), f = new Float32Array(81 * NY)
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
      const x = X0 + i * 4, z = Z0 + j * 4, t = this.edgeTop(top, X0, Z0, i, j), q = Math.min(31, j * 4) * 32 + Math.min(31, i * 4), keep = cover[q]
      const mouth = smooth(0.12, 0.42, n.bits.n2(x / 58, z / 58)), roof = Math.max(keep, lerp(11, -7, mouth)), rift = Math.max(keep, lerp(17, -9, smooth(0.02, 0.3, n.bits.n2(x / 150 + 5, z / 150))))
      const rv = Math.abs(n.sb.n2(x / 290 + 31, z / 290 - 17)), rg = n.cheese.n2(x / 420 - 7, z / 420 + 3), ravine = rg > 0.24 && keep < 9 ? 0.024 * k * smooth(0.24, 0.34, rg) - rv : -1
      for (let l = 0; l < NY; l++) {
        const y = l * 4, under = t - y
        if (y > t + 8) { f[(l * 9 + j) * 9 + i] = -1; continue }
        let v = under < roof - 6 ? -0.4 : this.cave(x, y, z) - Math.max(0, roof - under) * 0.045
        if (ravine > -0.03 && y > t - 52 && y > 18) v = Math.max(v, ravine * 3 - Math.max(0, t - 46 - y) * 0.02 - Math.max(0, rift - under) * 0.045)
        f[(l * 9 + j) * 9 + i] = v
      }
    }
    for (let l = 0; l < NY - 1; l++) for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const p = (l * 9 + j) * 9 + i, r = p + 81, a = f[p], b = f[p + 1], c = f[p + 9], d = f[p + 10], e = f[r], g = f[r + 1], h = f[r + 9], m = f[r + 10]
      if (a <= 0 && b <= 0 && c <= 0 && d <= 0 && e <= 0 && g <= 0 && h <= 0 && m <= 0) continue
      for (let y = 0; y < 4; y++) {
        const w = y / 4, Y = l * 4 + y, A = a + (e - a) * w, Bb = b + (g - b) * w, C = c + (h - c) * w, D = d + (m - d) * w
        if (Y < 5) continue
        for (let z = 0; z < 4; z++) { const v = z / 4, L = A + (C - A) * v, R = Bb + (D - Bb) * v; for (let x = 0; x < 4; x++) if (L + (R - L) * x * 0.25 > 0) { const u = ((j * 4 + z) << 5) | (i * 4 + x), p = (Y << 10) | u; if (cover[u] > 9 && top[u] - Y < 7) continue; if (blocks[p] !== B.water && blocks[p + 1024] !== B.water) blocks[p] = Y <= 10 ? B.lava : 0 } }
      }
    }
    // Passages
    const g0 = Math.floor((X0 - 24) / KNOT) - 1, g1 = Math.floor((X0 + 56) / KNOT), h0 = Math.floor((Z0 - 24) / KNOT) - 1, h1 = Math.floor((Z0 + 56) / KNOT)
    for (let gz = h0; gz <= h1; gz++) for (let gx = g0; gx <= g1; gx++) for (const w of this.passages(gx, gz)) {
      if (w.x1 < X0 || w.x0 > X0 + 31 || w.z1 < Z0 || w.z0 > Z0 + 31) continue
      for (let i = 0; i < w.p.length; i += 4) {
        const x = w.p[i] - X0, y = w.p[i + 1], z = w.p[i + 2] - Z0, r = w.p[i + 3]
        if (x < -r || z < -r || x > 31 + r || z > 31 + r) continue
        for (let Z = Math.max(0, Math.ceil(z - r)); Z <= Math.min(31, z + r); Z++) for (let X = Math.max(0, Math.ceil(x - r)); X <= Math.min(31, x + r); X++) {
          const q = (Z << 5) | X, hh = r * r - (X - x) ** 2 - (Z - z) ** 2, keep = w.out && cover[q] < 9 ? -9 : Math.max(5, cover[q])
          if (hh <= 0) continue
          const v = Math.sqrt(hh) * 0.95
          for (let Y = Math.max(11, Math.ceil(y - v)); Y <= Math.min(WY - 3, y + v); Y++) { if (top[q] - Y < keep) break; const p = (Y << 10) | q; if (blocks[p] !== B.water && blocks[p + 1024] !== B.water && blocks[p] !== B.lava) blocks[p] = 0 }
        }
      }
    }
    trim(blocks, top, level, 3)
    // The surface may have been opened: let grass grow on fresh soil.
    for (let q = 0; q < 1024; q++) { const p = (top[q] << 10) | q; if (blocks[p] === B.dirt && !blocks[p + 1024]) blocks[p] = B.grass }
  }
  /** Surface height at a corner of the cave lattice, the same seen from both columns that share it. */
  private edgeTop(top: Int16Array, X0: number, Z0: number, i: number, j: number) { return i < 8 && j < 8 && i && j ? top[j * 128 + i * 4] : Math.round(this.height(X0 + i * 4, Z0 + j * 4)) }

  /** Soil, sand, snow and coloured rock over the bare stone. */
  private skin(X0: number, Z0: number, b: Uint16Array, top: Int16Array, biome: Uint8Array, steep: Uint8Array, drop: Uint8Array, rock: Uint8Array, level: Int16Array) {
    const n = this.n, soft = this.slope, third = this.third, W = this.wide
    // Steepness of the whole slope, not of one column: cliffs come in patches of bare rock instead of single stripes.
    if (third) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const e = (z + j + 3) * 38 + x + i + 3, h = W[e], k = Math.max(Math.abs(h - W[e - 1]), Math.abs(h - W[e + 1]), Math.abs(h - W[e - 38]), Math.abs(h - W[e + 38])); s += Math.min(9, k) } soft[z * 32 + x] = s / 25 }
    else for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { let s = 0, k = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (((x + i) & ~31) === 0 && ((z + j) & ~31) === 0) { s += Math.min(9, steep[(z + j) * 32 + x + i]); k++ } soft[z * 32 + x] = s / k }
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const q = z * 32 + x, sea = level[q], X = X0 + x, Z = Z0 + z, m = biomes[biome[q]], t = top[q], r = hash(X, Z, 21), blob = n.bits.n2(X / 17, Z / 17)
      const cliff = soft[q] > 2.7 + blob * 0.5
      // Loose ground only lies thinly at the top of a drop. Any deeper and it would run down the cliff in stripes.
      const fall = Math.max(drop[q], soft[q] * 1.7), cap = fall > 4 ? 1 : fall > 2.9 ? 2 : 9, depth = Math.min(3 + (blob > 0.2 ? 1 : 0) + (r & 1), cap)
      // coloured layers reach deep into mesas
      // The rock below follows the land and not the ragged border on top, so cliffs are of one kind.
      if (rock[q]) { const k = rock[q], low = k === 1 ? Math.max(this.sea - 22, t - 90) : t - (k === 2 ? 44 : k === 4 ? 26 : 16); for (let y = t; y > low && y > 8; y--) { const i = (y << 10) | q; if (b[i] === B.stone) b[i] = k === 1 ? this.bands[clamp(y + Math.round(n.strata.n2(X / 130, Z / 130) * 5), 0, WY - 1)] : k === 2 ? B.basalt : k === 4 ? B.sandstone : B.packed_ice } }
      let left = 0, first = true, tops = 0
      for (let y = t; y > 40 && tops < 4; y--) {
        const i = (y << 10) | q, s = b[i]
        if (!s || s === B.water) { left = 0; continue }
        const up = b[i + 1024]
        if ((!up || up === B.water) && left === 0) {
          if (!first && t - y > 40) break
          tops++
          const wet = up === B.water || y < sea
          let T = m.top, F = m.fill
          if (wet) { T = F = y < sea - 26 ? B.gravel : m.under === B.gravel && blob > 0.25 ? (n.dune.n2(X / 31, Z / 31) > 0.3 ? B.clay : SAND) : m.under; if (m.key === 'swamp' && blob < -0.1) T = F = B.clay; if (F === B.sand && blob < -0.45) T = F = B.clay }
          else if (m.terrace) {
            if (soft[q] >= 2.3) { left = 0; first = false; continue }
            if (m.key === 'badlands' && y > sea + 34 && blob > 0) { T = B.coarse; F = B.terra }
          } else if (cliff && (third || m.top !== B.sand) && m.key !== 'glacier') { // bare rock on cliffs
            T = F = m.key === 'ashlands' ? B.basalt : 0
          } else if (m.key === 'stony_peaks') { T = F = n.strata.n2(X / 60, Z / 60 + y / 30) > 0.35 ? B.limestone : 0; if (blob > 0.42) T = F = B.gravel }
          else if (m.key === 'windswept' && blob > 0.34) T = F = blob > 0.5 ? B.gravel : 0
          else if (m.key === 'moor' && blob > 0.36) T = B.coarse
          else if (m.key === 'scrubland' && blob > 0.12) T = blob > 0.4 ? B.sand : B.coarse
          else if (m.key === 'savanna' && blob > 0.44) T = B.coarse
          else if (m.key === 'redwoods' && blob > 0.15) T = blob > 0.42 ? B.coarse : B.grass
          else if (m.key === 'pine_forest' && blob > 0.38) T = B.podzol
          else if (m.key === 'jungle' && blob > 0.45) T = B.podzol
          else if (m.key === 'swamp' && y <= sea + 1 && blob > 0.1) T = F = B.mud
          else if (m.key === 'ashlands') { const v = n.dune.n2(X / 44, Z / 44); T = v > 0.4 ? B.basalt : v < -0.45 ? B.coarse : B.ash }
          else if (m.key === 'jagged_peaks') { if (soft[q] > 2.3 || blob > 0.3) T = F = 0 }
          else if (m.key === 'snowy_peaks') { if (blob > 0.38) T = F = B.packed_ice; else if (soft[q] > 2) T = F = 0 }
          else if (m.key === 'oasis' && y <= sea + 1) T = F = B.sand
          else if (m.key === 'plains' && blob > 0.52) T = B.coarse
          else if ((m.key === 'oak_forest' || m.key === 'dark_forest' || m.key === 'birch_forest') && blob > 0.46) T = m.key === 'dark_forest' ? B.podzol : B.moss
          else if (m.key === 'maple_forest' && blob > 0.4) T = B.podzol
          else if (m.key === 'coral_reef' && blob > 0) T = B.sand
          if (!wet && sea > this.sea && y <= sea + 1 && T === B.grass && blob > 0.06) T = F = blob > 0.34 ? B.clay : m.snow ? B.gravel : B.sand // lake shores
          if (m.snow && T === B.grass) T = B.snowy_grass
          if (T === B.podzol && wet) T = B.dirt
          if (T) b[i] = T
          left = F ? depth : 0
          if ((F === B.sand || F === B.redsand) && cap > 4) left += 2
          left = Math.min(left, cap)
          first = false
          this.fillKey = F
          if (!F) left = 0
          continue
        }
        if (left > 0) { b[i] = this.fillKey; left--; if (!left && (this.fillKey === B.sand || this.fillKey === B.redsand)) { const rockS = this.fillKey === B.sand ? B.sandstone : B.red_sandstone; for (let d = 1; d < Math.min(5, cap) && y - d > 5; d++) if (b[((y - d) << 10) | q] === B.stone) b[((y - d) << 10) | q] = rockS } }
        else if (y < t - 60) break
      }
    }
  }
  private fillKey = 0
  private slope = new Float32Array(1024)

  /** Ore, gravel and other rock in the stone. */
  private veins(cx: number, cz: number, b: Uint16Array, biome: Uint8Array) {
    const r = new Rng(hash(cx, cz, this.def.seed ^ 0x5bd1)), o = this.o, mid = biomes[biome[528]], hot = mid.terrace
    const blob = (s: number, d: number, count: number, size: number, y: () => number, exposed = 1) => {
      const c = Math.floor(count) + (r.chance(count % 1) ? 1 : 0)
      for (let i = 0; i < c; i++) {
        let x = r.range(1, 30), z = r.range(1, 30), Y = Math.round(y())
        if (Y < 4 || Y > WY - 6) continue
        for (let k = 0; k < size; k++) {
          const p = (Y << 10) | (z << 5) | x, cur = b[p]
          if (cur === B.stone || cur === B.granite || cur === B.andesite || cur === B.limestone) { if (exposed === 1 || !this.airNear(b, x, Y, z) || r.chance(exposed)) b[p] = s } else if (cur === B.deepslate || cur === B.duskstone) { if (exposed === 1 || !this.airNear(b, x, Y, z) || r.chance(exposed)) b[p] = d }
          const a = r.int(6); if (a === 0) x++; else if (a === 1) x--; else if (a === 2) z++; else if (a === 3) z--; else if (a === 4) Y++; else Y--
          x = clamp(x, 0, 31); z = clamp(z, 0, 31); Y = clamp(Y, 4, WY - 6)
        }
      }
    }
    const tri = (a: number, c: number) => () => a + (r.next() + r.next()) / 2 * (c - a), uni = (a: number, c: number) => () => a + r.next() * (c - a)
    const ball = (s: number, count: number, a: number, c: number, rad: number, only?: number) => { for (let i = 0; i < count; i++) { const x = r.range(3, 28), z = r.range(3, 28), y = r.range(a, c), R = 1.6 + r.next() * rad; for (let Y = Math.max(4, Math.floor(y - R)); Y <= y + R; Y++) for (let Z = Math.max(0, Math.ceil(z - R)); Z <= Math.min(31, z + R); Z++) for (let X = Math.max(0, Math.ceil(x - R)); X <= Math.min(31, x + R); X++) if ((X - x) ** 2 + ((Y - y) * 1.3) ** 2 + (Z - z) ** 2 < R * R) { const p = (Y << 10) | (Z << 5) | X; if (b[p] === (only ?? B.stone)) b[p] = s } } }
    ball(B.granite, 6, 66, 240, 3.4); ball(B.andesite, 6, 66, 240, 3.4); ball(B.limestone, 5, 70, 230, 3.6)
    ball(B.dirt, 4, 80, 210, 2.4); ball(B.gravel, 4, 40, 200, 2.4); ball(B.basalt, 5, 5, 60, 3.2, B.deepslate)
    if (o.ores > 0) { // counts are for four 16×16 areas, heights shifted so that sea level matches
      const k = o.ores * 4
      blob(B.coal_ore, B.deep_coal_ore, 14 * k, 12, tri(64, 256)); blob(B.coal_ore, B.deep_coal_ore, 6 * k, 12, uni(200, 370))
      blob(B.copper_ore, B.deep_copper_ore, 9 * k, 9, tri(48, 176))
      blob(B.iron_ore, B.deep_iron_ore, 9 * k, 7, tri(40, 122)); blob(B.iron_ore, B.deep_iron_ore, 12 * k, 7, tri(180, 380)); blob(B.iron_ore, B.deep_iron_ore, 4 * k, 4, uni(4, 136))
      blob(B.gold_ore, B.deep_gold_ore, 3.6 * k, 7, tri(2, 96), 0.6); if (hot) blob(B.gold_ore, B.deep_gold_ore, 16 * k, 7, uni(96, 220))
      blob(B.azurite_ore, B.deep_azurite_ore, 2 * k, 6, tri(32, 96)); blob(B.azurite_ore, B.deep_azurite_ore, 1.6 * k, 6, uni(4, 128), 0.2)
      blob(B.diamond_ore, B.deep_diamond_ore, 3.2 * k, 5, () => 4 + (1 - Math.sqrt(1 - r.next())) * 74, 0.45)
      // Emberite only forms in rock touching lava
      let made = 0
      for (let i = 0; i < 900 * o.ores && made < 5 * o.ores; i++) { const x = r.int(32), z = r.int(32), y = r.range(5, 40), p = (y << 10) | (z << 5) | x; if ((b[p] === B.deepslate || b[p] === B.basalt) && this.near(b, x, y, z, B.lava)) { b[p] = B.deep_emberite_ore; made++ } }
    }
  }
  private near(b: Uint16Array, x: number, y: number, z: number, s: number) { const p = (y << 10) | (z << 5) | x; return (x < 31 && b[p + 1] === s) || (x > 0 && b[p - 1] === s) || (z < 31 && b[p + 32] === s) || (z > 0 && b[p - 32] === s) || b[p + 1024] === s || b[p - 1024] === s }
  private airNear(b: Uint16Array, x: number, y: number, z: number) { return this.near(b, x, y, z, 0) }
}
const SAND = B.sand
/** Shapes the ground around a lake: a bed below the water, a bank that holds it, then back to the land. */
function bowl(l: Lake, d: number, h: number) {
  if (d < 1) return Math.min(l.y - 0.6, l.y - l.depth * (1 - d * d) ** 0.75)
  const bank = l.y + 0.8 + (d - 1) * 3.5, v = lerp(bank, h, smooth(1.05, 1.8, d))
  return d < 1.35 ? Math.max(v, l.y + 0.7) : v
}
/** Takes away sheets of ground that are too thin to hold over a gap, and finds the surface again. */
function trim(b: Uint16Array, top: Int16Array, level: Int16Array, thin: number) {
  for (let q = 0; q < 1024; q++) {
    let t = top[q]
    for (let guard = 0; guard < 8; guard++) {
      while (t > 11 && !b[(t << 10) | q]) t--
      if (b[(t << 10) | q] === B.water || b[(t + 1 << 10) | q] === B.water || t < 12) break
      let n = 1, gap = 0
      while (n < 5 && b[(t - n << 10) | q]) n++
      if (n > (thin || 2)) break
      while (gap < 3 && !b[(t - n - gap << 10) | q]) gap++
      if (gap < (thin ? 2 : 1) || t - n - gap < 12) break
      for (let y = t; y > t - n; y--) b[(y << 10) | q] = 0
      t -= n
    }
    top[q] = t
  }
  void level
}
