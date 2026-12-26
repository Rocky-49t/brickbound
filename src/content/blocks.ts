// Block registry. A block *state* is a 16-bit number: 10 bits of block id, 6 bits of variant.
// Saves refer to blocks by key, so entries may be added or reordered freely.
import { ALL_MACHINES, LATER, NEWEST, machineOf, MACHINES, ON, type Machine } from './machines'

export type Shape =
  | 'cube' | 'log' | 'slab' | 'stairs' | 'slope' | 'pane' | 'fence' | 'door' | 'trapdoor'
  | 'button' | 'lever' | 'torch' | 'cross' | 'sign' | 'text'
  | 'fluid' | 'layer' | 'tall' | 'crop' | 'ladder' | 'bed' | 'bed2' | 'chest' | 'front' | 'cactus' | 'farmland'
  | 'campfire' | 'flat' | 'smalllamp' | 'door1' | 'trapdoor1' | 'gate' | 'rocks'
  | 'candle' | 'pot' | 'chain' | 'flag' | 'bits' | 'fire' | 'grave'
  | 'mach' | 'cable' | 'seat' | 'wing' | 'balloon' | 'flap' | 'track'
export type Pass = 0 | 1 | 2 // solid, cut-out, translucent
export type SoundKind = 'stone' | 'wood' | 'grass' | 'sand' | 'glass' | 'metal' | 'snow' | 'cloth'
  | 'dirt' | 'gravel' | 'plant' | 'leaves' | 'deep' | 'brick' | 'mud' | 'water' | 'crystal' | 'ceramic'
export type Category = 'Natural' | 'Wood' | 'Stone' | 'Building' | 'Glass' | 'Enamel' | 'Cloth' | 'Lights' | 'Working' | 'Machines' | 'Vehicles' | 'Weapons'

export interface BlockDef {
  id: number
  key: string
  name: string
  cat: Category
  shape: Shape
  base: string
  top: number
  side: number
  bottom: number
  pass: Pass
  emit: number
  sound: SoundKind
  sway: 0 | 1 | 2 | 3 // 1 leaves and plants, 2 water, 3 lava
  solid: boolean
  /** Coloured by the climate map: 1 grass, 2 foliage, 3 water. */
  tint: 0 | 1 | 2 | 3
  /** Light lost when passing through. */
  dim: number
  /** Texture frames for crops and other staged blocks. */
  frames: number
  front: number
  /** Only offered in worlds of this scale. */
  only: 0 | 1 | 2
  /** Left out of the creative catalog. */
  hidden: boolean
}

export const VBITS = 6
export const stateOf = (id: number, variant = 0) => (id << VBITS) | variant
export const blockId = (s: number) => s >> VBITS
export const variantOf = (s: number) => s & 63

export const tiles: string[] = []
const tileIndex = new Map<string, number>()
export function tile(name: string) {
  let i = tileIndex.get(name)
  if (i === undefined) tileIndex.set(name, (i = tiles.push(name) - 1))
  return i
}

export const blocks: BlockDef[] = []
export const byKey = new Map<string, BlockDef>()

interface Opt {
  t?: string; s?: string; b?: string; pass?: Pass; emit?: number; sound?: SoundKind
  shapes?: Shape[]; shape?: Shape; sway?: 0 | 1 | 2 | 3; solid?: boolean; base?: string
  tint?: 0 | 1 | 2 | 3; dim?: number; frames?: number; front?: string; only?: 1 | 2; hidden?: boolean
}
function add(key: string, name: string, cat: Category, o: Opt = {}) {
  const n = o.frames ?? 1, side = tile(n > 1 ? `${o.s ?? key}_0` : o.s ?? key)
  for (let i = 1; i < n; i++) tile(`${o.s ?? key}_${i}`)
  const def: BlockDef = {
    id: blocks.length, key, name, cat, shape: o.shape ?? 'cube', base: o.base ?? key,
    side, top: o.t ? tile(o.t) : side, bottom: o.b ? tile(o.b) : o.t ? tile(o.t) : side,
    pass: o.pass ?? 0, emit: o.emit ?? 0, sound: o.sound ?? 'stone', sway: o.sway ?? 0, solid: o.solid ?? true,
    tint: o.tint ?? 0, dim: o.dim ?? 0, frames: n, front: o.front ? tile(o.front) : side, only: o.only ?? 0, hidden: o.hidden ?? false,
  }
  blocks.push(def)
  byKey.set(key, def)
  const label: Partial<Record<Shape, string>> = { slab: 'Slab', stairs: 'Stairs', slope: 'Slope', pane: 'Pane', fence: 'Fence' }
  for (const sh of o.shapes ?? []) {
    add(`${key}_${sh}`, `${name} ${label[sh]}`, cat, { ...o, s: o.s ?? key, shape: sh, shapes: undefined, base: key })
  }
}

const CUT: Shape[] = ['slab', 'stairs', 'slope']
const ALL: Shape[] = ['slab', 'stairs', 'slope', 'pane', 'fence']

const PLANT: Opt = { shape: 'cross', pass: 1, solid: false, sway: 1, sound: 'plant' }
add('air', 'Air', 'Natural', { solid: false })
add('grass', 'Grass', 'Natural', { t: 'grass_top', s: 'grass_side', b: 'dirt', sound: 'grass', tint: 1 })
add('dirt', 'Dirt', 'Natural', { sound: 'dirt', shapes: CUT })
add('path', 'Trodden Path', 'Natural', { t: 'path', s: 'path', sound: 'dirt', shapes: ['slab'] })
add('moss', 'Moss', 'Natural', { sound: 'grass', shapes: CUT })
add('sand', 'Sand', 'Natural', { sound: 'sand' })
add('redsand', 'Ochre Sand', 'Natural', { sound: 'sand' })
add('gravel', 'Gravel', 'Natural', { sound: 'gravel' })
add('clay', 'Clay', 'Natural', { sound: 'mud' })
add('snow', 'Snow', 'Natural', { sound: 'snow', shapes: CUT })
add('ice', 'Ice', 'Natural', { pass: 2, sound: 'glass', dim: 1 })
add('water', 'Water', 'Natural', { shape: 'fluid', pass: 2, solid: false, sway: 2, sound: 'water', tint: 3, dim: 2 })
add('tuft', 'Grass Tuft', 'Natural', { ...PLANT, tint: 1 })
add('poppy', 'Coral Bloom', 'Natural', PLANT)
add('bluebell', 'Bluebell', 'Natural', PLANT)
add('daisy', 'Daisy', 'Natural', PLANT)
// Added for generated worlds
add('coarse', 'Coarse Dirt', 'Natural', { sound: 'dirt' })
add('podzol', 'Forest Litter', 'Natural', { t: 'podzol_top', s: 'podzol_side', b: 'dirt', sound: 'dirt' })
add('mud', 'Mud', 'Natural', { sound: 'mud' })
add('farmland', 'Farmland', 'Natural', { shape: 'farmland', t: 'farmland', s: 'dirt', b: 'dirt', front: 'farmland_wet', sound: 'dirt', hidden: true })
add('snow_layer', 'Snow Layer', 'Natural', { shape: 'layer', s: 'snow', sound: 'snow', solid: false })
add('snowy_grass', 'Snowy Grass', 'Natural', { t: 'snow', s: 'snowy_side', b: 'dirt', sound: 'snow' })
add('packed_ice', 'Packed Ice', 'Natural', { sound: 'glass', shapes: CUT })
add('ash', 'Ash', 'Natural', { sound: 'sand' })
add('ash_layer', 'Ash Layer', 'Natural', { shape: 'layer', s: 'ash', sound: 'sand', solid: false })
add('lava', 'Lava', 'Natural', { shape: 'fluid', pass: 0, solid: false, sway: 3, emit: 30, sound: 'mud' })
add('fern', 'Fern', 'Natural', { ...PLANT, tint: 1 })
add('dead_bush', 'Dry Shrub', 'Natural', PLANT)
add('tulip', 'Tulip', 'Natural', PLANT)
add('rose', 'Wild Rose', 'Natural', PLANT)
add('lavender', 'Lavender', 'Natural', PLANT)
add('orchid', 'Marsh Orchid', 'Natural', PLANT)
add('mushroom_red', 'Red Mushroom', 'Natural', { ...PLANT, sway: 0 })
add('mushroom_brown', 'Brown Mushroom', 'Natural', { ...PLANT, sway: 0, emit: 2 })
add('berry_bush', 'Berry Bush', 'Natural', { ...PLANT, shape: 'crop', frames: 4 })
add('tall_grass', 'Tall Grass', 'Natural', { ...PLANT, shape: 'tall', frames: 2, tint: 1 })
add('tall_fern', 'Tall Fern', 'Natural', { ...PLANT, shape: 'tall', frames: 2, tint: 1 })
add('sunflower', 'Sunflower', 'Natural', { ...PLANT, shape: 'tall', frames: 2 })
add('reeds', 'Sugar Reeds', 'Natural', { ...PLANT })
add('cactus', 'Cactus', 'Natural', { shape: 'cactus', t: 'cactus_top', s: 'cactus_side', b: 'cactus_top', pass: 1, sound: 'cloth' })
add('vine', 'Vines', 'Natural', { shape: 'ladder', pass: 1, solid: false, sway: 0, sound: 'plant', tint: 2 })
add('lily', 'Lily Pad', 'Natural', { shape: 'flat', pass: 1, sound: 'plant', tint: 1 })
add('seagrass', 'Seagrass', 'Natural', { ...PLANT, dim: 2 })
add('web', 'Cobweb', 'Natural', { shape: 'cross', pass: 1, solid: false, sound: 'cloth' })
add('melon', 'Melon', 'Natural', { t: 'melon_top', s: 'melon_side', sound: 'wood' })
add('pumpkin', 'Pumpkin', 'Natural', { t: 'pumpkin_top', s: 'pumpkin_side', sound: 'wood' })
add('mushroom_cap', 'Mushroom Cap', 'Natural', { sound: 'cloth' })
add('mushroom_stem', 'Mushroom Stem', 'Natural', { sound: 'cloth' })

/** key, name, leaves take the climate colour */
/** The sign made of a wood. The first one there was is of birch and has kept its plain name. */
export const signOf = (wood: string) => (wood === 'birch' ? 'sign' : `${wood}_sign`)
export const WOODS: [string, string, boolean][] = [['oak', 'Oak', true], ['birch', 'Birch', false], ['walnut', 'Walnut', false], ['pine', 'Pine', false], ['kapok', 'Kapok', true], ['acacia', 'Acacia', true], ['redwood', 'Redwood', false], ['maple', 'Maple', false], ['cherry', 'Cherry', false], ['palm', 'Palm', false]]
for (const [k, n, t] of WOODS) {
  add(`${k}_log`, `${n} Log`, 'Wood', { shape: 'log', t: `${k}_end`, sound: 'wood' })
  add(`${k}_planks`, `${n} Planks`, 'Wood', { sound: 'wood', shapes: ALL })
  add(`${k}_leaves`, `${n} Leaves`, 'Wood', { pass: 1, sway: 1, sound: 'leaves', tint: t ? 2 : 0, dim: 2 })
  add(`${k}_sapling`, `${n} Sapling`, 'Natural', PLANT)
}
add('pine_leaves_snowy', 'Snowy Pine Leaves', 'Wood', { pass: 1, sway: 1, sound: 'leaves', dim: 2 })
add('maple_leaves_gold', 'Golden Maple Leaves', 'Wood', { pass: 1, sway: 1, sound: 'leaves', dim: 2 })
add('crate', 'Crate', 'Wood', { sound: 'wood' })
add('shelf', 'Bookshelf', 'Wood', { t: 'oak_planks', sound: 'wood' })

add('stone', 'Stone', 'Stone', { shapes: ALL })
add('cobble', 'Cobble', 'Stone', { shapes: ALL })
add('mossy_cobble', 'Mossy Cobble', 'Stone', { shapes: CUT })
add('stone_brick', 'Stone Brick', 'Stone', { shapes: ALL })
add('slate', 'Slate', 'Stone', { shapes: CUT })
add('slate_brick', 'Slate Brick', 'Stone', { shapes: ALL })
add('marble', 'Marble', 'Stone', { shapes: ALL })
add('sandstone', 'Sandstone', 'Stone', { shapes: ALL })
add('basalt', 'Basalt', 'Stone', { shapes: CUT })

// Rock and ore
add('bedrock', 'Worldstone', 'Stone', { sound: 'deep' })
add('deepslate', 'Deepslate', 'Stone', { sound: 'deep', shapes: CUT })
add('deep_cobble', 'Deepslate Cobble', 'Stone', { sound: 'deep', shapes: ALL })
add('deep_brick', 'Deepslate Brick', 'Stone', { sound: 'deep', shapes: ALL })
add('duskstone', 'Duskstone', 'Stone', { sound: 'deep', shapes: ALL }) // lies between stone and deepslate
add('dusk_brick', 'Duskstone Brick', 'Stone', { sound: 'deep', shapes: ALL })
add('granite', 'Granite', 'Stone', { shapes: CUT })
add('andesite', 'Andesite', 'Stone', { shapes: CUT })
add('limestone', 'Limestone', 'Stone', { shapes: ALL })
add('red_sandstone', 'Ochre Sandstone', 'Stone', { shapes: ALL })
add('cracked_brick', 'Cracked Stone Brick', 'Stone')
add('mossy_brick', 'Mossy Stone Brick', 'Stone', { shapes: CUT })
add('chiseled', 'Carved Stone', 'Stone')
add('obsidian', 'Obsidian', 'Stone', { sound: 'deep' })
for (const [k, n] of [['terra', 'Terracotta'], ['terra_white', 'Pale Terracotta'], ['terra_yellow', 'Amber Terracotta'], ['terra_orange', 'Orange Terracotta'], ['terra_red', 'Red Terracotta'], ['terra_brown', 'Umber Terracotta']]) add(k, n, 'Stone', { sound: 'ceramic', shapes: CUT })
/** key, name */
export const ORES: [string, string][] = [['coal', 'Coal'], ['copper', 'Copper'], ['iron', 'Iron'], ['gold', 'Gold'], ['azurite', 'Azurite'], ['diamond', 'Diamond'], ['emberite', 'Emberite']]
for (const [k, n] of ORES) {
  if (k !== 'emberite') add(`${k}_ore`, `${n} Ore`, 'Stone')
  add(`deep_${k}_ore`, `Deep ${n} Ore`, 'Stone', { sound: 'deep', emit: k === 'emberite' ? 12 : 0 })
}
add('coal_block', 'Coal Block', 'Stone')
add('azurite_block', 'Azurite Block', 'Stone', { sound: 'crystal' })
add('diamond_block', 'Diamond Block', 'Stone', { sound: 'crystal' })
add('emberite_block', 'Emberite Block', 'Stone', { sound: 'metal', emit: 16 })

add('brick', 'Clay Brick', 'Building', { sound: 'brick', shapes: ALL })
add('mud_brick', 'Mud Brick', 'Building', { sound: 'brick', shapes: ALL })
add('hay', 'Hay Bale', 'Building', { shape: 'log', t: 'hay_end', s: 'hay_side', sound: 'grass' })
add('tile_check', 'Checker Tile', 'Building', { sound: 'ceramic', shapes: ['slab'] })
add('roof_tile', 'Roof Tile', 'Building', { sound: 'ceramic', shapes: CUT })
add('concrete', 'Concrete', 'Building', { shapes: ALL })
add('plaster', 'Plaster', 'Building', { shapes: ALL })
add('timber_frame', 'Timber Frame', 'Building', { sound: 'wood' })
add('steel', 'Steel Plate', 'Building', { sound: 'metal', shapes: ALL })
add('copper', 'Copper Plate', 'Building', { sound: 'metal', shapes: ALL })
add('gold', 'Gold Plate', 'Building', { sound: 'metal', shapes: CUT })
add('grate', 'Iron Grate', 'Building', { sound: 'metal', pass: 1, shapes: ['slab', 'pane'] })
add('thatch', 'Thatch', 'Building', { sound: 'grass', shapes: CUT })
add('asphalt', 'Asphalt', 'Building', { shapes: ['slab', 'slope'] })
add('carpet', 'White Wool', 'Cloth', { s: 'wool_white', sound: 'cloth', shapes: CUT })

add('glass', 'Clear Glass', 'Glass', { pass: 1, sound: 'glass', shapes: ['pane', 'slab'] })
add('frosted', 'Frosted Glass', 'Glass', { pass: 2, sound: 'glass', shapes: ['pane', 'slab', 'slope'] })
for (const [k, n] of [['rose', 'Rose'], ['amber', 'Amber'], ['mint', 'Mint'], ['azure', 'Azure'], ['violet', 'Violet'], ['smoke', 'Smoke']])
  add(`glass_${k}`, `${n} Glass`, 'Glass', { pass: 2, sound: 'glass', shapes: ['pane', 'slab', 'slope'] })

export const ENAMEL: [string, string, string][] = [
  ['white', 'White', '#f4f3ee'], ['silver', 'Silver', '#c3c7cb'], ['gray', 'Gray', '#8a9097'], ['charcoal', 'Charcoal', '#4a4f57'], ['black', 'Black', '#22242a'],
  ['cream', 'Cream', '#f0e2bd'], ['tan', 'Tan', '#d2ae7d'], ['caramel', 'Caramel', '#b0763f'], ['brown', 'Brown', '#7a4c2c'], ['umber', 'Umber', '#4b2f22'],
  ['blush', 'Blush', '#f3b9b0'], ['coral', 'Coral', '#ec7663'], ['red', 'Red', '#cf3a33'], ['maroon', 'Maroon', '#842830'],
  ['peach', 'Peach', '#f6b98a'], ['orange', 'Orange', '#ec8330'], ['rust', 'Rust', '#b4522a'],
  ['lemon', 'Lemon', '#f5e27a'], ['yellow', 'Yellow', '#f1c232'],
  ['lime', 'Lime', '#a4cf4c'], ['green', 'Green', '#4fa548'], ['forest', 'Forest', '#2b6b41'],
  ['seafoam', 'Seafoam', '#9adfc4'], ['teal', 'Teal', '#2f9e98'], ['pine', 'Pine', '#1f5a5e'],
  ['sky', 'Sky', '#93cdf0'], ['blue', 'Blue', '#3f7fd6'], ['navy', 'Navy', '#28407f'],
  ['lilac', 'Lilac', '#c6b2ea'], ['purple', 'Purple', '#7d51b8'], ['pink', 'Pink', '#ef8fbd'], ['magenta', 'Magenta', '#c33f8c'],
]
for (const [k, n] of ENAMEL) add(`enamel_${k}`, `${n} Enamel`, 'Enamel', { sound: 'ceramic', shapes: ALL })

add('torch', 'Torch', 'Lights', { shape: 'torch', emit: 27, solid: false, pass: 1, sound: 'wood' })
add('lantern', 'Lantern', 'Lights', { emit: 30, sound: 'metal' })
add('glow', 'Glow Block', 'Lights', { emit: 31, sound: 'glass', shapes: ['slab', 'pane'] })
add('lamp', 'Lamp Panel', 'Lights', { emit: 31, sound: 'glass', base: 'lamp' })
add('lamp_off', 'Lamp Panel (off)', 'Lights', { sound: 'glass', base: 'lamp' })
add('neon_pink', 'Pink Neon', 'Lights', { emit: 22, sound: 'glass', shapes: ['slab', 'pane'] })
add('neon_cyan', 'Cyan Neon', 'Lights', { emit: 22, sound: 'glass', shapes: ['slab', 'pane'] })
add('ember', 'Ember Rock', 'Lights', { emit: 18 })
add('hand_lantern', 'Hand Lantern', 'Lights', { shape: 'smalllamp', s: 'hand_lantern', emit: 28, pass: 1, sound: 'metal' })
add('campfire', 'Campfire', 'Lights', { shape: 'campfire', s: 'oak_log', t: 'flame_0', emit: 26, pass: 1, sound: 'wood', solid: false })
/** Pictures a flame runs through. The shader counts on them lying one after another. */
export const FLAMES = 8
for (let i = 1; i < FLAMES; i++) tile(`flame_${i}`)
add('fire', 'Fire', 'Natural', { shape: 'fire', frames: FLAMES, emit: 27, pass: 1, sound: 'cloth', solid: false, hidden: true })
add('jack', 'Pumpkin Lantern', 'Lights', { shape: 'front', t: 'pumpkin_top', s: 'pumpkin_side', front: 'jack_face', emit: 28, sound: 'wood' })

for (const [k, n, snd] of [['oak', 'Oak', 'wood'], ['walnut', 'Walnut', 'wood'], ['steel', 'Steel', 'metal']] as [string, string, SoundKind][]) {
  for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) tile(`door_${k}_${c}_${r}`)
  add(`${k}_door`, `${n} Door`, 'Working', { shape: 'door', s: `door_${k}_0_0`, pass: 1, sound: snd, only: 2 })
  for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) tile(`trap_${k}_${c}_${r}`)
  add(`${k}_trapdoor`, `${n} Trapdoor`, 'Working', { shape: 'trapdoor', s: `trap_${k}_0_0`, pass: 1, sound: snd, only: 2 })
}
for (const [k, n] of [...WOODS, ['steel', 'Steel']]) {
  const snd = k === 'steel' ? 'metal' : 'wood'
  add(`${k}_door1`, `${n} Door`, 'Working', { shape: 'door1', s: `gate_${k}`, frames: 2, pass: 1, sound: snd, only: 1 })
  add(`${k}_trapdoor1`, `${n} Trapdoor`, 'Working', { shape: 'trapdoor1', s: `hatch_${k}`, pass: 1, sound: snd, only: 1 })
  if (k !== 'steel') add(`${k}_gate`, `${n} Fence Gate`, 'Working', { shape: 'gate', s: `${k}_planks`, sound: 'wood' })
}
add('craft', 'Crafting Table', 'Working', { t: 'craft_top', s: 'craft_side', b: 'oak_planks', sound: 'wood' })
add('furnace', 'Furnace', 'Working', { shape: 'front', t: 'furnace_top', s: 'furnace_side', front: 'furnace_front' })
add('furnace_lit', 'Furnace', 'Working', { shape: 'front', t: 'furnace_top', s: 'furnace_side', front: 'furnace_fire', emit: 24, base: 'furnace', hidden: true })
add('chest', 'Chest', 'Working', { shape: 'chest', t: 'chest_top', s: 'chest_side', sound: 'wood' })
add('barrel', 'Barrel', 'Working', { t: 'barrel_top', s: 'barrel_side', sound: 'wood' })
add('bed', 'Red Bed', 'Cloth', { shape: 'bed', s: 'wool_red', b: 'oak_planks', sound: 'cloth', only: 1 })
add('ladder', 'Ladder', 'Working', { shape: 'ladder', pass: 1, solid: false, sound: 'wood' })
add('cage', 'Creature Cage', 'Working', { pass: 1, sound: 'metal' })
add('wheat', 'Wheat', 'Natural', { ...PLANT, shape: 'crop', frames: 8, hidden: true })
add('carrots', 'Carrots', 'Natural', { ...PLANT, shape: 'crop', frames: 4, hidden: true })
add('potatoes', 'Potatoes', 'Natural', { ...PLANT, shape: 'crop', frames: 4, hidden: true })
add('melon_stem', 'Melon Stem', 'Natural', { ...PLANT, shape: 'crop', frames: 4, hidden: true })
add('pumpkin_stem', 'Pumpkin Stem', 'Natural', { ...PLANT, shape: 'crop', frames: 4, hidden: true })
add('button', 'Button', 'Working', { shape: 'button', s: 'stone', solid: false })
add('lever', 'Lever', 'Working', { shape: 'lever', s: 'lever', solid: false, sound: 'wood' })
add('sign', 'Birch Sign', 'Working', { shape: 'sign', s: 'birch_planks', solid: false, sound: 'wood' })
for (const [k, n] of WOODS) if (k !== 'birch') add(signOf(k), `${n} Sign`, 'Working', { shape: 'sign', s: `${k}_planks`, solid: false, sound: 'wood' })
add('text', 'Floating Text', 'Working', { shape: 'text', s: 'enamel_yellow', solid: false, sound: 'cloth' })

// Details of the wild
add('pebbles', 'Pebbles', 'Natural', { shape: 'rocks', s: 'andesite', solid: false })
add('leaf_litter', 'Fallen Leaves', 'Natural', { shape: 'flat', pass: 1, solid: false, sound: 'leaves' })
add('shells', 'Seashells', 'Natural', { shape: 'flat', pass: 1, solid: false, sound: 'ceramic' })
add('kelp', 'Kelp', 'Natural', { ...PLANT, dim: 2 })
export const CORALS: [string, string][] = [['fire', 'Fire'], ['sun', 'Sun'], ['violet', 'Violet'], ['azure', 'Azure']]
for (const [k, n] of CORALS) { add(`coral_${k}`, `${n} Coral`, 'Natural', { ...PLANT, sway: 0, dim: 2, emit: 4 }); add(`coral_${k}_block`, `${n} Coral Block`, 'Natural', { sound: 'ceramic' }) }
add('stalagmite', 'Stalagmite', 'Natural', { ...PLANT, sway: 0, sound: 'stone' })
add('stalactite', 'Stalactite', 'Natural', { ...PLANT, sway: 0, sound: 'stone' })
add('icicle', 'Icicle', 'Natural', { ...PLANT, sway: 0, sound: 'glass' })
add('glow_vine', 'Glow Vine', 'Natural', { ...PLANT, emit: 18 })
add('crystal', 'Crystal Cluster', 'Natural', { ...PLANT, sway: 0, emit: 14, sound: 'crystal' })
add('crystal_block', 'Crystal Block', 'Stone', { sound: 'crystal', emit: 6, shapes: CUT })
add('bone_block', 'Bone Block', 'Stone', { shape: 'log', t: 'bone_end', s: 'bone_side' })
add('rail', 'Rails', 'Working', { shape: 'track', pass: 1, solid: false, sound: 'metal' })

/** The colours that cloth can be dyed. White wool is the block called `carpet`, from before there were others. */
export const CLOTH: [string, string][] = [
  ['white', 'White'], ['silver', 'Silver'], ['gray', 'Gray'], ['black', 'Black'], ['brown', 'Brown'], ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'],
  ['lime', 'Lime'], ['green', 'Green'], ['teal', 'Teal'], ['sky', 'Sky'], ['blue', 'Blue'], ['purple', 'Purple'], ['magenta', 'Magenta'], ['pink', 'Pink'],
]
for (const [k, n] of CLOTH) {
  if (k !== 'white') add(`wool_${k}`, `${n} Wool`, 'Cloth', { sound: 'cloth', shapes: CUT })
  add(`rug_${k}`, `${n} Carpet`, 'Cloth', { shape: 'flat', s: `wool_${k}`, solid: false, sound: 'cloth' })
  if (k !== 'red') add(`bed_${k}`, `${n} Bed`, 'Cloth', { shape: 'bed', s: `wool_${k}`, b: 'oak_planks', sound: 'cloth', only: 1 })
}
export const woolOf = (k: string) => (k === 'white' ? 'carpet' : `wool_${k}`)
export const bedOf = (k: string) => (k === 'red' ? 'bed' : `bed_${k}`)
add('flag', 'Flag', 'Cloth', { shape: 'flag', s: 'oak_planks', solid: false, sound: 'cloth', hidden: true })
add('loom', 'Loom', 'Working', { shape: 'front', t: 'loom_top', s: 'loom_side', front: 'loom_front', sound: 'wood' })
add('chest2', 'Chest', 'Working', { shape: 'chest', t: 'chest_top', s: 'chest_side', sound: 'wood', hidden: true })
add('tnt', 'TNT', 'Working', { t: 'tnt_top', s: 'tnt_side', b: 'tnt_bottom', sound: 'grass' })
add('candle', 'Candle', 'Lights', { shape: 'candle', solid: false, sound: 'mud', emit: 12 })
add('pot', 'Flower Pot', 'Working', { shape: 'pot', s: 'terra', t: 'pot_top', b: 'terra', pass: 1, sound: 'ceramic', solid: false })
add('chain', 'Chain', 'Building', { shape: 'chain', s: 'chain', sound: 'metal', solid: false, pass: 1 })
add('sponge', 'Sponge', 'Natural', { sound: 'cloth' })
add('gel_block', 'Bounce Block', 'Natural', { sound: 'mud' })
add('smooth_stone', 'Smooth Stone', 'Stone', { shapes: CUT })
add('polished_granite', 'Polished Granite', 'Stone', { shapes: CUT })
add('polished_andesite', 'Polished Andesite', 'Stone', { shapes: CUT })
add('copper_old', 'Weathered Copper', 'Building', { sound: 'metal', shapes: ALL })
/** A cell shared by blocks smaller or larger than itself; what it holds is kept outside the block (see engine/fine.ts). */
add('bits', 'Small Blocks', 'Building', { shape: 'bits', s: 'stone', hidden: true })
/** Stands where somebody died, with what they carried. Those without anything inside are ordinary blocks to build with. */
add('grave', 'Gravestone', 'Stone', { shape: 'grave', s: 'grave_side', t: 'grave_top', front: 'grave_front' })
/** Doors, trapdoors and beds for worlds of half-size blocks: the same furniture, made of more blocks. */
for (const [k, n] of WOODS) {
  if (k === 'oak' || k === 'walnut') continue // these came first
  for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) tile(`door_${k}_${c}_${r}`)
  add(`${k}_door`, `${n} Door`, 'Working', { shape: 'door', s: `door_${k}_0_0`, pass: 1, sound: 'wood', only: 2 })
  for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) tile(`trap_${k}_${c}_${r}`)
  add(`${k}_trapdoor`, `${n} Trapdoor`, 'Working', { shape: 'trapdoor', s: `trap_${k}_0_0`, pass: 1, sound: 'wood', only: 2 })
}
for (const [k, n] of CLOTH) add(k === 'red' ? 'bed2' : `bed2_${k}`, `${n} Bed`, 'Cloth', { shape: 'bed2', s: `wool_${k}`, b: 'oak_planks', sound: 'cloth', only: 2 })
/** What can stand in a flower pot, by variant. */
export const POTTED = ['', 'poppy', 'bluebell', 'daisy', 'tulip', 'rose', 'lavender', 'orchid', 'mushroom_red', 'mushroom_brown', 'fern', 'dead_bush', 'cactus', 'reeds', 'crystal', 'berry_bush', ...WOODS.map((w) => w[0] + '_sapling'), ...CORALS.map((c) => 'coral_' + c[0])]

/** Lives in water and counts as water. */
export const aquatic = (key: string) => key === 'seagrass' || key === 'kelp' || (key.startsWith('coral_') && !key.endsWith('_block'))
/** Hangs from what is above it. */
export const hanging = (key: string) => key === 'stalactite' || key === 'icicle' || key === 'glow_vine'

// ---------------------------------------------------------------- the machine update
/** Cables lie on the faces of a cell; the variant says which ones, one bit for each of DIR6. */
for (const [k, n] of CLOTH) add(`cable_${k}`, `${n} Cable`, 'Machines', { shape: 'cable', solid: false, sound: 'metal' })
const machine = (m: Machine) => add(m.key, m.name, m.cat, m.whole ? { sound: m.sound, s: m.tile } : { shape: 'mach', s: m.parts![0][6], t: m.parts![0][7] ?? m.parts![0][6], sound: m.sound ?? 'metal', solid: m.solid ?? true, hidden: m.hidden })
for (const m of MACHINES) machine(m)
/** Glass of a headlight, in the upper bits of its variant. */
export const LAMPS = ['', '_amber', '_red', '_blue']
for (const c of LAMPS.slice(1)) { tile('headlight' + c); tile('headlight_on' + c) }
for (const m of ALL_MACHINES) for (const l of [m.parts, m.lit, m.loose]) for (const q of l ?? []) { tile(q[6]); if (q[7]) tile(q[7]) }
add('seat', 'Seat', 'Vehicles', { shape: 'seat', s: 'wool_red', sound: 'cloth' })
for (const [k] of CLOTH) { tile(`balloon_${k}`); tile(`wing_${k}`) }
add('wing', 'Wing', 'Vehicles', { shape: 'wing', s: 'wing_white', sound: 'metal' })
add('wing_slope', 'Sloped Wing', 'Vehicles', { shape: 'wing', s: 'wing_white', sound: 'metal' })
add('flap', 'Flap', 'Vehicles', { shape: 'flap', s: 'flap', sound: 'metal' })
add('balloon', 'Balloon', 'Vehicles', { shape: 'balloon', s: 'balloon_white', sound: 'cloth' })
for (let i = 0; i < 4; i++) tile(`rail_curve_${i}`)
for (let i = 0; i < 16; i++) tile(`rail_switch_${i}`)
add('rail_switch', 'Rail Switch', 'Machines', { shape: 'track', pass: 1, solid: false, s: 'rail_switch_0', sound: 'metal' })
add('rubber', 'Rubber Block', 'Building', { sound: 'cloth' })
add('brass', 'Brass Plate', 'Building', { sound: 'metal', shapes: ALL })
add('riveted', 'Riveted Steel', 'Building', { sound: 'metal', shapes: ALL })
add('aluminum', 'Aluminum Panel', 'Building', { sound: 'metal', shapes: ALL })
for (const [k, n] of [['sulfur', 'Sulfur'], ['bauxite', 'Bauxite']]) { add(`${k}_ore`, `${n} Ore`, 'Stone'); add(`deep_${k}_ore`, `Deep ${n} Ore`, 'Stone', { sound: 'deep' }) }
add('oil_shale', 'Oil Shale', 'Stone', { sound: 'deep' })
for (const m of LATER) machine(m)
// ---------------------------------------------------------------- the bomb update
add('uranium_ore', 'Uranium Ore', 'Stone', { emit: 3 }); add('deep_uranium_ore', 'Deep Uranium Ore', 'Stone', { sound: 'deep', emit: 3 })
/** What the land turns into under a nuclear blast. */
add('scorched', 'Scorched Earth', 'Natural', { sound: 'dirt' }); add('blast_glass', 'Blast Glass', 'Natural', { sound: 'glass', emit: 5 })
for (const m of NEWEST) machine(m)

/** Blocks with things inside them. */
export const BOXES = new Set(['chest', 'chest2', 'barrel', 'furnace', 'furnace_lit', 'grave', 'crusher', 'press', 'saw', 'mixer', 'refinery', 'breech', 'hardpoint', 'gun_mount', 'arm', 'centrifuge', 'reactor'])
/** What just keeps things, without doing anything to them. */
export const CHESTS = new Set(['chest', 'chest2', 'barrel'])
/** How many piles fit into each, where it is not the usual 27. */
export const ROOM: Record<string, number> = { furnace: 3, furnace_lit: 3, crusher: 6, press: 6, saw: 6, mixer: 6, refinery: 6, breech: 2, hardpoint: 4, gun_mount: 2, arm: 5, centrifuge: 6, reactor: 6 }
/** Machines with room for what goes in and what comes out. */
export const MILLS = new Set(['crusher', 'press', 'saw', 'mixer', 'refinery', 'centrifuge', 'reactor'])
/** The other half of a double chest, or null when it stands alone. */
export function chestTwin(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): [number, number, number] | null {
  const s = get(x, y, z), v = variantOf(s)
  if (defOf(s).key !== 'chest2') return null
  const [i, k] = [[1, 0], [0, 1], [-1, 0], [0, -1]][v & 3], q = v & 4 ? -1 : 1, n = get(x + i * q, y, z + k * q)
  return n === (s ^ 4) ? [x + i * q, y, z + k * q] : null
}

export const B = Object.fromEntries(blocks.map((b) => [b.key, stateOf(b.id)])) as Record<string, number>
/** A block by key with a variant. */
export const S = (key: string, variant = 0) => B[key] | variant
export const AIR = 0
export const defOf = (s: number) => blocks[s >> VBITS] ?? blocks[0]

// ---------------------------------------------------------------- directions
// 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
export const DIR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const
// Quarter turns: rotation r faces ROT_DIR[r]
export const ROT_DIR = [4, 1, 5, 0]
export const DIR_ROT = [3, 1, -1, -1, 0, 2]

export type Box = [number, number, number, number, number, number] // in 1/16 block; machines carry two more numbers, the pictures on the sides and on both ends

const rotBox = (b: Box, r: number): Box => {
  let [x0, y0, z0, x1, y1, z1] = b
  for (let i = 0; i < r; i++) [x0, z0, x1, z1] = [16 - z1, x0, 16 - z0, x1]
  return [x0, y0, z0, x1, y1, z1]
}
const flipBox = (b: Box): Box => [b[0], 16 - b[4], b[2], b[3], 16 - b[1], b[5]]
/** Boxes authored against the floor, moved so their base touches the face they are mounted on. */
const mountBox = (b: Box, dir: number): Box => {
  const [x0, y0, z0, x1, y1, z1] = b
  switch (dir) {
    case 2: return b
    case 3: return [x0, 16 - y1, z0, x1, 16 - y0, z1]
    case 0: return [y0, z0, x0, y1, z1, x1]
    case 1: return [16 - y1, z0, x0, 16 - y0, z1, x1]
    case 4: return [x0, z0, y0, x1, z1, y1]
    default: return [x0, z0, 16 - y1, x1, z1, 16 - y0]
  }
}

const half = (d: number, y0: number, y1: number): Box => d === 0 ? [8, y0, 0, 16, y1, 16] : d === 1 ? [0, y0, 0, 8, y1, 16] : d === 4 ? [0, y0, 8, 16, y1, 16] : [0, y0, 0, 16, y1, 8]
const cut = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), a[1], Math.max(a[2], b[2]), Math.min(a[3], b[3]), a[4], Math.min(a[5], b[5])]
/** In a neighbour mask: leave out what is drawn moving. */
export const BARE = 64
/** Boxes of a machine that faces `v`, each with the pictures it wears: seventh the sides, eighth top and bottom. */
const built = new Map<number, Box[]>()
function machBoxes(d: BlockDef, v: number, mask: number): Box[] {
  const m = machineOf.get(d.key)!
  if (m.key === 'pipe' || m.key === 'power_cable') {
    const a = m.key === 'pipe' ? 5 : 6, e = 16 - a, t = d.side, out = [[a, a, a, e, e, e, t, t]] as unknown as Box[], straight = mask === 3 || mask === 12 || mask === 48
    if (straight) out.length = 0
    for (let i = 0; i < 6; i++) if (mask & (1 << i)) { const b = [a, a, a, e, e, e, t, t], n = i >> 1; if (straight) { b[n] = 0; b[n + 3] = 16 } else if (i & 1) { b[n] = 0; b[n + 3] = a } else { b[n] = e; b[n + 3] = 16 } out.push(b as unknown as Box); if (straight) break }
    return out
  }
  if (m.key === 'belt' && (v >> 2) & 3) { // a sloped belt, in steps low enough to walk up
    const key = (d.id << 6) | v, had = built.get(key); if (had) return had
    const s = tile('belt_side'), t = tile('belt'), up = ((v >> 2) & 3) === 1, out = [0, 1, 2, 3].map((i) => [...rotBox([0, up ? Math.max(0, i * 4 - 3) : Math.max(0, 9 - i * 4), i * 4, 16, Math.min(16, up ? 7 + i * 4 : 19 - i * 4), i * 4 + 4], v & 3), s, t] as unknown as Box)
    built.set(key, out); return out
  }
  const bare = !!(mask & BARE) && !!m.loose, key = (d.id << 6) | v | (bare ? 1 << 20 : 0), had = built.get(key)
  if (had) return had
  const swap = m.key === 'hinge' && !!(v & 8)
  const on = !!(v & ON[m.turns]), out = [...(on && m.lit ? m.lit : m.parts!), ...(bare ? [] : m.loose ?? [])].map((q) => {
    const b = m.key === 'logic' ? rotBox(q.slice(0, 6) as unknown as Box, (v >> 4) & 3) : (swap ? [q[2], q[1], q[0], q[5], q[4], q[3]] : q.slice(0, 6)) as unknown as Box, s = tile(q[6]), t = tile((q[7] ?? q[6]) + (m.key === 'headlight' ? LAMPS[(v >> 4) & 3] : '')), r = m.turns === 'rot' ? rotBox(b, v & 3) : m.turns === 'dir' ? mountBox(b, (v & 7) > 5 ? 2 : v & 7) : m.turns === 'axis' ? mountBox(b, [0, 2, 4][v & 3] ?? 2) : b
    return [...r, s, t] as unknown as Box
  })
  built.set(key, out)
  return out
}
/** The side of a logic block that its answer comes out of: where the brass nose points. */
export function noseOf(v: number) { const b = mountBox(rotBox([7, 7, 0, 9, 9, 6], (v >> 4) & 3), (v & 7) > 5 ? 2 : v & 7); for (let i = 0; i < 3; i++) { if (b[i] < 1) return i * 2 + 1; if (b[i + 3] > 15) return i * 2 } return 5 }
/** A logic block that stands on something in the direction opposite `dir` and points its nose at `nose`. */
export const noseState = (v: number, nose: number) => { for (let i = 0; i < 4; i++) if (noseOf((v & 15) | (i << 4)) === nose) return (v & 15) | (i << 4); return v }
/** The axis (0 x, 1 y, 2 z) a hinge turns around. */
export function pinOf(v: number) { const b = mountBox(v & 8 ? [7, 7, 0, 9, 9, 16] : [0, 7, 7, 16, 9, 9], (v & 7) > 5 ? 2 : v & 7); return b[3] - b[0] > 9 ? 0 : b[4] - b[1] > 9 ? 1 : 2 }
/** A hinge that faces `dir` and turns around `axis`. */
export const pinState = (dir: number, axis: number) => (pinOf(dir) === axis ? dir : dir | 8)
/** The four directions along a face, in the order the bits of a cable's arms come. */
export const ALONG = [[2, 3, 4, 5], [2, 3, 4, 5], [0, 1, 4, 5], [0, 1, 4, 5], [0, 1, 2, 3], [0, 1, 2, 3]]
function cableBoxes(v: number, mask: number): Box[] {
  const out: Box[] = []
  for (let f = 0; f < 6; f++) {
    if (!(v & (1 << f))) continue
    const n = f >> 1, lo = f & 1 ? 0 : 15, put = (i: number, from: number, to: number, w: number) => { const b = [8 - w, 8 - w, 8 - w, 8 + w, 8 + w, 8 + w]; b[n] = lo; b[n + 3] = lo + 1; if (i >= 0) { b[i] = from; b[i + 3] = to } out.push(b as unknown as Box) }
    put(-1, 0, 0, 2)
    ALONG[f].forEach((d, i) => { if (mask & (1 << (f * 4 + i))) put(d >> 1, d & 1 ? 0 : 10, d & 1 ? 6 : 16, 1) })
  }
  return out.length ? out : [[6, 0, 6, 10, 1, 10], [0, 0, 7, 6, 1, 9], [10, 0, 7, 16, 1, 9]] // as an item
}
/** Fluid surface height in sixteenths, by variant. */
export const fluidTop = (v: number) => (v & 8 ? 16 : 14 - (v & 7) * 1.75)

/**
 * Neighbour mask bits: 1 +x, 2 -x, 4 +z, 8 -z for panes, fences and gates.
 * For stairs: 0 straight, 1 + direction for an outer corner, 8 + direction for an inner corner.
 */
export function boxesOf(state: number, mask = 0): Box[] {
  const d = defOf(state), v = variantOf(state)
  switch (d.shape) {
    case 'cube': case 'log': case 'front': return [[0, 0, 0, 16, 16, 16]]
    case 'fluid': return [[0, 0, 0, 16, Math.max(2, Math.round(fluidTop(v))), 16]]
    case 'layer': return [[0, 0, 0, 16, ((v & 7) + 1) * 2, 16]]
    case 'tall': case 'crop': return [[2, 0, 2, 14, d.shape === 'crop' ? 3 + Math.round((v & 7) * 1.7) : 16, 14]]
    case 'flat': return [[0, 0, 0, 16, 1, 16]]
    case 'rocks': return ([[[3, 0, 4, 8, 3, 9], [9, 0, 8, 12, 2, 12]], [[5, 0, 5, 11, 4, 10]], [[2, 0, 9, 5, 2, 13], [7, 0, 3, 11, 3, 7], [11, 0, 10, 14, 2, 13]], [[3, 0, 3, 11, 4, 10], [6, 4, 5, 10, 6, 9], [11, 0, 9, 14, 2, 13]]] as Box[][])[v & 3]
    case 'ladder': return [rotBox([0, 0, 0, 16, 16, 1], v & 3)]
    case 'cactus': return [[1, 0, 1, 15, 16, 15]]
    case 'farmland': return [[0, 0, 0, 16, 15, 16]]
    case 'chest': {
      if (d.key !== 'chest2') return [[1, 0, 1, 15, 10, 15], [1, 10, 1, 15, 14, 15], rotBox([7, 7, 15, 9, 11, 16], v & 3)]
      return ((v & 4 ? [[0, 0, 1, 15, 10, 15], [0, 10, 1, 15, 14, 15], [0, 7, 15, 1, 11, 16]] : [[1, 0, 1, 16, 10, 15], [1, 10, 1, 16, 14, 15], [15, 7, 15, 16, 11, 16]]) as Box[]).map((b) => rotBox(b, v & 3))
    }
    case 'candle': return ([[[7, 7, 7]], [[4, 7, 6], [9, 5, 9]], [[3, 5, 9], [7, 8, 4], [11, 6, 10]], [[3, 5, 10], [5, 8, 4], [11, 6, 5], [9, 4, 11]]])[v & 3] // each stick, then its flame
      .flatMap(([x, h, z]) => [[x - 1, 0, z - 1, x + 2, h, z + 2], [x, h, z, x + 1, h + 3, z + 1]] as Box[])
    case 'pot': return [[5, 0, 5, 11, 6, 11], ...(POTTED[v] === 'cactus' ? [[6, 6, 6, 10, 15, 10] as Box] : [])]
    case 'chain': return v === 1 ? [[0, 7, 7, 16, 9, 9]] : v === 2 ? [[7, 7, 0, 9, 9, 16]] : [[7, 0, 7, 9, 16, 9]]
    case 'flag': {
      const m = v >> 4 // standing on a pole, on a wall, hanging from above, or lying flat
      return m === 0 ? [[7, 0, 7, 9, 16, 9]] : m === 1 ? [rotBox([0, 13, 0, 16, 16, 1], (v >> 2) & 3)] : m === 2 ? [[4, 14, 4, 12, 16, 12]] : [[0, 0, 0, 16, 1, 16]]
    }
    case 'bed': { const b: Box[] = [[0, 0, 0, 16, 3, 16], [0, 3, 0, 16, 9, 16]]; if (v & 4) b.push(rotBox([2, 9, 8, 14, 11, 15], v & 3)); return b }
    // two blocks wide and four long: bit 2 is the side, bits 3 and 4 count from the foot
    case 'bed2': { const b: Box[] = [[0, 0, 0, 16, 5, 16], [0, 5, 0, 16, 13, 16]]; if (v >> 3 === 3) b.push(rotBox(v & 4 ? [0, 13, 2, 12, 16, 14] : [4, 13, 2, 16, 16, 14], v & 3)); return b }
    case 'smalllamp': return v & 1 ? [[5, 2, 5, 11, 9, 11], [7, 9, 7, 9, 16, 9]] : [[5, 0, 5, 11, 7, 11], [6, 7, 6, 10, 9, 10]]
    case 'campfire': return [[2, 0, 1, 6, 4, 15], [10, 0, 1, 14, 4, 15], [1, 3, 3, 15, 6, 6], [1, 3, 10, 15, 6, 13]]
    case 'door1': return [rotBox(!(v & 4) ? [0, 0, 0, 16, 16, 3] : v & 8 ? [13, 0, 0, 16, 16, 16] : [0, 0, 0, 3, 16, 16], v & 3)]
    case 'trapdoor1': return [v & 4 ? rotBox([0, 0, 13, 16, 16, 16], v & 3) : v & 8 ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16]]
    case 'gate': {
      const post: Box[] = [[0, 4, 7, 2, 16, 9], [14, 4, 7, 16, 16, 9]]
      const bars: Box[] = v & 4 ? [[0, 6, 9, 2, 9, 15], [0, 12, 9, 2, 15, 15], [14, 6, 9, 16, 9, 15], [14, 12, 9, 16, 15, 15]] : [[2, 6, 7, 14, 9, 9], [2, 12, 7, 14, 15, 9], [6, 9, 7, 10, 12, 9]]
      return [...post, ...bars].map((b) => rotBox(b, v & 3))
    }
    case 'slab': return [([[0, 0, 0, 16, 8, 16], [0, 8, 0, 16, 16, 16], [0, 0, 8, 16, 16, 16], [0, 0, 0, 8, 16, 16], [0, 0, 0, 16, 16, 8], [8, 0, 0, 16, 16, 16]] as Box[])[v] ?? [0, 0, 0, 16, 8, 16]]
    case 'stairs': {
      const f = ROT_DIR[v & 3], up = v & 4, y0 = up ? 0 : 8, h = half(f, y0, y0 + 8), base: Box = [0, 8 - y0, 0, 16, 16 - y0, 16]
      if (!mask) return [base, h]
      return mask < 8 ? [base, cut(h, half(mask - 1, y0, y0 + 8))] : [base, h, cut(half(f ^ 1, y0, y0 + 8), half(mask - 8, y0, y0 + 8))]
    }
    case 'slope': { // collision approximation only; rendering uses a real wedge
      const out: Box[] = []
      for (let i = 0; i < 8; i++) {
        const b: Box = [0, 0, i * 2, 16, i * 2 + 2, i * 2 + 2]
        out.push(rotBox(v & 4 ? flipBox(b) : b, v & 3))
      }
      return out
    }
    case 'pane': {
      if (!mask) return [v & 1 ? [7, 0, 0, 9, 16, 16] : [0, 0, 7, 16, 16, 9]]
      const x0 = mask & 2 ? 0 : 7, x1 = mask & 1 ? 16 : 9, z0 = mask & 8 ? 0 : 7, z1 = mask & 4 ? 16 : 9
      const out: Box[] = [[x0, 0, 7, x1, 16, 9]]
      if (z0 === 0) out.push([7, 0, 0, 9, 16, 7])
      if (z1 === 16) out.push([7, 0, 9, 9, 16, 16])
      return out
    }
    case 'fence': {
      const out: Box[] = [[5, 0, 5, 11, 16, 11]]
      for (const y of [4, 11]) {
        if (mask & 1) out.push([11, y, 7, 16, y + 3, 9])
        if (mask & 2) out.push([0, y, 7, 5, y + 3, 9])
        if (mask & 4) out.push([7, y, 11, 9, y + 3, 16])
        if (mask & 8) out.push([7, y, 0, 9, y + 3, 5])
      }
      return out
    }
    case 'door': {
      const b: Box = !(v & 4) ? [0, 0, 0, 16, 16, 3] : v & 8 ? [13, 0, 0, 16, 16, 16] : [0, 0, 0, 3, 16, 16]
      return [rotBox(b, v & 3)]
    }
    case 'trapdoor': {
      const b: Box = !(v & 4) ? [0, 13, 0, 16, 16, 16] : v & 8 ? [13, 0, 0, 16, 16, 16] : [0, 0, 0, 3, 16, 16]
      return [rotBox(b, v & 3)]
    }
    case 'button': return [mountBox([4, 0, 5, 12, v & 8 ? 1 : 3, 11], v & 7)]
    case 'lever': {
      const up = !!(v & 8)
      return ([[5, 0, 3, 11, 2, 13], up ? [7, 2, 9, 9, 11, 11] : [7, 2, 5, 9, 11, 7]] as Box[]).map((b) => mountBox(b, v & 7))
    }
    case 'torch': {
      if (v === 0) return [[7, 0, 7, 9, 10, 9]]
      return [rotBox([7, 3, 0, 9, 13, 2], (v - 1) & 3)]
    }
    case 'cross': return [[2, 0, 2, 14, 13, 14]]
    case 'sign': return v & 4 ? [rotBox([0, 3, 0, 16, 13, 1], v & 3)] : [rotBox([0, 6, 7, 16, 16, 8], v & 3), [7, 0, 7, 9, 6, 9]]
    case 'text': return [[2, 4, 2, 14, 12, 14]]
    case 'fire': return [[0, 0, 0, 16, 14, 16]]
    case 'grave': return ([[1, 0, 4, 15, 3, 14], [2, 3, 6, 14, 13, 11], [3, 13, 6, 13, 15, 11], [5, 15, 6, 11, 16, 11]] as Box[]).map((b) => rotBox(b, v & 3))
    case 'bits': case 'balloon': return [[0, 0, 0, 16, 16, 16]]
    case 'mach': return machBoxes(d, v, mask)
    case 'cable': return cableBoxes(v, mask)
    case 'seat': return ([[4, 0, 4, 12, 3, 12], [2, 3, 2, 14, 8, 14], [2, 8, 1, 14, 16, 4]] as Box[]).map((b) => rotBox(b, v & 3))
    case 'wing': if (d.key === 'wing_slope') return [0, 1, 2, 3].map((i) => rotBox([0, i * 4, i * 4, 16, Math.min(16, i * 4 + 5), i * 4 + 4], v & 3)); return [([[0, 6, 0, 16, 10, 16], [6, 0, 0, 10, 16, 16], [0, 0, 6, 16, 16, 10]] as Box[])[v & 3] ?? [0, 6, 0, 16, 10, 16]]
    // bit 2 stands it up, bit 3 leaves the panel out for the one that moves
    case 'flap': { const l: Box[] = [[0, 6, 13, 16, 10, 16], [0, 7, 0, 16, 9, 13]]; return (v & 8 || mask & BARE ? l.slice(0, 1) : l).map((b) => rotBox(v & 4 ? [b[1], b[0], b[2], b[4], b[3], b[5]] : b, v & 3)) }
    case 'track': return [[0, 0, 0, 16, d.key === 'rail' && v > 5 ? 8 : 1, 16]]
  }
}

// ---------------------------------------------------------------- fast lookup tables, indexed by state
const N = 1 << 16
export const OPAQUE = new Uint8Array(N) // full cube that hides neighbours
export const FACEMASK = new Uint8Array(N) // faces that stop light
export const HIDE = new Uint8Array(N) // faces that fully cover whatever they touch
export const EMIT = new Uint8Array(N)
export const SOLID = new Uint8Array(N)
export const CUBE = new Uint8Array(N)
export const DIM = new Uint8Array(N)
export const FLUID = new Uint8Array(N) // 1 water, 2 lava
/** Light given off by a cell of small blocks, by the low three bits of its variant. The other three say which ways light cannot pass: up and down, along x, along z. */
export const GLOW = [0, 6, 10, 14, 18, 22, 26, 31]
for (const b of blocks) {
  for (let v = 0; v < 64; v++) {
    const s = stateOf(b.id, v)
    const cube = b.shape === 'cube' || b.shape === 'log' || b.shape === 'front' || b.shape === 'balloon'
    CUBE[s] = cube && b.id !== 0 ? 1 : 0
    OPAQUE[s] = cube && b.pass === 0 && b.id !== 0 ? 1 : 0
    const mach = machineOf.get(b.key)
    EMIT[s] = b.shape === 'candle' ? 11 + (v & 3) * 5 : mach?.emit && v & ON[mach.turns] ? (b.key === 'headlight' && v & 48 ? 13 : mach.emit) : b.emit
    DIM[s] = b.dim
    FLUID[s] = b.key === 'water' || aquatic(b.key) ? 1 : b.key === 'lava' ? 2 : 0
    SOLID[s] = b.solid || (b.shape === 'layer' && (v & 7) > 3) ? 1 : 0
    let m = 0, h = 0
    if (OPAQUE[s]) m = h = 63
    else if (b.shape === 'bits') { EMIT[s] = GLOW[v & 7]; m = v >> 3 === 7 ? 63 : (v & 8 ? 8 : 0) | (v & 16 ? 1 : 0) | (v & 32 ? 16 : 0) }
    else if (b.shape === 'farmland') m = h = 8
    else if (b.shape === 'layer') { h = (v & 7) === 7 ? 63 : 8; m = (v & 7) === 7 ? 63 : 0 }
    else if (b.pass === 0 && b.solid && (b.shape === 'slab' || b.shape === 'stairs' || b.shape === 'slope')) {
      if (b.shape === 'slab') m = h = [8, 4, 16, 2, 32, 1][v] ?? 0
      else { h = v & 4 ? 4 : 8; m = h | (1 << ROT_DIR[v & 3]); if (b.shape === 'slope') h = m }
    }
    FACEMASK[s] = m; HIDE[s] = h
  }
}
/** How readily a block catches fire from one beside it, and how fast fire eats it, by block id. Both follow Minecraft. */
export const IGNITE = new Uint8Array(1024), BURN = new Uint8Array(1024)
for (const b of blocks) {
  const k = b.key, s = b.sound
  const [i, n] = k === 'tnt' ? [15, 100] : k === 'shelf' ? [30, 20] : k === 'coal_block' ? [5, 5] : b.base === 'thatch' || k === 'hay' ? [60, 20]
    : b.cat === 'Machines' || b.cat === 'Weapons' || ['craft', 'chest', 'chest2', 'barrel', 'loom', 'sign', 'torch', 'campfire', 'lever', 'melon', 'pumpkin', 'jack', 'flag', 'fire'].includes(k) || b.shape === 'bed' || b.shape === 'bed2' || b.shape === 'sign' ? [0, 0]
    : b.shape === 'log' && s === 'wood' ? [5, 5] : s === 'wood' ? [5, 20] : k === 'leaf_litter' || k === 'web' ? [60, 100] : s === 'leaves' ? [30, 60]
    : k === 'vine' || k === 'glow_vine' ? [15, 100] : b.shape === 'flat' && s === 'cloth' ? [60, 20] : b.base.startsWith('wool_') || b.base === 'carpet' ? [30, 60]
    : s === 'plant' && (b.shape === 'cross' || b.shape === 'tall' || k === 'berry_bush') && !aquatic(k) && !k.endsWith('_sapling') && !k.startsWith('mushroom') && k !== 'reeds' ? [60, 100] : [0, 0]
  IGNITE[b.id] = i; BURN[b.id] = n
}
export const isWater = (s: number) => FLUID[s] === 1
export const isLava = (s: number) => FLUID[s] === 2

/** Seats, wings and balloons keep their color in the upper bits of the variant. */
export const DYED = new Set(['seat', 'wing', 'wing_slope', 'balloon'])
export const hueOf = (s: number) => CLOTH[(s >> 2) & 15][0]
const GLASS: Record<string, number> = { red: 2, pink: 2, magenta: 2, yellow: 1, orange: 1, brown: 1, blue: 3, sky: 3, teal: 3, purple: 3 }
/** A block after it was dyed by hand, or nothing if it takes no dye. */
export function dyedAs(s: number, hue: string): number | null {
  const k = blocks[s >> 6]?.key; if (k === 'headlight') return (s & ~48) | ((GLASS[hue] ?? 0) << 4)
  const i = CLOTH.findIndex((c) => c[0] === hue); return DYED.has(k) && i >= 0 ? (s & ~60) | (i << 2) : null
}
/** Should a pane or fence at `self` reach towards neighbour state `n`? */
export function connects(self: number, n: number) {
  if (OPAQUE[n]) return true
  const a = defOf(self).shape, b = defOf(n)
  if (b.shape === a) return true
  return a === 'pane' && b.key === 'glass' || (a === 'fence' && (b.shape === 'pane' || b.shape === 'gate'))
}
type Get = (x: number, y: number, z: number) => number
/** Blocks that signal cables, power cables, pipes and shafts reach out to, by block id. */
/** Which of the 16 colors a signal cable has, or −1. */
export const HUE = new Int8Array(1024).fill(-1)
CLOTH.forEach(([k], i) => { HUE[byKey.get(`cable_${k}`)!.id] = i })
export const HUES: [string, string][] = CLOTH.map(([k, n]) => [k, n])
export const SIGNAL = new Uint8Array(1024), CURRENT = new Uint8Array(1024), LIQUID = new Uint8Array(1024), TURNS = new Uint8Array(1024)
{
  const set = (t: Uint8Array, l: string) => { for (const k of l.split(' ')) t[byKey.get(k)!.id] = 1 }
  for (const b of blocks) if (['button', 'lever', 'door', 'door1', 'trapdoor', 'trapdoor1', 'gate'].includes(b.shape)) SIGNAL[b.id] = 1
  set(SIGNAL, 'lamp lamp_off tnt logic sensor gauge radio sounder piston slider hinge hub coupling winch wheel flap gearbox pump steam_engine combustion_engine motor crusher press saw mixer refinery drill_head helm seat burner headlight rail_switch breech hardpoint shell gun_mount targeting radar sonar camera screen ballast jet_engine belt chute arm keeper catapult centrifuge reactor nuke')
  set(CURRENT, 'power_cable motor generator battery solar_panel crusher press saw mixer refinery drill_head pump winch hinge hub piston slider radar sonar arm belt centrifuge reactor')
  set(LIQUID, 'pipe tank pump combustion_engine steam_engine refinery burner hinge hub jet_engine reactor')
  set(TURNS, 'shaft gearbox crank steam_engine combustion_engine motor generator hub wheel rail_truck crusher press saw mixer refinery drill_head pump winch belt centrifuge')
}
const PIPE = byKey.get('pipe')!.id, WIRE = byKey.get('power_cable')!.id, BUNDLE = byKey.get('cable_bundle')!.id
/** Does the cable lying on face `f` of a cell carry on in direction `d`? Says where to: 0 no, 1 the same cell, 2 next door, 3 around the outer edge. */
export function cableWay(get: Get, x: number, y: number, z: number, s: number, f: number, d: number): 0 | 1 | 2 | 3 {
  if (s & (1 << d)) return 1
  const [i, j, k] = DIR6[d], q = get(x + i, y + j, z + k), id = q >> 6
  if (id === s >> 6 && q & (1 << f)) return 2
  if (id === BUNDLE || SIGNAL[id]) return 2
  if (OPAQUE[q]) return 0
  const [a, b, c] = DIR6[f], r = get(x + i + a, y + j + b, z + k + c)
  return r >> 6 === s >> 6 && r & (1 << (d ^ 1)) ? 3 : 0
}
function cableMask(get: Get, x: number, y: number, z: number, s: number) {
  let m = 0
  for (let f = 0; f < 6; f++) if (s & (1 << f)) for (let i = 0; i < 4; i++) if (cableWay(get, x, y, z, s, f, ALONG[f][i])) m |= 1 << (f * 4 + i)
  return m
}
/** How stairs bend to meet the ones around them; see boxesOf for the code. */
function stairShape(get: Get, x: number, y: number, z: number, s: number) {
  const v = variantOf(s), f = ROT_DIR[v & 3], F = DIR6[f]
  const facing = (dx: number, dz: number) => { const n = get(x + dx, y, z + dz); return defOf(n).shape === 'stairs' && (variantOf(n) & 4) === (v & 4) ? ROT_DIR[variantOf(n) & 3] : -1 }
  const free = (d: number) => facing(DIR6[d][0], DIR6[d][2]) !== f
  const a = facing(F[0], F[2])
  if (a >= 0 && a >> 1 !== f >> 1 && free(a ^ 1)) return 1 + a
  const b = facing(-F[0], -F[2])
  if (b >= 0 && b >> 1 !== f >> 1 && free(b)) return 8 + b
  return 0
}
export function connectMask(get: Get, x: number, y: number, z: number, s: number) {
  const sh = defOf(s).shape
  if (sh === 'stairs') return stairShape(get, x, y, z, s)
  if (sh === 'fire') { // the sides it licks at: four walls, the ceiling, and the floor it stands on
    const n = (i: number, j: number, k: number, b: number) => (IGNITE[get(x + i, y + j, z + k) >> 6] ? b : 0), under = get(x, y - 1, z)
    return n(1, 0, 0, 1) | n(-1, 0, 0, 2) | n(0, 0, 1, 4) | n(0, 0, -1, 8) | n(0, 1, 0, 16) | (SOLID[under] || IGNITE[under >> 6] ? 32 : 0)
  }
  if (sh === 'cable') return cableMask(get, x, y, z, s)
  if (sh === 'mach') {
    const id = s >> 6, table = id === PIPE ? LIQUID : id === WIRE ? CURRENT : null
    let m = 0
    if (table) for (let i = 0; i < 6; i++) if (table[get(x + DIR6[i][0], y + DIR6[i][1], z + DIR6[i][2]) >> 6]) m |= 1 << i
    return m
  }
  if (sh !== 'pane' && sh !== 'fence') return 0
  return (connects(s, get(x + 1, y, z)) ? 1 : 0) | (connects(s, get(x - 1, y, z)) ? 2 : 0) |
    (connects(s, get(x, y, z + 1)) ? 4 : 0) | (connects(s, get(x, y, z - 1)) ? 8 : 0)
}

// ---------------------------------------------------------------- transforms for the editor
const turnDir = (d: number) => [4, 5, 2, 3, 1, 0][d] ?? d // +x→+z→-x→-z
const SLAB_DIR = [3, 2, 4, 1, 5, 0]
/** Rotates a state a quarter turn about Y, matching (x,z) → (-z,x). */
export function rotateState(s: number): number {
  const d = defOf(s), v = variantOf(s), id = d.id
  switch (d.shape) {
    case 'log': case 'chain': return stateOf(id, v === 1 ? 2 : v === 2 ? 1 : 0)
    case 'flag': return stateOf(id, (v & 48) | ((v + 4) & 15))
    case 'slab': return v < 2 ? s : stateOf(id, SLAB_DIR.indexOf(turnDir(SLAB_DIR[v])))
    case 'stairs': case 'slope': case 'door': case 'trapdoor': case 'sign': case 'door1': case 'trapdoor1': case 'gate': case 'chest': case 'front': case 'bed': case 'bed2': case 'ladder': case 'grave': return stateOf(id, (v & ~3) | ((v + 1) & 3))
    case 'pane': return stateOf(id, v ^ 1)
    case 'track': return stateOf(id, d.key === 'rail_switch' ? (v & ~3) | ((v + 1) & 3) : v < 2 ? v ^ 1 : v < 6 ? 2 + ((v - 1) & 3) : 6 + ((v - 5) & 3))
    case 'mach': { if (d.key === 'hinge') return stateOf(id, pinState(turnDir(v & 7), 2 - pinOf(v))); if (d.key === 'logic') return stateOf(id, noseState((v & 8) | turnDir(v & 7), turnDir(noseOf(v)))); const t = machineOf.get(d.key)!.turns; return t === 'rot' ? stateOf(id, (v & ~3) | ((v + 1) & 3)) : t === 'dir' ? stateOf(id, (v & ~7) | turnDir(v & 7)) : t === 'axis' ? stateOf(id, (v & ~3) | [2, 1, 0, 3][v & 3]) : s }
    case 'cable': { let m = 0; for (let i = 0; i < 6; i++) if (v & (1 << i)) m |= 1 << turnDir(i); return stateOf(id, m) }
    case 'seat': case 'flap': return stateOf(id, (v & ~3) | ((v + 1) & 3))
    case 'wing': return stateOf(id, d.key === 'wing_slope' ? (v & ~3) | ((v + 1) & 3) : (v & ~3) | [0, 2, 1, 3][v & 3])
    case 'button': case 'lever': return stateOf(id, (v & 8) | turnDir(v & 7))
    case 'torch': return v ? stateOf(id, 1 + (v & 3)) : s
    default: return s
  }
}
/** Where a direction points after a quarter turn around an axis: y to z, z to x, x to y. */
export const tipDir = (d: number, axis: number) => { const n = d >> 1, a = (axis + 1) % 3, b = (axis + 2) % 3; return n === axis ? d : n === a ? b * 2 + (d & 1) : a * 2 + (1 - (d & 1)) }
/** Turns a state a quarter around any axis, the way tipDir does. Gives −1 for blocks that cannot lie like that. */
export function tipState(s: number, axis: number): number {
  if (axis === 1) return rotateState(rotateState(rotateState(s))) // z to x is the other way around
  const d = defOf(s), v = variantOf(s), id = d.id, T = (k: number) => tipDir(k, axis)
  switch (d.shape) {
    case 'cube': return s
    case 'log': case 'chain': { const n = T([2, 0, 4][v] ?? 2) >> 1; return stateOf(id, [1, 0, 2][n]) }
    case 'slab': return stateOf(id, SLAB_DIR.indexOf(T(SLAB_DIR[v] ?? 3)))
    case 'cable': { let m = 0; for (let i = 0; i < 6; i++) if (v & (1 << i)) m |= 1 << T(i); return stateOf(id, m) }
    case 'button': case 'lever': return stateOf(id, (v & 8) | T(v & 7))
    case 'balloon': return s
    case 'wing': { if (d.key !== 'wing' || (v & 3) > 2) return -1; const n = T([2, 0, 4][v & 3]) >> 1; return stateOf(id, (v & ~3) | [1, 0, 2][n]) }
    case 'mach': {
      if (d.key === 'hinge') return stateOf(id, pinState(T(v & 7), T(pinOf(v) * 2) >> 1))
      if (d.key === 'logic') return stateOf(id, noseState((v & 8) | T(v & 7), T(noseOf(v))))
      const t = machineOf.get(d.key)!.turns
      return t === 'dir' ? stateOf(id, (v & ~7) | T(v & 7)) : t === 'axis' ? stateOf(id, (v & ~3) | (T([0, 2, 4][v & 3] ?? 2) >> 1)) : t === '' ? s : -1
    }
    default: return -1
  }
}
/** Mirrors a state along axis 0 (x), 1 (y) or 2 (z). */
export function mirrorState(s: number, axis: 0 | 1 | 2): number {
  const d = defOf(s), v = variantOf(s), id = d.id
  const flipDir = (k: number) => (k >> 1 === axis ? k ^ 1 : k)
  const flipRot = (r: number) => DIR_ROT[flipDir(ROT_DIR[r & 3])]
  switch (d.shape) {
    case 'slab': return stateOf(id, SLAB_DIR.indexOf(flipDir(SLAB_DIR[v] ?? 3)))
    case 'stairs': case 'slope': return axis === 1 ? s ^ 4 : stateOf(id, (v & ~3) | flipRot(v))
    case 'door': case 'trapdoor': return axis === 1 ? s : stateOf(id, ((v & ~3) | flipRot(v)) ^ 8)
    case 'door1': return axis === 1 ? s : stateOf(id, ((v & ~3) | flipRot(v)) ^ 8)
    case 'trapdoor1': return axis === 1 ? s ^ 8 : stateOf(id, (v & ~3) | flipRot(v))
    case 'chest': return axis === 1 ? s : stateOf(id, ((v & ~3) | flipRot(v)) ^ (d.key === 'chest2' ? 4 : 0))
    case 'flag': return axis === 1 ? s : stateOf(id, (v & 48) | ((axis === 0 ? 16 - (v & 15) : 24 - (v & 15)) & 15))
    case 'bed2': return axis === 1 ? s : stateOf(id, ((v & ~3) | flipRot(v)) ^ 4)
    case 'sign': case 'gate': case 'front': case 'bed': case 'ladder': case 'grave': return axis === 1 ? s : stateOf(id, (v & ~3) | flipRot(v))
    case 'button': case 'lever': return stateOf(id, (v & 8) | flipDir(v & 7))
    case 'track': { if (axis === 1) return s; if (d.key === 'rail_switch') return stateOf(id, ((v & ~3) | flipRot(v)) ^ 8); if (v < 2) return s; return stateOf(id, v < 6 ? 2 + (axis === 0 ? [1, 0, 3, 2] : [3, 2, 1, 0])[v - 2] : 6 + flipRot(v - 6)) }
    case 'mach': { if (d.key === 'hinge') return stateOf(id, pinState(flipDir(v & 7), pinOf(v))); if (d.key === 'logic') return stateOf(id, noseState((v & 8) | flipDir(v & 7), flipDir(noseOf(v)))); const t = machineOf.get(d.key)!.turns; return t === 'rot' ? (axis === 1 ? s : stateOf(id, (v & ~3) | flipRot(v))) : t === 'dir' ? stateOf(id, (v & ~7) | flipDir(v & 7)) : s }
    case 'cable': { let m = 0; for (let i = 0; i < 6; i++) if (v & (1 << i)) m |= 1 << flipDir(i); return stateOf(id, m) }
    case 'seat': case 'flap': return axis === 1 ? s : stateOf(id, (v & ~3) | flipRot(v))
    case 'wing': return d.key === 'wing_slope' && axis !== 1 ? stateOf(id, (v & ~3) | flipRot(v)) : s
    case 'torch': return v && axis !== 1 ? stateOf(id, 1 + flipRot(v - 1)) : s
    default: return s
  }
}
// Pictures that no block has on a side of its own: burning wicks, saw blades, drills. The list of tiles is complete once this file has run.
for (const t of ['wick', 'saw_blade', 'drill']) tile(t)
