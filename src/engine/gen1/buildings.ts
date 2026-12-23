import { B, S } from '../../content/blocks'
import type { Rng } from '../gen/noise'
import { Op, type Site } from '../gen/site'

/** Materials of one village style. */
export interface Style { log: number; plank: number; wall: number; base: number; roof: string; fence: number; door: string; lamp: number; path: number; floor: number; pane: number; flat: boolean; crop: number[]; bush: number }
const wood = (k: string) => ({ log: B[`${k}_log`], plank: B[`${k}_planks`], fence: B[`${k}_planks_fence`], door: k })
export const STYLES: Record<string, Style> = {
  oak: { ...wood('oak'), wall: B.plaster, base: B.cobble, roof: 'oak_planks_stairs', lamp: B.lantern, path: B.path, floor: B.oak_planks, pane: B.glass_pane, flat: false, crop: [B.wheat, B.carrots, B.potatoes], bush: B.poppy },
  birch: { ...wood('birch'), wall: B.birch_planks, base: B.stone_brick, roof: 'roof_tile_stairs', lamp: B.lantern, path: B.path, floor: B.birch_planks, pane: B.glass_pane, flat: false, crop: [B.wheat, B.potatoes], bush: B.daisy },
  pine: { ...wood('pine'), wall: B.pine_planks, base: B.cobble, roof: 'walnut_planks_stairs', lamp: B.lantern, path: B.path, floor: B.pine_planks, pane: B.glass_pane, flat: false, crop: [B.potatoes, B.carrots], bush: B.berry_bush | 7 },
  cherry: { ...wood('cherry'), wall: B.plaster, base: B.stone_brick, roof: 'slate_brick_stairs', lamp: B.lantern, path: B.gravel, floor: B.cherry_planks, pane: B.glass_pane, flat: false, crop: [B.wheat, B.carrots], bush: B.rose },
  acacia: { ...wood('acacia'), wall: B.terra_orange, base: B.terra, roof: 'acacia_planks_stairs', lamp: B.lantern, path: B.path, floor: B.acacia_planks, pane: B.glass_pane, flat: false, crop: [B.wheat, B.melon_stem], bush: B.tulip },
  sand: { log: B.sandstone, plank: B.palm_planks, wall: B.sandstone, base: B.sandstone, roof: 'sandstone_stairs', fence: B.palm_planks_fence, door: 'palm', lamp: B.lantern, path: B.gravel, floor: B.limestone, pane: B.palm_planks_fence, flat: true, crop: [B.wheat, B.melon_stem], bush: B.dead_bush },
}

export interface Built { w: number; d: number; beds: [number, number, number][] } // footprint, front at z = 0
type Draw = (s: Site, st: Style, r: Rng) => Built

/** Posts at the corners, wall panels between them. */
function shell(s: Site, st: Style, w: number, h: number, d: number) {
  s.base(0, 0, w - 1, d - 1, st.base)
  s.air(-1, 0, -1, w, h + 4, d)
  s.box(0, -1, 0, w - 1, -1, d - 1, st.floor)
  s.walls(0, 0, 0, w - 1, h - 1, d - 1, (_, y) => (y === 0 ? st.base : st.wall))
  for (const x of [0, w - 1]) for (const z of [0, d - 1]) s.box(x, 0, z, x, h - 1, z, st.log)
  for (let x = 1; x < w - 1; x++) for (const z of [0, d - 1]) s.put(x, h - 1, z, st.flat ? st.wall : st.log | 1)
  for (let z = 1; z < d - 1; z++) for (const x of [0, w - 1]) s.put(x, h - 1, z, st.flat ? st.wall : st.log | 2)
}
function roof(s: Site, st: Style, w: number, h: number, d: number) {
  if (!st.flat) { s.box(1, h - 1, 1, w - 2, h - 1, d - 2, 0); s.gable(0, w - 1, h, 0, d - 1, st.roof, st.plank, st.wall); return }
  s.box(0, h, 0, w - 1, h, d - 1, st.wall)
  for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) if ((x === 0 || z === 0 || x === w - 1 || z === d - 1) && (x + z) % 2 === 0) s.put(x, h + 1, z, S('sandstone_slab'))
  for (let x = 1; x < w - 1; x += 2) s.put(x, h - 1, -1, st.fence, Op.Soft)
}
const window = (s: Site, st: Style, x: number, y: number, z: number, side = false) => s.put(x, y, z, st.pane | (side && st.pane === B.glass_pane ? 1 : 0))
function porch(s: Site, st: Style, x: number) { s.put(x, -1, -1, st.path, Op.Pillar); s.air(x, 0, -1, x, 2, -1); s.put(x - 1, 2, -1, S('torch', 3), Op.Soft) }

const cottage: Draw = (s, st, r) => {
  const w = 7, d = r.pick([6, 7]), h = 4, dx = r.pick([2, 3, 4])
  shell(s, st, w, h, d); s.door(dx, 0, 0, st.door); porch(s, st, dx)
  for (const x of [1, 5]) if (Math.abs(x - dx) > 1) window(s, st, x, 1, 0)
  window(s, st, 0, 1, 3, true); window(s, st, 6, 1, 3, true); window(s, st, 3, 1, d - 1)
  s.bed(1, 0, d - 3); s.bed(5, 0, d - 3); s.put(3, 0, d - 2, r.chance(0.5) ? B.craft : S('barrel', 0)); if (r.chance(0.6)) s.chest(5, 0, 1, 1, 1)
  s.put(1, 2, 1, S('torch', 4)); roof(s, st, w, h, d)
  return { w, d, beds: [[2, 0, d - 3], [4, 0, d - 3]] }
}
const longhouse: Draw = (s, st, r) => {
  const w = 7, d = 10, h = 4
  shell(s, st, w, h, d); s.door(3, 0, 0, st.door); porch(s, st, 3)
  window(s, st, 1, 1, 0); window(s, st, 5, 1, 0); for (const z of [2, 4, 7]) { window(s, st, 0, 1, z, true); window(s, st, 6, 1, z, true) }
  s.walls(1, 0, 5, 5, 2, 5, (x) => (x === 3 ? 0 : st.plank))
  s.bed(1, 0, 7); s.bed(5, 0, 7); s.put(3, 0, 8, B.shelf); s.chest(3, 1, 8, 2, 1)
  s.put(1, 0, 1, S('furnace', 0)); s.put(2, 0, 1, B.craft); s.put(5, 0, 2, st.fence); s.put(5, 1, 2, S(st.flat ? 'sandstone_slab' : 'oak_planks_slab')); s.put(5, 0, 1, S('oak_planks_stairs', 2)); s.put(5, 0, 3, S('oak_planks_stairs', 0))
  s.put(1, 2, 4, S('torch', 1 + 3)); s.put(5, 2, 6, S('torch', 2)); roof(s, st, w, h, d); void r
  return { w, d, beds: [[2, 0, 7], [4, 0, 7]] }
}
const tall: Draw = (s, st) => {
  const w = 7, d = 7, h = 7
  shell(s, st, w, h, d); s.door(3, 0, 0, st.door); porch(s, st, 3)
  s.box(1, 3, 1, 5, 3, 5, st.plank); s.box(1, 3, 0, 5, 3, 0, st.log | (st.flat ? 0 : 1)); s.box(1, 3, 6, 5, 3, 6, st.log | (st.flat ? 0 : 1)); s.box(0, 3, 1, 0, 3, 5, st.log | (st.flat ? 0 : 2)); s.box(6, 3, 1, 6, 3, 5, st.log | (st.flat ? 0 : 2))
  for (let y = 0; y < 4; y++) s.put(5, y, 5, S('ladder', 2))
  for (const y of [1, 5]) { window(s, st, 0, y, 3, true); window(s, st, 6, y, 3, true); window(s, st, 3, y, 6) }
  window(s, st, 1, 1, 0); window(s, st, 5, 1, 0); for (const x of [2, 4]) window(s, st, x, 5, 0)
  s.put(1, 0, 5, B.craft); s.put(1, 0, 4, S('furnace', 3)); s.chest(1, 0, 1, 3, 1); s.bed(1, 4, 4); s.bed(2, 4, 4); s.put(5, 4, 1, B.shelf); s.put(5, 5, 1, B.shelf); s.put(1, 2, 2, S('torch', 4)); s.put(1, 6, 2, S('torch', 4)); roof(s, st, w, h, d)
  return { w, d, beds: [[3, 4, 3], [3, 0, 3]] }
}
const library: Draw = (s, st) => {
  const w = 9, d = 7, h = 5
  shell(s, st, w, h, d); s.door(4, 0, 0, st.door); porch(s, st, 4)
  for (const x of [2, 6]) { window(s, st, x, 1, 0); window(s, st, x, 2, 0) }
  s.box(1, 0, 5, 7, 2, 5, B.shelf); s.put(4, 0, 5, 0); s.put(4, 1, 5, 0); s.put(4, 2, 5, 0); s.chest(4, 0, 5, 2, 1); s.put(1, 0, 2, B.shelf); s.put(7, 0, 2, B.shelf); s.put(1, 1, 2, B.hand_lantern); s.put(7, 1, 2, B.hand_lantern)
  s.put(3, 0, 3, st.fence); s.put(3, 1, 3, S('oak_planks_slab')); s.put(5, 0, 3, st.fence); s.put(5, 1, 3, S('oak_planks_slab')); s.bed(1, 0, 3); window(s, st, 0, 1, 3, true); window(s, st, 8, 1, 3, true); roof(s, st, w, h, d)
  return { w, d, beds: [[2, 0, 3]] }
}
const smithy: Draw = (s, st) => {
  const w = 10, d = 7
  s.base(0, 0, 9, 6, st.base); s.air(-1, 0, -1, 10, 7, 7); s.box(0, -1, 0, 9, -1, 6, B.cobble)
  s.walls(0, 0, 0, 5, 3, 6, (_, y) => (y === 0 ? B.cobble : st.wall)); for (const x of [0, 5]) for (const z of [0, 6]) s.box(x, 0, z, x, 3, z, st.log)
  s.door(2, 0, 0, st.door); porch(s, st, 2); window(s, st, 0, 1, 3, true); window(s, st, 2, 1, 6)
  s.bed(1, 0, 4); s.chest(4, 0, 5, 2, 2); s.put(3, 0, 5, B.craft)
  s.box(6, -1, 0, 9, -1, 6, B.stone_brick); for (const z of [0, 6]) s.box(9, 0, z, 9, 2, z, st.fence); s.box(6, 3, 0, 9, 3, 6, S(st.flat ? 'sandstone_slab' : 'cobble_slab')); s.box(0, 4, 0, 5, 4, 6, S(st.flat ? 'sandstone_slab' : 'cobble_slab')); s.box(1, 3, 1, 4, 3, 5, 0)
  s.box(7, 0, 4, 9, 0, 6, B.cobble); s.put(8, 0, 5, B.lava); s.box(6, 0, 6, 6, 2, 6, B.cobble); s.put(6, 0, 5, S('furnace_lit', 1)); s.put(6, 1, 5, S('furnace', 1)); s.put(6, 0, 1, B.barrel); s.put(9, 0, 3, S('steel_slab')); s.put(4, 2, 1, S('torch', 4))
  return { w, d, beds: [[2, 0, 3]] }
}
const chapel: Draw = (s, st) => {
  const w = 7, d = 11, h = 6
  shell(s, st, w, h, d); s.door(3, 0, 0, st.door); porch(s, st, 3); roof(s, st, w, h, d)
  for (const z of [3, 5, 7]) for (const y of [1, 2, 3]) { s.put(0, y, z, S(y === 3 ? 'glass_amber_pane' : 'glass_azure_pane', 1)); s.put(6, y, z, S(y === 3 ? 'glass_amber_pane' : 'glass_azure_pane', 1)) }
  for (const z of [3, 5, 7]) for (const x of [1, 2, 4, 5]) s.put(x, 0, z, S('oak_planks_stairs', 2))
  s.box(1, 0, 9, 5, 0, 9, S('stone_brick_slab')); s.put(3, 0, 9, B.chiseled); s.put(3, 1, 9, B.hand_lantern); s.put(1, 1, 9, B.hand_lantern); s.put(5, 1, 9, B.hand_lantern)
  // bell tower over the door
  if (!st.flat) { s.box(2, h + 1, 0, 4, h + 6, 2, (x, y, z) => ((x === 3 || z === 1) && y > h + 3 && y < h + 6 ? 0 : x === 3 && z === 1 ? 0 : st.wall)); s.put(3, h + 5, 1, B.gold); s.gable(2, 4, h + 7, 0, 2, st.roof, st.plank, st.wall) }
  return { w, d, beds: [] }
}
const barn: Draw = (s, st, r) => {
  const w = 9, d = 9, h = 4
  s.base(0, 0, 8, 8, st.base); s.air(-1, 0, -1, 9, 8, 9); s.box(0, -1, 0, 8, -1, 8, B.dirt); s.walls(0, 0, 0, 8, h - 1, 8, (x, _, z) => (z === 0 && x > 2 && x < 6 ? 0 : st.plank))
  for (const x of [0, 8]) for (const z of [0, 4, 8]) s.box(x, 0, z, x, h - 1, z, st.log); for (const x of [2, 6]) s.box(x, 0, 0, x, h - 1, 0, st.log)
  s.box(3, 0, 0, 5, 0, 0, st.fence); s.put(4, 0, 0, S((st.door === 'oak' || st.flat ? 'oak' : st.door) + '_gate')); s.box(1, 0, 6, 3, 1, 7, B.hay); s.put(1, 2, 7, B.hay | 1); s.put(7, 0, 7, S('barrel', 1 << 2)); s.box(3, 0, 1, 3, 0, 4, st.fence); s.put(4, 2, 7, S('torch', 3)); roof(s, st, w, h, d); void r
  return { w, d, beds: [] }
}
const farm: Draw = (s, st, r) => {
  const w = 9, d = 9, c1 = r.pick(st.crop), c2 = r.pick(st.crop)
  s.base(0, 0, 8, 8, B.dirt); s.air(0, 0, 0, 8, 3, 8)
  s.walls(0, -1, 0, 8, -1, 8, (x) => st.log | (st.flat ? 0 : x === 0 || x === 8 ? 2 : 1))
  s.box(1, -1, 1, 7, -1, 7, B.farmland | 1); s.box(4, -1, 1, 4, -1, 7, B.water)
  s.box(1, 0, 1, 7, 0, 7, (x) => (x === 4 ? -1 : (x < 4 ? c1 : c2) | (3 + r.int(5))))
  for (const x of [0, 8]) for (const z of [0, 8]) { s.put(x, 0, z, st.fence); s.put(x, 1, z, B.torch) }
  return { w, d, beds: [] }
}
const pen: Draw = (s, st) => {
  s.base(0, 0, 8, 6, B.grass); s.air(0, 0, 0, 8, 3, 6); s.walls(0, 0, 0, 8, 0, 6, (x, _, z) => (z === 0 && x === 4 ? S((st.flat ? 'palm' : st.door) + '_gate') : st.fence)); s.put(1, 0, 5, B.hay); s.put(7, 0, 5, S('barrel')); for (const x of [0, 8]) s.put(x, 1, 0, B.torch)
  return { w: 9, d: 7, beds: [] }
}
const stall: Draw = (s, st, r) => {
  s.base(0, 0, 4, 3, st.path); s.air(0, 0, 0, 4, 3, 3); const c = r.pick(['red', 'blue', 'yellow', 'lime', 'purple'])
  for (const x of [0, 4]) for (const z of [0, 3]) s.box(x, 0, z, x, 1, z, st.fence); s.box(0, 2, 0, 4, 2, 3, (x) => (x % 2 ? S('enamel_white_slab') : S(`enamel_${c}_slab`))); s.box(1, 0, 0, 3, 0, 0, r.chance(0.5) ? B.barrel : B.crate); s.put(1, 1, 0, r.pick([B.melon, B.pumpkin, B.hay]))
  return { w: 5, d: 4, beds: [] }
}
export const BUILDINGS: [Draw, number, number, number][] = [[cottage, 7, 7, 6], [longhouse, 7, 10, 3], [tall, 7, 7, 3], [library, 9, 7, 1], [smithy, 10, 7, 1.3], [chapel, 7, 11, 1], [barn, 9, 9, 1.3], [farm, 9, 9, 4], [pen, 9, 7, 1.6], [stall, 5, 4, 1.5]]
export const ONCE = new Set<Draw>([library, smithy, chapel, barn])
export const [HOUSE_A, HOUSE_B] = [cottage, tall]
export const DRAW = { cottage, longhouse, tall, library, smithy, chapel, barn, farm, pen, stall }

export function well(s: Site, st: Style) {
  s.base(-3, -3, 3, 3, st.path); s.air(-3, 0, -3, 3, 6, 3); s.box(-3, -1, -3, 3, -1, 3, (x, _, z) => (Math.abs(x) === 3 && Math.abs(z) === 3 ? -1 : st.path))
  s.base(-1, -1, 1, 1, st.base, -5); s.walls(-1, -4, -1, 1, 0, 1, st.base); s.box(0, -4, 0, 0, -1, 0, B.water); s.put(0, 0, 0, 0)
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(x, 1, z, x, 2, z, st.fence); s.box(-1, 3, -1, 1, 3, 1, S(st.flat ? 'sandstone_slab' : 'cobble_slab')); s.put(0, 3, 0, st.lamp)
}
export function lampPost(s: Site, st: Style) { s.put(0, -1, 0, st.base, Op.Pillar); s.box(0, 0, 0, 0, 2, 0, st.fence); s.put(0, 3, 0, st.lamp) }
