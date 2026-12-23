import { B, S } from '../../content/blocks'
import { CS, SEA, WY, type GenOpts, type WorldDef } from '../world'
import { biomes, BY, CLIMATE, RARE, type Biome } from './biomes'
import { clamp, curve, hash, hash01, lerp, Noise, Rng, smooth } from '../gen/noise'

/** Climate and shape at one point, before any detail. */
export interface Place { biome: number; h: number; amp: number; river: number; cont: number; t: number; hum: number; mount: number }
/** Levels the ground for a building: height `y` inside the box, easing back over `ease` blocks. */
export interface Pad { x0: number; z0: number; x1: number; z1: number; y: number; ease: number }
/** A column of bare ground: rock, soil, caves and water, but nothing growing on it. */
export interface Ground { cx: number; cz: number; blocks: Uint16Array; top: Int16Array; biome: Uint8Array; steep: Uint8Array; max: number }

const Q = 13 // climate samples per column side: a 4-block grid with a margin of two on each side
const LAND_H = curve([[-1.1, -62], [-0.62, -52], [-0.42, -26], [-0.24, -13], [-0.16, -3], [-0.11, 2.5], [0.05, 6], [0.35, 13], [0.9, 26]])
const STRATA = [B.terra, B.terra, B.terra_orange, B.terra, B.terra_yellow, B.terra, B.terra_red, B.terra, B.terra_white, B.terra_brown, B.terra_orange, B.terra]

export class Terrain {
  sea: number
  private n: Record<'warp' | 'cont' | 'ero' | 'ridge' | 'temp' | 'hum' | 'vary' | 'hill' | 'peak' | 'rough' | 'cheese' | 'sa' | 'sb' | 'strata' | 'bits' | 'dune', Noise>
  private bands: Uint16Array
  /** How far inland the sea reaches: moves with the sea level. */
  private coast = -0.17
  o: GenOpts
  pads: (x0: number, z0: number, x1: number, z1: number) => Pad[] = () => []
  constructor(public def: WorldDef) {
    this.o = def.gen!
    this.sea = SEA + Math.round(this.o.sea)
    if (this.o.sea) { let c = -1.1; while (c < 1.2 && LAND_H(c) < this.o.sea - 4) c += 0.01; this.coast = c }
    const keys = ['warp', 'cont', 'ero', 'ridge', 'temp', 'hum', 'vary', 'hill', 'peak', 'rough', 'cheese', 'sa', 'sb', 'strata', 'bits', 'dune'] as const
    this.n = Object.fromEntries(keys.map((k, i) => [k, new Noise(hash(def.seed | 0, i * 7919 + 13))])) as typeof this.n
    // Coloured rock layers of the badlands
    const r = new Rng(hash(def.seed | 0, 77)); this.bands = new Uint16Array(WY)
    for (let y = 0; y < WY;) { const c = r.pick(STRATA), n = r.chance(0.35) ? 1 : r.range(2, 4); for (let i = 0; i < n && y < WY; i++) this.bands[y++] = c }
  }

  /** Raw climate, without the blending between neighbours. */
  private raw(x: number, z: number, out: Place) {
    const n = this.n, o = this.o, bs = o.biomeSize
    const wx = n.warp.fbm(x / 210, z / 210, 2) * 46, wz = n.warp.fbm(x / 210 + 71, z / 210 - 33, 2) * 46, X = x + wx, Z = z + wz
    // Start on land: the ground around the centre is lifted out of the sea.
    const near = Math.exp(-(x * x + z * z) / (420 * 420))
    let c = n.cont.fbm(X / 1150, Z / 1150, 4) * 1.15 + 0.13
    c = lerp(c, Math.max(c, 0.16), near)
    let e = n.ero.fbm(X / 640, Z / 640, 3) * 1.25
    e = lerp(e, Math.max(e, 0.2), near)
    const w = n.ridge.fbm(X / 460, Z / 460, 3) * 1.15
    const t = clamp(n.temp.fbm(X / (980 * bs), Z / (980 * bs), 2) * 1.55 + o.temp * 0.8, -1.2, 1.2)
    const hum = clamp(n.hum.fbm(X / (800 * bs), Z / (800 * bs), 2) * 1.5 + o.humid * 0.7, -1.2, 1.2)
    const pv = clamp(1 - Math.abs(3 * Math.abs(w) - 2), -1, 1)
    out.cont = c; out.t = t; out.hum = hum
    const m = clamp(smooth(0.16, -0.34, e) * smooth(-0.04, 0.2, c) * Math.min(1.25, 0.35 + o.mountains * 0.65), 0, 1.1) * (o.mountains > 0 ? 1 : 0)
    out.mount = m
    const rw = 0.021 * Math.sqrt(Math.max(0, o.rivers)), inland = smooth(-0.13, -0.05, c)
    out.river = o.rivers > 0 ? (1 - smooth(rw * 0.6, rw * 3.4, Math.abs(w))) * inland * (1 - smooth(0.5, 0.9, m)) : 0

    let b: Biome
    const ti = t < -0.5 ? 0 : t < -0.17 ? 1 : t < 0.2 ? 2 : t < 0.5 ? 3 : 4
    if (c < Math.min(-0.17, this.coast)) b = c < -0.5 ? BY.deep_ocean : ti === 0 ? BY.frozen_ocean : ti > 2 ? BY.warm_ocean : BY.ocean
    else {
      const hi = hum < -0.2 ? 0 : hum < 0.24 ? 1 : 2
      const v0 = n.vary.fbm(X / (400 * bs), Z / (400 * bs), 2) * 1.5, v = clamp(0.5 + v0 * 0.62, 0, 0.9999)
      const list = CLIMATE[ti][hi]
      let sum = 0
      const wt = (q: [string, number]) => q[1] * (o.biomes[q[0]] ?? 1) * (RARE.has(q[0]) ? o.rarity : 1) * (q[0] === 'swamp' || q[0] === 'oasis' ? smooth(0.5, 0.25, m) * smooth(0.5, 0.2, c) : 1)
      for (const q of list) sum += wt(q)
      b = BY.plains
      if (sum > 0) { let k = v * sum; for (const q of list) { k -= wt(q); if (k <= 0) { b = BY[q[0]]; break } } }
      const own = b.terrace || b.key === 'ashlands' || b.key === 'glacier'
      if (!own && m > 0.45) {
        const up = m * (pv * 0.5 + 0.5)
        if (up > 0.52) b = t < 0.3 ? BY.snowy_peaks : BY.stony_peaks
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
    if (m > 0.01) {
      const p = Math.pow(pv * 0.5 + 0.5, 1.35)
      const r1 = 1 - Math.abs(n.peak.fbm(x / 210, z / 210, 3)), r2 = 1 - Math.abs(n.peak.n2(x / 74 + 40, z / 74 - 11))
      h += m * (24 + p * 96 + Math.max(0, r1 * r1 * 62 - 14) * (0.35 + p) + r2 * r2 * 16 * p) * (0.45 + 0.55 * o.mountains)
    }
    h += b.lift * land * (1 - m)
    if (b.dune) { const d = n.dune.n2(x / 58 + n.dune.n2(x / 120, z / 120) * 1.4, z / 25); h += (1 - Math.abs(d)) * 9 * (1 - m) * o.hills }
    if (b.terrace) { // steps and buttes
      const s = n.dune.fbm(x / 150 + 9, z / 150, 3), g = h + Math.max(0, s + 0.12) * 78, st = 17, k = Math.floor(g / st), f = g / st - k
      h = Math.max(h, (k + smooth(0.35, 0.62, f)) * st * 0.86 + 2)
    }
    if (out.river > 0) { const f = smooth(0.12, 1, out.river); h = lerp(h, Math.min(h, this.sea - SEA - 4 - 3 * out.river), Math.pow(f, 0.7)) }
    if (this.o.sea > 0 && b.id > 5 && b.key !== 'river' && h < this.o.sea - 5) { b = h < this.o.sea - 38 ? BY.deep_ocean : ti === 0 ? BY.frozen_ocean : ti > 2 ? BY.warm_ocean : BY.ocean; out.biome = b.id }
    out.h = SEA + h // the land stays where it is: a higher sea drowns more of it
    out.amp = (b.rough * 7 + m * 13 + (b.key === 'windswept' ? 16 : 0)) * o.drama * land * (1 - out.river)
    if (b.key === 'ashlands') { const v = this.volcano(x, z); if (v > 0) { out.h = Math.max(out.h, v); out.amp *= 0.25 } }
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
      this.raw(qx * 4 + 2, qz * 4 + 2, (p = { biome: 0, h: 0, amp: 0, river: 0, cont: 0, t: 0, hum: 0, mount: 0 })); this.grid.set(k, p)
    }
    return p
  }
  private soft = new Map<number, Float32Array>()
  /** Height and roughness at a grid point, averaged with the neighbours so that borders between places slope. */
  private blended(qx: number, qz: number): Float32Array {
    const k = (qx + 40000) * 100000 + (qz + 40000)
    let r = this.soft.get(k)
    if (r) return r
    let h = 0, a = 0, w = 0
    const mid = this.at4(qx, qz)
    for (let dz = -4; dz <= 4; dz += 2) for (let dx = -4; dx <= 4; dx += 2) { const p = dx || dz ? this.at4(qx + dx, qz + dz) : mid, g = 1 / (1.6 + dx * dx * 0.5 + dz * dz * 0.5) * (p.river > 0.4 ? 1.3 : 1); h += p.h * g; a += p.amp * g; w += g }
    // Keep riverbeds, buttes and craters crisp: blend less where the place itself is steep.
    const crisp = biomes[mid.biome].terrace || biomes[mid.biome].key === 'ashlands' ? 0.7 : mid.river > 0.3 ? 0.55 : 0.15
    r = new Float32Array([lerp(h / w, mid.h, crisp), a / w])
    if (this.soft.size > 40000) { let n = 0; for (const q of this.soft.keys()) { this.soft.delete(q); if (++n > 12000) break } }
    this.soft.set(k, r)
    return r
  }
  /** Ground height without overhangs, for planning and for maps. */
  height(x: number, z: number): number {
    const fx = (x - 2) / 4, fz = (z - 2) / 4, qx = Math.floor(fx), qz = Math.floor(fz), u = fx - qx, v = fz - qz
    const a = this.blended(qx, qz)[0], b = this.blended(qx + 1, qz)[0], c = this.blended(qx, qz + 1)[0], d = this.blended(qx + 1, qz + 1)[0]
    return lerp(lerp(a, b, u), lerp(c, d, u), v)
  }
  /** The place a block belongs to, with ragged borders. */
  biomeAt(x: number, z: number): Biome {
    const h = hash(x, z, 5), p = this.at4(Math.floor((x + ((h & 7) - 3.5) * 0.7) / 4), Math.floor((z + (((h >> 3) & 7) - 3.5) * 0.7) / 4))
    return this.shore(biomes[p.biome], p, x, z)
  }
  private shore(b: Biome, p: Place, x: number, z: number): Biome {
    if (b.id < 6 || p.cont > this.coast + 0.19 || b.key === 'swamp') return b
    const h = this.height(x, z) - this.sea
    if (h > 3.4 + this.n.bits.n2(x / 19, z / 19) * 1.6 || h < -14) return b
    return p.mount > 0.35 || p.amp > 9 ? BY.stony_shore : p.t < -0.5 ? BY.snowy_beach : p.t > 0.3 ? BY.tropical_beach : BY.beach
  }

  ground(cx: number, cz: number): Ground {
    const X0 = cx * CS, Z0 = cz * CS, blocks = new Uint16Array(CS * CS * WY), top = new Int16Array(1024), biome = new Uint8Array(1024), steep = new Uint8Array(1024)
    const sea = this.sea, n = this.n
    // heights on a 4-block grid, offset by two
    const H = new Float32Array(1024), A = new Float32Array(1024)
    const hs: Float32Array[] = []
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) hs.push(this.blended(cx * 8 + i - 2, cz * 8 + j - 2))
    let lo = WY, hi = 0
    const pads = this.pads(X0 - 16, Z0 - 16, X0 + 48, Z0 + 48)
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const fx = (x + 6) / 4, fz = (z + 6) / 4, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = hs[j * Q + i], b = hs[j * Q + i + 1], c = hs[(j + 1) * Q + i], d = hs[(j + 1) * Q + i + 1], q = z * 32 + x
      let h = lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v), m = lerp(lerp(a[1], b[1], u), lerp(c[1], d[1], u), v)
      h += n.bits.n2((X0 + x) / 13, (Z0 + z) / 13) * Math.min(1.6, 0.5 + m * 0.12)
      for (const p of pads) {
        const px = X0 + x, pz = Z0 + z, dx = Math.max(p.x0 - px, 0, px - p.x1), dz = Math.max(p.z0 - pz, 0, pz - p.z1), w = 1 - smooth(0, p.ease, Math.hypot(dx, dz))
        if (w > 0) { h = lerp(h, p.y - 0.5, w); m *= 1 - w }
      }
      if (h > 300) h = 300 + (h - 300) * 0.55
      H[q] = Math.min(h, WY - 14); A[q] = m
      lo = Math.min(lo, h - m * 1.2); hi = Math.max(hi, h + m * 1.2)
      biome[q] = this.biomeAt(X0 + x, Z0 + z).id
    }
    const y0 = clamp(Math.floor(lo / 8) * 8, 8, WY - 8), y1 = clamp(Math.ceil(hi / 8) * 8, 16, WY - 8)

    // Overhang noise: 4×8×4 lattice between the lowest and highest possible surface.
    const NY = (y1 - y0) / 8 + 1, lat = new Float32Array(9 * 9 * NY)
    const rough = A.some((v) => v > 1.2)
    if (rough) for (let k = 0; k < NY; k++) for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
      const x = X0 + i * 4, y = y0 + k * 8, z = Z0 + j * 4
      lat[(k * 9 + j) * 9 + i] = n.rough.n3(x / 54, y / 38, z / 54) + n.rough.n3(x / 23 + 50, y / 19, z / 23) * 0.5
    }
    const rock = B.stone, deep = B.deepslate
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const q = z * 32 + x, h = H[q], a = A[q], dy = 64 + (hash(X0 + x, Z0 + z, 9) & 7) - 4
      const from = rough ? Math.max(1, Math.floor(h - a * 1.6)) : Math.floor(h) + 1, end = rough ? Math.min(WY - 2, Math.ceil(h + a * 1.6)) : from
      for (let y = 0, i = q; y < Math.max(from, 1); y++, i += 1024) blocks[i] = y < dy ? deep : rock
      let t = Math.max(from, 1) - 1
      if (rough) {
        const i = x >> 2, j = z >> 2, u = (x & 3) / 4, v = (z & 3) / 4
        for (let y = from; y <= end; y++) {
          const fk = clamp((y - y0) / 8, 0, NY - 1.001), k = Math.floor(fk), w = fk - k, p = (k * 9 + j) * 9 + i, r = p + 81
          const lo4 = lerp(lerp(lat[p], lat[p + 1], u), lerp(lat[p + 9], lat[p + 10], u), v), hi4 = lerp(lerp(lat[r], lat[r + 1], u), lerp(lat[r + 9], lat[r + 10], u), v)
          if (h - y + lerp(lo4, hi4, w) * a > 0) { blocks[(y << 10) | q] = y < dy ? deep : rock; t = y }
        }
      }
      top[q] = t
    }
    // Sea and lakes
    for (let q = 0; q < 1024; q++) for (let y = sea; y > top[q]; y--) if (!blocks[(y << 10) | q]) blocks[(y << 10) | q] = B.water
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { const q = z * 32 + x, t = top[q], a = top[z * 32 + Math.min(31, x + 1)], b = top[z * 32 + Math.max(0, x - 1)], c = top[Math.min(31, z + 1) * 32 + x], d = top[Math.max(0, z - 1) * 32 + x]; steep[q] = Math.min(255, Math.max(Math.abs(t - a), Math.abs(t - b), Math.abs(t - c), Math.abs(t - d))) }
    this.skin(X0, Z0, blocks, top, biome, steep)
    this.caves(X0, Z0, blocks, top)
    let max = 0
    for (let q = 0; q < 1024; q++) max = Math.max(max, top[q])
    this.veins(cx, cz, blocks, biome)
    for (let q = 0; q < 1024; q++) { blocks[q] = B.bedrock; for (let y = 1; y < 4; y++) if ((hash(X0 + (q & 31), Z0 + (q >> 5), y) & 3) >= y) blocks[(y << 10) | q] = B.bedrock }
    return { cx, cz, blocks, top, biome, steep, max }
  }

  /** Large caverns, winding tunnels and the odd ravine. */
  private caves(X0: number, Z0: number, blocks: Uint16Array, top: Int16Array) {
    const k = this.o.caves
    if (k <= 0) return
    const n = this.n, sea = this.sea
    let tall = 0
    for (let q = 0; q < 1024; q++) tall = Math.max(tall, top[q])
    const NY = Math.min(95, Math.ceil(tall / 4) + 2), f = new Float32Array(81 * NY)
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
      const x = X0 + i * 4, z = Z0 + j * 4, q = Math.min(31, j * 4) * 32 + Math.min(31, i * 4), t = top[q], wet = t < sea + 2
      const rv = Math.abs(n.sb.n2(x / 290 + 31, z / 290 - 17)), rg = n.cheese.n2(x / 420 - 7, z / 420 + 3)
      const ravine = rg > 0.2 && !wet ? 0.026 * k - rv : -1
      for (let l = 0; l < NY; l++) {
        const y = l * 4
        // thin roofs only where an entrance is wanted
        const under = t - y, gate = wet ? (under < 9 ? 1 : 0) : under < 9 ? smooth(9, 2, under) * (n.bits.n2(x / 47, z / 47) > 0.2 ? 0.11 : 1) : 0
        if (gate >= 0.9 || y > t + 4) { f[(l * 9 + j) * 9 + i] = -1; continue }
        const squash = 1 + Math.max(0, y - 96) / 90
        const ch = n.cheese.n3(x / 74, y / 38, z / 74) + n.cheese.n3(x / 27, y / 21, z / 27) * 0.3 - (0.5 + (squash - 1) * 0.35) / Math.sqrt(k)
        const wide = 0.082 * Math.sqrt(k) * (1 + n.bits.n2(x / 90 + 9, z / 90) * 0.45)
        const a1 = Math.abs(n.sa.n3(x / 82, y / 54, z / 82)), a2 = Math.abs(n.sb.n3(x / 82, y / 54, z / 82))
        const b1 = Math.abs(n.sa.n3(x / 41 + 90, y / 32, z / 41)), b2 = Math.abs(n.sb.n3(x / 41 - 60, y / 32, z / 41))
        let v = Math.max(ch * 0.5, wide - Math.max(a1, a2), wide * 0.92 - Math.max(b1, b2) * 0.95 - 0.012)
        if (ravine > -0.03 && y > t - 52 && y > 18) v = Math.max(v, ravine * 3 - Math.max(0, t - 46 - y) * 0.02)
        f[(l * 9 + j) * 9 + i] = v - gate * 0.3
      }
    }
    for (let l = 0; l < NY - 1; l++) for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const p = (l * 9 + j) * 9 + i, r = p + 81, a = f[p], b = f[p + 1], c = f[p + 9], d = f[p + 10], e = f[r], g = f[r + 1], h = f[r + 9], m = f[r + 10]
      if (a <= 0 && b <= 0 && c <= 0 && d <= 0 && e <= 0 && g <= 0 && h <= 0 && m <= 0) continue
      for (let y = 0; y < 4; y++) {
        const w = y / 4, Y = l * 4 + y, A = a + (e - a) * w, Bb = b + (g - b) * w, C = c + (h - c) * w, D = d + (m - d) * w
        if (Y < 5) continue
        for (let z = 0; z < 4; z++) { const v = z / 4, L = A + (C - A) * v, R = Bb + (D - Bb) * v; for (let x = 0; x < 4; x++) if (L + (R - L) * x * 0.25 > 0) { const p = (Y << 10) | ((j * 4 + z) << 5) | (i * 4 + x); if (blocks[p] !== B.water && blocks[p + 1024] !== B.water) blocks[p] = Y <= 10 ? B.lava : 0 } }
      }
    }
    // The surface may have been opened: find the new top, and let grass grow on fresh soil.
    for (let q = 0; q < 1024; q++) {
      let t = top[q]
      if (blocks[(t << 10) | q]) continue
      while (t > 11 && !blocks[(t << 10) | q]) t--
      top[q] = t
      if (blocks[(t << 10) | q] === B.dirt) blocks[(t << 10) | q] = B.grass
    }
  }

  /** Soil, sand, snow and coloured rock over the bare stone. */
  private skin(X0: number, Z0: number, b: Uint16Array, top: Int16Array, biome: Uint8Array, steep: Uint8Array) {
    const n = this.n, sea = this.sea
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const q = z * 32 + x, X = X0 + x, Z = Z0 + z, m = biomes[biome[q]], t = top[q], r = hash(X, Z, 21), blob = n.bits.n2(X / 17, Z / 17)
      const depth = 3 + (blob > 0.2 ? 1 : 0) + (r & 1)
      // coloured layers reach deep into mesas
      let mesa = !!m.terrace
      if (!mesa) for (let j = -1; j < 2 && !mesa; j++) for (let k = -1; k < 2; k++) if (biomes[this.at4((X >> 2) + k * 2, (Z >> 2) + j * 2).biome].terrace) { mesa = true; break }
      if (mesa) { const low = Math.max(sea - 22, t - 74); for (let y = t; y > low; y--) { const i = (y << 10) | q; if (b[i] === B.stone) b[i] = this.bands[clamp(y + Math.round(n.strata.n2(X / 130, Z / 130) * 5), 0, WY - 1)] } }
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
            const flatTop = steep[q] < 3
            if (!flatTop) { left = 0; first = false; continue }
            if (m.key === 'badlands' && y > sea + 34 && blob > 0) { T = B.coarse; F = B.terra }
          } else if (steep[q] > 3 && m.top !== B.sand && m.key !== 'glacier') { // bare rock on cliffs
            T = F = m.key === 'ashlands' ? B.basalt : steep[q] > 5 || (r & 3) ? 0 : m.top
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
          else if (m.key === 'snowy_peaks') { if (blob > 0.38) T = F = B.packed_ice; else if (steep[q] > 2) T = F = 0 }
          else if (m.key === 'oasis' && y <= sea + 1) T = F = B.sand
          if (m.snow && T === B.grass) T = B.snowy_grass
          if (T === B.podzol && wet) T = B.dirt
          if (T) b[i] = T
          left = F ? depth : 0
          if (F === B.sand || F === B.redsand) left += 2
          first = false
          this.fillKey = F
          if (!F) left = 0
          continue
        }
        if (left > 0) { b[i] = this.fillKey; left--; if (!left && (this.fillKey === B.sand || this.fillKey === B.redsand)) { const rockS = this.fillKey === B.sand ? B.sandstone : B.red_sandstone; for (let d = 1; d < 5 && y - d > 5; d++) if (b[((y - d) << 10) | q] === B.stone) b[((y - d) << 10) | q] = rockS } }
        else if (y < t - 60) break
      }
    }
  }
  private fillKey = 0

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
          if (cur === B.stone || cur === B.granite || cur === B.andesite || cur === B.limestone) { if (exposed === 1 || !this.airNear(b, x, Y, z) || r.chance(exposed)) b[p] = s } else if (cur === B.deepslate) { if (exposed === 1 || !this.airNear(b, x, Y, z) || r.chance(exposed)) b[p] = d }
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
void S
