import { B, blocks, defOf, FLUID, SOLID, stateOf } from '../content/blocks'
import { BatchBuilder, chunkKey, CS, CY, uniformOf, type Batch, type World } from '../engine/world'
import { force, type Burst } from './nuke'
import { worthOf } from './worth'

// What a nuclear blast does to the land, one column of chunks at a time, so that the front can run outwards over it.

/** A blast that has a place. `x`, `y`, `z` is the ground under it. */
export interface Boom extends Burst { x: number; y: number; z: number; seed: number; /** Water runs in up to this height. */ sea: number; /** May it light fires? */ fire: boolean }

const SOFT = new Set(['grass', 'dirt', 'moss', 'podzol', 'coarse', 'mud', 'farmland', 'path', 'snowy_grass', 'ash', 'clay']), BARE = new Set(['sand', 'redsand', 'gravel', 'snow', 'ice', 'packed_ice', 'scorched', 'blast_glass', 'crystal'])
const ROCKY = /^(deep_)?(stone|deepslate|granite|andesite|limestone|sandstone|red_sandstone|basalt|duskstone|bedrock|oil_shale|\w+_ore)$|^terra(_(white|yellow|orange|red|brown))?$|^coral_\w+_block$/
/** What the land is made of: 1 soil, 2 sand and the like, 3 rock. Everything else grew there or was built. */
export const EARTH = new Uint8Array(1024)
for (const b of blocks) if (b.shape === 'cube') EARTH[b.id] = SOFT.has(b.key) ? 1 : BARE.has(b.key) ? 2 : ROCKY.test(b.key) ? 3 : 0
const LEAF = new Uint8Array(1024), LOG = new Uint8Array(1024), PLANT = new Uint8Array(1024)
for (const b of blocks) { if (b.sound === 'leaves' && b.shape === 'cube') LEAF[b.id] = 1; if (b.shape === 'log' && b.key.endsWith('_log')) LOG[b.id] = 1; if (b.sound === 'plant' || b.sound === 'leaves') PLANT[b.id] = 1 }
const ICE = new Set([B.ice >> 6, B.packed_ice >> 6]), GRAVE = B.grave >> 6, OWN = new Set([B.scorched >> 6, B.blast_glass >> 6])
/** What stands even in the middle of it. */
const HARD = 38

const mix = (h: number) => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296 }
/** Chance that is always the same for the same place. */
export const dice = (x: number, y: number, z: number, s: number) => mix(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ s)
/** Smooth hills between 0 and 1. */
function wavy(x: number, z: number, size: number, s: number) { const X = x / size, Z = z / size, i = Math.floor(X), j = Math.floor(Z), a = X - i, b = Z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (dice(i, 0, j, s) * (1 - u) + dice(i + 1, 0, j, s) * u) * (1 - v) + (dice(i, 0, j + 1, s) * (1 - u) + dice(i + 1, 0, j + 1, s) * u) * v }

/** Distance from the middle to the nearest part of a column. */
export function near(b: Boom, cx: number, cz: number) { const dx = Math.max(cx * CS - b.x, 0, b.x - cx * CS - CS), dz = Math.max(cz * CS - b.z, 0, b.z - cz * CS - CS); return Math.hypot(dx, dz) }
/** Columns it reaches, from the middle outwards. */
export function columns(b: Boom): { cx: number; cz: number; d: number }[] {
  const l: { cx: number; cz: number; d: number }[] = [], r = Math.max(b.reach, b.crater * 1.4)
  for (let cx = Math.floor((b.x - r) / CS); cx <= Math.floor((b.x + r) / CS); cx++) for (let cz = Math.floor((b.z - r) / CS); cz <= Math.floor((b.z + r) / CS); cz++) { const d = near(b, cx, cz); if (d <= r) l.push({ cx, cz, d }) }
  return l.sort((p, q) => p.d - q.d)
}
/** Height of the floor of the crater, at a distance that is already uneven. */
export const floorOf = (b: Boom, d: number) => b.y - b.deep * (1 - (d / b.crater) ** 2)
/** The hardest it presses at a distance, for whatever stands there in the open. A blast high up is weaker everywhere. */
export const press = (b: Boom, d: number) => force(b, Math.hypot(d, Math.max(0, b.up - b.reach * 0.45)))

/** Works out what becomes of one column. `kept` says which graves stay. */
export function carve(w: World, b: Boom, cx: number, cz: number, kept: (x: number, y: number, z: number) => boolean = () => false): Batch {
  const out = new BatchBuilder(w), ch: Uint16Array[] = [], mods: (ReturnType<World['mods']['get']>)[] = [], S = b.seed; let high = 0
  for (let y = 0; y < CY; y++) { ch.push(w.chunk(chunkKey(cx, y, cz))); mods.push(w.mods.get(chunkKey(cx, y, cz))); if (uniformOf(ch[y]) !== 0) high = y * CS + CS - 1 }
  const at = (i: number, y: number) => ch[y >> 5][((y & 31) << 10) | i], glass = b.crater * 0.5, fires = b.fire ? 0.012 : 0
  for (let i = 0; i < 1024; i++) {
    const x = cx * CS + (i & 31), z = cz * CS + (i >> 5), dx = x + 0.5 - b.x, dz = z + 0.5 - b.z, d = Math.hypot(dx, dz); if (d > b.reach && d > b.crater * 1.5) continue
    const rough = 1 + (wavy(x, z, 11, S) - 0.5) * 0.22, dc = d * rough, F = press(b, d * (1 + (wavy(x, z, 7, S + 1) - 0.5) * 0.16)), s = d / b.reach, hole = b.crater > 2 && dc < b.crater, floor = hole ? Math.max(4, Math.round(floorOf(b, dc) + (wavy(x, z, 5, S + 2) - 0.5) * 2)) : 0
    let y = high; while (y > 0 && !at(i, y)) y--; if (y <= 0) continue
    let e = 1, earth = 0, fell = 0, logs = 0, ground = -1, wet = false, dug = false
    for (; y > 3; y--) {
      const v = at(i, y); if (!v) continue; const id = v >> 6
      if (FLUID[v]) {
        if (hole && y > floor) { out.set(x, y, z, y <= b.sea ? B.water : 0); dug = true } else if (b.crater > 2 && dc < b.crater * 1.2 && !b.sea) out.set(x, y, z, 0); else { wet = true; e *= 0.8 }
        continue
      }
      const res = worthOf(v).res; if (res > 1e8 || (id === GRAVE && kept(x, y, z))) continue
      const put = EARTH[id] && !OWN.has(id) && (mods[y >> 5]?.get(((y & 31) << 10) | i) ?? -1) > 0, land = EARTH[id] && !put
      // The hole itself: nothing is left of what was there.
      if (hole && y > floor) { if (res >= HARD && dc > b.crater * 0.35) { e *= 0.5; continue } out.set(x, y, z, y <= b.sea ? B.water : 0); dug = true; continue }
      if (hole && !earth && !wet) {
        // The floor: melted to glass in the middle, burned earth farther out.
        const g = wavy(x, z, 6, S + 3), deep = 2 + (g > 0.5 ? 1 : 0); if (y > floor - deep && land) { out.set(x, y, z, y === floor && dc < glass * (0.7 + g * 0.7) ? B.blast_glass : B.scorched); ground = Math.max(ground, y); if (y > floor - deep + 1) continue }
      }
      if (land) {
        if (!earth) { ground = Math.max(ground, y); if (!hole && !wet) top(x, y, z, id, s, dc) }
        earth++; e *= 0.5; if (earth > 7 && (!hole || y < floor - 9)) break; continue
      }
      if (F <= 0) continue
      const clump = 0.62 + 0.76 * dice(x >> 1, y >> 1, z >> 1, S + 4), power = F * e * clump
      if (PLANT[id] && !LEAF[id]) { if (!wet && s < 0.88 && power > 0) out.set(x, y, z, 0); continue }
      if (ICE.has(id)) { if (s < 0.55) out.set(x, y, z, B.water); continue }
      if (res < power) { out.set(x, y, z, 0); if (LOG[id]) logs++; else if (res >= 2) fell++; e *= 0.985; continue }
      e *= res >= 4 ? 0.72 : res >= 2 ? 0.86 : 0.97
    }
    if (hole && !dug && ground < 0) { /* a cave right below */ if (floor > 4) { out.set(x, floor, z, B.scorched); out.set(x, floor - 1, z, B.scorched); ground = floor } }
    else if (hole && ground < floor - 1 && ground >= 0 && !wet) { out.set(x, floor, z, dc < glass ? B.blast_glass : B.scorched); out.set(x, floor - 1, z, B.scorched); ground = floor }
    if (ground < 0 || wet) continue
    // Earth thrown out of the hole lies around it in a ring.
    const out1 = b.crater > 2 ? (dc - b.crater) / (b.crater * 0.42) : 1, free = (q: number) => { const u = out.get(x, q, z), v = u >= 0 ? u : at(i, q); return !v || PLANT[v >> 6] || defOf(v).shape === 'layer' }
    if (out1 >= 0 && out1 < 1) { const h = Math.round(b.crater * 0.11 * (1 - out1) ** 1.4 * (0.55 + wavy(x, z, 4, S + 5) * 0.9)); for (let q = 1; q <= h && free(ground + q); q++) out.set(x, ground + q, z, dice(x, q, z, S) < 0.12 ? B.cobble : B.scorched); if (h > 0) continue }
    // What fell down lies about, and trees lie the way the wind went.
    const r = dice(x, 0, z, S + 6)
    if (fell > 2 && s > 0.12 && r < Math.min(0.5, fell * 0.05)) { const h = fell > 9 && r < 0.12 ? 2 : 1; for (let q = 1; q <= h && free(ground + q); q++) out.set(x, ground + q, z, r * 97 % 1 < 0.6 ? B.gravel : B.cobble) }
    else if (logs > 2 && s > 0.3 && r < 0.6) lay(x, ground, z, dx / d, dz / d, Math.min(6, logs))
    else if (fires && !hole && s > 0.12 && s < 0.84 && r < fires * (logs || fell ? 4 : 1) && free(ground + 1)) out.set(x, ground + 1, z, B.fire)
    else if (!hole && s < 0.5 && r > 0.985 && free(ground + 1)) out.set(x, ground + 1, z, B.ash_layer)
  }
  return out.build(w)

  /** The skin of the land is burned. */
  function top(x: number, y: number, z: number, id: number, s: number, dc: number) {
    const k = EARTH[id], r = dice(x, 3, z, S + 7), n = wavy(x, z, 9, S + 8); if (s > 0.86 || b.force < 0.5 && s > 0.35) return
    if (k === 1) { const p = s < 0.3 ? 1 : 1.45 - s * 1.7; if (r * 0.45 + n * 0.55 < p) out.set(x, y, z, s < 0.34 + n * 0.16 ? B.scorched : r < 0.5 ? B.coarse : B.dirt) }
    else if (k === 2 && ICE.has(id)) { if (s < 0.55) out.set(x, y, z, B.water) }
    else if (k === 2 && id === B.snow >> 6) { if (s < 0.7) out.set(x, y, z, 0) }
    else if (dc < b.crater * 1.7 && r * 0.5 + n * 0.5 < 0.62) out.set(x, y, z, k === 2 && r < 0.3 ? B.blast_glass : B.scorched)
  }
  /** A tree that lies on the ground, with its top away from the blast. */
  function lay(x: number, y: number, z: number, ux: number, uz: number, n: number) {
    const along = Math.abs(ux) > Math.abs(uz), log = stateOf(B.oak_log >> 6, along ? 1 : 2); let last = y
    for (let k = 1; k <= n; k++) {
      const X = Math.floor(x + 0.5 + ux * k), Z = Math.floor(z + 0.5 + uz * k); if (X >> 5 !== cx || Z >> 5 !== cz) return
      const i = ((Z & 31) << 5) | (X & 31), g = (q: number) => { const u = out.get(X, q, Z); return u >= 0 ? u : at(i, q) }; let h = last + 2; while (h > last - 3 && !SOLID[g(h)]) h--
      if (h <= last - 3 || h >= last + 2 || !EARTH[g(h) >> 6] || SOLID[g(h + 1)] || FLUID[g(h + 1)]) return
      out.set(X, h + 1, Z, log); last = h
    }
  }
}
/** Takes a look around the edge: is this the sea or a lake? Then the height of the water, else 0. */
export function seaAt(w: World, x: number, z: number, r: number): number {
  let n = 0, y = 0
  for (let a = 0; a < 16; a++) { const X = Math.floor(x + Math.cos(a / 2.546) * r), Z = Math.floor(z + Math.sin(a / 2.546) * r), t = topOf(w, X, Z, true); if (t.wet) { n++; y = Math.max(y, t.y) } }
  return n >= 8 ? y : 0
}
/** The ground at a place, below trees and houses, loaded or not. With `water`, the surface of water counts as well. */
export function topOf(w: World, x: number, z: number, water = false): { y: number; wet: boolean } {
  const i = ((z & 31) << 5) | (x & 31), cx = x >> 5, cz = z >> 5
  for (let c = CY - 1; c >= 0; c--) { const a = w.chunk(chunkKey(cx, c, cz)); if (uniformOf(a) === 0) continue; for (let y = 31; y >= 0; y--) { const v = a[(y << 10) | i]; if (!v) continue; if (FLUID[v]) { if (water) return { y: c * CS + y, wet: true }; continue } if (EARTH[v >> 6]) return { y: c * CS + y, wet: false } } }
  return { y: 0, wet: false }
}
