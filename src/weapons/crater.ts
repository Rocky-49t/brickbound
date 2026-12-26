import { B, blocks, defOf, FLUID, SOLID, stateOf } from '../content/blocks'
import { BatchBuilder, chunkKey, CS, CY, uniformOf, type Batch, type World } from '../engine/world'
import { force, type Burst } from './nuke'
import { worthOf } from './worth'

// What a nuclear blast does to the land, one column of chunks at a time, so that the front can run outwards over it.

/** A blast that has a place. `x`, `y`, `z` is the ground under it. */
export interface Boom extends Burst { x: number; y: number; z: number; seed: number; /** Water runs in up to this height. */ sea: number; /** May it light fires? */ fire: boolean; /** The land as it was right before. */ land?: Relief; /** What stands between the blast and the land behind it. */ sky?: Float32Array }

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

// ------------------------------------------------------------ the shape of the land
/** Heights of the ground around a blast, one for every few blocks: as they were, and with everything steep smoothed away. */
export interface Relief { x: number; z: number; n: number; raw: Float32Array; soft: Float32Array; /** As it would lie if every cliff had slid down until loose earth holds. */ slid: Float32Array; /** The ground right below the blast. */ mid: number }
const STEP = 4
const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }, blend = (a: number, b: number, t: number) => a + (b - a) * t
/** Looks at the land before anything happens to it, since each column needs to know what its neighbors were like. */
export function survey(w: World, b: Boom): Relief {
  const r = b.crater * 1.7 + 12, n = Math.ceil((r * 2) / STEP) + 1, x = Math.floor(b.x - r), z = Math.floor(b.z - r), raw = new Float32Array(n * n), mid = topOf(w, Math.floor(b.x), Math.floor(b.z)).y || b.y
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) raw[j * n + i] = topOf(w, x + i * STEP, z + j * STEP).y || mid
  let soft = raw; const k = Math.max(1, Math.round((b.crater * 0.3) / STEP)), at = (q: number) => Math.max(0, Math.min(n - 1, q))
  for (const side of [1, n, 1, n]) { const to = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let t = 0; for (let o = -k; o <= k; o++) t += side === 1 ? soft[j * n + at(i + o)] : soft[at(j + o) * n + i]; to[j * n + i] = t / (k * 2 + 1) } soft = to }
  const slid = raw.slice(), fall = (k: number, i: number, j: number, far: number) => { if (i >= 0 && j >= 0 && i < n && j < n) slid[k] = Math.min(slid[k], slid[j * n + i] + STEP * far) }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; fall(k, i - 1, j, 1); fall(k, i, j - 1, 1); fall(k, i - 1, j - 1, 1.4); fall(k, i + 1, j - 1, 1.4) }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; fall(k, i + 1, j, 1); fall(k, i, j + 1, 1); fall(k, i + 1, j + 1, 1.4); fall(k, i - 1, j + 1, 1.4) }
  return { x, z, n, raw, soft, slid, mid }
}
/** A height between those that were measured. */
function lie(l: Relief, h: Float32Array, x: number, z: number) {
  const u = Math.max(0, Math.min(l.n - 1.001, (x - l.x) / STEP)), v = Math.max(0, Math.min(l.n - 1.001, (z - l.z) / STEP)), i = Math.floor(u), j = Math.floor(v), a = u - i, c = v - j, k = j * l.n + i
  return blend(blend(h[k], h[k + 1], a), blend(h[k + l.n], h[k + l.n + 1], a), c)
}
/** How much of the blast's depth is left here: less if it went off above deep water or on a tower. */
const depth = (b: Boom, l: Relief) => b.deep * (1 - Math.min(0.85, Math.max(0, b.y - l.mid - 1) / (b.deep * 1.8 + 1)))
/** Distance from the middle as the blast feels it. Hills hold it back, and where the land falls away it reaches a little farther. */
export function reachOf(b: Boom, l: Relief, x: number, z: number) {
  const d = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z), dh = lie(l, l.soft, x, z) - l.mid, S = b.seed, lobes = (wavy(x, z, 11, S) - 0.5) * 0.2 + (wavy(x, z, Math.max(9, b.crater * 0.55), S + 10) - 0.5) * 0.34 * ease(0.2, 0.7, d / b.crater)
  return Math.hypot(d * (1 + lobes), dh * (dh > 0 ? 0.85 : 0.6)) * (dh < 0 ? 1 - 0.16 * Math.min(1, -dh / b.crater) : 1)
}
/** Height of the floor of the crater at a place where the ground was at `was`. In the middle it is a bowl. Towards the rim it follows the land, uphill and downhill, until it meets it. */
export function floorOf(b: Boom, l: Relief, x: number, z: number, was: number, dc: number) {
  const k = dc / b.crater, D = depth(b, l); was = Math.min(was, blend(lie(l, l.slid, x, z), was, ease(0.8, 1, k))); const soft = lie(l, l.soft, x, z), mid = Math.min(l.mid, lie(l, l.soft, b.x, b.z)), bowl = blend(blend(mid, soft, ease(0, 0.75, k)), was, ease(0.5, 1, k)) - D * (1 - k * k) // the edge of a cliff gives way to the open side
  let y = Math.min(bowl, was - D * 0.55 * (1 - k * k)); const wall = ease(0.45, 0.6, k) * (1 - ease(0.85, 1, k)); if (wall > 0) y = blend(y, Math.round(y / 4) * 4, wall * 0.6) // steps where the walls slid down
  return y + (wavy(x, z, 5, b.seed + 2) - 0.5) * 2 * (1 - k)
}
// Behind a hill one is better off. The sky is split into directions, and each of them remembers how high the land stood, going outwards.
const WAYS = 256, RING = 8, rings = (b: Boom) => Math.ceil(b.reach / RING) + 2
/** Where the light comes from: the ball of fire stands well above the ground. */
const lamp = (b: Boom) => b.y + Math.max(0, b.up) + b.reach * 0.1
const wayOf = (dx: number, dz: number) => ((Math.atan2(dz, dx) / (Math.PI * 2)) * WAYS + WAYS) % WAYS
/** The hardest it presses at a distance, for whatever stands there in the open. A blast high up is weaker everywhere. */
export const press = (b: Boom, d: number) => force(b, Math.hypot(d, Math.max(0, b.up - b.reach * 0.45)))

/** Works out what becomes of one column. `kept` says which graves stay. */
export function carve(w: World, b: Boom, cx: number, cz: number, kept: (x: number, y: number, z: number) => boolean = () => false): Batch {
  const out = new BatchBuilder(w), ch: Uint16Array[] = [], mods: (ReturnType<World['mods']['get']>)[] = [], S = b.seed; let high = 0
  for (let y = 0; y < CY; y++) { ch.push(w.chunk(chunkKey(cx, y, cz))); mods.push(w.mods.get(chunkKey(cx, y, cz))); if (uniformOf(ch[y]) !== 0) high = y * CS + CS - 1 }
  const at = (i: number, y: number) => ch[y >> 5][((y & 31) << 10) | i], glass = b.crater * 0.5, fires = b.fire ? 0.012 : 0, L = (b.land ??= survey(w, b)), digs = b.crater > 2
  // How high the ground is everywhere here, and what that hides from the blast.
  const was = new Int16Array(1024).fill(-1), sky = (b.sky ??= new Float32Array(WAYS * rings(b)).fill(-1e6)), eye = lamp(b)
  for (let i = 0; i < 1024; i++) {
    let y = high; while (y > 0 && !EARTH[at(i, y) >> 6]) y--; if (y <= 0) continue; was[i] = y
    const dx = cx * CS + (i & 31) + 0.5 - b.x, dz = cz * CS + (i >> 5) + 0.5 - b.z, d = Math.hypot(dx, dz); if (d < b.crater * 0.9 || d < 6 || d > b.reach) continue
    const a = wayOf(dx, dz), wide = Math.min(3, (0.6 / d) * (WAYS / 6.2832)), q = Math.floor(d / RING) * WAYS, up = (y - eye) / d; for (let k = Math.floor(a - wide); k <= Math.floor(a + wide); k++) { const o = q + ((k + WAYS) % WAYS); if (up > sky[o]) sky[o] = up }
  }
  // The floor of the hole, for all of it at once: how steep it is decides how far down its face is burned.
  const far = new Float32Array(1024).fill(1e6), bottom = new Int16Array(1024).fill(-1)
  if (digs && near(b, cx, cz) < b.crater * 1.7) for (let i = 0; i < 1024; i++) {
    const x = cx * CS + (i & 31), z = cz * CS + (i >> 5), d = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z); far[i] = d < b.crater * 1.7 ? reachOf(b, L, x, z) : d
    if (far[i] < b.crater) bottom[i] = Math.max(4, Math.round(floorOf(b, L, x, z, was[i] > 0 ? was[i] : L.mid, far[i])))
  }
  const drop = (i: number) => { let m = 0; for (const o of [(i & 31) < 31 ? 1 : 0, (i & 31) > 0 ? -1 : 0, i < 992 ? 32 : 0, i > 31 ? -32 : 0]) if (bottom[i + o] >= 0) m = Math.max(m, Math.abs(bottom[i] - bottom[i + o])); return m }
  /** 0 in full view of the blast, 1 deep in the shadow of a hill. */
  const shade = (dx: number, dz: number, d: number, y: number) => { let m = -1e6; const a = Math.floor(wayOf(dx, dz)); for (let q = Math.floor(d / RING) - 2; q >= 0; q--) m = Math.max(m, sky[q * WAYS + a]); return m < -1e5 ? 0 : ease(0, 14, m * d + eye - y - 3) }
  for (let i = 0; i < 1024; i++) {
    const x = cx * CS + (i & 31), z = cz * CS + (i >> 5), dx = x + 0.5 - b.x, dz = z + 0.5 - b.z, d = Math.hypot(dx, dz); if (d > b.reach && d > b.crater * 1.6) continue
    const dc = far[i], hid = d > b.crater && was[i] > 0 ? shade(dx, dz, d, was[i]) : 0, F = press(b, d * (1 + (wavy(x, z, 7, S + 1) - 0.5) * 0.16)) * (1 - 0.7 * hid), s = d / b.reach + hid * 0.3, hole = bottom[i] >= 0, floor = hole ? bottom[i] : 0, face = hole ? Math.min(40, drop(i)) : 0
    let y = high; while (y > 0 && !at(i, y)) y--; if (y <= 0) continue
    let e = 1, earth = 0, fell = 0, logs = 0, ground = -1, bed = -1, wet = false
    for (; y > 3; y--) {
      const v = at(i, y); if (!v) continue; const id = v >> 6
      if (FLUID[v]) {
        if (hole && y > floor) { out.set(x, y, z, y <= b.sea ? B.water : 0) } else if (digs && dc < b.crater * 1.2 && !b.sea) out.set(x, y, z, 0); else { wet = true; e *= 0.8 }
        continue
      }
      const res = worthOf(v).res; if (res > 1e8 || (id === GRAVE && kept(x, y, z))) continue
      const put = EARTH[id] && !OWN.has(id) && (mods[y >> 5]?.get(((y & 31) << 10) | i) ?? -1) > 0, land = EARTH[id] && !put
      // The hole itself: nothing is left of what was there.
      if (hole && y > floor) { if (res >= HARD && dc > b.crater * 0.35) { e *= 0.5; continue } out.set(x, y, z, y <= b.sea ? B.water : 0); continue }
      if (hole && !earth && !wet) {
        // The floor: melted to glass in the middle, burned earth farther out. Where there was a cave below, that is open now, and its floor is the floor.
        const g = wavy(x, z, 6, S + 3), deep = 2 + face + (g > 0.5 ? 1 : 0); if (land && bed < 0) bed = y
        if (land && y > bed - deep) { out.set(x, y, z, y === bed && bed > floor - 3 && dc < glass * (0.7 + g * 0.7) ? B.blast_glass : B.scorched); ground = Math.max(ground, y); if (y > bed - deep + 1) continue }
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
    // The water around it runs in, also where there was only air before.
    if (hole && b.sea) for (let q = Math.max(floor, bed) + 1; q <= b.sea; q++) if (!(out.get(x, q, z) >= 0 ? out.get(x, q, z) : at(i, q))) out.set(x, q, z, B.water)
    if (ground < 0 || wet || (hole && ground < b.sea)) continue
    // Earth thrown out of the hole lies around it in a ring.
    // It flies in streaks, more of it goes downhill, and little stays on a slope that is steep.
    const ray = digs && dc < b.crater * 2 ? wavy((dx / d) * 40, (dz / d) * 40, 7, S + 9) : 0, out1 = digs ? (dc - b.crater) / (b.crater * (0.26 + 0.34 * ray)) : 1, free = (q: number) => { const u = out.get(x, q, z), v = u >= 0 ? u : at(i, q); return !v || PLANT[v >> 6] || defOf(v).shape === 'layer' }
    if (out1 >= 0 && out1 < 1) { const dh = (was[i] - L.mid) / b.crater, steep = Math.hypot(lie(L, L.raw, x + 3, z) - lie(L, L.raw, x - 3, z), lie(L, L.raw, x, z + 3) - lie(L, L.raw, x, z - 3)) / 6, h = Math.round(b.crater * 0.11 * (1 - out1) ** 1.4 * (0.55 + wavy(x, z, 4, S + 5) * 0.9) * (0.7 + 0.6 * ray) * (dh > 0 ? Math.max(0.35, 1 - dh) : 1 + Math.min(0.4, -dh)) * (1 - ease(0.6, 1.6, steep) * 0.85)); for (let q = 1; q <= h && free(ground + q); q++) out.set(x, ground + q, z, dice(x, q, z, S) < 0.12 ? B.cobble : B.scorched); if (h > 0) continue }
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
/** Takes a look around the edge: does a sea, a lake or a river run in? Then the height that the water will have inside, else 0. It never stands higher than the lowest land around it. */
export function seaAt(w: World, x: number, z: number, r: number): number {
  const wet: number[] = [], dry: number[] = []
  for (let a = 0; a < 48; a++) { const X = Math.floor(x + Math.cos((a / 24) * Math.PI) * r), Z = Math.floor(z + Math.sin((a / 24) * Math.PI) * r), t = topOf(w, X, Z, true); if (t.wet) wet.push(t.y); else if (t.y) dry.push(t.y) }
  if (wet.length < 2) return 0; wet.sort((p, q) => p - q); dry.sort((p, q) => p - q); return Math.min(wet[0], dry[Math.min(1, dry.length - 1)] ?? 1e6)
}
/** The ground at a place, below trees and houses, loaded or not. With `water`, the surface of water counts as well. */
export function topOf(w: World, x: number, z: number, water = false): { y: number; wet: boolean } {
  const i = ((z & 31) << 5) | (x & 31), cx = x >> 5, cz = z >> 5
  for (let c = CY - 1; c >= 0; c--) { const a = w.chunk(chunkKey(cx, c, cz)); if (uniformOf(a) === 0) continue; for (let y = 31; y >= 0; y--) { const v = a[(y << 10) | i]; if (!v) continue; if (FLUID[v]) { if (water) return { y: c * CS + y, wet: true }; continue } if (EARTH[v >> 6]) return { y: c * CS + y, wet: false } } }
  return { y: 0, wet: false }
}
