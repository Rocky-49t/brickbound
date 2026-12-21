// Block registry. A block *state* is a 16-bit number: 10 bits of block id, 6 bits of variant.
// Saves refer to blocks by key, so entries may be added or reordered freely.

export type Shape =
  | 'cube' | 'log' | 'slab' | 'stairs' | 'slope' | 'pane' | 'fence' | 'door' | 'trapdoor'
  | 'button' | 'lever' | 'torch' | 'cross' | 'sign' | 'text'
export type Pass = 0 | 1 | 2 // solid, cut-out, translucent
export type SoundKind = 'stone' | 'wood' | 'grass' | 'sand' | 'glass' | 'metal' | 'snow' | 'cloth'
export type Category = 'Natural' | 'Wood' | 'Stone' | 'Building' | 'Glass' | 'Enamel' | 'Lights' | 'Working'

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
  sway: 0 | 1 | 2
  solid: boolean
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
  shapes?: Shape[]; shape?: Shape; sway?: 0 | 1 | 2; solid?: boolean; base?: string
}
function add(key: string, name: string, cat: Category, o: Opt = {}) {
  const side = tile(o.s ?? key)
  const def: BlockDef = {
    id: blocks.length, key, name, cat, shape: o.shape ?? 'cube', base: o.base ?? key,
    side, top: o.t ? tile(o.t) : side, bottom: o.b ? tile(o.b) : o.t ? tile(o.t) : side,
    pass: o.pass ?? 0, emit: o.emit ?? 0, sound: o.sound ?? 'stone', sway: o.sway ?? 0, solid: o.solid ?? true,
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

add('air', 'Air', 'Natural', { solid: false })
add('grass', 'Grass', 'Natural', { t: 'grass_top', s: 'grass_side', b: 'dirt', sound: 'grass' })
add('dirt', 'Dirt', 'Natural', { sound: 'grass', shapes: CUT })
add('path', 'Trodden Path', 'Natural', { t: 'path', s: 'path', sound: 'grass', shapes: ['slab'] })
add('moss', 'Moss', 'Natural', { sound: 'grass', shapes: CUT })
add('sand', 'Sand', 'Natural', { sound: 'sand' })
add('redsand', 'Ochre Sand', 'Natural', { sound: 'sand' })
add('gravel', 'Gravel', 'Natural', { sound: 'sand' })
add('clay', 'Clay', 'Natural', { sound: 'sand' })
add('snow', 'Snow', 'Natural', { sound: 'snow', shapes: CUT })
add('ice', 'Ice', 'Natural', { pass: 2, sound: 'glass' })
add('water', 'Still Water', 'Natural', { pass: 2, solid: false, sway: 2, sound: 'snow' })
add('tuft', 'Grass Tuft', 'Natural', { shape: 'cross', pass: 1, solid: false, sway: 1, sound: 'grass' })
add('poppy', 'Coral Bloom', 'Natural', { shape: 'cross', pass: 1, solid: false, sway: 1, sound: 'grass' })
add('bluebell', 'Bluebell', 'Natural', { shape: 'cross', pass: 1, solid: false, sway: 1, sound: 'grass' })
add('daisy', 'Daisy', 'Natural', { shape: 'cross', pass: 1, solid: false, sway: 1, sound: 'grass' })

for (const [k, n] of [['oak', 'Oak'], ['birch', 'Birch'], ['walnut', 'Walnut']]) {
  add(`${k}_log`, `${n} Log`, 'Wood', { shape: 'log', t: `${k}_end`, sound: 'wood' })
  add(`${k}_planks`, `${n} Planks`, 'Wood', { sound: 'wood', shapes: ALL })
  add(`${k}_leaves`, `${n} Leaves`, 'Wood', { pass: 1, sway: 1, sound: 'grass' })
}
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

add('brick', 'Clay Brick', 'Building', { shapes: ALL })
add('tile_check', 'Checker Tile', 'Building', { shapes: ['slab'] })
add('roof_tile', 'Roof Tile', 'Building', { shapes: CUT })
add('concrete', 'Concrete', 'Building', { shapes: ALL })
add('plaster', 'Plaster', 'Building', { shapes: ALL })
add('timber_frame', 'Timber Frame', 'Building', { sound: 'wood' })
add('steel', 'Steel Plate', 'Building', { sound: 'metal', shapes: ALL })
add('copper', 'Copper Plate', 'Building', { sound: 'metal', shapes: ALL })
add('gold', 'Gold Plate', 'Building', { sound: 'metal', shapes: CUT })
add('grate', 'Iron Grate', 'Building', { sound: 'metal', pass: 1, shapes: ['slab', 'pane'] })
add('thatch', 'Thatch', 'Building', { sound: 'grass', shapes: CUT })
add('asphalt', 'Asphalt', 'Building', { shapes: ['slab', 'slope'] })
add('carpet', 'Woven Wool', 'Building', { sound: 'cloth', shapes: CUT })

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
for (const [k, n] of ENAMEL) add(`enamel_${k}`, `${n} Enamel`, 'Enamel', { shapes: ALL })

add('torch', 'Torch', 'Lights', { shape: 'torch', emit: 27, solid: false, pass: 1, sound: 'wood' })
add('lantern', 'Lantern', 'Lights', { emit: 30, sound: 'metal' })
add('glow', 'Glow Block', 'Lights', { emit: 31, sound: 'glass', shapes: ['slab', 'pane'] })
add('lamp', 'Lamp Panel', 'Lights', { emit: 31, sound: 'glass', base: 'lamp' })
add('lamp_off', 'Lamp Panel (off)', 'Lights', { sound: 'glass', base: 'lamp' })
add('neon_pink', 'Pink Neon', 'Lights', { emit: 22, sound: 'glass', shapes: ['slab', 'pane'] })
add('neon_cyan', 'Cyan Neon', 'Lights', { emit: 22, sound: 'glass', shapes: ['slab', 'pane'] })
add('ember', 'Ember Rock', 'Lights', { emit: 18 })

for (const [k, n, snd] of [['oak', 'Oak', 'wood'], ['walnut', 'Walnut', 'wood'], ['steel', 'Steel', 'metal']] as [string, string, SoundKind][]) {
  for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) tile(`door_${k}_${c}_${r}`)
  add(`${k}_door`, `${n} Door`, 'Working', { shape: 'door', s: `door_${k}_0_0`, pass: 1, sound: snd })
  for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) tile(`trap_${k}_${c}_${r}`)
  add(`${k}_trapdoor`, `${n} Trapdoor`, 'Working', { shape: 'trapdoor', s: `trap_${k}_0_0`, pass: 1, sound: snd })
}
add('button', 'Button', 'Working', { shape: 'button', s: 'stone', solid: false })
add('lever', 'Lever', 'Working', { shape: 'lever', s: 'lever', solid: false, sound: 'wood' })
add('sign', 'Sign', 'Working', { shape: 'sign', s: 'birch_planks', solid: false, sound: 'wood' })
add('text', 'Floating Text', 'Working', { shape: 'text', s: 'enamel_yellow', solid: false, sound: 'cloth' })

export const B = Object.fromEntries(blocks.map((b) => [b.key, stateOf(b.id)])) as Record<string, number>
export const AIR = 0
export const defOf = (s: number) => blocks[s >> VBITS] ?? blocks[0]

// ---------------------------------------------------------------- directions
// 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
export const DIR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const
// Quarter turns: rotation r faces ROT_DIR[r]
export const ROT_DIR = [4, 1, 5, 0]
export const DIR_ROT = [3, 1, -1, -1, 0, 2]

export type Box = [number, number, number, number, number, number] // in 1/16 block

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

/** Neighbour mask bits: 1 +x, 2 -x, 4 +z, 8 -z. Used by panes and fences. */
export function boxesOf(state: number, mask = 0): Box[] {
  const d = defOf(state), v = variantOf(state)
  switch (d.shape) {
    case 'cube': case 'log': return [[0, 0, 0, 16, 16, 16]]
    case 'slab': return [([[0, 0, 0, 16, 8, 16], [0, 8, 0, 16, 16, 16], [0, 0, 8, 16, 16, 16], [0, 0, 0, 8, 16, 16], [0, 0, 0, 16, 16, 8], [8, 0, 0, 16, 16, 16]] as Box[])[v] ?? [0, 0, 0, 16, 8, 16]]
    case 'stairs': {
      const bs: Box[] = [[0, 0, 0, 16, 8, 16], [0, 8, 8, 16, 16, 16]]
      return bs.map((b) => rotBox(v & 4 ? flipBox(b) : b, v & 3))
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
    case 'text': return [[6, 6, 6, 10, 10, 10]]
  }
}

// ---------------------------------------------------------------- fast lookup tables, indexed by state
const N = 1 << 16
export const OPAQUE = new Uint8Array(N) // full cube that hides neighbours
export const FACEMASK = new Uint8Array(N) // faces that stop light
export const EMIT = new Uint8Array(N)
export const SOLID = new Uint8Array(N)
export const CUBE = new Uint8Array(N)
for (const b of blocks) {
  for (let v = 0; v < 64; v++) {
    const s = stateOf(b.id, v)
    const cube = b.shape === 'cube' || b.shape === 'log'
    CUBE[s] = cube && b.id !== 0 ? 1 : 0
    OPAQUE[s] = cube && b.pass === 0 && b.id !== 0 ? 1 : 0
    EMIT[s] = b.emit
    SOLID[s] = b.solid ? 1 : 0
    let m = 0
    if (OPAQUE[s]) m = 63
    else if (b.pass === 0 && b.solid && (b.shape === 'slab' || b.shape === 'stairs' || b.shape === 'slope')) {
      if (b.shape === 'slab') m = [8, 4, 16, 2, 32, 1][v] ?? 0
      else m = (v & 4 ? 4 : 8) | (1 << ROT_DIR[v & 3])
    }
    FACEMASK[s] = m
  }
}

/** Should a pane or fence at `self` reach towards neighbour state `n`? */
export function connects(self: number, n: number) {
  if (OPAQUE[n]) return true
  const a = defOf(self).shape, b = defOf(n)
  if (b.shape === a) return true
  return a === 'pane' && b.key === 'glass' || (a === 'fence' && b.shape === 'pane')
}
export function connectMask(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number, s: number) {
  const sh = defOf(s).shape
  if (sh !== 'pane' && sh !== 'fence') return 0
  return (connects(s, get(x + 1, y, z)) ? 1 : 0) | (connects(s, get(x - 1, y, z)) ? 2 : 0) |
    (connects(s, get(x, y, z + 1)) ? 4 : 0) | (connects(s, get(x, y, z - 1)) ? 8 : 0)
}

// ---------------------------------------------------------------- transforms for the editor
const turnDir = (d: number) => [4, 5, 2, 3, 1, 0][d] // +x→+z→-x→-z
const SLAB_DIR = [3, 2, 4, 1, 5, 0]
/** Rotates a state a quarter turn about Y, matching (x,z) → (-z,x). */
export function rotateState(s: number): number {
  const d = defOf(s), v = variantOf(s), id = d.id
  switch (d.shape) {
    case 'log': return stateOf(id, v === 1 ? 2 : v === 2 ? 1 : 0)
    case 'slab': return v < 2 ? s : stateOf(id, SLAB_DIR.indexOf(turnDir(SLAB_DIR[v])))
    case 'stairs': case 'slope': case 'door': case 'trapdoor': case 'sign': return stateOf(id, (v & ~3) | ((v + 1) & 3))
    case 'pane': return stateOf(id, v ^ 1)
    case 'button': case 'lever': return stateOf(id, (v & 8) | turnDir(v & 7))
    case 'torch': return v ? stateOf(id, 1 + (v & 3)) : s
    default: return s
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
    case 'sign': return axis === 1 ? s : stateOf(id, (v & ~3) | flipRot(v))
    case 'button': case 'lever': return stateOf(id, (v & 8) | flipDir(v & 7))
    case 'torch': return v && axis !== 1 ? stateOf(id, 1 + flipRot(v - 1)) : s
    default: return s
  }
}
