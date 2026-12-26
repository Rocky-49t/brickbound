import { B, blocks, byKey, defOf, EMIT, WOODS, type Category } from '../content/blocks'
import { mainOf, readFine } from '../engine/fine'
import { TIERS } from '../content/survival'
import { EXAMPLES, flagId, readFlag, SIZES } from '../content/flags'
import { sprite, SPRITE } from '../content/sprites'
import { ammoId, ammoName, gunId, gunName, GUNS, gunText, isAmmo, isGun, LOADS, readGun, type Cal } from '../weapons/guns'
import { isNuke, NUKE_KINDS, nukeId, nukeText, plainNuke, readNuke, YIELDS } from '../weapons/nuke'
import { isShell, readShell, shellId, shellName, shellText, STACKS, STARTERS } from '../weapons/design'

export interface ToolDef { id: string; name: string; hint: string; icon: string }
/** Tools that only builders use. */
export const TOOLS: ToolDef[] = [
  { id: 'tool:wand', name: 'Editor Wand', hint: 'Right-click to open the editor', icon: 'wand' },
  { id: 'tool:paint', name: 'Paint Roller', hint: 'Right-click paints a block with the block in the next slot; left-click samples', icon: 'paint' },
  { id: 'tool:teleport', name: 'Blink Wand', hint: 'Right-click to jump to where you are looking', icon: 'blink' },
  { id: 'tool:link', name: 'Link Tool', hint: 'Click something that gives a signal, then what it should work. Click it again for its other outputs', icon: 'link' },
  { id: 'tool:wrench', name: 'Wrench', hint: 'Right-click opens a machine, left-click turns a block. Shows weight, power, signals and damage, and puts lost blocks back', icon: 'wrench' },
  { id: 'tool:glue', name: 'Glue Brush', hint: 'Right-click and drag glues blocks together, left-click and drag parts them from what they touch. Sneak and click takes glue away', icon: 'glue' },
  { id: 'tool:camera', name: 'Camera', hint: 'Right-click to take the game thumbnail', icon: 'camera' },
  { id: 'tool:grow', name: 'Growing Wand', hint: 'Right-click to grow a step, left-click to shrink a step. Sneak and click for your usual size', icon: 'grow' },
  { id: 'tool:shrink', name: 'Shrinking Wand', hint: 'Right-click to shrink a step, left-click to grow a step. Sneak and click for your usual size', icon: 'shrink' },
  { id: 'tool:chisel', name: 'Chisel', hint: 'Left-click cuts a small piece out of a block, right-click fills in a piece of the block in the next slot. Change its size with [ and ]', icon: 'chisel' },
  { id: 'tool:stamp', name: 'Prefab Stamp', hint: 'Right-click to place a saved prefab', icon: 'stamp' },
]
export type ItemCat = Category | 'Materials' | 'Food' | 'Gear' | 'Creatures' | 'Tools'
export type Kind = 'pick' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'bow' | 'shears' | 'rod' | 'shield' | 'armor' | 'food' | 'bucket' | 'steel' | 'egg' | 'throw' | 'raft' | 'glider' | 'spyglass' | 'seed' | 'meal' | 'dye' | 'saddle' | 'map' | 'hook' | 'chute' | 'handbook' | 'shell' | 'gun' | 'nuke'
export interface ItemInfo {
  id: string; name: string; cat: ItemCat; max: number
  /** Block this places, or 0. */
  state: number
  tool?: ToolDef; kind?: Kind; tier?: string; hint?: string
  dur?: number // uses before it breaks
  dmg?: number; rate?: number // attack damage and attacks per second
  slot?: 0 | 1 | 2 | 3; armor?: number; tough?: number
  food?: [hunger: number, saturation: number]; after?: string // left in the hand, such as a bowl
  effect?: [string, number] // name and seconds, when eaten
  mob?: string
  only: 0 | 1 | 2
}
export const STACK = 64
const info = new Map<string, ItemInfo>()
const add = (i: Partial<ItemInfo> & { id: string; name: string; cat: ItemCat }) => { info.set(i.id, { max: STACK, state: 0, only: 0, ...i } as ItemInfo) }
// Doors, trapdoors and beds for half-size blocks stand where their one-metre versions do, although some of them came much later.
const twin = (k: string) => byKey.get(k.startsWith('bed2') ? k.replace('bed2', 'bed') : k + '1')
for (const b of blocks.filter((b) => b.only !== 2).flatMap((b) => (b.only === 1 ? [b, ...blocks.filter((q) => q.only === 2 && twin(q.key) === b)] : [b]))) if (b.id && b.key !== 'lamp_off' && !b.hidden) add({ id: b.key, name: b.name, cat: b.cat, state: b.id << 6, only: b.only, ...(b.shape === 'bed' || b.shape === 'bed2' ? { max: 1 } : b.shape === 'sign' ? { max: 16 } : {}) })

// Materials ------------------------------------------------------------------
const mat = (id: string, name: string, art: string, ramp: string, o: Partial<ItemInfo> = {}, fill?: string) => { sprite(id, art, ramp, fill); add({ id, name, cat: 'Materials', ...o }) }
mat('stick', 'Stick', 'stick', 'wood'); mat('coal', 'Coal', 'lump', 'coal'); mat('charcoal', 'Charcoal', 'lump', 'char')
mat('raw_copper', 'Raw Copper', 'raw', 'copper'); mat('raw_iron', 'Raw Iron', 'raw', 'leather'); mat('raw_gold', 'Raw Gold', 'raw', 'gold'); mat('raw_emberite', 'Raw Emberite', 'raw', 'emberite')
mat('copper_ingot', 'Copper Ingot', 'ingot', 'copper'); mat('iron_ingot', 'Iron Ingot', 'ingot', 'iron'); mat('gold_ingot', 'Gold Ingot', 'ingot', 'gold'); mat('emberite_ingot', 'Emberite Ingot', 'ingot', 'emberite', { hint: 'Forged from ore found beside deep lava. Its tools smelt what they mine' })
mat('brass_ingot', 'Brass Ingot', 'ingot', 'brass'); mat('aluminum_ingot', 'Aluminum Ingot', 'ingot', 'aluminum', { hint: 'Light and strong. For wings and aircraft' })
mat('bauxite', 'Bauxite', 'raw', 'bauxite', { hint: 'Smelt it into aluminum' }); mat('sulfur', 'Sulfur', 'powder', 'sulfur', { hint: 'Mix it with coal for blast powder' }); mat('rubber_item', 'Rubber', 'lump', 'black', { hint: 'Right-click kapok logs with shears, or refine oil' })
for (const [k, n] of [['iron', 'Iron'], ['copper', 'Copper'], ['gold', 'Gold'], ['aluminum', 'Aluminum']]) mat(`${k}_dust`, `${n} Dust`, 'powder', k, { hint: 'A Crusher turns one raw metal into two of these. Smelt them' })
mat('plate', 'Iron Plate', 'plateitem', 'iron', { hint: 'Made in a Press' }); mat('gear', 'Gear', 'gearitem', 'brass', { hint: 'Made in a Press from brass' }); mat('circuit', 'Circuit', 'circuititem', 'green', { hint: 'Made in a Press from azurite, copper and a plate' }, 'gold')
mat('raw_uranium', 'Raw Uranium', 'raw', 'uranium', { hint: 'Rare and deep down. A Geiger Counter hears it through the rock. Grind it in a Crusher' }); mat('uranium_dust', 'Uranium Dust', 'powder', 'uranium', { hint: 'A Mixer makes Yellowcake of it, with sulfur' }); mat('yellowcake', 'Yellowcake', 'powder', 'yellowcake', { hint: 'Spin it in a Centrifuge' })
mat('reactor_uranium', 'Reactor-Grade Uranium', 'ingot', 'uranium', { hint: 'Fuel for a Reactor. Another turn in a Centrifuge makes it Weapons-Grade' }); mat('weapon_uranium', 'Weapons-Grade Uranium', 'gem', 'uranium', { hint: 'For bombs' }); mat('plutonium', 'Plutonium', 'nugget', 'plutonium', { hint: 'Left behind by the fuel of a Reactor' })
mat('fusion_fuel', 'Fusion Fuel', 'gel', 'sky', { hint: 'A Refinery makes it of water and azurite' }); mat('bomb_core', 'Plutonium Core', 'ball', 'plutonium', { max: 16, hint: 'The heart of a bomb' }); mat('bomb_casing', 'Bomb Casing', 'casingitem', 'iron', { max: 16, hint: 'Holds a bomb together until it must not any more' }, 'gold'); mat('detonator', 'Detonator', 'detonatoritem', 'gray', { max: 16, hint: 'Sets everything off at the very same moment' }, 'red')
mat('iron_nugget', 'Iron Nugget', 'nugget', 'iron'); mat('gold_nugget', 'Gold Nugget', 'nugget', 'gold')
mat('diamond', 'Diamond', 'gem', 'diamond'); mat('azurite', 'Azurite', 'gem', 'azurite'); mat('flint', 'Flint', 'flint', 'black')
mat('clay_ball', 'Clay Ball', 'ball', 'clay'); mat('brick_item', 'Brick', 'brickitem', 'brick'); mat('paper', 'Paper', 'paper', 'white'); mat('book', 'Book', 'book', 'red')
mat('string', 'String', 'string', 'white'); mat('feather', 'Feather', 'feather', 'white'); mat('leather', 'Leather', 'leather', 'leather'); mat('wool', 'Wool', 'ball', 'white'); mat('bone', 'Bone', 'bone', 'white')
mat('bone_meal', 'Bone Meal', 'powder', 'white', { kind: 'meal', hint: 'Right-click a plant to make it grow' }); mat('blast_powder', 'Blast Powder', 'powder', 'black'); mat('ember_dust', 'Ember Dust', 'powder', 'emberite'); mat('bog_gel', 'Bog Gel', 'gel', 'green')
mat('mosscoin', 'Mosscoin', 'coin', 'gold', { hint: 'What villagers trade with. They pay it for crops, coal, wool and more' }, 'green')
mat('wheat', 'Wheat', 'wheat', 'yellow'); mat('sugar', 'Sugar', 'powder', 'white'); mat('bowl', 'Bowl', 'bowl', 'wood')
const seed = (id: string, name: string, block: string, ramp: string) => mat(id, name, 'seeds', ramp, { kind: 'seed', state: byKey.get(block)!.id << 6, hint: 'Plant on farmland made with a hoe' })
seed('wheat_seeds', 'Wheat Seeds', 'wheat', 'green'); seed('melon_seeds', 'Melon Seeds', 'melon_stem', 'black'); seed('pumpkin_seeds', 'Pumpkin Seeds', 'pumpkin_stem', 'white')
export const DYES: [string, string][] = [['white', 'White'], ['black', 'Black'], ['red', 'Red'], ['yellow', 'Yellow'], ['blue', 'Blue'], ['green', 'Green'], ['purple', 'Purple'], ['brown', 'Brown'], ['silver', 'Silver'], ['gray', 'Gray'], ['orange', 'Orange'], ['lime', 'Lime'], ['teal', 'Teal'], ['sky', 'Sky'], ['magenta', 'Magenta'], ['pink', 'Pink']]
for (const [k, n] of DYES) mat('dye_' + k, n + ' Dye', 'dye', k, { kind: 'dye' })

// Food -----------------------------------------------------------------------
const food = (id: string, name: string, art: string, ramp: string, hunger: number, sat: number, o: Partial<ItemInfo> = {}) => { sprite(id, art, ramp); add({ id, name, cat: 'Food', kind: 'food', food: [hunger, sat], ...o }) }
food('apple', 'Apple', 'apple', 'red', 4, 2.4); food('golden_apple', 'Golden Apple', 'apple', 'gold', 4, 9.6, { effect: ['regen', 10] }); food('bread', 'Bread', 'bread', 'brown', 5, 6)
food('beef', 'Raw Beef', 'meat', 'red', 3, 1.8); food('steak', 'Steak', 'meat', 'brown', 8, 12.8); food('pork', 'Raw Pork', 'chop', 'red', 3, 1.8); food('cooked_pork', 'Roast Pork', 'chop', 'brown', 8, 12.8)
food('mutton', 'Raw Mutton', 'chop', 'lamb', 2, 1.2); food('cooked_mutton', 'Roast Mutton', 'chop', 'leather', 6, 9.6); food('chicken', 'Raw Poultry', 'drumstick', 'poultry', 2, 1.2, { effect: ['hunger', 12] }); food('cooked_chicken', 'Roast Poultry', 'drumstick', 'leather', 6, 7.2)
food('rabbit', 'Raw Rabbit', 'drumstick', 'red', 3, 1.8); food('cooked_rabbit', 'Roast Rabbit', 'drumstick', 'copper', 5, 6); food('trout', 'Raw Trout', 'fish', 'clay', 2, 0.4); food('cooked_trout', 'Grilled Trout', 'fish', 'leather', 5, 6); food('salmon', 'Raw Salmon', 'fish', 'red', 2, 0.4); food('cooked_salmon', 'Grilled Salmon', 'fish', 'copper', 6, 9.6)
food('carrot', 'Carrot', 'carrot', 'gold', 3, 3.6, { state: byKey.get('carrots')!.id << 6 }); food('potato', 'Potato', 'potato', 'brown', 1, 0.6, { state: byKey.get('potatoes')!.id << 6 }); food('baked_potato', 'Baked Potato', 'potato', 'gold', 5, 6)
food('berries', 'Forest Berries', 'berries', 'red', 2, 0.4, { state: byKey.get('berry_bush')!.id << 6 }); food('melon_slice', 'Melon Slice', 'melon', 'red', 2, 1.2); food('cookie', 'Cookie', 'cookie', 'brown', 2, 0.4); food('pumpkin_pie', 'Pumpkin Pie', 'pie', 'gold', 8, 4.8)
food('mushroom_stew', 'Mushroom Stew', 'stew', 'leather', 6, 7.2, { max: 1, after: 'bowl' }); food('hearty_stew', 'Hearty Stew', 'stew', 'gold', 10, 12, { max: 1, after: 'bowl' }); food('ember_stew', 'Ember Stew', 'stew', 'emberite', 6, 8, { max: 1, after: 'bowl', effect: ['fireproof', 90], hint: 'Fire and lava cannot hurt you for a while' })
food('iodine', 'Iodine Tablets', 'pills', 'white', 0, 0, { max: 16, effect: ['iodine', 120], hint: 'Takes most of the radiation out of you, and keeps more from getting in for two minutes' }); food('trail_mix', 'Trail Mix', 'cookie', 'gold', 4, 7, { effect: ['swift', 20], hint: 'Run faster for a short while' }); food('rotten_flesh', 'Rotten Flesh', 'meat', 'green', 4, 0.8, { effect: ['hunger', 25] })

// Gear ------------------------------------------------------------------------
const gear = (id: string, name: string, art: string, ramp: string, o: Partial<ItemInfo>, fill?: string) => { sprite(id, art, ramp, fill); add({ id, name, cat: 'Gear', max: 1, ...o }) }
/** What color the sail of a raft is, by wood. */
const SAIL = ['orange', 'blue', 'yellow', 'green', 'purple', 'teal', 'gold', 'red', 'pink', 'sky']
/** Which wood a raft is made of, as its place in WOODS. */
export const raftWood = (id: string) => Math.max(0, WOODS.findIndex((w) => id === w[0] + '_raft'))
const SWORD: Record<string, number> = { wood: 4, stone: 5, copper: 5.5, iron: 6, gold: 4, diamond: 7, emberite: 8 }, AXE: Record<string, [number, number]> = { wood: [7, 0.8], stone: [9, 0.8], copper: [9, 0.85], iron: [9, 0.9], gold: [7, 1], diamond: [9, 1], emberite: [10, 1] }
for (const [t, T] of Object.entries(TIERS)) {
  const base = { wood: 0, stone: 1, copper: 1.5, iron: 2, gold: 0, diamond: 3, emberite: 4 }[t]!, hint = t === 'emberite' ? 'Smelts what it mines' : undefined
  gear(`${t}_sword`, `${T.name} Sword`, 'sword', T.ramp, { kind: 'sword', tier: t, dur: T.dur, dmg: SWORD[t], rate: 1.6 })
  gear(`${t}_pick`, `${T.name} Pickaxe`, 'pick', T.ramp, { kind: 'pick', tier: t, dur: T.dur, dmg: 2 + base, rate: 1.2, hint })
  gear(`${t}_axe`, `${T.name} Axe`, 'axe', T.ramp, { kind: 'axe', tier: t, dur: T.dur, dmg: AXE[t][0], rate: AXE[t][1], hint })
  gear(`${t}_shovel`, `${T.name} Shovel`, 'shovel', T.ramp, { kind: 'shovel', tier: t, dur: T.dur, dmg: 2.5 + base, rate: 1, hint })
  gear(`${t}_hoe`, `${T.name} Hoe`, 'hoe', T.ramp, { kind: 'hoe', tier: t, dur: T.dur, dmg: 1, rate: 1 + base })
}
export const ARMOR: Record<string, { name: string; ramp: string; v: [number, number, number, number]; tough: number; dur: number }> = {
  leather: { name: 'Leather', ramp: 'leather', v: [1, 3, 2, 1], tough: 0, dur: 5 }, copper: { name: 'Copper', ramp: 'copper', v: [2, 4, 3, 1], tough: 0, dur: 11 }, iron: { name: 'Iron', ramp: 'iron', v: [2, 6, 5, 2], tough: 0, dur: 15 },
  gold: { name: 'Golden', ramp: 'gold', v: [2, 5, 3, 1], tough: 0, dur: 7 }, diamond: { name: 'Diamond', ramp: 'diamond', v: [3, 8, 6, 3], tough: 2, dur: 33 }, emberite: { name: 'Emberite', ramp: 'emberite', v: [3, 8, 6, 3], tough: 3, dur: 37 },
  hazmat: { name: 'Hazmat', ramp: 'yellow', v: [1, 2, 2, 1], tough: 0, dur: 9 },
}
export const PIECES = [['helmet', 'Helmet', 11], ['chest', 'Chestplate', 16], ['legs', 'Leggings', 15], ['boots', 'Boots', 13]] as const
const SOFT = ['Cap', 'Tunic', 'Trousers', 'Boots'], SUIT = ['Hood', 'Suit', 'Trousers', 'Boots']
for (const [m, a] of Object.entries(ARMOR)) PIECES.forEach(([p, n, k], i) => gear(`${m}_${p}`, `${a.name} ${m === 'leather' ? SOFT[i] : m === 'hazmat' ? SUIT[i] : n}`, p, a.ramp, { kind: 'armor', slot: i as 0, armor: a.v[i], tough: a.tough, dur: a.dur * k, ...(m === 'hazmat' ? { hint: 'Each piece keeps out a quarter of the radiation' } : {}) }))
gear('bow', 'Bow', 'bow', 'wood', { kind: 'bow', dur: 384, hint: 'Hold right-click to draw, let go to shoot' }); gear('arrow', 'Arrow', 'arrow', 'black', { max: STACK }); gear('shield', 'Shield', 'shield', 'iron', { kind: 'shield', dur: 336, hint: 'Hold right-click to block' })
gear('fishing_rod', 'Fishing Rod', 'rod', 'wood', { kind: 'rod', dur: 64, hint: 'Right-click to cast, and again when something bites' }); gear('shears', 'Shears', 'shears', 'iron', { kind: 'shears', dur: 238, hint: 'For sheep, leaves, and the rubber in kapok logs' }); gear('flint_steel', 'Flint and Steel', 'steel', 'iron', { kind: 'steel', dur: 64, hint: 'Sets blocks, creatures and TNT alight' })
gear('bucket', 'Bucket', 'bucket', 'iron', { kind: 'bucket', max: 16 }); gear('water_bucket', 'Water Bucket', 'bucketfull', 'iron', { kind: 'bucket' }, 'blue'); gear('lava_bucket', 'Lava Bucket', 'bucketfull', 'iron', { kind: 'bucket' }, 'emberite'); gear('milk_bucket', 'Milk Bucket', 'bucketfull', 'iron', { kind: 'food', food: [0, 0], after: 'bucket', effect: ['cure', 0], hint: 'Cures whatever ails you' }, 'white')
gear('oil_bucket', 'Oil Bucket', 'bucketfull', 'iron', { kind: 'bucket' }, 'oil'); gear('fuel_bucket', 'Fuel Bucket', 'bucketfull', 'iron', { kind: 'bucket', hint: 'Right-click a tank or a combustion engine to fill it' }, 'fuel')
gear('grappling_hook', 'Grappling Hook', 'hookitem', 'iron', { kind: 'hook', dur: 400, hint: 'Right-click to throw it. Hold jump to pull yourself up the rope, right-click again to let go' }, 'leather'); gear('parachute', 'Parachute', 'chuteitem', 'leather', { kind: 'chute', hint: 'Keep it in the hotbar and press jump while falling to open it' }, 'orange')
gear('geiger_counter', 'Geiger Counter', 'geiger', 'yellow', { hint: 'Clicks near uranium, fallout and reactors: the faster, the closer' }, 'green'); gear('saddle', 'Saddle', 'saddle', 'leather', { kind: 'saddle', hint: 'Put it on a tamed horse to steer it' }); gear('handbook', 'Handbook', 'book', 'azurite', { kind: 'handbook', hint: 'Right-click to read about signals, machines and vehicles' }); gear('old_map', 'Old Map', 'oldmap', 'clay', { kind: 'map', max: 16, hint: 'Right-click to read it. It shows the way to a forgotten place' }, 'azurite')
for (const [i, [w, n]] of WOODS.entries()) gear(i ? `${w}_raft` : 'raft', `${n} Raft`, 'raft', 'of_' + w, { kind: 'raft', hint: 'Right-click water to launch it, then right-click it to climb aboard' }, SAIL[i])
gear('glider', 'Cloth Glider', 'glider', 'red', { kind: 'glider', dur: 420, hint: 'Hold it and press jump while falling to glide' }); gear('spyglass', 'Spyglass', 'spyglass', 'gold', { kind: 'spyglass', hint: 'Hold right-click to look into the distance' })
gear('egg', 'Egg', 'egg', 'white', { kind: 'throw', max: 16 }); gear('snowball', 'Snowball', 'ball', 'white', { kind: 'throw', max: 16 }); gear('charge', 'Blast Charge', 'charge', 'black', { kind: 'throw', max: 16, hint: 'Throw it and stand back. Good for mining' }); gear('blink_shard', 'Blink Shard', 'shard', 'shard', { kind: 'throw', max: 16, hint: 'Takes you to wherever it lands' })

for (const [k, n, r, f] of [['cow', 'Cow', 'brown', 'white'], ['sheep', 'Sheep', 'white', 'clay'], ['pig', 'Pig', 'red', 'copper'], ['chicken', 'Chicken', 'white', 'red'], ['duck', 'Duck', 'brown', 'green'], ['rabbit', 'Rabbit', 'leather', 'white'], ['horse', 'Horse', 'copper', 'black'], ['goat', 'Goat', 'white', 'brown'], ['boar', 'Boar', 'char', 'brown'], ['wolf', 'Wolf', 'stone', 'white'], ['bear', 'Bear', 'brown', 'black'], ['fish', 'Fish', 'azurite', 'iron'], ['villager', 'Villager', 'leather', 'green'], ['golem', 'Moss Golem', 'stone', 'green'], ['rotter', 'Rotter', 'green', 'purple'], ['rattler', 'Rattler', 'iron', 'black'], ['fizzler', 'Fizzler', 'purple', 'yellow'], ['skitter', 'Skitter', 'black', 'red'], ['mirewight', 'Mirewight', 'green', 'black'], ['ashling', 'Ashling', 'emberite', 'gold'], ['hollow', 'Hollow', 'shard', 'black']] as const) { sprite('spawn_' + k, 'spawnegg', r, f); add({ id: 'spawn_' + k, name: `${n} Egg`, cat: 'Creatures', kind: 'egg', mob: k }) }
for (const t of TOOLS) add({ id: t.id, name: t.name, cat: 'Tools', max: 1, tool: t, hint: t.hint })

/** Flags carry their picture in their name, so there is no list of them. */
function flagInfo(id: string): ItemInfo | undefined {
  const f = readFlag(id)
  if (!f) return
  const i: ItemInfo = { id, name: `${SIZES[f.size].name} ${f.tall ? 'Banner' : 'Flag'}`, cat: 'Cloth', max: 16, state: byKey.get('flag')!.id << 6, only: 0, hint: 'Place it on the ground, a wall or a ceiling; sneak to lay it flat. Right-click it to turn it. Sneak and left-click anywhere on the cloth to take it down' }
  if (flags.size > 600) flags.clear()
  flags.set(id, i)
  return i
}
const flags = new Map<string, ItemInfo>()
for (const f of EXAMPLES) { const i = flagInfo(flagId(f)); if (i) info.set(i.id, i) }
export const isFlag = (id: string) => id.startsWith('flag:')
/** A whole split block carried as an item: its contents are its name. */
export const isCarved = (id: string) => id.startsWith('bits:')
const carved = new Map<string, ItemInfo | undefined>()
function carvedInfo(id: string): ItemInfo | undefined {
  if (carved.has(id)) return carved.get(id)
  if (carved.size > 300) carved.clear()
  const f = readFine(id.slice(5)), i: ItemInfo | undefined = f ? { id, name: `Carved ${defOf(mainOf(f)).name}`, cat: 'Building', max: 64, state: B.bits, only: 0, hint: 'A copy of a block made of small pieces' } : undefined
  carved.set(id, i)
  return i
}
/** Shells carry their design in their name, too. */
const shells = new Map<string, ItemInfo | undefined>()
function shellInfo(id: string): ItemInfo | undefined {
  if (shells.has(id)) return shells.get(id)
  if (shells.size > 500) shells.clear()
  const s = readShell(id), i: ItemInfo | undefined = s ? { id, name: shellName(s), cat: 'Weapons', max: STACKS[s.size], kind: 'shell', only: 0, hint: shellText(s), state: s.drive === 'n' && s.fill !== 's' ? byKey.get('shell')!.id << 6 : 0 } : undefined
  shells.set(id, i); return i
}
/** And bombs that need a whole plane. */
const nukes = new Map<string, ItemInfo | undefined>()
function nukeInfo(id: string): ItemInfo | undefined {
  if (nukes.has(id)) return nukes.get(id)
  if (nukes.size > 300) nukes.clear()
  const n = readNuke(id), i: ItemInfo | undefined = n ? { id, name: YIELDS[n.kind].name, cat: 'Weapons', max: 1, kind: 'nuke', only: 0, hint: `${nukeText(n)}. Hang it on a Hardpoint, or set it down`, state: byKey.get('nuke')!.id << 6 } : undefined
  nukes.set(id, i); return i
}
for (const k of NUKE_KINDS) { const i = nukeInfo(nukeId(plainNuke(k)))!; info.set(i.id, i) }
/** And so do guns. */
const guns = new Map<string, ItemInfo | undefined>()
function gunInfo(id: string): ItemInfo | undefined {
  if (guns.has(id)) return guns.get(id)
  if (guns.size > 400) guns.clear()
  const g = readGun(id), i: ItemInfo | undefined = g ? { id, name: gunName(g), cat: 'Weapons', max: 1, kind: 'gun', only: 0, hint: gunText(g), state: 0 } : undefined
  guns.set(id, i); return i
}
for (const [, g] of GUNS) { const i = gunInfo(gunId(g)); if (i) info.set(i.id, i) }
for (const c of [0, 1, 2, 3] as Cal[]) for (const [l, , text] of LOADS) add({ id: ammoId(c, l), name: ammoName(c, l), cat: 'Weapons', hint: `${text || 'For guns'}. Keep it with you, and the gun is loaded from it` })
for (const s of STARTERS) { const i = shellInfo(shellId(s)); if (i) info.set(i.id, i) }
export const itemInfo = (id: string) => info.get(id) ?? (isShell(id) ? shellInfo(id) : isNuke(id) ? nukeInfo(id) : isGun(id) ? gunInfo(id) : undefined) ?? (isFlag(id) ? flags.get(id) ?? flagInfo(id) : isCarved(id) ? carvedInfo(id) : undefined)
export const ALL_ITEMS = [...info.values()]
/** Items that make sense in a world of this scale. */
export const itemsFor = (scale: 1 | 2) => ALL_ITEMS.filter((i) => !i.only || i.only === scale)
export const CATEGORIES = ['All', 'Natural', 'Wood', 'Stone', 'Building', 'Glass', 'Enamel', 'Cloth', 'Lights', 'Working', 'Machines', 'Vehicles', 'Weapons', 'Gear', 'Food', 'Materials', 'Creatures', 'Tools'] as const
export const CAT_ICON: Record<string, string> = { Natural: 'grass', Wood: 'oak_planks', Stone: 'stone_brick', Building: 'brick', Glass: 'glass_azure', Enamel: 'enamel_red', Cloth: 'wool_blue', Lights: 'lantern', Working: 'chest', Machines: 'gearbox', Vehicles: 'helm', Weapons: 'breech', Gear: 'iron_pick', Food: 'apple', Materials: 'diamond', Creatures: 'spawn_cow', Tools: 'tool:wand' }
const FROM: Record<string, string> = { chest2: 'chest', lamp_off: 'lamp', furnace_lit: 'furnace', farmland: 'dirt', wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', melon_stem: 'melon_seeds', pumpkin_stem: 'pumpkin_seeds' }
export const itemForState = (s: number) => { const k = blocks[s >> 6].key; return FROM[k] ?? k }
/** How brightly something shines in the hand, 0–31. */
export const lightOf = (id?: string) => { const i = id ? itemInfo(id) : undefined; return !i ? 0 : isCarved(i.id) ? Math.max(0, ...readFine(i.id.slice(5))!.pal.map((p) => EMIT[p.s])) : i.id === 'lava_bucket' ? 26 : i.state ? blocks[i.state >> 6].emit : 0 }
export const stateForItem = (id: string) => itemInfo(id)?.state ?? 0
/** Name for the editor, where empty space is a material too. */
export const partName = (id: string) => (id === 'air' ? 'Air' : itemInfo(id)?.name ?? id)
/** Blocks shown as a flat picture rather than a small model. */
const FLAT = new Set(['cross', 'tall', 'ladder', 'flat', 'crop', 'chain', 'track'])
export const flatTile = (i: ItemInfo) => (i.state && !SPRITE[i.id] && FLAT.has(defOf(i.state).shape) && !i.id.startsWith('rug_') ? defOf(i.state).side : -1)
export const hasArt = (id: string) => !!SPRITE[id] || isFlag(id) || isShell(id) || isNuke(id) || isGun(id) || isAmmo(id)

/** Seconds a fuel burns; one item takes ten. */
export function fuelOf(id: string): number {
  const f = ({ coal: 80, charcoal: 80, coal_block: 800, lava_bucket: 1000, fuel_bucket: 600, ember_dust: 60, stick: 5, bowl: 5, ladder: 15, bow: 15, fishing_rod: 15, craft: 15, chest: 15, barrel: 15, crate: 15, shelf: 15, hay: 20, thatch: 10, wool: 5, dead_bush: 5 } as Record<string, number>)[id]
  if (f) return f
  if (/_sapling$/.test(id)) return 5
  if (/raft$/.test(id)) return 60
  if (/^wood_/.test(id)) return 10
  const d = byKey.get(id)
  if (d?.sound === 'cloth' && d.cat === 'Cloth') return d.shape === 'flat' ? 3 : d.shape === 'bed' || d.shape === 'bed2' ? 15 : 5
  return d?.sound === 'wood' ? (d.shape === 'slab' ? 7.5 : 15) : 0
}
export const SMELT: Record<string, string> = {
  raw_copper: 'copper_ingot', raw_iron: 'iron_ingot', raw_gold: 'gold_ingot', raw_emberite: 'emberite_ingot', copper_ore: 'copper_ingot', iron_ore: 'iron_ingot', gold_ore: 'gold_ingot', deep_copper_ore: 'copper_ingot', deep_iron_ore: 'iron_ingot', deep_gold_ore: 'gold_ingot', deep_emberite_ore: 'emberite_ingot',
  bauxite: 'aluminum_ingot', bauxite_ore: 'aluminum_ingot', deep_bauxite_ore: 'aluminum_ingot', iron_dust: 'iron_ingot', copper_dust: 'copper_ingot', gold_dust: 'gold_ingot', aluminum_dust: 'aluminum_ingot',
  sand: 'glass', redsand: 'glass', cobble: 'stone', deep_cobble: 'deepslate', stone_brick: 'cracked_brick', clay_ball: 'brick_item', clay: 'terra', cactus: 'dye_green', stone: 'smooth_stone', smooth_stone: 'marble', deepslate: 'slate',
  beef: 'steak', pork: 'cooked_pork', mutton: 'cooked_mutton', chicken: 'cooked_chicken', rabbit: 'cooked_rabbit', trout: 'cooked_trout', salmon: 'cooked_salmon', potato: 'baked_potato',
}
for (const b of blocks) if (b.shape === 'log' && b.cat === 'Wood') SMELT[b.key] = 'charcoal'

/** Catalog search: every word must appear in the name, category or key. */
export function searchItems(q: string, cat: string, scale: 1 | 2 = 1): ItemInfo[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return itemsFor(scale).filter((i) => (cat === 'All' || i.cat === cat) && words.every((w) => `${i.name} ${i.cat} ${i.id}`.toLowerCase().includes(w)))
}
