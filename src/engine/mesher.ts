import { BARE, blocks, boxesOf, byKey, CLOTH, connectMask, CUBE, defOf, FLUID, HIDE, LAMPS, OPAQUE, POTTED, ROT_DIR, tile, tiles, variantOf, type BlockDef } from '../content/blocks'
import { machineOf } from '../content/machines'
import type { Space } from './fine'
import { FineBuf, fineMesh } from './finemesh'
import { chunkKey, CS, uniform, VOL, YARD } from './world'
import { byFacing } from './facing'
import { PLANT } from '../content/bounds'

/**
 * Vertex layout, two uint32 per vertex:
 *  a: x10 y10 z10 (1/16 block) ao2
 *  b: normal4 tile10 sky5 lamp5 turn1 kind2 (0 still, 1 sways, 2 water or turned ground, 3 lava) glow1 tint2 flow1 -1
 * Normals 0-5 are the axes, 6-9 floor slopes and 10-13 ceiling slopes by rotation.
 * Kind: 1 sways, 2 water, 3 lava. A glowing face with tint 1 is a flame, which runs through its pictures. On moving fluid the ao bits and the turn bit hold one of 8 directions.
 * Texture coordinates are derived from position in the shader.
 */
export class VertexBuf {
  a = new Uint32Array(1 << 13)
  n = 0
  v(x: number, y: number, z: number, ao: number, hi: number) {
    if (this.n + 2 > this.a.length) { const b = new Uint32Array(this.a.length * 2); b.set(this.a); this.a = b }
    this.a[this.n++] = (x | (y << 10) | (z << 20) | (ao << 30)) >>> 0
    this.a[this.n++] = hi >>> 0
  }
  done() { return this.a.slice(0, this.n) }
}
/** `vis` holds, for each pair of chunk sides, whether open space connects them. */
export interface ChunkMesh { /** Solid, cut-out, see-through, small plants that need not be drawn far away, and small blocks: solid, cut-out, see-through. */ passes: Uint32Array[]; /** Where the faces of each direction start in each of them. */ cuts: number[][]; vis: number }
export const ALL_VIS = 0x7fff
/** Bit for a pair of sides in `vis`. */
export const PAIR = Array.from({ length: 6 }, (_, a) => Array.from({ length: 6 }, (_, b) => { if (a === b) return 0; const [i, j] = a < b ? [a, b] : [b, a]; return 1 << ((i * (11 - i)) / 2 + j - i - 1) }))

const P = CS + 2, P2 = P * P
const st = new Uint16Array(P * P2)
const li = new Uint16Array(P * P2)
const at = (x: number, y: number, z: number) => ((y + 1) * P + (z + 1)) * P + (x + 1)

// Ground without a direction: the shader turns each block's picture its own way, so that wide areas do not look tiled.
const LOOSE = new Uint8Array(1024)
for (const k of ['grass_top', 'dirt', 'coarse', 'podzol_top', 'moss', 'mud', 'clay', 'sand', 'redsand', 'gravel', 'snow', 'ash', 'stone', 'granite', 'andesite', 'bedrock']) LOOSE[tile(k)] = 2

export const hiBits = (n: number, t: number, light: number, d: BlockDef, turn = 0, tint: number = d.tint) =>
  n | (t << 4) | ((light & 31) << 14) | ((light >> 5) << 19) | (turn << 24) | ((d.pass === 0 ? d.sway || LOOSE[t] : d.sway) << 25) | ((d.emit > 14 && d.shape !== 'front' && d.shape !== 'campfire' && d.key !== 'emberite_block' ? 1 : 0) << 27) | (tint << 28)

const T = { planks: tile('oak_planks'), pillow: tile('enamel_white'), cobble: tile('cobble'), latch: tile('gold'), ash: tile('ember'), flame: tile('wick'), cactus: tile('cactus_side'), dark: tile('iron_dark'), curve: tile('rail_curve_0'), hue: { wool: CLOTH.map((c) => tile('wool_' + c[0])), wing: CLOTH.map((c) => tile('wing_' + c[0])), balloon: CLOTH.map((c) => tile('balloon_' + c[0])) } }
/** Pictures on machines that shine by themselves. */
const SHINES = new Set([...LAMPS.map((c) => 'headlight_on' + c), 'engine_fire', 'glow', 'logic_top_on', 'sensor_eye_on', 'target_eye_on', 'jet_hot_on', 'keeper_on'].map(tile))
/** Tile and quarter-turn flag for one face of a block. */
export function faceTile(s: number, dir: number, box = 0): [number, number] {
  const d = defOf(s), v = variantOf(s)
  switch (d.shape) {
    case 'log': {
      const axis = v === 1 ? 0 : v === 2 ? 2 : 1
      if (dir >> 1 === axis) return [d.top, 0]
      return [d.side, axis === 1 ? 0 : axis === 0 ? 1 : dir >> 1 === 1 ? 0 : 1] // grain follows the log
    }
    case 'front': return [dir >> 1 === 1 ? d.top : dir === ROT_DIR[v & 3] ? d.front : d.side, 0]
    case 'door': return [d.side + (v & 8 ? 4 : 0) + (v >> 4), 0]
    case 'trapdoor': return [d.side + (v & 8 ? 2 : 0) + ((v >> 4) & 1), 0]
    case 'door1': return [d.side + ((v >> 4) & 1), 0]
    case 'farmland': return [dir === 2 ? (v ? d.front : d.top) : d.side, 0]
    case 'bed': case 'bed2': return [box === 0 ? T.planks : box === 1 ? d.side : T.pillow, 0]
    case 'chest': return [box === 2 ? T.latch : dir >> 1 === 1 ? d.top : d.side, 0]
    case 'lever': return [box === 0 ? T.cobble : d.side, 0]
    case 'flat': return [d.side, 0]
    case 'track': return d.key === 'rail' ? (v < 2 || v > 5 ? [d.side, (v < 2 ? v : v - 6) & 1] : [T.curve + v - 2, 0]) : [d.side + (v & 3) + (v & 8 ? 4 : 0) + (v & 4 ? 8 : 0), 0]
    case 'seat': return [box ? T.hue.wool[(v >> 2) & 15] : T.dark, 0]
    case 'wing': return [T.hue.wing[(v >> 2) & 15], 0]
    case 'balloon': return [T.hue.balloon[(v >> 2) & 15], 0]
    case 'flap': return [box || !(v & 8) ? d.side : T.dark, 0]
    case 'campfire': return [d.side, box < 2 ? (dir >> 1 === 1 ? 0 : 1) : 1]
    case 'candle': return [box & 1 ? T.flame : d.side, 0]
    case 'grave': return [dir === 2 ? d.top : box && dir === ROT_DIR[v & 3] ? d.front : d.side, 0]
    case 'pot': return [box ? T.cactus : dir === 2 ? d.top : d.side, 0]
    default: return [dir === 2 ? d.top : dir === 3 ? d.bottom : d.side, 0]
  }
}

/** The axis a machine stands along. */
const upAxis = (key: string, v: number) => { const t = machineOf.get(key)!.turns; return t === 'dir' ? (v & 7) >> 1 : t === 'axis' ? v & 3 : 1 }

// Per direction: the axis (0 x, 1 y, 2 z) of normal, u and v. Quads are wound counter-clockwise from outside.
export const AX = [[0, 2, 1], [0, 2, 1], [1, 0, 2], [1, 0, 2], [2, 0, 1], [2, 0, 1]]
export const STEP = [1, P2, P] // index step for x, y, z in the padded arrays
export const FLIP = [true, false, true, false, false, true]
export const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1]

const pt = [0, 0, 0]
function quad(out: VertexBuf, dir: number, ox: number, oy: number, oz: number, du: number, dv: number, ao: number[], lt: number[], hi: number) {
  const a = AX[dir], ua = a[1], va = a[2]
  // Turn the diagonal so corner shading interpolates evenly.
  const start = ao[0] + ao[2] > ao[1] + ao[3] ? 0 : 1
  for (let k = 0; k < 4; k++) {
    const i = (FLIP[dir] ? start + 4 - k : start + k) & 3
    pt[0] = ox; pt[1] = oy; pt[2] = oz
    pt[ua] += CU[i] * du; pt[va] += CV[i] * dv
    out.v(pt[0], pt[1], pt[2], ao[i], hi | (start << 31) | ((lt[i] & 31) << 14) | ((lt[i] >> 5) << 19))
  }
}

/** Copies a chunk and the one-block rim around it. */
function pad(src: Map<number, Uint16Array>, cx: number, cy: number, cz: number, out: Uint16Array, above: number, below: number) {
  for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const y0 = dy < 0 ? -1 : dy ? CS : 0, y1 = dy < 0 ? 0 : dy ? CS + 1 : CS, z0 = dz < 0 ? -1 : dz ? CS : 0, z1 = dz < 0 ? 0 : dz ? CS + 1 : CS, x0 = dx < 0 ? -1 : dx ? CS : 0, n = dx ? 1 : CS
    const c = cy + dy < 0 ? uniform(below) : cy + dy > 11 ? uniform(above) : src.get(chunkKey(cx + dx, cy + dy, cz + dz)) ?? uniform(0)
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) {
      const i = ((y & 31) << 10) | ((z & 31) << 5) | (x0 & 31), o = at(x0, y, z)
      if (n === 1) out[o] = c[i]
      else for (let k = 0; k < 32; k++) out[o + k] = c[i + k]
    }
  }
}

const seen = new Uint8Array(VOL), stack = new Int32Array(VOL)
/** Which sides of the chunk can see each other through open space. */
function visibility(): number {
  let solid = 0
  for (let y = 0, j = 0; y < CS; y++) for (let z = 0; z < CS; z++) for (let x = 0, i = at(0, y, z); x < CS; x++, i++, j++) solid += seen[j] = OPAQUE[st[i]]
  if (solid < 400) return ALL_VIS
  if (solid === VOL) return 0
  let vis = 0
  for (let f = 0; f < VOL; f++) {
    // only openings on the surface can connect sides
    const fx = f & 31, fz = (f >> 5) & 31, fy = f >> 10
    if (seen[f] || (fx && fx < 31 && fz && fz < 31 && fy && fy < 31)) continue
    let n = 1, sides = 0
    stack[0] = f; seen[f] = 1
    while (n) {
      const i = stack[--n], x = i & 31, z = (i >> 5) & 31, y = i >> 10
      if (x === 31) sides |= 1; else if (!seen[i + 1]) { seen[i + 1] = 1; stack[n++] = i + 1 }
      if (x === 0) sides |= 2; else if (!seen[i - 1]) { seen[i - 1] = 1; stack[n++] = i - 1 }
      if (y === 31) sides |= 4; else if (!seen[i + 1024]) { seen[i + 1024] = 1; stack[n++] = i + 1024 }
      if (y === 0) sides |= 8; else if (!seen[i - 1024]) { seen[i - 1024] = 1; stack[n++] = i - 1024 }
      if (z === 31) sides |= 16; else if (!seen[i + 32]) { seen[i + 32] = 1; stack[n++] = i + 32 }
      if (z === 0) sides |= 32; else if (!seen[i - 32]) { seen[i - 32] = 1; stack[n++] = i - 32 }
    }
    for (let a = 0; a < 6; a++) if (sides & (1 << a)) for (let b = a + 1; b < 6; b++) if (sides & (1 << b)) vis |= PAIR[a][b]
    if (vis === ALL_VIS) break
  }
  return vis
}

const EMPTY = new Uint32Array(0), NOTHING = { data: EMPTY, cut: Array<number>(15).fill(0) }
const keyT = new Int32Array(CS * CS), keyL = new Int32Array(CS * CS), pass = new Uint8Array(CS * CS)
const bufs = [new VertexBuf(), new VertexBuf(), new VertexBuf(), new VertexBuf()], fine = [new FineBuf(), new FineBuf(), new FineBuf()]

export function meshChunk(world: Map<number, Uint16Array>, light: Map<number, Uint16Array>, cx: number, cy: number, cz: number, space?: Space): ChunkMesh {
  const self = world.get(chunkKey(cx, cy, cz))
  const none = (vis: number): ChunkMesh => ({ passes: Array(7).fill(EMPTY), cuts: Array(7).fill(NOTHING.cut), vis })
  if (!self || self === uniform(0)) return none(ALL_VIS)
  pad(world, cx, cy, cz, st, 0, 64 * 2)
  let allOpaque = true
  for (let i = 0; i < st.length; i++) if (!OPAQUE[st[i]]) { allOpaque = false; break }
  if (allOpaque) return none(0)
  pad(light, cx, cy, cz, li, 31, 0)
  for (const b of bufs) b.n = 0
  for (const b of fine) b.n = 0

  // Full cubes: greedy merged faces.
  const lt = [0, 0, 0, 0], ao = [3, 3, 3, 3], o = [0, 0, 0], base0 = at(0, 0, 0)
  for (let dir = 0; dir < 6; dir++) {
    const [na, ua, va] = AX[dir], sgn = dir & 1 ? -1 : 1
    const sn = STEP[na] * sgn, su = STEP[ua], sv = STEP[va], opp = 1 << (dir ^ 1)
    for (let n = 0; n < CS; n++) {
      let count = 0
      for (let v = 0, m = 0; v < CS; v++) for (let u = 0, i = base0 + n * STEP[na] + v * sv; u < CS; u++, m++, i += su) {
        keyT[m] = -1
        const s = st[i]
        if (!CUBE[s]) continue
        const f = i + sn, ns = st[f]
        if (HIDE[ns] & opp) continue
        const d = blocks[s >> 6]
        if (d.pass && ns >> 6 === s >> 6) continue
        const [t, turn] = d.shape === 'cube' ? [dir === 2 ? d.top : dir === 3 ? d.bottom : d.side, 0] : faceTile(s, dir)
        // corner light and occlusion
        let same = true
        const base = li[f]
        for (let c = 0; c < 4; c++) {
          const a = f + (CU[c] ? su : -su), b = f + (CV[c] ? sv : -sv), e = a + (CV[c] ? sv : -sv)
          const oa = OPAQUE[st[a]], ob = OPAQUE[st[b]], oe = OPAQUE[st[e]]
          ao[c] = oa && ob ? 0 : 3 - oa - ob - oe
          let sk = base & 31, bl = base >> 5, k = 1
          if (!oa) { sk += li[a] & 31; bl += li[a] >> 5; k++ }
          if (!ob) { sk += li[b] & 31; bl += li[b] >> 5; k++ }
          if (!oe && !(oa && ob)) { sk += li[e] & 31; bl += li[e] >> 5; k++ }
          lt[c] = Math.round(sk / k) | (Math.round(bl / k) << 5)
          if (d.emit > 14) { lt[c] |= 31 << 5; ao[c] = 3 }
          if (c && (lt[c] !== lt[0] || ao[c] !== ao[0])) same = false
        }
        let strip = 0
        // Corner shading cannot be made out in complete darkness, and caves are mostly that.
        if (!same && !(lt[0] | lt[1] | lt[2] | lt[3])) { same = true; ao[0] = ao[1] = ao[2] = ao[3] = 2 }
        else if (same && !lt[0] && ao[0] === 3) ao[0] = 2
        if (!same) {
          // Shade that changes only one way can still be merged the other way.
          if (lt[0] === lt[1] && lt[3] === lt[2] && ao[0] === ao[1] && ao[3] === ao[2]) strip = 1
          else if (lt[0] === lt[3] && lt[1] === lt[2] && ao[0] === ao[3] && ao[1] === ao[2]) strip = 2
          else {
            o[na] = (n + (sgn > 0 ? 1 : 0)) * 16; o[ua] = u * 16; o[va] = v * 16
            quad(bufs[d.pass], dir, o[0], o[1], o[2], 16, 16, ao, lt, hiBits(dir, t, 0, d, turn, dir === 3 && d.tint === 1 ? 0 : d.tint))
            continue
          }
        }
        // same id, tile, turn → same everything else
        keyT[m] = (strip << 21) | ((s >> 6) << 11) | (t << 1) | turn
        keyL[m] = lt[0] | (ao[0] << 10) | (strip ? (lt[2] << 12) | (ao[2] << 22) : 0); pass[m] = d.pass
        count++
      }
      if (!count) continue
      for (let v = 0; v < CS; v++) for (let u = 0; u < CS;) {
        const m = v * CS + u, k = keyT[m]
        if (k === -1) { u++; continue }
        const l = keyL[m], strip = k >> 21
        let w = 1
        if (strip !== 2) while (u + w < CS && keyT[m + w] === k && keyL[m + w] === l) w++
        let h = 1
        grow: while (strip !== 1 && v + h < CS) {
          for (let q = 0, j = m + h * CS; q < w; q++, j++) if (keyT[j] !== k || keyL[j] !== l) break grow
          h++
        }
        for (let y = 0; y < h; y++) keyT.fill(-1, m + y * CS, m + y * CS + w)
        o[na] = (n + (sgn > 0 ? 1 : 0)) * 16; o[ua] = u * 16; o[va] = v * 16
        const d = blocks[(k >> 11) & 1023]
        lt[0] = lt[1] = lt[2] = lt[3] = l & 1023; ao[0] = ao[1] = ao[2] = ao[3] = (l >> 10) & 3
        if (strip) { const q = (l >> 12) & 1023, a = l >> 22, i = strip === 1 ? 3 : 1; lt[2] = lt[i] = q; ao[2] = ao[i] = a }
        quad(bufs[pass[m]], dir, o[0], o[1], o[2], w * 16, h * 16, ao, lt, hiBits(dir, (k >> 1) & 1023, 0, d, k & 1, dir === 3 && d.tint === 1 ? 0 : d.tint))
        u += w
      }
    }
  }

  // Everything else.
  const g = (x: number, y: number, z: number) => st[at(x, y, z)]
  let fluid = false
  for (let y = 0; y < CS; y++) for (let z = 0; z < CS; z++) for (let x = 0, i = at(0, y, z); x < CS; x++, i++) {
    const s = st[i]
    if (!s || CUBE[s]) continue
    const d = blocks[s >> 6]
    if (d.shape === 'bits') { const f = space?.fineAt(cx * CS + x, cy * CS + y, cz * CS + z); if (f) fineMesh(fine, f, x, y, z, [cx * CS, cy * CS, cz * CS], space!, li[i], (dir) => li[i + STEP[dir >> 1] * (dir & 1 ? -1 : 1)]); continue }
    if (FLUID[s]) { fluid = true; if (d.shape === 'fluid') { if (variantOf(s) || !calm(i)) flowMesh(i, s, d, x, y, z); continue } }
    // Only the rim cells of the padding are missing neighbours of their own; corner stairs need none beyond it.
    shapeMesh(bufs[d.shape === 'cross' && d.emit < 5 || d.shape === 'crop' || d.shape === 'tall' ? 3 : d.pass], s, x * 16, y * 16, z * 16, connectMask(g, x, y, z, s) | (d.shape === 'mach' || (d.shape === 'flap' && cx * 32 >= YARD) ? BARE : 0), li[i], (dir) => {
      const n = st[i + STEP[dir >> 1] * (dir & 1 ? -1 : 1)]
      return (HIDE[n] & (1 << (dir ^ 1))) !== 0 || (d.shape === 'pane' && n >> 6 === s >> 6 && dir >> 1 !== 1) || (d.pass === 2 && n === s) || (d.shape === 'layer' && dir >> 1 !== 1 && n === s) || (n >> 6 === s >> 6 && oneThing(s, n, dir))
    }, (dir) => li[i + STEP[dir >> 1] * (dir & 1 ? -1 : 1)])
  }
  if (fluid) seaMesh()
  const sorted = [...bufs.map((b) => (b.n ? byFacing(b.a.subarray(0, b.n), 2) : NOTHING)), ...fine.map((b) => (b.n ? byFacing(b.a.subarray(0, b.n), 4) : NOTHING))]
  return { passes: sorted.map((s) => s.data), cuts: sorted.map((s) => s.cut), vis: visibility() }
}

// ------------------------------------------------------------ fluids
/** Still fluid whose surface is level with everything around it. */
function calm(i: number) {
  const k = FLUID[st[i]]
  if (FLUID[st[i + P2]] === k) return true
  for (const q of [1, -1, P, -P, P + 1, P - 1, 1 - P, -1 - P]) { const n = st[i + q]; if (FLUID[n] === k && variantOf(n) && defOf(n).shape === 'fluid') return false; if (FLUID[st[i + q + P2]] === k) return false }
  return true
}
/** Level water and lava, merged into large quads. */
function seaMesh() {
  const flat = [3, 3, 3, 3]
  for (let dir = 0; dir < 6; dir++) {
    const [na, ua, va] = AX[dir], sn = STEP[na] * (dir & 1 ? -1 : 1), opp = 1 << (dir ^ 1)
    for (let n = 0; n < CS; n++) {
      let count = 0
      for (let v = 0, m = 0; v < CS; v++) for (let u = 0; u < CS; u++, m++) {
        keyT[m] = -1
        const i = at(0, 0, 0) + n * STEP[na] + u * STEP[ua] + v * STEP[va], s = st[i], k = FLUID[s]
        if (!k) continue
        const fl = defOf(s).shape === 'fluid'
        if (fl && (variantOf(s) || !calm(i))) continue
        const ns = st[i + sn]
        if (FLUID[ns] === k || (HIDE[ns] & opp && dir !== 2)) continue
        const top = FLUID[st[i + P2]] === k ? 1 : 0
        if (dir === 2 && OPAQUE[ns] && top) continue
        keyT[m] = (k << 1) | top; keyL[m] = Math.max(li[i + sn] & 31, li[i] & 31) | (Math.max(li[i + sn] >> 5, li[i] >> 5) << 5); count++
      }
      if (!count) continue
      for (let v = 0; v < CS; v++) for (let u = 0; u < CS;) {
        const m = v * CS + u, k = keyT[m], l = keyL[m]
        if (k === -1) { u++; continue }
        let w = 1, h = 1
        while (u + w < CS && keyT[m + w] === k && keyL[m + w] === l) w++
        // Sides may only merge upwards where the surface is not in between.
        grow: while (v + h < CS && (dir >> 1 === 1 || k & 1)) { for (let q = 0, j = m + h * CS; q < w; q++, j++) if (keyT[j] !== k || keyL[j] !== l) break grow; h++ }
        for (let y = 0; y < h; y++) keyT.fill(-1, m + y * CS, m + y * CS + w)
        const o = [0, 0, 0]; o[na] = (n + (dir & 1 ? 0 : 1)) * 16; o[ua] = u * 16; o[va] = v * 16
        if (dir === 2) o[1] -= 2
        const d = (k >> 1) === 1 ? WATER : LAVA, dv = dir >> 1 === 1 ? h * 16 : h * 16 - (k & 1 ? 0 : 2), lt = [l, l, l, l]
        quad(bufs[d.pass], dir, o[0], o[1], o[2], w * 16, dv, flat, lt, hiBits(dir, d.side, 0, d))
        u += w
      }
    }
  }
}
const WATER = blocks.find((b) => b.key === 'water')!, LAVA = blocks.find((b) => b.key === 'lava')!
const topOf = (v: number) => (v & 8 ? 14 : 14 - (v & 7) * 1.75)
/** One cell of sloping or falling fluid. */
function flowMesh(i: number, s: number, d: BlockDef, x: number, y: number, z: number) {
  const k = FLUID[s], out = bufs[d.pass]
  const h = (dx: number, dz: number) => { const n = st[i + dx + dz * P]; return FLUID[n] !== k ? -1 : FLUID[st[i + dx + dz * P + P2]] === k ? 16 : topOf(defOf(n).shape === 'fluid' ? variantOf(n) : 0) }
  const corner = (cx: number, cz: number) => {
    let sum = 0, n = 0
    for (const [a, b] of [[cx - 1, cz - 1], [cx, cz - 1], [cx - 1, cz], [cx, cz]]) { const q = h(a, b); if (q === 16) return 16; if (q >= 0) { const w = q >= 14 ? 8 : 1; sum += q * w; n += w } else if (!OPAQUE[st[i + a + b * P]]) n++ }
    return Math.max(1, Math.round(sum / Math.max(1, n)))
  }
  const full = FLUID[st[i + P2]] === k
  const c = full ? [16, 16, 16, 16] : [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] // nw, ne, se, sw
  const X = x * 16, Y = y * 16, Z = z * 16
  const hx = c[1] + c[2] - c[0] - c[3], hz = c[2] + c[3] - c[0] - c[1]
  const still = !variantOf(s) && !hx && !hz
  const oct = (Math.round(Math.atan2(-hz, -hx) / (Math.PI / 4)) + 8) & 7
  const flow = still ? 3 : oct & 3, bits = (still ? 0 : (((oct >> 2) << 24) | 2 ** 30)) >>> 0
  const L = (n: number) => { const a = li[i], b = li[n]; return ((Math.max(a & 31, b & 31) << 14) | (Math.max(a >> 5, b >> 5) << 19)) }
  if (!full) {
    const hi = (hiBits(2, d.side, 0, d) | L(i + P2) | bits) >>> 0
    out.v(X, Y + c[3], Z + 16, flow, hi); out.v(X + 16, Y + c[2], Z + 16, flow, hi); out.v(X + 16, Y + c[1], Z, flow, hi); out.v(X, Y + c[0], Z, flow, hi)
  }
  if (FLUID[st[i - P2]] !== k && !(HIDE[st[i - P2]] & 4)) { const hi = hiBits(3, d.side, 0, d) | L(i - P2); out.v(X, Y, Z, 3, hi); out.v(X + 16, Y, Z, 3, hi); out.v(X + 16, Y, Z + 16, 3, hi); out.v(X, Y, Z + 16, 3, hi) }
  // Sides pour downwards.
  const side = (dir: number, n: number, x0: number, z0: number, h0: number, x1: number, z1: number, h1: number) => {
    if (FLUID[st[n]] === k || HIDE[st[n]] & (1 << (dir ^ 1))) return
    const hi = (hiBits(dir, d.side, 0, d) | L(n) | 2 ** 30) >>> 0
    out.v(X + x0, Y, Z + z0, 2, hi); out.v(X + x1, Y, Z + z1, 2, hi); out.v(X + x1, Y + h1, Z + z1, 2, hi); out.v(X + x0, Y + h0, Z + z0, 2, hi)
  }
  side(0, i + 1, 16, 16, c[2], 16, 0, c[1]); side(1, i - 1, 0, 0, c[0], 0, 16, c[3])
  side(4, i + P, 0, 16, c[3], 16, 16, c[2]); side(5, i - P, 16, 0, c[1], 0, 0, c[0])
}

const max2 = (a: number, b: number) => Math.max(a & 31, b & 31) | (Math.max(a >> 5, b >> 5) << 5)
const NONE = [3, 3, 3, 3], WHOLE = [2, 14, 0, 16]

/** Do two blocks of the same kind, side by side, look like one piece there, as the parts of a door or a bed do? The faces between them are never seen, but from far away they would show up as thin lines. */
export function oneThing(s: number, n: number, dir: number): boolean {
  const v = variantOf(s), differ = v ^ variantOf(n), upright = dir >> 1 === 1
  switch (defOf(s).shape) {
    case 'door': case 'door1': return !(differ & 7) && (upright ? !(differ & 8) : !(v & 4) && dir >> 1 === (v & 1 ? 2 : 0))
    case 'trapdoor': return !upright && !(v & 4) && !(differ & 7)
    case 'trapdoor1': return !upright && !(v & 4) && !(differ & 15)
    // Lengthwise beds go on under the same blanket; sideways only next to the same part, since pillows do not go all the way.
    case 'bed': return !upright && !(differ & 3) && (dir >> 1 === (v & 1 ? 0 : 2) || !(differ & 4))
    case 'bed2': return !upright && !(differ & 3) && (dir >> 1 === (v & 1 ? 0 : 2) ? !(differ & 4) : differ === 4)
    default: return false
  }
}
/** Emits a non-cube block. Also used for icons, held items and previews. */
export function shapeMesh(out: VertexBuf, s: number, x: number, y: number, z: number, mask: number, light: number, hidden: (dir: number) => boolean, nl: (dir: number) => number = () => light) {
  const d = defOf(s), v = variantOf(s), sh = d.shape
  const cross = (t: number, lift = 0) => {
    const h = hiBits(4, t, light, d), [a, b, lo, hi] = PLANT[tiles[t]] ?? WHOLE, y0 = y + Math.max(lift, lo), y1 = y + hi
    for (const [x0, z0, x1, z1] of [[a, a, b, b], [b, b, a, a], [a, 16 - a, b, 16 - b], [b, 16 - b, a, 16 - a]]) {
      out.v(x + x0, y0, z + z0, 3, h); out.v(x + x1, y0, z + z1, 3, h); out.v(x + x1, y1, z + z1, 3, h); out.v(x + x0, y1, z + z0, 3, h)
    }
  }
  if (sh === 'cross') return cross(d.side)
  /** An upright sheet of flame seen from both sides. Where corner shading would be, it says which picture to begin with. */
  const now = ((x >> 4) + (y >> 4) * 3 + (z >> 4) * 2) & 3
  const sheet = (h: number, x0: number, z0: number, x1: number, z1: number) => {
    for (const [a, b, c, e] of [[x0, z0, x1, z1], [x1, z1, x0, z0]]) { out.v(x + a, y, z + b, now, h); out.v(x + c, y, z + e, now, h); out.v(x + c, y + 16, z + e, now, h); out.v(x + a, y + 16, z + b, now, h) }
  }
  if (sh === 'fire') {
    const f = hiBits(4, d.side, 31, d, 0, 1), g = hiBits(0, d.side, 31, d, 0, 1), m = mask || 32
    if (m & 48) { sheet(f, 1, 1, 15, 15); sheet(f, 1, 15, 15, 1) }
    if (m & 33) sheet(g, 15, 0, 15, 16)
    if (m & 34) sheet(g, 1, 0, 1, 16)
    if (m & 36) sheet(f, 0, 15, 16, 15)
    if (m & 40) sheet(f, 0, 1, 16, 1)
    return
  }
  if (sh === 'tall') return cross(d.side + (v & 1))
  if (sh === 'crop') {
    const t = d.side + Math.min(d.frames - 1, Math.floor(((v & 7) * d.frames) / 8))
    if (d.key === 'berry_bush' || d.key.endsWith('_stem')) return cross(t)
    const h = hiBits(4, t, light, d), h2 = hiBits(0, t, light, d), Y = y + (PLANT[tiles[t]] ?? WHOLE)[3]
    for (const q of [4, 12]) {
      out.v(x, y, z + q, 3, h); out.v(x + 16, y, z + q, 3, h); out.v(x + 16, Y, z + q, 3, h); out.v(x, Y, z + q, 3, h)
      out.v(x + 16, y, z + q, 3, h); out.v(x, y, z + q, 3, h); out.v(x, Y, z + q, 3, h); out.v(x + 16, Y, z + q, 3, h)
      out.v(x + q, y, z + 16, 3, h2); out.v(x + q, y, z, 3, h2); out.v(x + q, Y, z, 3, h2); out.v(x + q, Y, z + 16, 3, h2)
      out.v(x + q, y, z, 3, h2); out.v(x + q, y, z + 16, 3, h2); out.v(x + q, Y, z + 16, 3, h2); out.v(x + q, Y, z, 3, h2)
    }
    return
  }
  if (sh === 'slope') return wedge(out, s, d, v, x, y, z, light, hidden)
  if (sh === 'text' || sh === 'flag') return
  if (sh === 'chain') {
    const both = (n: number, turn: number, a: number[], b: number[], c: number[], e: number[]) => { const h = hiBits(n, d.side, light, d, turn); for (const q of [[a, b, c, e], [b, a, e, c]]) for (const p of q) out.v(x + p[0], y + p[1], z + p[2], 3, h) }
    if (v === 1) { both(4, 1, [0, 6, 8], [16, 6, 8], [16, 10, 8], [0, 10, 8]); both(2, 1, [0, 8, 6], [16, 8, 6], [16, 8, 10], [0, 8, 10]) }
    else if (v === 2) { both(0, 1, [8, 6, 0], [8, 6, 16], [8, 10, 16], [8, 10, 0]); both(2, 0, [6, 8, 0], [10, 8, 0], [10, 8, 16], [6, 8, 16]) }
    else { both(4, 0, [6, 0, 8], [10, 0, 8], [10, 16, 8], [6, 16, 8]); both(0, 0, [8, 0, 6], [8, 0, 10], [8, 16, 10], [8, 16, 6]) }
    return
  }
  if (sh === 'pot' && v && POTTED[v] !== 'cactus' && byKey.has(POTTED[v])) { const p = byKey.get(POTTED[v])!, h = hiBits(4, p.side + p.frames - 1, light, { ...p, sway: 0, emit: 0 }); for (const [x0, z0, x1, z1] of [[2, 2, 14, 14], [14, 14, 2, 2], [2, 14, 14, 2], [14, 2, 2, 14]]) { out.v(x + x0, y + 5, z + z0, 3, h); out.v(x + x1, y + 5, z + z1, 3, h); out.v(x + x1, y + 16, z + z1, 3, h); out.v(x + x0, y + 16, z + z0, 3, h) } }
  if (sh === 'fluid') { // icons and items
    for (let dir = 0; dir < 6; dir++) quad(out, dir, x + (dir === 0 ? 16 : 0), y + (dir === 2 ? 14 : 0), z + (dir === 4 ? 16 : 0), 16, dir >> 1 === 1 ? 16 : 14, NONE, [light, light, light, light], hiBits(dir, d.side, 0, d))
    return
  }
  if (sh === 'track' && d.key === 'rail' && v > 5) { // a ramp, seen from above and below
    const r = (v - 6) & 3, f = ROT_DIR[r], q = ([[0, 0], [0, 16], [16, 16], [16, 0]] as const).map(([i, k]) => [x + i, y + 1 + (f === 0 ? i : f === 1 ? 16 - i : f === 4 ? k : 16 - k), z + k])
    for (const p of q) out.v(p[0], p[1], p[2], 3, hiBits(6 + r, d.side, light, d, v & 1))
    for (const p of q.reverse()) out.v(p[0], p[1], p[2], 3, hiBits(10 + ((r + 2) & 3), d.side, light, d, v & 1))
    return
  }
  if (d.key === 'belt' && (v >> 2) & 3) return beltRamp(out, d, v, x, y, z, light)
  const L4 = [0, 0, 0, 0], o = [0, 0, 0], up = sh === 'mach' ? upAxis(d.key, v) : 1
  boxesOf(s, mask).forEach((b, bi) => {
    for (let dir = 0; dir < 6; dir++) {
      const [na, ua, va] = AX[dir], pos = !(dir & 1)
      const edge = pos ? b[na + 3] === 16 : b[na] === 0
      if (edge && hidden(dir)) continue
      o[0] = x + b[0]; o[1] = y + b[1]; o[2] = z + b[2]
      if (pos) o[na] += b[na + 3] - b[na]
      const [t, turn] = sh === 'mach' ? [(b as number[])[dir >> 1 === up ? 7 : 6], d.key === 'belt' && dir >> 1 === 1 ? v & 1 : 0] : faceTile(s, dir, bi)
      L4.fill(edge || sh === 'farmland' ? max2(light, nl(dir)) : light)
      quad(out, dir, o[0], o[1], o[2], b[ua + 3] - b[ua], b[va + 3] - b[va], NONE, L4, hiBits(dir, t, 0, d, turn) | (sh === 'candle' && bi & 1 || sh === 'mach' && SHINES.has(t) ? 1 << 27 : 0))
    }
  })
  if (sh === 'campfire') { const h = hiBits(4, d.top, light, d, 0, 1) | (1 << 27); sheet(h, 2, 2, 14, 14); sheet(h, 2, 14, 14, 2) }
}

/** A belt that rises or falls by one block: two rails and the belt between them, all leaning. */
function beltRamp(out: VertexBuf, d: BlockDef, v: number, x: number, y: number, z: number, light: number) {
  const r = v & 3, D = ROT_DIR[r], fall = (v >> 2 & 3) === 2, top = 6 + (fall ? (r + 2) & 3 : r), low = 10 + (fall ? r : (r + 2) & 3), side = tile('belt_side'), belt = tile('belt')
  const p = (u: number, h: number, s: number): number[] => { const Y = y + h + (fall ? 16 - u : u); return D === 0 ? [x + u, Y, z + s] : D === 1 ? [x + 16 - u, Y, z + 16 - s] : D === 4 ? [x + 16 - s, Y, z + u] : [x + s, Y, z + 16 - u] }
  const L = D === 0 ? 5 : D === 1 ? 4 : D === 4 ? 0 : 1, face = (n: number, t: number, turned: number, ...q: number[][]) => { const h = hiBits(n, t, light, d, turned); for (const c of q) out.v(c[0], c[1], c[2], 3, h) }
  const bar = (s0: number, s1: number, h0: number, h1: number, t: number) => {
    face(top, t, t === belt ? r & 1 : 0, p(0, h1, s0), p(0, h1, s1), p(16, h1, s1), p(16, h1, s0)); face(low, side, 0, p(0, h0, s0), p(16, h0, s0), p(16, h0, s1), p(0, h0, s1))
    face(L, side, 0, p(16, h0, s0), p(0, h0, s0), p(0, h1, s0), p(16, h1, s0)); face(L ^ 1, side, 0, p(0, h0, s1), p(16, h0, s1), p(16, h1, s1), p(0, h1, s1))
    face(D ^ 1, side, 0, p(0, h0, s0), p(0, h0, s1), p(0, h1, s1), p(0, h1, s0)); face(D, side, 0, p(16, h0, s1), p(16, h0, s0), p(16, h1, s0), p(16, h1, s1))
  }
  bar(0, 2, 0, 6, side); bar(14, 16, 0, 6, side); bar(2, 14, 1, 5, belt)
}

function wedge(out: VertexBuf, s: number, d: BlockDef, v: number, x: number, y: number, z: number, light: number, hidden: (dir: number) => boolean) {
  const rot = v & 3, up = v & 4
  const p = (px: number, py: number, pz: number) => {
    if (up) py = 16 - py
    for (let i = 0; i < rot; i++) [px, pz] = [16 - pz, px]
    return [x + px, y + py, z + pz]
  }
  const emit = (pts: number[][], n: number, t: number) => {
    const h = hiBits(n, t, light, d)
    const q = up ? [...pts].reverse() : pts
    for (const c of q) out.v(c[0], c[1], c[2], 3, h)
  }
  emit([p(0, 0, 0), p(0, 16, 16), p(16, 16, 16), p(16, 0, 0)], (up ? 10 : 6) + rot, d.top)
  const back = ROT_DIR[rot]
  if (!hidden(back)) emit([p(0, 0, 16), p(16, 0, 16), p(16, 16, 16), p(0, 16, 16)], back, d.side)
  if (!hidden(up ? 2 : 3)) emit([p(0, 0, 0), p(16, 0, 0), p(16, 0, 16), p(0, 0, 16)], up ? 2 : 3, d.bottom)
  const turn = [4, 5, 2, 3, 1, 0]
  let right = 0, left = 1
  for (let i = 0; i < rot; i++) { right = turn[right]; left = turn[left] }
  if (!hidden(right)) emit([p(16, 0, 0), p(16, 16, 16), p(16, 0, 16), p(16, 0, 0)], right, d.side)
  if (!hidden(left)) emit([p(0, 0, 0), p(0, 0, 16), p(0, 16, 16), p(0, 0, 0)], left, d.side)
}

/** Geometry for a single block at the origin, fully lit. */
export function blockMesh(s: number): Uint32Array {
  const out = new VertexBuf(), d = defOf(s), full = 31
  if (CUBE[s]) {
    for (let dir = 0; dir < 6; dir++) {
      const [t, turn] = faceTile(s, dir)
      quad(out, dir, dir === 0 ? 16 : 0, dir === 2 ? 16 : 0, dir === 4 ? 16 : 0, 16, 16, NONE, [full, full, full, full], hiBits(dir, t, 0, d, turn, dir === 3 && d.tint === 1 ? 0 : d.tint))
    }
  } else shapeMesh(out, s, 0, 0, 0, d.shape === 'fence' ? 3 : 0, full, () => false)
  return out.done()
}
