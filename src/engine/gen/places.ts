import { B, S } from '../../content/blocks'
import { hash01, Rng } from './noise'
import { Op, Site, type Record3 } from './site'
import type { Structure } from './structures'
import type { Terrain } from './terrain'

// Smaller landmarks, each at home in one kind of country.
const here = (st: Structure, s: Site, kind: string, x: number, y: number, z: number) => { const [X, Z] = s.world(x, z); st.spawns.push({ kind, x: X, y: s.Y + y, z: Z }) }

/** A dome of snow with a low way in. Some have a ladder under the rug. */
export function igloo(s: Site, r: Rng, st: Structure, loot: number) {
  s.base(-4, -4, 4, 4, B.snow); s.air(-5, 0, -7, 5, 5, 5)
  for (let y = 0; y <= 4; y++) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) { const q = Math.hypot(x, y * 1.02, z); if (q < 4.55) s.put(x, y, z, q >= 3.5 ? (y === 1 && (x === 0 || Math.abs(x) === 4) && z !== -4 && hash01(x, z, 2) < 0.6 && q >= 3.9 ? B.ice : B.snow) : 0) }
  s.box(-2, 0, -6, 2, 2, -4, (x, y) => (Math.abs(x) === 2 || y === 2 ? (y === 2 && Math.abs(x) === 2 ? -1 : B.snow) : 0)); s.box(-1, 0, -4, 1, 1, -3, 0); s.box(-1, 2, -4, 1, 2, -4, B.snow)
  s.box(-3, -1, -3, 3, -1, 3, (x, _, z) => (Math.hypot(x, z) < 3.4 ? B.carpet : -1)); s.box(-1, -1, -6, 1, -1, -4, B.packed_ice)
  s.bed(-2, 0, 0); s.put(2, 0, 1, S('furnace', 1)); s.put(2, 0, 0, B.craft); s.put(0, 0, 3, B.hand_lantern); s.chest(1, 0, 2, 2, loot)
  if (r.chance(0.5)) { // the room below
    const D = r.range(9, 14); s.put(-1, -1, 2, S('oak_trapdoor1', 8)); s.box(-2, -D - 1, 1, 0, -2, 3, (x, _, z) => (x === -1 && z === 2 ? 0 : B.stone_brick)); for (let y = -D; y < -1; y++) s.put(-1, y, 2, S('ladder', 0))
    s.box(-5, -D - 1, -6, 3, -D + 3, 3, (x, y, z) => (y === -D - 1 || y === -D + 3 || x === -5 || x === 3 || z === -6 || z === 3 ? (r.chance(0.7) ? B.stone_brick : r.chance(0.5) ? B.mossy_brick : B.cracked_brick) : 0))
    for (let y = -D; y <= -D + 3; y++) s.put(-1, y, 2, S('ladder', 0)); for (const x of [-5, -1, 3]) s.box(x, -D, -6, x, -D + 2, -3, B.stone_brick); s.box(-4, -D, -3, 2, -D + 2, -3, (x) => (x === -1 ? -1 : S('grate_pane')))
    here(st, s, 'villager', -3, -D, -4); here(st, s, 'rotter', 1, -D, -4); s.put(2, -D, 2, S('barrel', loot << 2)); s.chest(1, -D, 2, 2, loot); s.put(-4, -D, 2, B.shelf); s.put(-4, -D + 1, 2, B.hand_lantern); s.put(-4, -D, 0, B.craft); s.put(2, -D + 1, 0, S('torch', 2))
  }
}
/** A crooked cabin on stilts over the marsh. */
export function hut(s: Site, r: Rng, st: Structure, loot: number) {
  s.air(-4, 0, -5, 4, 6, 5)
  for (const x of [-3, 3]) for (const z of [-3, 3]) { s.put(x, -1, z, B.oak_log, Op.Pillar); s.box(x, 0, z, x, 3, z, B.oak_log) }
  s.box(-3, -1, -5, 3, -1, 3, (x, _, z) => (hash01(x, z, 3) < 0.94 ? B.pine_planks : -1)); s.walls(-3, 0, -3, 3, 3, 3, (x, y, z) => ((Math.abs(x) === 3 && Math.abs(z) === 3) ? -1 : y === 0 && r.chance(0.3) ? B.mossy_cobble : B.pine_planks))
  for (let i = 0; i < 3; i++) { for (let x = -4 + i; x <= 4 - i; x++) for (const z of [-4 + i, 4 - i]) s.put(x, 4 + i, z, S('walnut_planks_stairs', z < 0 ? 0 : 2)); for (let z = -3 + i; z <= 3 - i; z++) for (const x of [-4 + i, 4 - i]) s.put(x, 4 + i, z, S('walnut_planks_stairs', x < 0 ? 3 : 1)) } s.box(-1, 6, -1, 1, 6, 1, S('walnut_planks_slab')); s.box(-2, 4, -2, 2, 5, 2, 0); s.box(-1, 6, -1, 1, 6, 1, S('walnut_planks_slab', 1))
  s.door(0, 0, -3, 'pine'); s.put(-3, 1, 0, S('glass_mint_pane', 1)); s.put(3, 1, 0, S('glass_mint_pane', 1)); s.put(0, 1, 3, 0)
  for (let x = -3; x <= 3; x++) if (x) s.put(x, 0, -5, B.pine_planks_fence); s.put(-3, 0, -4, B.pine_planks_fence); s.put(3, 0, -4, B.pine_planks_fence); s.put(-3, 1, -5, B.lantern); for (let y = -1; y > -7; y--) s.put(0, y, -6, S('ladder', 2), Op.Soft)
  s.put(-2, 0, 2, B.campfire); s.put(-2, 0, 1, B.craft); s.chest(2, 0, 2, 2, loot); s.put(1, 0, 2, S('barrel', loot << 2)); s.put(2, 0, -2, B.mushroom_stem); s.put(2, 1, -2, B.mushroom_red); s.put(2, 0, 0, B.shelf); s.put(2, 1, 0, B.hand_lantern); s.put(-2, 0, -2, B.mushroom_cap); s.put(0, 3, 0, B.lantern)
  for (let i = 0; i < 18; i++) { const a = r.pick([-4, 4]), z = r.range(-3, 3); s.put(a, r.range(0, 3), z, S('vine', a < 0 ? 3 : 1), Op.Soft) } here(st, s, 'villager', 0, 0, 0)
}
/** A striped tower with a lamp to steer by. */
export function lighthouse(s: Site, r: Rng, loot: number) {
  const H = r.range(17, 25), A = r.pick([B.enamel_red, B.enamel_navy, B.enamel_charcoal]), ring = (y: number, R: number, m: number | (() => number), solid = false) => { for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) { const q = Math.hypot(x, z); if (q < R + 0.35 && (solid || q >= R - 0.65)) s.put(x, y, z, typeof m === 'number' ? m : m()); else if (q < R - 0.65) s.put(x, y, z, 0) } }
  s.base(-4, -4, 4, 4, B.stone); s.air(-5, 0, -5, 5, H + 7, 5); ring(-1, 4.4, () => (r.chance(0.8) ? B.stone_brick : B.mossy_brick), true); ring(0, 4.4, B.stone_brick, false)
  for (let y = 0; y < H; y++) ring(y, y < 2 ? 4 : y < H * 0.55 ? 3.4 : 2.9, y < 2 ? B.stone_brick : Math.floor((y - 2) / 4) % 2 ? A : B.plaster)
  for (let y = 5; y < H - 1; y += 6) { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.hypot(x, z) < 2.4) s.put(x, y, z, B.oak_planks); s.put(0, y + 2, -3, B.glass_pane) }
  ring(H, 4.2, B.stone_brick, true); for (let a = 0; a < 24; a++) { const t = a / 24 * 6.283, x = Math.round(Math.cos(t) * 4), z = Math.round(Math.sin(t) * 4); s.put(x, H + 1, z, B.oak_planks_fence) }
  for (let y = 1; y < 4; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { const q = Math.hypot(x, z); if (q < 2.5 && q > 1.6) s.put(x, H + y, z, Math.abs(x) === 2 && Math.abs(z) < 2 && z ? B.steel : S('glass_pane', Math.abs(x) > Math.abs(z) ? 1 : 0)) }
  s.box(-1, H + 1, -1, 1, H + 1, 1, B.stone_brick); s.box(0, H + 2, 0, 0, H + 3, 0, B.glow); s.put(0, H + 1, -2, 0); s.put(0, H + 2, -2, 0)
  for (let i = 0; i < 3; i++) for (let x = -3 + i; x <= 3 - i; x++) for (let z = -3 + i; z <= 3 - i; z++) if (Math.hypot(x, z) < 3.4 - i) s.put(x, H + 4 + i, z, i === 2 ? S('roof_tile_slab') : B.roof_tile); s.put(0, H + 6, 0, B.steel); s.put(0, H + 7, 0, S('steel_fence'))
  for (let y = 0; y <= H; y++) { s.put(0, y, 2, S('ladder', 2)); s.put(0, y, 3, y < 2 ? B.stone_brick : Math.floor((y - 2) / 4) % 2 ? A : B.plaster) }
  s.box(0, 0, -5, 0, 2, -3, 0); s.door(0, 0, -4, 'oak'); s.put(0, 2, -4, B.stone_brick); s.put(0, 2, -3, B.stone_brick); s.chest(2, 0, 0, 1, loot); s.put(-2, 0, 1, S('barrel', loot << 2)); s.bed(-2, 6, -1); s.put(2, 6, 0, B.craft); s.put(2, 7, 0, B.hand_lantern); s.put(-1, 2, -2, S('torch', 3))
}
export function windmill(s: Site, r: Rng, st: Structure, loot: number) {
  const H = 14, M = (y: number) => (y < 2 ? B.cobble : B.plaster), W = B[r.pick(['carpet', 'carpet', 'enamel_cream'])]
  s.base(-4, -4, 4, 4, B.cobble); s.air(-8, 0, -7, 8, H + 9, 6); s.box(-3, -1, -3, 3, -1, 3, B.oak_planks)
  for (let y = 0; y < H; y++) { const R = y < 5 ? 4 : y < 10 ? 3.5 : 3; for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { const q = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.72); if (q <= R && q > R - 1) s.put(x, y, z, Math.abs(Math.abs(x) - Math.abs(z)) < 2 && Math.abs(x) + Math.abs(z) > R * 1.2 && y % 5 !== 3 ? (y < 2 ? B.cobble : B.oak_log) : M(y)); else if (q <= R - 1) s.put(x, y, z, 0) } }
  for (const y of [5, 10]) s.box(-3, y, -3, 3, y, 3, (x, _, z) => (Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.72) <= (y === 5 ? 3 : 2.4) ? B.oak_planks : -1))
  for (let i = 0; i < 4; i++) for (let x = -4 + i; x <= 4 - i; x++) for (let z = -4 + i; z <= 4 - i; z++) if (Math.max(Math.abs(x), Math.abs(z)) === 4 - i) s.put(x, H + i, z, S('roof_tile_stairs', z === -4 + i ? 0 : z === 4 - i ? 2 : x < 0 ? 3 : 1)); s.put(0, H + 4, 0, B.roof_tile)
  // four sails before the front wall
  const Y = 11, Z = -6; s.box(0, Y, Z, 0, Y, -3, B.oak_log | 2); s.put(0, Y, Z, B.chiseled)
  for (let i = 1; i <= 8; i++) for (const [x, y, sx, sy] of [[1, 1, 1, 0], [-1, -1, -1, 0], [-1, 1, 0, 1], [1, -1, 0, -1]]) { s.put(x * i, Y + y * i, Z, B.oak_planks_fence); s.put(x * i + (sx || 0), Y + y * i + (sx ? 0 : sy), Z, i > 1 ? B.oak_planks_fence : B.oak_planks_fence); if (i > 2) s.put(x * i + sx * 1, Y + y * i + sy * 1, Z, W); if (i > 3) s.put(x * i + sx * 2, Y + y * i + sy * 2, Z, W) }
  s.door(0, 0, -4, 'oak'); s.put(0, 2, -4, B.oak_log | 1); s.box(-1, 0, -5, 1, 2, -5, 0); for (let y = 0; y <= 10; y++) s.put(0, y, 2, S('ladder', 2)); for (let y = 0; y <= 10; y++) s.put(0, y, 3, M(y))
  s.box(0, 0, 0, 0, 4, 0, B.oak_log); s.box(-1, 0, -1, 1, 0, 1, (x, _, z) => (x || z ? S('stone_slab') : -1)); s.put(-2, 0, 1, B.hay); s.put(2, 0, 1, B.hay); s.put(2, 1, 1, B.hay | 1); s.put(2, 0, -1, S('barrel', loot << 2)); s.chest(-2, 0, -1, 3, loot); s.put(-1, 3, -2, S('torch', 3)); s.bed(-2, 6, 0); s.put(2, 6, 0, B.craft); s.put(2, 8, 0, S('torch', 2)); here(st, s, 'villager', 1, 0, -2)
}
export function graveyard(s: Site, r: Rng, st: Structure, loot: number, deep: number) {
  const R = 8; s.base(-R, -R, R, R, B.dirt); s.air(-R, 0, -R, R, 6, R); s.box(-R, -1, -R, R, -1, R, (x, _, z) => (Math.abs(x) < 2 && z < 2 ? B.gravel : r.chance(0.2) ? B.podzol : r.chance(0.1) ? B.coarse : B.grass))
  s.walls(-R, 0, -R, R, 0, R, (x, _, z) => (z === -R && Math.abs(x) < 2 ? -1 : (x + z) % 4 === 0 ? B.cobble : r.chance(0.9) ? S('steel_fence') : -1)); for (const x of [-2, 2]) { s.box(x, 0, -R, x, 2, -R, B.stone_brick); s.put(x, 3, -R, B.hand_lantern) }
  for (const x of [-6, -4, 4, 6]) for (const z of [-5, -2, 1, 4]) { if (r.chance(0.18)) continue; const k = r.int(4); s.put(x, 0, z, k === 0 ? S('stone_brick_slab', 4) : k === 1 ? B.mossy_cobble : k === 2 ? S('stone_stairs', 2) : S('cobble_slab', 4)); if (k === 1) s.put(x, 1, z, S('mossy_cobble_slab')); s.put(x, -1, z - 1, r.chance(0.5) ? B.coarse : B.podzol); if (r.chance(0.35)) s.put(x, 0, z - 1, r.pick([B.rose, B.dead_bush, B.poppy, B.daisy, B.mushroom_brown])) }
  // the crypt house, with stairs down to a vault
  const M = () => r.pick([B.stone_brick, B.stone_brick, B.mossy_brick, B.cracked_brick]); s.box(-2, 0, 3, 2, 3, 7, (x, y, z) => (Math.abs(x) === 2 || z === 3 || z === 7 ? (x === 0 && z === 3 && y < 2 ? 0 : M()) : 0)); s.box(-3, 4, 2, 3, 4, 8, S('slate_brick_slab')); s.box(-1, 5, 4, 1, 5, 6, S('slate_brick_slab')); s.box(-2, 4, 3, 2, 4, 7, B.slate_brick)
  s.box(-3, -8, 1, 3, -3, 8, (x, y, z) => (Math.abs(x) === 3 || z === 1 || z === 8 || y === -8 || y === -3 ? M() : 0)); for (let y = -7; y <= -1; y++) s.put(0, y, 6, S('ladder', 2)); s.box(0, -2, 7, 0, -1, 7, B.stone_brick); s.box(0, -7, 7, 0, -4, 7, B.stone_brick); s.put(0, -1, 6, S('oak_trapdoor1', 8))
  for (const x of [-2, 2]) for (const z of [2, 5]) { s.put(x, -7, z, B.stone_brick); s.put(x, -6, z, S('stone_brick_slab')) } s.put(0, -7, 3, B.cage | 1); s.chest(-2, -7, 7, 2, deep); s.chest(2, -7, 7, 2, loot); s.put(0, 3, 5, B.hand_lantern | 1); s.put(-1, 0, 6, B.bone_block | 1); s.put(1, 0, 6, B.hand_lantern)
  const [X, Z] = s.world(-6, 6); if (hash01(X, Z, 9) < 0.7) { for (let i = 0; i < 5; i++) s.put(-6, i, 6, B.walnut_log); s.put(-5, 3, 6, B.walnut_log | 1); s.put(-6, 4, 5, B.walnut_log | 2); s.put(-7, 2, 6, B.walnut_log | 1) } here(st, s, 'rotter', 5, 0, -1)
}
/** A ring of standing stones. What they guard is under the middle one. */
export function henge(s: Site, r: Rng, loot: number) {
  const n = 9; s.air(-9, 0, -9, 9, 7, 9); s.box(-8, -1, -8, 8, -1, 8, (x, _, z) => { const q = Math.hypot(x, z); return q < 8.4 && q > 5.6 && r.chance(0.3) ? B.coarse : q < 2.6 ? B.limestone : -1 })
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283, x = Math.round(Math.cos(a) * 7), z = Math.round(Math.sin(a) * 7), h = r.chance(0.2) ? r.range(1, 2) : 4, m = () => (r.chance(0.3) ? B.mossy_cobble : B.stone); s.put(x, -1, z, B.stone, Op.Pillar); s.box(x, 0, z, x, h - 1, z, m)
    const b = (i + 1) / n * 6.283, X = Math.round(Math.cos(b) * 7), Z = Math.round(Math.sin(b) * 7); if (h === 4 && r.chance(0.62)) for (let k = 0; k <= 6; k++) s.put(Math.round(x + (X - x) * k / 6), 4, Math.round(z + (Z - z) * k / 6), m())
    if (r.chance(0.2)) s.put(Math.round(Math.cos(a) * 9), 0, Math.round(Math.sin(a) * 9), S('stone_slab'))
  }
  s.box(-1, 0, 0, 1, 0, 0, B.stone); s.put(0, 1, 0, S('stone_slab')); s.box(-1, -4, -1, 1, -2, 1, 0); s.walls(-2, -4, -2, 2, -2, 2, B.stone_brick); s.box(-2, -5, -2, 2, -5, 2, B.stone_brick); s.chest(0, -4, 0, 0, loot); s.put(-1, -4, 1, B.crystal); s.put(1, -4, -1, B.hand_lantern)
}
export function oasisWell(s: Site, r: Rng, loot: number) {
  s.base(-2, -2, 2, 2, B.sandstone); s.air(-2, 0, -2, 2, 4, 2); s.walls(-2, 0, -2, 2, 0, 2, (x, _, z) => (!x || !z ? S('sandstone_slab') : B.sandstone)); s.walls(-1, -6, -1, 1, 0, 1, B.sandstone); s.box(0, -6, 0, 0, -1, 0, B.water); s.put(0, 0, 0, 0); s.put(0, -7, 0, B.sandstone)
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(x, 1, z, x, 2, z, B.sandstone_fence ?? B.sandstone); s.box(-1, 3, -1, 1, 3, 1, S('sandstone_slab')); s.put(0, 3, 0, B.sandstone); if (r.chance(0.6)) s.put(2, -2, 0, S('barrel', loot << 2))
}
/** Walls and arches of a place the sea took. */
export function sunken(s: Site, r: Rng, st: Structure, loot: number, warm: boolean) {
  const W = warm ? [B.sandstone, B.limestone, B.sandstone, B.marble] : [B.stone_brick, B.mossy_brick, B.cracked_brick, B.mossy_cobble], M = () => r.pick(W), put = (x: number, y: number, z: number, b: number) => s.put(x, y, z, b)
  const w = r.range(4, 6), d = r.range(5, 8); s.box(-w, -1, -d, w, -1, d, () => (r.chance(0.7) ? M() : -1))
  for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) { if (Math.abs(x) !== w && Math.abs(z) !== d) continue; const h = Math.floor(hash01(s.X + (x >> 1), s.Z + (z >> 1), 3) * 6.4) - 1; s.put(x, -1, z, M(), Op.Pillar); for (let y = 0; y < h; y++) if (!(y === 1 && (x + z) % 3 === 0)) put(x, y, z, M()) }
  for (const z of [-d + 2, 0, d - 2]) { const h = r.range(2, 5); for (const x of [-2, 2]) for (let y = 0; y < h; y++) put(x, y, z, y ? M() : B.chiseled); if (h > 3 && r.chance(0.7)) for (let x = -2; x <= 2; x++) put(x, h, z, M()) }
  s.chest(0, 0, d - 1, 2, loot); if (r.chance(0.5)) s.put(w - 1, 0, -d + 1, S('barrel', loot << 2)); for (let i = 0; i < 6; i++) s.put(r.range(1 - w, w - 1), 0, r.range(1 - d, d - 1), warm ? r.pick([B.coral_fire_block, B.coral_sun_block, B.coral_violet_block, B.coral_azure_block]) : B.mossy_cobble); s.put(0, 0, 0, B.lantern); void st
}
/** The bones of something very large. */
export function fossil(s: Site, r: Rng, open: boolean) {
  const n = r.range(5, 8), R = r.range(3, 5), bone = B.bone_block, back = open ? R - 1 : R, op = Op.Set
  for (let z = -n; z <= n + 2; z++) if (r.chance(0.93)) s.put(0, back, z, bone | 2, op)
  for (let z = -n; z <= n; z += 2) { const q = R * (1 - (Math.abs(z) / (n + 4)) ** 2); for (const g of [-1, 1]) { if (r.chance(0.12)) continue; let px = 0, py = back; for (let i = 1; i <= 7; i++) { const a = i / 7 * 2.5, x = Math.round(g * Math.sin(a) * q), y = back - Math.round((1 - Math.cos(a)) * q * 0.62); if (x === px && y === py) continue; s.put(x, y, z, bone | (Math.abs(x - px) > Math.abs(y - py) ? 1 : 0), op); px = x; py = y } } }
  // skull
  const Z = n + 3; s.box(-2, back - 2, Z, 2, back + 1, Z + 4, (x, y, z) => (Math.abs(x) === 2 && (y === back - 2 || y === back + 1) ? -1 : x && Math.abs(x) < 2 && y === back && z === Z + 4 ? (open ? 0 : B.coal_block) : bone)); s.box(-1, back - 3, Z + 1, 1, back - 3, Z + 4, bone)
  if (!open) for (let i = 0; i < 14; i++) s.put(r.range(-R, R), back - r.range(0, R + 1), r.range(-n, n), s.Y < 64 ? B.deep_coal_ore : B.coal_ore, Op.Set)
}
/** A hollow ball of basalt and limestone, lined with crystals. */
export function geode(rec: Record3, t: Terrain, X: number, Y: number, Z: number, r: Rng): boolean {
  if ([[0, 0, 0], [7, 0, 0], [-7, 0, 0], [0, 0, 7], [0, 0, -7], [0, 7, 0], [0, -7, 0]].some(([x, y, z]) => t.cave(X + x, Y + y, Z + z) > 0.01)) return false
  const R = 5 + r.next() * 2.4, a = r.next() * 6.28, sx = 0.85 + r.next() * 0.4, sz = 0.85 + r.next() * 0.4, crack = [Math.cos(a), r.next() * 0.8 - 0.2, Math.sin(a)], I = Math.ceil(R * 1.3) + 1
  for (let y = -I; y <= I; y++) for (let z = -I; z <= I; z++) for (let x = -I; x <= I; x++) {
    const q = Math.hypot(x * sx, y, z * sz) + hash01(X + x, Z + z, Y + y) * 0.55
    if (q > R + 0.5) continue
    const c = (x * crack[0] + y * crack[1] + z * crack[2]) / Math.hypot(...crack), off = Math.hypot(x - crack[0] * c, y - crack[1] * c, z - crack[2] * c)
    if (c > 0 && off < 1.35) { rec.put(X + x, Y + y, Z + z, 0, Op.Set); continue }
    rec.put(X + x, Y + y, Z + z, q > R - 0.75 ? B.basalt : q > R - 1.7 ? B.limestone : q > R - 2.8 ? (hash01(X + x, Z + z, Y - y) < 0.12 ? B.marble : B.crystal_block) : 0, Op.Set)
  }
  for (let i = 0; i < 26; i++) { const x = r.range(-4, 4), z = r.range(-4, 4); for (let y = 0; y > -I; y--) { const q = Math.hypot(x * sx, y - 1, z * sz) + hash01(X + x, Z + z, Y + y - 1) * 0.55; if (q > R - 2.8) { if (Math.hypot(x * sx, y, z * sz) + hash01(X + x, Z + z, Y + y) * 0.55 <= R - 2.8) rec.put(X + x, Y + y, Z + z, B.crystal, Op.Soft); break } } }
  return true
}
