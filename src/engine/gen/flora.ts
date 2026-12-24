import { B, blocks, CORALS, FLUID, OPAQUE, S } from '../../content/blocks'
import { CS, WY } from '../world'
import { biomes, type TreeKind } from './biomes'
import { clamp, hash, hash01, Rng } from './noise'
import type { Ground, Terrain } from './terrain'

export interface Plant { x: number; y: number; z: number; kind: TreeKind; seed: number; /** Wood or rock it is made of, where the place decides. */ mat?: number }
/** Blocks that growing things may replace. */
const SOFT = new Uint8Array(1024), LEAF = new Uint8Array(1024)
for (const b of blocks) { if (b.id === 0 || b.shape === 'cross' || b.shape === 'tall' || b.shape === 'layer' || b.shape === 'crop' || b.shape === 'rocks' || b.key === 'vine' || b.key === 'leaf_litter' || b.key === 'shells') SOFT[b.id] = 1; if (b.key.includes('leaves')) LEAF[b.id] = 1 }
export const isSoft = (s: number) => SOFT[s >> 6] === 1
export const isLeaf = (s: number) => LEAF[s >> 6] === 1

/** What trees are drawn with. */
export interface Brushy { get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, s: number): void; wood(x: number, y: number, z: number, s: number): void; leaf(x: number, y: number, z: number, s: number): void }
/** Writes into one column and quietly ignores everything outside it. */
export class Pen implements Brushy {
  X = 0; Z = 0
  b: Uint16Array = new Uint16Array(0)
  aim(cx: number, cz: number, b: Uint16Array) { this.X = cx * CS; this.Z = cz * CS; this.b = b }
  private at(x: number, y: number, z: number) { x -= this.X; z -= this.Z; return x < 0 || z < 0 || x > 31 || z > 31 || y < 1 || y >= WY ? -1 : (y << 10) | (z << 5) | x }
  get(x: number, y: number, z: number) { const i = this.at(x, y, z); return i < 0 ? -1 : this.b[i] }
  set(x: number, y: number, z: number, s: number) { const i = this.at(x, y, z); if (i >= 0) this.b[i] = s }
  /** Wood pushes through leaves and plants but not through stone. */
  wood(x: number, y: number, z: number, s: number) { const i = this.at(x, y, z); if (i >= 0) { const c = this.b[i] >> 6; if (SOFT[c] || LEAF[c] || this.b[i] === B.water || this.b[i] === B.grass || this.b[i] === B.dirt || this.b[i] === B.podzol || this.b[i] === B.snowy_grass || this.b[i] === B.mud) this.b[i] = s } }
  leaf(x: number, y: number, z: number, s: number) { const i = this.at(x, y, z); if (i >= 0 && SOFT[this.b[i] >> 6]) this.b[i] = s }
}

const X_LOG = 1, Z_LOG = 2
/** Leaf cloud with a ragged edge. */
function blob(p: Brushy, x: number, y: number, z: number, rx: number, ry: number, leaf: number, seed: number, rag = 0.35) {
  const R = Math.ceil(rx), H = Math.ceil(ry)
  for (let dy = -H; dy <= H; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const d = (dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry)
    if (d <= 1 - rag * hash01(x + dx, z + dz, seed + y + dy)) p.leaf(x + dx, y + dy, z + dz, leaf)
  }
}
/** A limb from one point to another, logs turned along the way it runs. */
function limb(p: Brushy, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, log: number) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), 1), dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0), a = Math.abs(y1 - y0) >= Math.max(dx, dz) ? 0 : dx >= dz ? X_LOG : Z_LOG
  for (let i = 0; i <= n; i++) p.wood(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), Math.round(z0 + (z1 - z0) * i / n), log | a)
}
const trunk = (p: Brushy, x: number, y: number, z: number, h: number, log: number, wide = false) => { for (let i = 0; i < h; i++) { p.wood(x, y + i, z, log); if (wide) { p.wood(x + 1, y + i, z, log); p.wood(x, y + i, z + 1, log); p.wood(x + 1, y + i, z + 1, log) } } }
const roots = (p: Brushy, x: number, y: number, z: number, log: number, r: Rng, n: number, wide = 1) => { for (const [dx, dz] of [[-1, 0], [wide + 1, 0], [0, -1], [0, wide + 1], [-1, wide], [wide + 1, wide], [wide, -1], [wide, wide + 1]]) if (r.chance(n)) { const h = r.range(1, 2); for (let i = -2; i < h; i++) p.wood(x + dx, y + i, z + dz, log) } }

/** Draws one tree or rock. `y` is the first air block above the ground. */
export function grow(p: Brushy, t: Plant) {
  const r = new Rng(t.seed), { x, y, z } = t, s = t.seed
  switch (t.kind) {
    case 'oak': {
      const h = r.range(4, 6); trunk(p, x, y, z, h, B.oak_log)
      for (let i = 0; i < 4; i++) { const R = i < 2 ? 2 : 1, Y = y + h - 2 + i; for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (Math.abs(dx) + Math.abs(dz) < R * 2 || (i < 3 && r.chance(0.35))) if (i < 3 || Math.abs(dx) + Math.abs(dz) < 2) p.leaf(x + dx, Y, z + dz, B.oak_leaves) }
      break
    }
    case 'bigoak': {
      const h = r.range(8, 12); trunk(p, x, y, z, h, B.oak_log); roots(p, x, y, z, B.oak_log, r, 0.25, 0)
      const n = r.range(4, 6), a0 = r.next() * 6.28
      for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.28 + r.next() * 0.6, l = 2.5 + r.next() * 2.5, by = y + Math.floor(h * (0.45 + 0.45 * (i / n))), ex = Math.round(x + Math.cos(a) * l), ez = Math.round(z + Math.sin(a) * l), ey = by + r.range(1, 3); limb(p, x, by, z, ex, ey, ez, B.oak_log); blob(p, ex, ey + 1, ez, 2.6 + r.next() * 0.7, 1.9, B.oak_leaves, s + i) }
      blob(p, x, y + h, z, 3.1, 2.4, B.oak_leaves, s)
      break
    }
    case 'birch': case 'tallbirch': {
      const h = t.kind === 'birch' ? r.range(5, 7) : r.range(9, 13); trunk(p, x, y, z, h, B.birch_log)
      const L = t.kind === 'birch' ? 4 : 6
      for (let i = 0; i < L; i++) { const Y = y + h + 1 - i, R = i === 0 ? 1 : i < L - 1 ? 2 : 1; for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (Math.abs(dx) + Math.abs(dz) < R * 2 - (i === 0 ? 0 : 0) || (R > 1 && r.chance(0.2))) p.leaf(x + dx, Y, z + dz, B.birch_leaves) }
      break
    }
    case 'walnut': {
      const h = r.range(6, 9); trunk(p, x, y - 1, z, h + 1, B.walnut_log, true); roots(p, x, y, z, B.walnut_log, r, 0.35)
      for (let i = 0; i < 3; i++) { const a = r.next() * 6.28, ex = Math.round(x + 0.5 + Math.cos(a) * 3), ez = Math.round(z + 0.5 + Math.sin(a) * 3), ey = y + h - r.range(1, 3); limb(p, x, ey - 1, z, ex, ey, ez, B.walnut_log); blob(p, ex, ey + 1, ez, 2.6, 1.6, B.walnut_leaves, s + i) }
      blob(p, x, y + h, z, 4.4, 1.8, B.walnut_leaves, s, 0.4); blob(p, x + 1, y + h + 1, z + 1, 3.4, 1.7, B.walnut_leaves, s + 9)
      break
    }
    case 'pine': case 'snowpine': case 'bigpine': {
      const big = t.kind === 'bigpine', leaf = t.kind === 'snowpine' ? B.pine_leaves_snowy : B.pine_leaves, h = big ? r.range(16, 25) : r.range(7, 13), bare = big ? Math.floor(h * r.range(3, 6) / 10) : r.range(1, 3)
      trunk(p, x, y, z, h, B.pine_log, big); if (big) roots(p, x, y, z, B.pine_log, r, 0.3)
      const max = big ? 4.3 : 2.2 + (h - 7) * 0.16, off = big ? 0.5 : 0
      let R = 0.6
      for (let Y = y + h + 1; Y > y + bare; Y--) {
        const k = (y + h + 1 - Y) / (h + 1 - bare)
        const IR = Math.ceil(R)
        for (let dz = -IR; dz <= IR + (big ? 1 : 0); dz++) for (let dx = -IR; dx <= IR + (big ? 1 : 0); dx++) { const d = Math.hypot(dx - off, dz - off); if (d <= R + 0.25 - (hash01(x + dx, z + dz, s + Y) < 0.18 ? 0.8 : 0)) p.leaf(x + dx, Y, z + dz, leaf) }
        R += 0.85; if (R > 0.9 + k * max) R = Math.max(0.9, 0.35 + k * max * 0.45)
      }
      break
    }
    case 'redwood': {
      const h = r.range(24, 38); trunk(p, x, y - 1, z, h + 1, B.redwood_log, true); roots(p, x, y, z, B.redwood_log, r, 0.75)
      const from = Math.floor(h * (0.35 + r.next() * 0.15))
      for (let i = 0; i < 6; i++) { const a = r.next() * 6.28, l = 2.5 + r.next() * 1.5, by = y + from - r.range(0, 5) + i; if (r.chance(0.6)) { const ex = Math.round(x + 0.5 + Math.cos(a) * l), ez = Math.round(z + 0.5 + Math.sin(a) * l); limb(p, x, by, z, ex, by + 1, ez, B.redwood_log); blob(p, ex, by + 1, ez, 1.7, 1.2, B.redwood_leaves, s + i) } }
      let R = 1
      for (let Y = y + h + 2; Y > y + from; Y--) {
        const k = (y + h + 2 - Y) / (h + 2 - from), IR = Math.ceil(R) + 1
        for (let dz = -IR; dz <= IR + 1; dz++) for (let dx = -IR; dx <= IR + 1; dx++) if (Math.hypot(dx - 0.5, dz - 0.5) <= R - hash01(x + dx, z + dz, s + Y) * 0.9 + 0.4) p.leaf(x + dx, Y, z + dz, B.redwood_leaves)
        R += 0.6; if (R > 1.7 + Math.sin(k * 2.6) * 3.1) R = 1.2 + Math.sin(k * 2.6) * 1.5
      }
      break
    }
    case 'maple': case 'goldmaple': {
      const leaf = t.kind === 'maple' ? B.maple_leaves : B.maple_leaves_gold, h = r.range(5, 8); trunk(p, x, y, z, h, B.maple_log)
      for (let i = 0; i < 3; i++) { const a = r.next() * 6.28, ex = Math.round(x + Math.cos(a) * 2.4), ez = Math.round(z + Math.sin(a) * 2.4), by = y + h - r.range(1, 3); limb(p, x, by - 1, z, ex, by + 1, ez, B.maple_log); blob(p, ex, by + 1, ez, 2.2, 1.8, leaf, s + i) }
      blob(p, x, y + h, z, 3.2, 2.9, leaf, s)
      break
    }
    case 'cherry': {
      const h = r.range(3, 5), n = r.range(2, 3), a0 = r.next() * 6.28; trunk(p, x, y, z, h + 1, B.cherry_log)
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * 6.28 + (r.next() - 0.5) * 0.7, l = 3 + r.next() * 1.8, ex = Math.round(x + Math.cos(a) * l), ez = Math.round(z + Math.sin(a) * l), ey = y + h + r.range(2, 4)
        limb(p, x, y + h - r.range(0, 1), z, Math.round((x + ex) / 2), y + h + 1, Math.round((z + ez) / 2), B.cherry_log); limb(p, Math.round((x + ex) / 2), y + h + 1, Math.round((z + ez) / 2), ex, ey, ez, B.cherry_log)
        blob(p, ex, ey + 1, ez, 3.7, 1.7, B.cherry_leaves, s + i, 0.3)
        for (let k = 0; k < 9; k++) { const q = r.next() * 6.28, d = 1.5 + r.next() * 1.9, vx = Math.round(ex + Math.cos(q) * d), vz = Math.round(ez + Math.sin(q) * d), len = r.range(1, 3); for (let v = 0; v < len; v++) p.leaf(vx, ey - v, vz, B.cherry_leaves) }
      }
      blob(p, x, y + h + 4, z, 3, 1.5, B.cherry_leaves, s + 7)
      break
    }
    case 'jungle': case 'junglebig': {
      const big = t.kind === 'junglebig', h = big ? r.range(19, 31) : r.range(8, 14); trunk(p, x, y - 1, z, h + 1, B.kapok_log, big); if (big) roots(p, x, y, z, B.kapok_log, r, 0.8)
      if (big) {
        blob(p, x, y + h, z, 6, 2.2, B.kapok_leaves, s, 0.4); blob(p, x + 1, y + h + 2, z + 1, 4, 1.8, B.kapok_leaves, s + 3)
        for (let i = 0; i < 4; i++) { const a = r.next() * 6.28, l = 3.5 + r.next() * 2, by = y + Math.floor(h * (0.4 + r.next() * 0.45)), ex = Math.round(x + 0.5 + Math.cos(a) * l), ez = Math.round(z + 0.5 + Math.sin(a) * l); limb(p, x, by, z, ex, by + 2, ez, B.kapok_log); blob(p, ex, by + 3, ez, 2.7, 1.4, B.kapok_leaves, s + 20 + i) }
      } else { blob(p, x, y + h, z, 3.2, 1.6, B.kapok_leaves, s, 0.4); blob(p, x, y + h + 1, z, 2, 1.5, B.kapok_leaves, s + 1) }
      // vines down the trunk and off the crown
      const w = big ? 1 : 0
      for (const [dx, dz, rot] of [[-1, 0, 3], [w + 1, 0, 1], [0, -1, 2], [0, w + 1, 0]]) if (r.chance(0.6)) { const top = r.range(3, h - 2), len = r.range(3, 9); for (let i = 0; i < len && top - i > 0; i++) p.leaf(x + dx, y + top - i, z + dz, B.vine | rot) }
      break
    }
    case 'jungleshrub': p.wood(x, y, z, B.kapok_log); blob(p, x, y + 1, z, 2.3, 1.5, B.kapok_leaves, s, 0.5); break
    case 'acacia': {
      const h = r.range(3, 5), a = r.int(4), dx = [1, -1, 0, 0][a], dz = [0, 0, 1, -1][a], lean = r.range(1, 3); trunk(p, x, y, z, h, B.acacia_log)
      let X = x, Z = z, Y = y + h
      for (let i = 0; i < lean; i++) { X += dx; Z += dz; p.wood(X, Y, Z, B.acacia_log); Y++ }
      p.wood(X, Y, Z, B.acacia_log)
      const cap = (cx: number, cy: number, cz: number, R: number) => { blob(p, cx, cy, cz, R, 0.9, B.acacia_leaves, s + cy, 0.25); blob(p, cx, cy + 1, cz, R * 0.6, 0.9, B.acacia_leaves, s + cy, 0.25) }
      cap(X, Y, Z, 3.7)
      if (r.chance(0.65)) { let U = x, V = z, W = y + h - 1; for (let i = 0; i < 2; i++) { U -= dx || (i ? 0 : 1); V -= dz || (i ? 0 : 1); W++; p.wood(U, W, V, B.acacia_log) } cap(U, W + 1, V, 2.7) }
      break
    }
    case 'palm': {
      const h = r.range(6, 10), a = r.next() * 6.28, bend = 1 + r.next() * 2.4
      let X = x, Z = z
      for (let i = 0; i < h; i++) { const k = (i / h) ** 2 * bend; X = Math.round(x + Math.cos(a) * k); Z = Math.round(z + Math.sin(a) * k); p.wood(X, y + i, Z, B.palm_log) }
      const Y = y + h, L = B.palm_leaves
      p.leaf(X, Y, Z, L)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { p.leaf(X + dx, Y, Z + dz, L); p.leaf(X + dx * 2, Y, Z + dz * 2, L); p.leaf(X + dx * 3, Y - 1, Z + dz * 3, L); if (r.chance(0.6)) p.leaf(X + dx * 4, Y - 2, Z + dz * 4, L) }
      for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { p.leaf(X + dx, Y, Z + dz, L); p.leaf(X + dx * 2, Y - 1, Z + dz * 2, L); if (r.chance(0.4)) p.leaf(X + dx * 3, Y - 2, Z + dz * 3, L) }
      break
    }
    case 'willow': {
      const h = r.range(5, 7); trunk(p, x, y - 2, z, h + 2, B.oak_log); roots(p, x, y, z, B.oak_log, r, 0.35, 0)
      blob(p, x, y + h, z, 3.7, 1.7, B.oak_leaves, s); blob(p, x, y + h + 1, z, 2.4, 1.3, B.oak_leaves, s + 1)
      for (let i = 0; i < 15; i++) { const a = r.next() * 6.28, d = 2.6 + r.next() * 1.3, vx = Math.round(x + Math.cos(a) * d), vz = Math.round(z + Math.sin(a) * d), len = r.range(1, 4); for (let v = 0; v < len; v++) p.leaf(vx, y + h - 1 - v, vz, v === len - 1 || r.chance(0.3) ? B.vine | (Math.abs(vx - x) > Math.abs(vz - z) ? (vx > x ? 1 : 3) : vz > z ? 0 : 2) : B.oak_leaves) }
      break
    }
    case 'deadtree': { const h = r.range(3, 7); trunk(p, x, y, z, h, B.walnut_log); for (let i = 0; i < 3; i++) { const a = r.next() * 6.28, l = 1.5 + r.next() * 2, by = y + r.range(1, h - 1); limb(p, x, by, z, Math.round(x + Math.cos(a) * l), by + r.range(1, 2), Math.round(z + Math.sin(a) * l), B.walnut_log) } break }
    case 'bush': { const k = B.oak_leaves; p.wood(x, y, z, B.oak_log); blob(p, x, y, z, 1.7 + r.next() * 0.7, 1.4, k, s, 0.5); break }
    case 'log': { const L = t.mat ?? [B.oak_log, B.birch_log, B.pine_log, B.maple_log, B.redwood_log][t.seed % 5], ax = r.chance(0.5), n = r.range(3, 6); for (let i = 0; i < n; i++) { const X = x + (ax ? i : 0), Z = z + (ax ? 0 : i); if (isSoft(p.get(X, y, Z)) && !isSoft(p.get(X, y - 1, Z))) { p.set(X, y, Z, L | (ax ? X_LOG : Z_LOG)); if (r.chance(0.35)) p.leaf(X, y + 1, Z, r.chance(0.5) ? B.mushroom_brown : S('moss_slab')) } } break }
    case 'stump': { const L = t.mat ?? B.oak_log; p.wood(x, y, z, L); if (r.chance(0.3)) p.wood(x, y + 1, z, L); else if (r.chance(0.4)) p.leaf(x, y + 1, z, r.chance(0.5) ? B.mushroom_brown : S('moss_slab')); for (const [dx, dz, a] of [[1, 0, X_LOG], [-1, 0, X_LOG], [0, 1, Z_LOG], [0, -1, Z_LOG]]) if (r.chance(0.2) && !isSoft(p.get(x + dx, y - 1, z + dz))) p.wood(x + dx, y, z + dz, L | a); break }
    case 'driftwood': { const L = r.pick([B.birch_log, B.palm_log, B.oak_log]), ax = r.chance(0.5), n = r.range(2, 5); for (let i = 0; i < n; i++) { const X = x + (ax ? i : 0), Z = z + (ax ? 0 : i); if (isSoft(p.get(X, y, Z)) && !isSoft(p.get(X, y - 1, Z)) && p.get(X, y - 1, Z) !== B.water) p.set(X, y, Z, L | (ax ? X_LOG : Z_LOG)) } if (r.chance(0.6)) p.leaf(x + (ax ? 1 : 0), y + 1, z + (ax ? 0 : 1), B.oak_planks_fence); break }
    case 'rock': { // a stone or two, half sunk into the ground
      const k = t.mat ?? r.pick([B.stone, B.cobble, B.andesite, B.mossy_cobble, B.mossy_cobble]), n = r.range(1, 5), slab = S(k === B.stone ? 'stone_slab' : k === B.andesite ? 'andesite_slab' : k === B.cobble ? 'cobble_slab' : 'mossy_cobble_slab')
      p.set(x, y - 1, z, k); p.set(x, y, z, k)
      for (let i = 0; i < n; i++) { const X = x + r.range(-1, 1), Z = z + r.range(-1, 1); if (isSoft(p.get(X, y, Z)) && !isSoft(p.get(X, y - 1, Z)) && p.get(X, y - 1, Z) !== B.water) p.set(X, y, Z, r.chance(0.45) ? slab : k) }
      if (r.chance(0.25)) p.leaf(x, y + 1, z, slab)
      break
    }
    case 'sandrock': case 'icerock': { // wind-worn blocks, wider in the middle or at the top
      const k = t.mat ?? (t.kind === 'icerock' ? B.packed_ice : B.sandstone), h = r.range(2, 7), R = 1.2 + r.next() * 1.9, waist = r.next(), lx = (r.next() - 0.5) * 0.5, lz = (r.next() - 0.5) * 0.5
      for (let i = -3; i < h; i++) { const e = Math.max(0, i) / h, q = R * (waist < 0.5 ? 0.62 + 0.55 * Math.abs(e - 0.35) : 1.05 - e * 0.5), I = Math.ceil(q) + 1; for (let dz = -I; dz <= I; dz++) for (let dx = -I; dx <= I; dx++) if (Math.hypot(dx - lx * i, dz - lz * i) <= q + 0.3 - hash01(x + dx, z + dz, s + (i >> 1)) * 0.7) p.set(x + dx, y + i, z + dz, k) }
      break
    }
    case 'mound': { const h = r.range(2, 5); for (let i = -1; i < h; i++) { const q = 1.5 * (1 - Math.max(0, i) / h) ** 0.7; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dz) <= q + (hash01(x + dx, z + dz, s) - 0.5) * 0.7) p.set(x + dx, y + i, z + dz, hash01(x + dx + i, z + dz, s) < 0.3 ? B.coarse : B.terra_brown) } p.set(x, y + h - 1, z, B.coarse); break }
    case 'redbush': p.wood(x, y, z, B.maple_log); blob(p, x, y, z, 1.6 + r.next() * 0.6, 1.4, r.chance(0.5) ? B.maple_leaves : B.maple_leaves_gold, s, 0.5); break
    case 'arch': { // a bridge of rock worn through by the wind
      const a = r.next() * 3.14, span = 4 + r.next() * 6, h = r.range(7, 15), R = 1.3 + r.next() * 0.9, C = [B.terra, B.terra_orange, B.terra_red, B.terra_white, B.terra_yellow], n = 40
      for (let i = 0; i <= n; i++) { const e = i / n * 2 - 1, X = x + Math.cos(a) * e * span, Z = z + Math.sin(a) * e * span, Y = y - 4 + (h + 4) * (1 - Math.abs(e) ** 2.6), q = R * (1 + Math.abs(e) * 0.5), I = Math.ceil(q); for (let dy = -I; dy <= I; dy++) for (let dz = -I; dz <= I; dz++) for (let dx = -I; dx <= I; dx++) if (Math.hypot(dx, dy, dz) <= q) { const Yy = Math.round(Y + dy); p.set(Math.round(X + dx), Yy, Math.round(Z + dz), C[hash(Yy >> 1, s, 3) % 5]) } }
      break
    }
    case 'mushroom': {
      const h = r.range(4, 7)
      if (r.chance(0.5)) { for (let dy = 0; dy < 4; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const e = Math.max(Math.abs(dx), Math.abs(dz)); if ((dy === 3 && e < 2) || (dy < 3 && e === 2 && Math.abs(dx) + Math.abs(dz) < 4)) p.leaf(x + dx, y + h - 3 + dy, z + dz, B.mushroom_cap) } }
      else for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) + Math.abs(dz) < 6) p.leaf(x + dx, y + h, z + dz, B.mushroom_cap)
      trunk(p, x, y, z, h, B.mushroom_stem)
      break
    }
    case 'spike': { const big = r.chance(0.16), h = big ? r.range(17, 32) : r.range(5, 12), R = big ? 2.4 + r.next() : 1.6 + r.next() * 1.4; for (let i = -4; i < h; i++) { const q = R * (1 - Math.max(0, i) / h) ** 0.8, I = Math.ceil(q); for (let dz = -I; dz <= I; dz++) for (let dx = -I; dx <= I; dx++) if (Math.hypot(dx, dz) <= q + 0.15 - hash01(x + dx, z + dz, s) * 0.4) p.set(x + dx, y + i, z + dz, B.packed_ice) } break }
    case 'boulder': {
      const R = 1.2 + r.next() * r.next() * 2.4, k = r.pick([B.stone, B.cobble, B.andesite, B.mossy_cobble]), ey = y + R * 0.25
      for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if ((dx / 1.15) ** 2 + ((dy - R * 0.25) * 1.2) ** 2 + dz * dz < R * R * (0.8 + hash01(x + dx, z + dz, s + dy) * 0.35)) p.set(x + dx, Math.round(ey + dy), z + dz, k === B.mossy_cobble && hash01(x + dx, z + dz, dy) < 0.5 ? B.cobble : k)
      break
    }
    case 'hoodoo': { // no two alike: needles, capped columns, stacks, leaning twins and fat stumps
      const C = [B.terra, B.terra_orange, B.terra_red, B.terra_white, B.terra_yellow, B.terra_brown], form = r.int(5), n = form === 3 ? 2 : r.chance(0.25) ? 2 : 1
      for (let k = 0; k < n; k++) {
        const h = form === 0 ? r.range(11, 26) : form === 4 ? r.range(4, 9) : r.range(6, 19), R = form === 0 ? 0.9 + r.next() * 0.8 : form === 4 ? 2.2 + r.next() * 1.8 : 1.2 + r.next() * 1.5, ox = k ? r.pick([-4, -3, 3, 4]) : 0, oz = k ? r.range(-3, 3) : 0, lean = form === 3 ? (r.next() - 0.5) * 0.3 : (r.next() - 0.5) * 0.08, lz = (r.next() - 0.5) * 0.12, cap = form === 1 || form === 2 ? r.range(2, 4) : 0
        for (let i = -4; i < h; i++) {
          const e = Math.max(0, i) / h, q = i >= h - cap ? R * 1.5 : form === 0 ? R * (1.25 - e * 0.95) : form === 2 ? R * (0.62 + 0.5 * hash01(i >> 2, s + k)) : R * (0.78 + 0.32 * hash01(i >> 1, s + k)) * (1 - e * 0.25), I = Math.ceil(q) + 1, c = i >= h - cap ? B.red_sandstone : C[hash((y + i) >> 1, 5, 3) % 6]
          for (let dz = -I; dz <= I; dz++) for (let dx = -I; dx <= I; dx++) if (Math.hypot(dx - lean * i, dz - lz * i) <= q + 0.2) p.set(x + ox + dx, y + i, z + oz + dz, c)
        }
      }
      break
    }
  }
}
/** Sideways reach of the tallest version of each kind. */
export const REACH: Partial<Record<TreeKind, number>> = { bigoak: 9, walnut: 7, bigpine: 6, redwood: 7, maple: 6, goldmaple: 6, cherry: 9, junglebig: 9, acacia: 8, palm: 8, willow: 6, log: 6, spike: 4, boulder: 5, hoodoo: 11, arch: 14, sandrock: 6, icerock: 6, driftwood: 5 }

const SOIL = new Set([B.grass, B.dirt, B.podzol, B.snowy_grass, B.coarse, B.moss, B.mud])
const ANY = new Set<TreeKind>(['spike', 'boulder', 'hoodoo', 'deadtree', 'rock', 'sandrock', 'icerock', 'driftwood', 'arch'])
const WOOD: Partial<Record<TreeKind, string>> = { oak: 'oak', bigoak: 'oak', birch: 'birch', tallbirch: 'birch', walnut: 'walnut', pine: 'pine', snowpine: 'pine', bigpine: 'pine', redwood: 'redwood', maple: 'maple', goldmaple: 'maple', cherry: 'cherry', jungle: 'kapok', junglebig: 'kapok', acacia: 'acacia', willow: 'oak' }
/** Where trees and rocks stand in one column. */
export function scatter(g: Ground, t: Terrain, blocked: (x: number, z: number) => boolean): Plant[] {
  const out: Plant[] = [], X0 = g.cx * CS, Z0 = g.cz * CS, seed = t.def.seed | 0
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const h = hash(X0 + i, Z0 + j, seed + 31), x = i * 4 + (h & 3), z = j * 4 + ((h >> 2) & 3), q = z * 32 + x, m = biomes[g.biome[q]]
    if (!m.density) continue
    const clump = 0.45 + 1.1 * hash01((X0 + x) >> 4, (Z0 + z) >> 4, seed + 3), p = m.density * 0.16 * (m.density > 0.4 ? 0.7 + clump * 0.3 : clump) * t.o.trees
    if (hash01(h, 1) > p) continue
    const y = g.top[q], top = g.blocks[(y << 10) | q]
    let sum = 0, kind = m.trees[0][0]
    for (const k of m.trees) sum += k[1]
    let v = hash01(h, 2) * sum
    for (const k of m.trees) { v -= k[1]; if (v <= 0) { kind = k[0]; break } }
    const rock = ANY.has(kind)
    const sea = g.level[q]
    if (y < sea - (kind === 'willow' ? 2 : 0) || g.steep[q] > (rock ? 5 : 3) || y > WY - 50) continue
    if (y < sea + 1 && rock && kind !== 'boulder') continue
    if (kind === 'rock' && m.key !== 'stony_shore' && !SOIL.has(top) && top !== B.stone && top !== B.sand) continue
    if (!rock && !SOIL.has(top) && !(kind === 'palm' && top === B.sand)) continue
    if (m.key === 'tropical_beach' && y < sea + 1) continue
    if (blocked(X0 + x, Z0 + z)) continue
    const big = REACH[kind] ? 4 : 2.6
    if (!rock && kind !== 'jungleshrub' && kind !== 'bush' && out.some((o) => o.kind !== 'bush' && o.kind !== 'jungleshrub' && Math.hypot(o.x - X0 - x, o.z - Z0 - z) < (REACH[o.kind] ? Math.max(4, big) : big) * (m.density > 2 ? 0.8 : 1))) continue
    out.push({ x: X0 + x, y: y + 1, z: Z0 + z, kind, seed: hash(h, 77), mat: kind === 'log' || kind === 'stump' ? B[(WOOD[m.trees[0][0]] ?? 'oak') + '_log'] : kind === 'sandrock' && m.terrace ? B.red_sandstone : undefined })
  }
  return out.filter((p) => p.kind !== 'deadtree' || (p.seed & 63) < 2 || !BARE.has(biomes[g.biome[((p.z & 31) << 5) | (p.x & 31)]].key))
}
/** Where a dead tree is a rare sight. */
const BARE = new Set(['desert', 'badlands'])

const REEDS = B.reeds
const CORAL = CORALS.map(([k]) => [B[`coral_${k}_block`], B[`coral_${k}`]])
/** Grass, flowers, snow, ice and underground growth for a finished column. */
export function dress(g: Ground, t: Terrain, max: number) {
  const { blocks: b } = g, X0 = g.cx * CS, Z0 = g.cz * CS, seed = t.def.seed | 0, r = new Rng(hash(g.cx, g.cz, seed + 901))
  for (let q = 0; q < 1024; q++) {
    const sea = g.level[q], x = X0 + (q & 31), z = Z0 + (q >> 5), m = biomes[g.biome[q]], y = g.top[q], i = (y << 10) | q, top = b[i], over = b[i + 1024], h = hash(x, z, seed + 55), v = (h & 0xffff) / 65536, w = (h >>> 16) / 65536
    if (over === B.water) {
      if (y < sea - 1 && (top === B.sand || top === B.dirt || top === B.gravel || top === B.mud || top === B.clay)) {
        const bed = m.key === 'coral_reef' ? hash01(x >> 3, z >> 3, seed + 71) : 0
        if (bed && w < (bed > 0.55 ? 0.2 : 0.02) && y < sea - 2) { // heads of coral
          const c = CORAL[hash(x >> 2, z >> 2, seed) & 3], n = 1 + (h >>> 24) % 3
          for (let k = 1; k <= n && y + k < sea; k++) b[i + 1024 * k] = c[0]
          if (y + n + 1 < sea) b[i + 1024 * (n + 1)] = c[1]
          continue
        }
        let k = v
        for (const [s, p] of m.plants) {
          if (!FLUID[s]) continue
          k -= p * (bed && s !== B.seagrass ? (bed > 0.55 ? 1.5 : 0.2) : 1.4)
          if (k > 0) continue
          if (s === B.kelp) { const n = Math.min(sea - y - 1, 2 + Math.floor(w * w * 22)); for (let c = 1; c <= n; c++) b[i + 1024 * c] = s } else { b[i + 1024] = s; if (s === B.seagrass && w < 0.4 && y < sea - 4) b[i + 2048] = s }
          break
        }
      }
      if ((m.key === 'swamp' ? v < 0.05 : m.key === 'lake' && v < 0.03 && y >= sea - 3) && y >= sea - 5) { const l = (sea + 1 << 10) | q; if (!b[l] && b[l - 1024] === B.water) b[l] = B.lily }
      if (m.snow && b[(sea << 10) | q] === B.water && !b[(sea + 1 << 10) | q]) b[(sea << 10) | q] = B.ice
    } else if (!over && y > 40) {
      const soil = SOIL.has(top)
      // reeds at the water's edge
      if (y === sea && !m.snow && (soil || top === B.sand || top === B.redsand) && v < 0.16) {
        const X = q & 31, Z = q >> 5
        if ((X < 31 && b[i + 1] === B.water) || (X > 0 && b[i - 1] === B.water) || (Z < 31 && b[i + 32] === B.water) || (Z > 0 && b[i - 32] === B.water)) { const n = 1 + (h >>> 20) % 3; for (let k = 1; k <= n; k++) if (!b[i + 1024 * k]) b[i + 1024 * k] = REEDS; continue }
      }
      if (m.bloom && soil) { // drifts of the same flower
        const cx = x >> 3, cz = z >> 3, c = hash(cx, cz, seed + 8), near = 1 - Math.hypot((x & 7) - 3.5, (z & 7) - 3.5) / 6
        if ((c & 1023) / 1024 < m.bloom * 0.5 && w < near * Math.min(0.75, 0.3 + m.bloom * 0.2)) { b[i + 1024] = m.flowers[(c >>> 12) % m.flowers.length]; continue }
      }
      let k = v
      for (const [s, p] of m.plants) {
        k -= p
        if (k > 0) continue
        const id = s & ~63
        if (id === B.dead_bush ? top === B.sand || top === B.redsand || top === B.coarse || soil || top === B.ash || top === B.terra : id === B.cactus ? top === B.sand || top === B.redsand : id === B.ash_layer ? top === B.ash || top === B.basalt : id === B.melon ? soil : id === B.pebbles ? true : id === B.shells ? top === B.sand : FLUID[s] ? false : soil && !(m.snow && id !== B.berry_bush)) {
          if (id === B.cactus) { const X = q & 31, Z = q >> 5; if (X > 0 && X < 31 && Z > 0 && Z < 31 && !b[i + 1025] && !b[i + 1023] && !b[i + 1056] && !b[i + 992]) { const n = 1 + (h >>> 20) % 3; for (let c = 1; c <= n; c++) b[i + 1024 * c] = B.cactus } }
          else if (blocks[id >> 6].shape === 'tall') { if (!b[i + 2048]) { b[i + 1024] = id; b[i + 2048] = id | 1 } }
          else b[i + 1024] = id === B.pebbles ? s | ((h >>> 22) & 3) : s
        }
        break
      }
    }
    // Snow settles on whatever is highest.
    if (m.snow || (y > 262 && m.id > 9 && !m.terrace)) {
      let Y = Math.min(WY - 2, max)
      while (Y > sea - 1 && !b[(Y << 10) | q]) Y--
      const s = b[(Y << 10) | q], d = blocks[s >> 6]
      if (s && Y > 40 && d.shape === 'cube' && s !== B.water && s !== B.ice && (m.snow || y > 262 + (h & 15))) { b[(Y + 1 << 10) | q] = S('snow_layer', d.key.includes('leaves') ? 0 : clamp(Math.floor(v * 2.4), 0, 2)); if (s === B.grass) b[(Y << 10) | q] = B.snowy_grass }
    }
  }
  underground(g, t, r)
}
const ROCK = new Set([B.stone, B.duskstone, B.deepslate, B.granite, B.andesite, B.dirt, B.gravel, B.limestone, B.basalt])
/** Every cave belongs to a kind of place: bare rock, dripping stone, warm and green, frozen, or glowing with crystals. */
function underground(g: Ground, t: Terrain, r: Rng) {
  const b = g.blocks, X0 = g.cx * CS, Z0 = g.cz * CS, seed = t.def.seed | 0
  const kind = new Uint8Array(1024)
  for (let q = 0; q < 1024; q++) { const x = X0 + (q & 31), z = Z0 + (q >> 5), v = t.deep(x, z); kind[q] = biomes[g.biome[q]].snow && v > -0.1 ? 3 : v > 0.3 ? 1 : v < -0.36 ? 2 : 0 }
  for (let q = 0; q < 1024; q++) {
    const k = kind[q]
    if (!k) continue
    const x = X0 + (q & 31), z = Z0 + (q >> 5), end = g.top[q] - 9
    let open = !b[(12 << 10) | q]
    for (let y = 13; y < end; y++) {
      const i = (y << 10) | q, s = b[i], air = !s
      if (air === open) continue
      open = air
      const h = hash(x, z, seed + y * 7), v = (h & 0xffff) / 65536
      if (air) { // a floor below, air here
        const f = b[i - 1024]
        if (!ROCK.has(f)) continue
        if (k === 1) { // green
          if (y < 58) continue
          const patch = hash01(x >> 2, z >> 2, seed + (y >> 3)) < 0.75
          if (!patch) continue
          b[i - 1024] = v < 0.08 ? B.clay : B.moss
          if (v > 0.93) b[i] = B.fern; else if (v > 0.86) b[i] = B.tuft; else if (v > 0.855) b[i] = B.orchid; else if (v > 0.835) b[i] = B.mushroom_brown
        } else if (k === 2) { if (v < 0.12) b[i] = B.stalagmite; else if (hash01(x >> 2, z >> 2, y >> 2) < 0.16) b[i - 1024] = B.limestone; else if (v < 0.27) b[i] = B.pebbles | ((h >>> 20) & 3) } else if (v < 0.35) b[i - 1024] = v < 0.12 ? B.snow : B.packed_ice
      } else { // a ceiling here, air below
        if (!ROCK.has(s) || b[i - 1024]) continue
        if (k === 1) { if (y < 60) continue; if (v < 0.3) b[i] = B.moss; if (v < 0.055) { const n = 1 + (h >>> 20) % 6; for (let c = 1; c <= n && !b[i - 1024 * c] && !b[i - 1024 * (c + 1)]; c++) b[i - 1024 * c] = B.glow_vine } }
        else if (k === 2) { if (v < 0.17) b[i - 1024] = B.stalactite } else if (v < 0.12) b[i - 1024] = B.icicle; else if (v < 0.3) b[i] = B.packed_ice
      }
    }
  }
  for (let n = 0; n < 46; n++) {
    const x = r.range(1, 30), z = r.range(1, 30), q = z * 32 + x, hi = g.top[q] - 12
    if (hi < 14) continue
    let y = r.range(11, hi)
    if (b[(y << 10) | q]) continue
    while (y > 11 && !b[(y << 10) | q]) y--
    const f = b[(y << 10) | q], i = (y << 10) | q
    if (!ROCK.has(f)) continue
    const k = r.next(), here = kind[q]
    if (k < 0.16) { const s = r.chance(0.7) ? B.mushroom_brown : B.mushroom_red; for (let c = 0; c < 5; c++) { const X = clamp(x + r.range(-2, 2), 0, 31), Z = clamp(z + r.range(-2, 2), 0, 31), p = (y << 10) | (Z << 5) | X; if (OPAQUE[b[p]] && !b[p + 1024]) b[p + 1024] = s } }
    else if (k < 0.3) { for (let c = 0; c < 26; c++) { const X = clamp(x + r.range(-3, 3), 0, 31), Z = clamp(z + r.range(-3, 3), 0, 31), p = (y << 10) | (Z << 5) | X; if ((b[p] === B.stone || b[p] === B.deepslate || b[p] === B.duskstone) && !b[p + 1024]) b[p] = y > 70 ? B.moss : B.gravel } }
    else if (k < 0.42 && y < 60) { // glowing embers near the deep heat
      for (let c = 0; c < 3; c++) { const X = clamp(x + r.range(-1, 1), 0, 31), Z = clamp(z + r.range(-1, 1), 0, 31), p = (y << 10) | (Z << 5) | X; if (b[p] === B.deepslate || b[p] === B.basalt) b[p] = B.ember }
    } else if (k < 0.5) { for (let c = 0; c < 6; c++) { const X = clamp(x + r.range(-3, 3), 0, 31), Z = clamp(z + r.range(-3, 3), 0, 31), p = (y << 10) | (Z << 5) | X; if (ROCK.has(b[p]) && !b[p + 1024]) b[p + 1024] = B.pebbles | r.int(4) } }
    else if (k < 0.86) pool(b, x, y + 1, z, y < 46 && r.chance(0.6) ? B.lava : B.water)
    else if (k < 0.93) { let Y = y + 1; while (Y < y + 14 && !b[(Y << 10) | q]) Y++; if (Y < y + 14) { const s = here === 2 ? B.limestone : y < 64 ? B.deepslate : B.stone; for (let c = y + 1; c < Y; c++) b[(c << 10) | q] = s; for (const d of [1, -1, 32, -32]) for (const c of [y + 1, Y - 1]) if (!b[(c << 10) | (q + d)]) b[(c << 10) | (q + d)] = s } } // natural pillar
    else if (y < 90) for (let c = 0; c < 4; c++) { const X = clamp(x + r.range(-2, 2), 0, 31), Z = clamp(z + r.range(-2, 2), 0, 31); let Y = y + 1; while (Y < y + 9 && !b[(Y << 10) | (Z << 5) | X]) Y++; if (!b[(Y - 1 << 10) | (Z << 5) | X]) b[(Y - 1 << 10) | (Z << 5) | X] = B.web }
  }
}
const fill = new Int32Array(700)
/** Fills a hollow in a cave floor, if its rim holds within this column. */
function pool(b: Uint16Array, x: number, y: number, z: number, s: number) {
  let n = 0
  const start = (y << 10) | (z << 5) | x
  if (b[start]) return
  const seen = new Set<number>([start])
  fill[n++] = start
  for (let h = 0; h < n; h++) {
    const i = fill[h], X = i & 31, Z = (i >> 5) & 31
    if (X === 0 || X === 31 || Z === 0 || Z === 31) return
    for (const d of [1, -1, 32, -32, -1024]) { const j = i + d; if (seen.has(j) || b[j]) continue; if (n > 420 || j < 5120) return; seen.add(j); fill[n++] = j }
  }
  if (n < 6) return
  for (let h = 0; h < n; h++) b[fill[h]] = s
}
