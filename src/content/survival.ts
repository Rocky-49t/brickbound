import { B, defOf, POTTED, variantOf, type BlockDef } from './blocks'

// How blocks behave when they have to be worked for: hardness, tools and what they leave behind.
// Hardness values and formulas follow Minecraft, so times feel familiar.
export type ToolKind = 'pick' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'shears'
export interface Tier { name: string; level: number; speed: number; dur: number; ramp: string }
/** Level needed: 0 any, 1 stone, 2 iron, 3 diamond. */
export const TIERS: Record<string, Tier> = {
  wood: { name: 'Wooden', level: 0, speed: 2, dur: 59, ramp: 'wood' }, stone: { name: 'Stone', level: 1, speed: 4, dur: 131, ramp: 'stone' },
  copper: { name: 'Copper', level: 1, speed: 5, dur: 190, ramp: 'copper' }, iron: { name: 'Iron', level: 2, speed: 6, dur: 250, ramp: 'iron' },
  gold: { name: 'Golden', level: 0, speed: 12, dur: 32, ramp: 'gold' }, diamond: { name: 'Diamond', level: 3, speed: 8, dur: 1561, ramp: 'diamond' },
  emberite: { name: 'Emberite', level: 4, speed: 9, dur: 2031, ramp: 'emberite' },
}
export interface Mine { hard: number; tool?: ToolKind; /** -1 drops by hand, otherwise the level the tool needs. */ level: number }

const HARD: Record<string, number> = {
  bedrock: -1, obsidian: 50, stone: 1.5, cobble: 2, mossy_cobble: 2, deepslate: 3, duskstone: 2.2, dusk_brick: 2.6, deep_cobble: 3.5, deep_brick: 3.5, steel: 5, copper: 3, gold: 3, diamond_block: 5, azurite_block: 3, emberite_block: 30, coal_block: 5,
  sandstone: 0.8, red_sandstone: 0.8, marble: 1.5, brick: 2, mud_brick: 1.5, terra: 1.25, concrete: 1.8, plaster: 1, asphalt: 1.8, grate: 5, cage: 5, furnace: 3.5, furnace_lit: 3.5,
  chest2: 2.5, tnt: 0, loom: 2.5, candle: 0.1, pot: 0, chain: 5, sponge: 0.6, gel_block: 0, flag: 0.8, smooth_stone: 2, copper_old: 3, grave: 2, dirt: 0.5, coarse: 0.5, podzol: 0.5, path: 0.65, farmland: 0.6, grass: 0.6, snowy_grass: 0.6, moss: 0.1, sand: 0.5, redsand: 0.5, ash: 0.4, scorched: 0.6, blast_glass: 1.2, gravel: 0.6, clay: 0.6, mud: 0.5, snow: 0.2, snow_layer: 0.1, ash_layer: 0.1,
  ice: 0.5, packed_ice: 0.5, glow: 0.3, lamp: 0.3, lamp_off: 0.3, ember: 0.5, lantern: 2, hand_lantern: 2, campfire: 2, torch: 0, craft: 2.5, chest: 2.5, barrel: 2.5, bed: 0.2, ladder: 0.4, vine: 0.2, web: 4, cactus: 0.4, melon: 1, pumpkin: 1, jack: 1,
  hay: 0.5, thatch: 0.5, carpet: 0.8, mushroom_cap: 0.2, mushroom_stem: 0.2, shelf: 1.5, crate: 2, timber_frame: 2, pebbles: 0, leaf_litter: 0, shells: 0, stalagmite: 0.4, stalactite: 0.4, icicle: 0.1, crystal: 1, crystal_block: 1.5, bone_block: 2, rail: 0.7, sign: 1, button: 0.5, lever: 0.5, text: 0, lily: 0, berry_bush: 0.2,
}
const cache = new Map<number, Mine>()
export function mineOf(d: BlockDef): Mine {
  let m = cache.get(d.id)
  if (!m) cache.set(d.id, (m = work(d)))
  return m
}
function work(d: BlockDef): Mine {
  const k = d.key, b = d.base || k, s = d.sound
  if (/_ore$/.test(k)) return { hard: k.startsWith('deep_') ? 4.5 : 3, tool: 'pick', level: k.includes('coal') ? 0 : k.includes('gold') || k.includes('diamond') ? 2 : k.includes('emberite') || k.includes('uranium') ? 3 : 1 }
  let hard = HARD[k] ?? HARD[b]
  if (['cross', 'tall', 'crop', 'fluid'].includes(d.shape) && hard === undefined) return { hard: d.shape === 'fluid' ? -1 : 0, level: -1, tool: s === 'plant' ? 'shears' : undefined }
  if (d.shape === 'fire') return { hard: 0, level: 0 }
  // Machines come off by hand as well, so that nobody loses one for want of a pickaxe.
  if (d.shape === 'cable') return { hard: 0.05, level: -1 }
  if (d.cat === 'Machines' || d.cat === 'Vehicles' || d.cat === 'Weapons') return { hard: s === 'cloth' ? 0.5 : 1.6, tool: s === 'wood' ? 'axe' : s === 'cloth' ? 'shears' : 'pick', level: -1 }
  if (d.shape.startsWith('door') || d.shape.startsWith('trapdoor')) return s === 'metal' ? { hard: 5, tool: 'pick', level: 0 } : { hard: 3, tool: 'axe', level: -1 }
  if (d.shape === 'bed' || d.shape === 'bed2') hard = 0.2
  if (d.shape === 'flat' && s === 'cloth') hard = 0.1
  hard ??= { stone: 1.5, deep: 3, brick: 2, ceramic: 1.25, metal: 3.5, crystal: 3, wood: 2, leaves: 0.2, plant: 0, glass: 0.3, cloth: 0.8, grass: 0.6, dirt: 0.5, sand: 0.5, gravel: 0.6, mud: 0.6, snow: 0.2, water: -1 }[s] ?? 1
  if (k === 'web') return { hard, tool: 'sword', level: 0 }
  if (s === 'leaves') return { hard, tool: 'shears', level: -1 }
  if (['stone', 'deep', 'brick', 'ceramic', 'metal', 'crystal'].includes(s)) return { hard, tool: 'pick', level: k === 'obsidian' ? 3 : k === 'emberite_block' ? 3 : k === 'gold' || k === 'diamond_block' ? 2 : k === 'steel' || k === 'copper' || k === 'azurite_block' ? 1 : ['lever', 'button', 'hand_lantern', 'lantern', 'ember'].includes(k) ? -1 : 0 }
  if (s === 'wood') return { hard, tool: 'axe', level: -1 }
  if (s === 'snow') return { hard, tool: 'shovel', level: 0 }
  if (['dirt', 'sand', 'gravel', 'mud'].includes(s) || (s === 'grass' && !['hay', 'thatch'].includes(b))) return { hard, tool: 'shovel', level: -1 }
  if (s === 'glass' && b.includes('ice')) return { hard, tool: 'pick', level: -1 }
  return { hard, tool: ['hay', 'thatch', 'moss'].includes(b) ? 'hoe' : undefined, level: -1 }
}
export interface Holding { kind?: string; tier?: string }
const fits = (m: Mine, h: Holding) => m.tool === h.kind || (h.kind === 'sword' && m.tool === 'shears')
export function harvests(d: BlockDef, h: Holding) { const m = mineOf(d); return m.level < 0 || (fits(m, h) && (h.kind === 'sword' || h.kind === 'shears' || (TIERS[h.tier!]?.level ?? 0) >= m.level)) }
/** Seconds to break a block. 0 is instant, Infinity never. */
export function breakTime(d: BlockDef, h: Holding, o: { water?: boolean; air?: boolean } = {}): number {
  const m = mineOf(d)
  if (m.hard < 0) return Infinity
  if (!m.hard) return 0
  let v = 1
  if (h.kind === 'shears') v = d.sound === 'leaves' || d.key === 'web' ? 15 : d.sound === 'cloth' ? 5 : 1
  else if (h.kind === 'sword') v = d.key === 'web' ? 15 : ['leaves', 'plant'].includes(d.sound) || d.key === 'melon' || d.key === 'pumpkin' ? 1.5 : 1
  else if (m.tool && fits(m, h)) v = TIERS[h.tier!]?.speed ?? 1
  if (o.water) v /= 5
  if (o.air) v /= 5
  const per = v / m.hard / (harvests(d, h) ? 30 : 100)
  return per > 1 ? 0 : Math.ceil(1 / per) / 20
}

export type Loot = [string, number][]
const PLANTED: Record<string, string> = { wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', melon_stem: 'melon_seeds', pumpkin_stem: 'pumpkin_seeds', berry_bush: 'berries' }
/** What a block leaves behind. `R` gives numbers from 0 to 1. */
export function dropsOf(s: number, h: Holding, R: () => number = Math.random): Loot {
  const d = defOf(s), k = d.key, v = variantOf(s), n = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), out: Loot = []
  const add = (id: string, c = 1) => { if (c > 0) out.push([id, c]) }
  if (!s || d.shape === 'fluid' || d.shape === 'bits' || d.shape === 'fire' || !harvests(d, h)) return out
  if (d.shape === 'bed' ? v & 4 : d.shape === 'bed2' && v >> 2) return out
  if (d.shape === 'door1' && v & 16) return out
  if (d.shape === 'tall' && v & 1) return out
  if (d.sound === 'leaves') {
    if (h.kind === 'shears') { add(k); return out }
    const w = k.split('_')[0]
    if (R() < (w === 'kapok' ? 0.03 : 0.055)) add(w + '_sapling')
    if (R() < 0.04) add('stick', n(1, 2))
    if ((w === 'oak' || w === 'maple') && R() < 0.012) add('apple')
    if (w === 'cherry' && R() < 0.012) add('berries')
    return out
  }
  switch (k) {
    case 'stone': add('cobble'); break
    case 'deepslate': add('deep_cobble'); break
    case 'grass': case 'snowy_grass': case 'podzol': case 'path': case 'farmland': add('dirt'); break
    case 'gravel': add(R() < 0.1 ? 'flint' : 'gravel'); break
    case 'clay': add('clay_ball', 4); break
    case 'snow': add('snowball', 4); break
    case 'snow_layer': add('snowball', Math.max(1, (v + 1) >> 1)); break
    case 'ice': case 'cage': case 'text': case 'flag': break // a flag's design is kept outside the block
    case 'chest2': add('chest'); break
    case 'candle': add('candle', (v & 3) + 1); break
    case 'pot': add('pot'); if (v && POTTED[v]) add(POTTED[v] === 'berry_bush' ? 'berries' : POTTED[v]); break
    case 'coal_ore': case 'deep_coal_ore': add('coal'); break
    case 'copper_ore': case 'deep_copper_ore': add('raw_copper', n(2, 5)); break
    case 'iron_ore': case 'deep_iron_ore': add('raw_iron'); break
    case 'gold_ore': case 'deep_gold_ore': add('raw_gold'); break
    case 'azurite_ore': case 'deep_azurite_ore': add('azurite', n(4, 9)); break
    case 'diamond_ore': case 'deep_diamond_ore': add('diamond'); break
    case 'sulfur_ore': case 'deep_sulfur_ore': add('sulfur', n(2, 5)); break
    case 'bauxite_ore': case 'deep_bauxite_ore': add('bauxite', n(1, 3)); break
    case 'uranium_ore': case 'deep_uranium_ore': add('raw_uranium', n(1, 3)); break
    case 'deep_emberite_ore': add('raw_emberite'); break
    case 'tuft': case 'fern': case 'tall_grass': case 'tall_fern': if (h.kind === 'shears') add(k); else if (R() < 0.125) add('wheat_seeds'); break
    case 'dead_bush': if (h.kind === 'shears') add(k); else add('stick', n(0, 2)); break
    case 'vine': case 'seagrass': if (h.kind === 'shears') add(k); break
    case 'icicle': break
    case 'glow_vine': add(h.kind === 'shears' ? k : 'berries'); break
    case 'wheat': if (v >= 7) add('wheat'); add('wheat_seeds', v >= 7 ? n(1, 3) : 1); break
    case 'carrots': case 'potatoes': add(PLANTED[k], v >= 7 ? n(2, 5) : 1); break
    case 'melon_stem': case 'pumpkin_stem': add(PLANTED[k], v >= 4 ? n(1, 3) : 1); break
    case 'berry_bush': if (v >= 4) add('berries', n(2, 3)); break
    case 'melon': add('melon_slice', n(3, 7)); break
    case 'web': add(h.kind === 'shears' ? 'web' : 'string'); break
    case 'shelf': add('book', 3); break
    case 'mushroom_cap': add(R() < 0.5 ? 'mushroom_red' : 'mushroom_brown', n(0, 2)); break
    case 'furnace_lit': add('furnace'); break
    case 'lamp_off': add('lamp'); break
    default:
      if (d.sound === 'glass' && d.cat === 'Glass') { if (h.kind === 'shears') add(k); break }
      if (d.shape === 'slab' && v > 5) { add(k, 2); break }
      if (d.shape === 'cable') { for (let i = 0; i < 6; i++) if (v & (1 << i)) add(k); break }
      add(k)
  }
  return out
}
/** Blocks that need something under or behind them. */
export const FALLS = new Set(['sand', 'redsand', 'gravel', 'ash'].map((k) => B[k] >> 6))
