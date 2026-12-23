import { B, S } from '../../content/blocks'
import { hash01, Rng } from './noise'
import { Op, Site } from './site'
import type { Structure } from './structures'
import type { Terrain } from './terrain'

// Old halls under the ground. Each has a theme, a main room, a few side rooms and, nearly always, a way in from a cave.
type Mat = () => number
interface Theme { key: string; wall: (r: Rng) => number; floor: (r: Rng) => number; trim: number; post: number; light: number; form: 'box' | 'round' | 'cross' | 'eight'; w: [number, number]; d: [number, number]; h: [number, number]; cage: number }
const pick = (...a: number[]) => (r: Rng) => a[r.int(a.length)]
const THEMES: Theme[] = [
  { key: 'crypt', wall: pick(B.stone_brick, B.stone_brick, B.cracked_brick, B.mossy_brick), floor: pick(B.stone_brick, B.cobble, B.cracked_brick), trim: B.chiseled, post: B.stone_brick, light: B.hand_lantern, form: 'cross', w: [7, 9], d: [8, 11], h: [5, 6], cage: 1 },
  { key: 'cistern', wall: pick(B.mossy_brick, B.mossy_brick, B.stone_brick, B.mossy_cobble), floor: pick(B.mossy_brick, B.stone_brick), trim: B.chiseled, post: B.mossy_brick, light: B.hand_lantern, form: 'round', w: [7, 9], d: [7, 9], h: [6, 8], cage: 0 },
  { key: 'prison', wall: pick(B.deep_cobble, B.deep_brick, B.deep_brick, B.cobble), floor: pick(B.deep_cobble, B.deepslate, B.deep_cobble), trim: B.deep_brick, post: B.deep_brick, light: B.torch, form: 'box', w: [6, 6], d: [8, 12], h: [4, 4], cage: 0 },
  { key: 'forge', wall: pick(B.deep_brick, B.deep_brick, B.basalt, B.brick), floor: pick(B.deep_brick, B.deep_cobble, B.basalt), trim: B.steel, post: B.basalt, light: B.lantern, form: 'eight', w: [7, 8], d: [7, 9], h: [6, 7], cage: 0 },
  { key: 'archive', wall: pick(B.slate_brick, B.slate_brick, B.slate), floor: pick(B.tile_check, B.tile_check, B.tile_check, B.slate_brick), trim: B.marble, post: B.marble, light: B.hand_lantern, form: 'box', w: [6, 7], d: [7, 10], h: [7, 8], cage: 1 },
  { key: 'garden', wall: pick(B.mossy_cobble, B.mossy_cobble, B.cobble, B.moss), floor: pick(B.moss, B.moss, B.moss, B.mossy_cobble, B.dirt), trim: B.limestone, post: B.limestone, light: B.lantern, form: 'round', w: [7, 9], d: [7, 9], h: [7, 9], cage: 2 },
  { key: 'pit', wall: pick(B.cobble, B.stone_brick, B.mossy_cobble, B.cracked_brick), floor: pick(B.cobble, B.gravel, B.stone_brick), trim: B.red_sandstone, post: B.stone_brick, light: B.torch, form: 'eight', w: [8, 9], d: [8, 9], h: [6, 7], cage: 0 },
]
const inside = (f: Theme['form'], x: number, z: number, w: number, d: number) => {
  x = Math.abs(x); z = Math.abs(z)
  if (x > w || z > d) return false
  if (f === 'box') return true
  if (f === 'round') return (x / (w + 0.45)) ** 2 + (z / (d + 0.45)) ** 2 < 1
  if (f === 'cross') return x <= w >> 1 || z <= d >> 1
  return x + z <= w + d - 3
}

/** How much of a box is surrounded by rock, 0–1. */
function buried(t: Terrain, x: number, y: number, z: number, w: number, d: number, h: number) {
  let n = 0, ok = 0
  for (let j = -1; j <= h; j += Math.max(2, h >> 1)) for (let i = -w - 1; i <= w + 1; i += Math.max(2, w >> 1)) for (let k = -d - 1; k <= d + 1; k += Math.max(2, d >> 1)) { n++; if (t.cave(x + i, y + j, z + k) < 0.005) ok++ }
  return ok / n
}

/** Plans and draws one hall. False when the rock here is too broken to hold it. */
export function hall(s: Structure, t: Terrain, x0: number, z0: number, top: number, r: Rng, chestOf: { hall: number; vault: number }): boolean {
  if (r.chance(0.2)) return burrow(s, t, x0, z0, top, r, chestOf.hall)
  const roof = Math.min(112, top - 22)
  if (roof < 24) return false
  const T = THEMES[r.int(THEMES.length)], w = r.range(...T.w), d = r.range(...T.d), h = r.range(...T.h)
  let x = x0, y = 0, z = z0, good = false
  for (let i = 0; i < 7 && !good; i++) { x = x0 + r.range(-14, 14); z = z0 + r.range(-14, 14); y = T.key === 'forge' ? r.range(16, Math.min(44, roof)) : r.range(20, roof); good = buried(t, x, y, z, w, d, h) > 0.9 }
  if (!good) return false
  // The way in: the nearest cave in one of the four directions
  let door = -1, reach = 99
  for (let a = 0; a < 4; a++) { const q = new Site(s.rec, x, y, z, a), from = (a & 1 ? w : d) + 2; for (let i = from; i < from + 38 && i < reach; i++) { const [X, Z] = q.world(0, i); if (t.cave(X, y + 1, Z) > 0.012) { reach = i; door = a; break } } }
  if (door < 0 && r.chance(0.8)) return false
  s.x = x; s.y = y; s.z = z
  const at = new Site(s.rec, x, y, z, 0), M: Mat = () => T.wall(r), F: Mat = () => T.floor(r)
  room(at, T, w, d, h, M, F)
  // Side rooms first, so that the main room's furniture stays on top.
  let rooms = 0
  for (let a = 0; a < 4; a++) {
    const q = new Site(s.rec, x, y, z, a), edge = (a & 1 ? w : d) + 1
    if (a === door) { way(q, edge, reach, M, F, r); continue }
    if (rooms > 2 || !r.chance(rooms ? 0.62 : 0.95)) continue
    const len = r.range(5, 11), dy = r.pick([0, 0, 3, -3]), [X, Z] = q.world(0, edge + len + 3)
    if (y + dy < 14 || buried(t, X, y + dy, Z, 4, 4, 4) < 0.85) continue
    passage(q, edge, len, dy, M, F, T, r)
    const [cx, cz] = q.world(0, edge + len + 4); side(new Site(s.rec, cx, y + dy, cz, a), rooms === 0 ? 0 : r.range(1, 5), T, M, F, r, chestOf); rooms++
  }
  furnish(at, T, w, d, h, r, chestOf.hall, M)
  return true
}

function room(s: Site, T: Theme, w: number, d: number, h: number, M: Mat, F: Mat) {
  const f = T.form, dome = f === 'round'
  for (let x = -w - 1; x <= w + 1; x++) for (let z = -d - 1; z <= d + 1; z++) {
    const here = inside(f, x, z, w, d)
    if (!here) { let near = false; for (let i = -1; i < 2 && !near; i++) for (let j = -1; j < 2; j++) if (inside(f, x + i, z + j, w, d)) { near = true; break } if (near) for (let y = -1; y <= h; y++) s.put(x, y, z, M()); continue }
    const lid = dome ? h - Math.floor(((x / w) ** 2 + (z / d) ** 2) * 2.6) : h
    s.put(x, -1, z, F()); for (let y = 0; y < lid; y++) s.put(x, y, z, 0); for (let y = lid; y <= h; y++) s.put(x, y, z, M())
  }
}
/** A brick corridor, three wide, that may climb or go down by a few steps. */
function passage(s: Site, from: number, len: number, dy: number, M: Mat, F: Mat, T: Theme, r: Rng) {
  const sg = Math.sign(dy)
  for (let i = 0; i <= len; i++) {
    const k = Math.max(0, Math.min(Math.abs(dy), i - 1)), y = k * sg, z = from + i, step = i > 1 && i - 1 <= Math.abs(dy)
    for (let x = -2; x <= 2; x++) for (let q = -2; q <= 4; q++) { const wall = Math.abs(x) === 2 || q === -2 || q === 4 || q === -1; if (!wall) s.put(x, y + q, z, 0); else if (!(i === 0 && q >= 0 && q < 3 && Math.abs(x) < 2)) s.put(x, y + q, z, q < 0 ? F() : r.chance(0.94) ? M() : B.gravel) }
    s.put(-1, y + 3, z, M()); s.put(1, y + 3, z, M())
    if (step) for (let x = -1; x <= 1; x++) s.put(x, y - (sg > 0 ? 1 : 0), z, S('cobble_stairs', sg > 0 ? 0 : 2))
    if (i % 5 === 3 && r.chance(0.6)) s.put(-1, y + 2, z, S('torch', 4))
    if (r.chance(0.12)) s.put(r.range(-1, 1), y + 2, z, B.web)
  }
  void T
}
/** Bricks give way to bare rock on the way out to a cave. */
function way(s: Site, from: number, to: number, M: Mat, F: Mat, r: Rng) {
  for (let z = from; z <= to + 2; z++) {
    const k = (z - from) / Math.max(1, to - from)
    for (let x = -1; x <= 1; x++) for (let y = 0; y < (Math.abs(x) === 1 && k > 0.35 ? 2 + r.int(2) : 3); y++) s.put(x, y, z, 0, k < 0.35 ? Op.Set : Op.Dig)
    if (k < 0.5) for (let x = -2; x <= 2; x++) for (let y = -1; y <= 3; y++) if ((Math.abs(x) === 2 || y === -1 || y === 3) && r.chance(1 - k * 1.7)) s.put(x, y, z, y < 0 ? F() : M())
    if (r.chance(0.22)) s.put(r.range(-1, 1), 0, z, r.chance(0.6) ? B.pebbles | r.int(4) : B.gravel, Op.Soft)
    if (z === from + 1) s.put(1, 1, z, S('torch', 2))
  }
}
/** Small rooms off the main one: 0 treasure, 1 store, 2 fallen in, 3 shrine, 4 cell, 5 bones. */
function side(s: Site, kind: number, T: Theme, M: Mat, F: Mat, r: Rng, c: { hall: number; vault: number }) {
  const w = 3, h = kind === 3 ? 5 : 4
  s.box(-w - 1, -1, -w - 1, w + 1, h, w + 1, (x, y, z) => (y === -1 ? F() : y === h || Math.abs(x) > w || Math.abs(z) > w ? M() : 0)); s.box(-1, 0, -w - 1, 1, 2, -w - 1, 0)
  for (const x of [-w, w]) for (const z of [-w, w]) s.box(x, 0, z, x, h - 1, z, T.post)
  const web = () => { for (let i = 0; i < 3; i++) s.put(r.range(-2, 2), h - 1, r.range(-2, 2), B.web) }
  if (kind === 0) { s.box(-1, 0, 2, 1, 0, 3, T.trim); s.chest(0, 1, 3, 2, c.vault); if (r.chance(0.5)) s.chest(-2, 0, 1, 3, c.hall); s.put(-1, 1, 3, T.light === B.torch ? B.torch : T.light); s.put(1, 1, 3, r.chance(0.3) ? B.gold : T.trim); s.put(0, h - 1, 0, B.web) }
  else if (kind === 1) { for (let i = 0; i < 7; i++) { const x = r.pick([-2, -1, 1, 2]), z = r.range(0, 2), k = r.next(); s.put(x, 0, z, k < 0.4 ? S('barrel', c.hall << 2) : k < 0.7 ? B.crate : B.hay); if (r.chance(0.35)) s.put(x, 1, z, B.crate) } s.put(0, 2, 3, S('torch', 3)); web() }
  else if (kind === 2) { for (let x = -w; x <= w; x++) for (let z = -w + 1; z <= w; z++) { const q = Math.floor(((z + w) / 6) * 3.6 + hash01(s.X + x, s.Z + z, 4) * 1.6 - 0.8); for (let y = 0; y < Math.min(h, q); y++) s.put(x, y, z, r.chance(0.6) ? B.gravel : r.chance(0.5) ? B.cobble : M()) } if (r.chance(0.6)) s.chest(0, 0, 2, 2, c.hall) }
  else if (kind === 3) { s.box(-1, 0, 1, 1, 0, 3, T.trim); s.put(0, 1, 2, B.crystal_block); s.put(0, 2, 2, B.crystal); for (const x of [-2, 2]) { s.put(x, 0, 2, T.post); s.put(x, 1, 2, B.hand_lantern) } s.box(-1, -1, -2, 1, -1, 0, B.tile_check) }
  else if (kind === 4) { s.box(-w, 0, 0, w, 2, 0, S('grate_pane')); s.put(0, 0, 0, 0); s.put(0, 1, 0, 0); s.door(0, 0, 0, 'steel'); s.put(0, 2, 0, S('grate_pane')); s.put(0, 0, 2, B.cage | T.cage); s.put(-2, 0, 2, B.hay); s.put(2, 0, 2, B.bone_block | 1); s.put(2, 0, -2, S('barrel', c.hall << 2)) }
  else { for (let i = 0; i < 9; i++) s.put(r.range(-2, 2), 0, r.range(-1, 2), r.chance(0.5) ? B.bone_block | r.int(3) : B.pebbles | r.int(4)); s.put(0, 0, 0, B.cage | 1); s.put(-2, 0, -2, S('barrel', c.hall << 2)); web() }
}

function furnish(s: Site, T: Theme, w: number, d: number, h: number, r: Rng, loot: number, M: Mat) {
  const f = T.form, free = (x: number, z: number) => inside(f, x, z, w - 1, d - 1)
  const webs = (n: number, y = h - 2) => { for (let i = 0; i < n; i++) { const x = r.range(1 - w, w - 1), z = r.range(1 - d, d - 1); if (free(x, z)) s.put(x, y, z, B.web, Op.Soft) } }
  const post = (x: number, z: number, y1 = h - 1) => { s.box(x, 0, z, x, y1, z, T.post); s.put(x, 0, z, T.trim); s.put(x, y1, z, T.trim) }
  switch (T.key) {
    case 'crypt': {
      for (const x of [-(w >> 1), w >> 1]) for (const z of [-(d >> 1), d >> 1]) post(x, z)
      for (const x of [-2, 2]) for (let z = -d + 2; z <= d - 3; z += 5) { // coffins, some of them open
        if (Math.abs(z + 1) < 3) continue
        s.box(x, 0, z, x, 0, z + 2, B.stone_brick); const open = r.chance(0.35)
        for (let i = 0; i < 3; i++) s.put(x, 1, z + i, open && i < 2 ? 0 : S('stone_brick_slab'))
        if (open) s.put(x, 0, z + 1, r.chance(0.45) ? S('chest', (x < 0 ? 3 : 1) | (loot << 2)) : B.bone_block | 2)
      }
      for (const x of [-w + 1, w - 1]) for (const z of [-2, 2]) { s.put(x, 0, z, B.bone_block); s.put(x, 1, z, r.chance(0.5) ? B.hand_lantern : B.pebbles | 1) }
      s.box(-1, 0, -1, 1, 0, 1, S('stone_brick_slab')); s.put(0, 0, 0, B.chiseled); s.put(0, 1, 0, B.cage | T.cage)
      s.put(-w, 1, 0, B.hand_lantern | 1, Op.Soft); webs(9); break
    }
    case 'cistern': {
      for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) { const e = (x / w) ** 2 + (z / d) ** 2; if (e < 0.55) { s.put(x, -4, z, M()); s.put(x, -3, z, M()); s.put(x, -2, z, B.water); s.put(x, -1, z, B.water) } else if (e < 0.75) for (let y = -4; y < 0; y++) s.put(x, y, z, M()) }
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.5, x = Math.round(Math.cos(a) * w * 0.55), z = Math.round(Math.sin(a) * d * 0.55); s.box(x, -3, z, x, h - 3, z, T.post); s.put(x, 0, z, T.trim) }
      s.box(-1, -3, -1, 1, -1, 1, T.trim); s.put(0, 0, 0, B.cage | T.cage); s.chest(1, 0, 0, 1, loot); if (r.chance(0.5)) s.chest(-1, 0, 0, 3, loot)
      for (let z = -d; z <= d; z++) s.put(0, -1, z, Math.abs(z) < 2 ? T.trim : S('stone_brick_slab', 1), Op.Set)
      for (let i = 0; i < 10; i++) { const x = r.range(-w >> 1, w >> 1), z = r.range(-d >> 1, d >> 1); if (x && Math.abs(x) + Math.abs(z) > 2) s.put(x, 0, z, B.lily, Op.Soft) }
      s.put(0, h - 1, 0, B.lantern); for (let i = 0; i < 8; i++) { const a = r.next() * 6.28; s.put(Math.round(Math.cos(a) * 3), h - 2, Math.round(Math.sin(a) * 3), B.stalactite, Op.Soft) } break
    }
    case 'prison': { // cells down both sides
      for (const g of [-1, 1]) for (let z = -d; z <= d; z++) {
        const k = (z + d) % 4, X = g * 2
        if (k === 0) { s.box(Math.min(X, g * w), 0, z, Math.max(X, g * w), h - 1, z, () => M()); continue }
        for (let y = 0; y < h - 1; y++) s.put(X, y, z, S('grate_pane', 1)); s.put(X, h - 1, z, T.trim)
        if (k === 2) { s.put(X, 0, z, S('steel_door1', 1 | (r.chance(0.5) ? 4 : 0))); s.put(X, 1, z, S('steel_door1', 1 | 16)); const n = r.next(); s.put(g * w, 0, z, n < 0.2 ? S('chest', (g > 0 ? 1 : 3) | (loot << 2)) : n < 0.45 ? B.bone_block | 1 : n < 0.7 ? B.hay : B.web); if (r.chance(0.4)) s.put(g * (w - 1), h - 1, z, B.web) }
        if (k === 3 && r.chance(0.5)) s.put(g * (w - 1), 0, z, r.chance(0.5) ? B.pebbles | 2 : B.stalagmite)
      }
      s.put(0, 0, d - 2, B.cage | T.cage); s.put(0, 0, -d + 2, B.cage | 1); s.put(1, 0, 0, S('barrel', loot << 2)); for (let z = -d + 1; z <= d; z += 5) s.put(0, h - 1, z, B.hand_lantern | 1); break
    }
    case 'forge': {
      for (const x of [-(w - 3), w - 3]) for (const z of [-(d - 3), d - 3]) post(x, z)
      s.box(-w + 1, -2, -1, -2, -1, 1, (x, y) => (y === -2 ? T.post : B.lava)); s.box(2, -2, -1, w - 1, -1, 1, (x, y) => (y === -2 ? T.post : B.lava)) // channels of lava
      s.box(-w + 1, 0, -2, -2, 0, -2, S('grate_slab')); s.box(2, 0, 2, w - 1, 0, 2, S('grate_slab'))
      for (let x = -3; x <= 3; x++) { s.put(x, 0, d - 1, x % 2 ? S('furnace_lit', 2) : B.brick); s.put(x, 1, d - 1, B.brick); if (!(x % 3)) s.box(x, 2, d - 1, x, h - 1, d - 1, B.brick) }
      s.put(-1, 0, d - 3, B.steel); s.put(-1, 1, d - 3, S('steel_slab')); s.put(1, 0, d - 3, B.craft); s.chest(-3, 0, -d + 1, 0, loot); s.put(3, 0, -d + 1, S('barrel', loot << 2)); s.put(0, 0, 0, B.cage | T.cage)
      for (const x of [-2, 2]) s.put(x, h - 1, 0, B.lantern); for (let i = 0; i < 6; i++) s.put(r.range(-3, 3), 0, r.range(-d + 2, -2), B.pebbles | r.int(4), Op.Soft); break
    }
    case 'archive': {
      for (const x of [-w, w]) for (let z = -d; z <= d; z++) if (Math.abs(z) > 1) s.box(x, 0, z, x, h - 3, z, () => (r.chance(0.88) ? B.shelf : r.chance(0.5) ? B.web : 0))
      for (let z = -d + 2; z <= d - 2; z += 3) if (Math.abs(z) > 1) for (const g of [-1, 1]) s.box(g * 2, 0, z, g * (w - 2), 2, z, () => (r.chance(0.86) ? B.shelf : 0))
      s.box(-w, h - 3, -d, w, h - 3, d, (x, _, z) => (Math.abs(x) > w - 2 || Math.abs(z) > d - 2 ? S('walnut_planks_slab', 1) : -1)) // a gallery
      for (let x = -w + 2; x <= w - 2; x++) for (const z of [-d + 2, d - 2]) s.put(x, h - 2, z, B.walnut_planks_fence); for (let z = -d + 2; z <= d - 2; z++) for (const x of [-w + 2, w - 2]) s.put(x, h - 2, z, B.walnut_planks_fence)
      for (let y = 0; y <= h - 3; y++) s.put(w - 1, y, d, S('ladder', 2)); s.put(w - 2, h - 2, d - 1, 0)
      s.put(-1, 0, 0, B.walnut_planks); s.put(0, 0, 0, S('walnut_planks_slab', 1)); s.put(1, 0, 0, B.walnut_planks); s.put(1, 1, 0, B.hand_lantern); s.chest(0, 0, d - 1, 2, loot); s.put(0, 0, -d + 1, B.cage | T.cage); s.put(0, h - 1, 0, B.lantern); s.chest(-w + 1, h - 2, 0, 3, loot); webs(6, h - 1); break
    }
    case 'garden': {
      const n = 5; for (let i = 0; i < n; i++) { const a = i / n * 6.283, x = Math.round(Math.cos(a) * (w - 2)), z = Math.round(Math.sin(a) * (d - 2)), k = r.range(1, h - 4); s.box(x, 0, z, x, k, z, T.post); s.put(x, k + 1, z, r.chance(0.4) ? T.trim : S('limestone_slab')) }
      for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) { if (!inside(f, x, z, w, d)) continue; const q = r.next(), y = h - Math.floor(((x / w) ** 2 + (z / d) ** 2) * 2.6) - 1; if (q < 0.12) s.put(x, 0, z, r.pick([B.fern, B.tuft, B.orchid, B.mushroom_brown, B.fern]), Op.Soft); if (r.chance(0.09)) for (let k = 0, m = r.range(1, 4); k < m; k++) s.put(x, y - k, z, B.glow_vine, Op.Soft) }
      s.box(-2, -1, -2, 2, -1, 2, T.trim); s.box(-1, -1, -1, 1, -1, 1, B.water); s.box(-1, -2, -1, 1, -2, 1, T.trim); s.put(0, -1, 0, T.trim); s.put(0, 0, 0, T.trim); s.put(0, 1, 0, B.cage | T.cage)
      s.put(-w + 1, 0, 0, S('chest', 3 | (loot << 2))); s.put(2, 0, d - 1, S('barrel', loot << 2)); break
    }
    default: { // a fighting pit with steps around it
      for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) { const e = Math.max(Math.abs(x) / w, Math.abs(z) / d, (Math.abs(x) + Math.abs(z)) / (w + d - 3)); if (e < 0.62) { for (let y = -4; y < 0; y++) s.put(x, y, z, y === -4 ? B.sand : 0); s.put(x, -5, z, M()) } else if (e < 0.8) for (let y = -5; y < 0; y++) s.put(x, y, z, M()) }
      for (let y = -4; y < 0; y++) s.put(-Math.floor(w * 0.6), y, 0, S('ladder', 3), Op.Set)
      for (const x of [-2, 2]) s.put(x, -4, 2, B.cage | (x < 0 ? 0 : 2)); s.chest(0, -4, -2, 0, loot); s.put(1, -4, -3, B.bone_block | 1); s.put(-2, -4, -1, B.bone_block)
      for (const x of [-w + 1, w - 1]) for (const z of [-3, 3]) { s.put(x, 0, z, T.trim); s.put(x, 1, z, B.torch) } s.put(w - 1, 0, 0, S('barrel', loot << 2)); s.put(-w + 1, 0, 1, S('oak_planks_stairs', 1)); webs(4)
    }
  }
}

/** A skitter nest: rounded hollows full of webs, with cocoons that may hold something. */
function burrow(s: Structure, t: Terrain, x: number, z: number, top: number, r: Rng, loot: number): boolean {
  let y = 0, ok = false
  for (let i = 0; i < 6 && !ok; i++) { y = r.range(24, Math.max(26, Math.min(104, top - 24))); ok = t.cave(x, y, z) < 0.02 && buried(t, x, y, z, 5, 5, 5) > 0.75 }
  if (!ok) return false
  s.y = y
  const at = new Site(s.rec, x, y, z, 0), n = r.range(3, 5), spots: number[][] = [[0, 0, 0]]
  for (let i = 1; i < n; i++) { const a = r.next() * 6.283, d = 6 + r.next() * 3, p = spots[r.int(spots.length)]; spots.push([Math.round(p[0] + Math.cos(a) * d), Math.max(-6, Math.min(6, p[1] + r.range(-3, 3))), Math.round(p[2] + Math.sin(a) * d)]) }
  const hollow = (X: number, Y: number, Z: number, R: number) => { for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const q = i * i + (j * 1.35) ** 2 + k * k; if (q < R * R * (0.85 + hash01(X + i, Z + k, j) * 0.3)) at.put(X + i, Y + j, Z + k, 0, Op.Dig) } }
  spots.forEach(([X, Y, Z], i) => { hollow(X, Y, Z, i ? r.range(3, 4) : 5); if (i) { const p = spots.slice(0, i).sort((a, b) => Math.hypot(a[0] - X, a[2] - Z) - Math.hypot(b[0] - X, b[2] - Z))[0]; for (let k = 0; k <= 8; k++) hollow(Math.round(X + (p[0] - X) * k / 8), Math.round(Y + (p[1] - Y) * k / 8), Math.round(Z + (p[2] - Z) * k / 8), 2) } })
  spots.forEach(([X, Y, Z], i) => {
    for (let k = 0; k < 16; k++) at.put(X + r.range(-3, 3), Y + r.range(-2, 3), Z + r.range(-3, 3), B.web, Op.Soft)
    at.put(X, Y - 3, Z, i ? B.gravel : B.moss, Op.Set)
    if (!i || i === 2) at.put(X, Y - 2, Z, B.cage | 2)
    else { at.put(X, Y - 3, Z, B.cobble); at.chest(X, Y - 2, Z, r.int(4), loot); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) at.put(X + a, Y - 2 + b, Z + c, B.web, Op.Soft) }
  })
  return true
}
