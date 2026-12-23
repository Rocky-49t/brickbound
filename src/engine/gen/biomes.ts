import { B, S } from '../../content/blocks'

export type TreeKind = 'oak' | 'bigoak' | 'birch' | 'tallbirch' | 'walnut' | 'pine' | 'snowpine' | 'bigpine' | 'redwood' | 'maple' | 'goldmaple' | 'cherry' | 'jungle' | 'junglebig' | 'jungleshrub' | 'acacia' | 'palm' | 'willow' | 'deadtree' | 'bush' | 'spike' | 'boulder' | 'hoodoo' | 'mushroom' | 'log'
  | 'stump' | 'rock' | 'sandrock' | 'mound' | 'driftwood' | 'arch' | 'icerock' | 'redbush'
export interface Biome {
  id: number
  key: string
  name: string
  /** Colours of grass, leaves and water, plus the map colour where nothing else is known. */
  grass: string; leaf: string; water: string
  top: number; fill: number; under: number // surface, below it, and under water
  /** Shape: how far hills are flattened, height added, and strength of overhangs. */
  flat: number; lift: number; rough: number
  terrace: number; dune: number
  snow: boolean
  trees: [TreeKind, number][] // weights
  density: number // trees per 100 m²
  plants: [number, number][] // state, chance per block
  flowers: number[]; bloom: number // clustered flowers and how common the clusters are
  /** How the creature director treats this place. */
  fauna: string[]
}
const G = B.grass, D = B.dirt, SA = B.sand, ST = B.stone
export const biomes: Biome[] = []
export const BY: Record<string, Biome> = {}
type Part = Partial<Omit<Biome, 'id' | 'key' | 'name'>>
function add(key: string, name: string, o: Part) {
  const b: Biome = { id: biomes.length, key, name, grass: '#64a449', leaf: '#4b8a3d', water: '#2f78c4', top: G, fill: D, under: B.gravel, flat: 0, lift: 0, rough: 0.25, terrace: 0, dune: 0, snow: false, trees: [], density: 0, plants: [], flowers: [], bloom: 0, fauna: [], ...o }
  biomes.push(b); BY[key] = b
}
const t = B.tuft, F = { poppy: B.poppy, bell: B.bluebell, daisy: B.daisy, tulip: B.tulip, rose: B.rose, lav: B.lavender, orchid: B.orchid }
const FARM = ['cow', 'sheep', 'pig', 'chicken']

// Water
add('ocean', 'Ocean', { water: '#2a6fbf', top: SA, fill: SA, under: B.gravel, plants: [[B.seagrass, 0.05], [B.kelp, 0.012]], fauna: ['fish'] })
add('deep_ocean', 'Deep Ocean', { water: '#2360ad', top: B.gravel, fill: B.gravel, under: B.gravel, plants: [[B.seagrass, 0.02], [B.kelp, 0.008]], fauna: ['fish'] })
add('warm_ocean', 'Warm Sea', { water: '#2fb3cf', top: SA, fill: SA, under: SA, plants: [[B.seagrass, 0.16], [B.coral_sun, 0.004], [B.coral_azure, 0.004]], fauna: ['fish'] })
add('frozen_ocean', 'Frozen Sea', { water: '#3a62b0', top: B.gravel, fill: B.gravel, snow: true, trees: [['spike', 1]], density: 0.05, fauna: ['fish'] })
add('river', 'River', { under: SA, plants: [[t, 0.16], [B.seagrass, 0.1], [B.pebbles, 0.01]], trees: [['bush', 2], ['rock', 1], ['willow', 0.6]], density: 0.12, fauna: ['fish', 'duck'] })
add('frozen_river', 'Frozen River', { water: '#3a62b0', under: B.gravel, snow: true, fauna: ['fish'] })
add('beach', 'Beach', { top: SA, fill: SA, under: SA, plants: [[B.shells, 0.008], [B.pebbles, 0.004], [B.seagrass, 0.04]], trees: [['driftwood', 2], ['rock', 1]], density: 0.05 })
add('tropical_beach', 'Palm Beach', { water: '#2fb3cf', grass: '#7cb33f', top: SA, fill: SA, under: SA, plants: [[B.shells, 0.012], [B.seagrass, 0.06]], trees: [['palm', 12], ['driftwood', 1]], density: 0.5 })
add('stony_shore', 'Stony Shore', { top: ST, fill: ST, rough: 0.7, plants: [[B.pebbles, 0.04]], trees: [['boulder', 1], ['rock', 2]], density: 0.25 })
add('snowy_beach', 'Snowy Beach', { top: B.gravel, fill: B.gravel, snow: true })
// Open country
add('plains', 'Plains', { grass: '#78a954', plants: [[t, 0.3], [S('tall_grass'), 0.02], [B.pebbles, 0.0015]], flowers: [F.poppy, F.daisy, F.bell], bloom: 0.25, trees: [['oak', 4], ['bigoak', 1.4], ['bush', 2], ['rock', 0.8]], density: 0.06, flat: 0.45, fauna: [...FARM, 'horse', 'rabbit'] })
add('flower_fields', 'Flower Fields', { grass: '#7fb25a', plants: [[t, 0.24], [S('sunflower'), 0.012]], flowers: [F.poppy, F.daisy, F.bell, F.tulip, F.rose], bloom: 1.6, trees: [['oak', 1], ['birch', 1]], density: 0.04, flat: 0.4, fauna: ['rabbit', 'sheep', 'horse'] })
add('savanna', 'Savanna', { grass: '#b3aa5a', leaf: '#7f9a3e', plants: [[t, 0.38], [S('tall_grass'), 0.1], [B.pebbles, 0.002]], trees: [['acacia', 5], ['bush', 2], ['mound', 0.8], ['rock', 0.3]], density: 0.15, flat: 0.45, fauna: ['cow', 'sheep', 'horse'] })
add('scrubland', 'Scrubland', { grass: '#a8a552', leaf: '#7f9440', top: G, plants: [[t, 0.16], [B.dead_bush, 0.03], [B.pebbles, 0.012]], trees: [['bush', 6], ['acacia', 1], ['boulder', 0.7], ['rock', 1], ['mound', 0.4], ['deadtree', 1]], density: 0.42, rough: 0.5, fauna: ['rabbit', 'goat', 'boar'] })
// Forests
add('oak_forest', 'Oak Forest', { grass: '#5f9f43', plants: [[t, 0.2], [B.fern, 0.02], [B.leaf_litter, 0.03], [B.pebbles, 0.006], [B.mushroom_brown, 0.001]], flowers: [F.poppy, F.bell, F.rose], bloom: 0.3, trees: [['oak', 8], ['bigoak', 2], ['birch', 2], ['log', 0.4], ['stump', 0.3], ['rock', 0.6], ['bush', 1]], density: 1.6, fauna: ['pig', 'chicken', 'boar', 'wolf'] })
add('birch_forest', 'Birch Forest', { grass: '#79b157', leaf: '#6fa445', plants: [[t, 0.2], [B.leaf_litter, 0.02], [B.pebbles, 0.006]], flowers: [F.daisy, F.bell], bloom: 0.4, trees: [['birch', 6], ['tallbirch', 3], ['log', 0.3], ['stump', 0.2], ['rock', 0.5]], density: 1.5, fauna: ['chicken', 'rabbit', 'sheep'] })
add('dark_forest', 'Walnut Wood', { grass: '#467a38', leaf: '#356a49', plants: [[t, 0.12], [B.fern, 0.06], [B.mushroom_brown, 0.008], [B.mushroom_red, 0.006], [B.leaf_litter, 0.05], [B.pebbles, 0.004]], trees: [['walnut', 10], ['oak', 1], ['mushroom', 0.7], ['log', 0.4], ['stump', 0.3], ['rock', 0.4]], density: 3, fauna: ['boar', 'wolf', 'pig'] })
add('maple_forest', 'Maple Forest', { grass: '#a59a44', leaf: '#b5702c', plants: [[t, 0.16], [B.fern, 0.03], [B.leaf_litter, 0.12], [B.pebbles, 0.006], [B.mushroom_red, 0.002]], flowers: [F.tulip, F.poppy], bloom: 0.2, trees: [['maple', 7], ['goldmaple', 3], ['birch', 1], ['log', 0.5], ['stump', 0.3], ['rock', 0.5], ['redbush', 0.8]], density: 1.65, fauna: ['wolf', 'rabbit', 'bear', 'sheep'] })
add('cherry_grove', 'Cherry Grove', { grass: '#8fca63', leaf: '#8fc56a', water: '#4aa0d8', plants: [[t, 0.22], [B.pebbles, 0.004]], flowers: [F.rose, F.daisy], bloom: 0.6, trees: [['cherry', 12], ['rock', 1], ['bush', 0.6]], density: 0.78, lift: 10, fauna: ['sheep', 'pig', 'rabbit'] })
add('lavender', 'Lavender Highlands', { grass: '#83aa5e', leaf: '#5f8a4f', plants: [[t, 0.12], [B.pebbles, 0.006]], flowers: [F.lav, F.lav, F.lav, F.bell], bloom: 2.6, trees: [['birch', 1], ['pine', 2], ['boulder', 1], ['rock', 1.5]], density: 0.12, lift: 16, flat: 0.15, fauna: ['sheep', 'goat', 'rabbit'] })
add('moor', 'Moorland', { grass: '#8c9a54', leaf: '#5f7f45', plants: [[t, 0.25], [B.fern, 0.08], [B.dead_bush, 0.01], [B.pebbles, 0.012]], flowers: [F.bell], bloom: 0.2, trees: [['boulder', 2], ['rock', 3], ['pine', 1], ['bush', 2]], density: 0.2, rough: 0.5, fauna: ['sheep', 'goat', 'cow'] })
add('pine_forest', 'Pine Forest', { grass: '#5c9155', leaf: '#33664a', plants: [[B.fern, 0.16], [t, 0.1], [S('berry_bush', 7), 0.004], [B.pebbles, 0.008], [B.mushroom_brown, 0.002]], trees: [['pine', 9], ['bigpine', 2], ['boulder', 0.3], ['rock', 0.7], ['log', 0.4], ['stump', 0.3]], density: 1.75, fauna: ['wolf', 'rabbit', 'bear', 'boar'] })
add('redwoods', 'Redwoods', { grass: '#548748', leaf: '#3c7547', top: B.podzol, plants: [[B.fern, 0.22], [S('tall_fern'), 0.06], [B.mushroom_brown, 0.006], [B.pebbles, 0.008], [B.leaf_litter, 0.03]], trees: [['redwood', 5], ['pine', 3], ['boulder', 0.7], ['rock', 1], ['log', 0.8], ['stump', 0.4]], density: 1.05, fauna: ['bear', 'wolf', 'rabbit'] })
// Cold
add('snowy_plains', 'Snowy Plains', { grass: '#7fae88', leaf: '#4f8060', water: '#3a62b0', snow: true, trees: [['snowpine', 3], ['icerock', 1], ['boulder', 0.6], ['deadtree', 0.6]], density: 0.05, flat: 0.45, fauna: ['rabbit', 'goat'] })
add('snowy_pines', 'Snowy Pines', { grass: '#7fae88', leaf: '#4f8060', water: '#3a62b0', snow: true, trees: [['snowpine', 8], ['bigpine', 0.5], ['log', 0.2], ['stump', 0.2], ['boulder', 0.3]], density: 1.3, fauna: ['wolf', 'rabbit', 'bear'] })
add('glacier', 'Glacier', { grass: '#7fae88', water: '#3a62b0', top: B.snow, fill: B.packed_ice, snow: true, trees: [['spike', 3], ['icerock', 1]], density: 0.3, rough: 0.6, fauna: ['goat'] })
// Hot
add('desert', 'Desert', { grass: '#bfb755', leaf: '#8f9a3e', water: '#3f96c4', top: SA, fill: SA, under: SA, plants: [[B.dead_bush, 0.008], [B.cactus, 0.006], [B.pebbles, 0.002]], dune: 1, flat: 0.55, trees: [['sandrock', 3], ['deadtree', 1]], density: 0.045, fauna: ['rabbit'] })
add('oasis', 'Oasis', { grass: '#8dbf3f', leaf: '#6fa841', water: '#38b0c8', top: G, plants: [[t, 0.3], [S('tall_grass'), 0.08], [B.melon, 0.003]], flowers: [F.tulip, F.orchid], bloom: 0.6, trees: [['palm', 5], ['bush', 1]], density: 0.9, flat: 0.95, lift: -6, fauna: ['duck', 'chicken'] })
add('badlands', 'Badlands', { grass: '#a8934a', leaf: '#8f8a3e', water: '#3f86a8', top: B.redsand, fill: B.terra, under: B.redsand, terrace: 1, rough: 0.35, plants: [[B.dead_bush, 0.012], [B.cactus, 0.003], [B.pebbles, 0.004]], trees: [['hoodoo', 5], ['arch', 0.7], ['sandrock', 1.4], ['deadtree', 0.8]], density: 0.1, fauna: ['rabbit'] })
add('wooded_mesa', 'Wooded Mesa', { grass: '#a3a04a', leaf: '#8f9440', water: '#3f86a8', top: G, fill: B.terra, under: B.redsand, terrace: 1, lift: 14, plants: [[t, 0.2], [B.dead_bush, 0.01], [B.pebbles, 0.004]], trees: [['oak', 2], ['bush', 2], ['deadtree', 0.2], ['hoodoo', 0.12]], density: 0.58, fauna: ['goat', 'rabbit', 'boar'] })
add('jungle', 'Jungle', { grass: '#5aa440', leaf: '#4a963c', water: '#2fa59a', plants: [[t, 0.24], [B.fern, 0.14], [S('tall_grass'), 0.05], [B.melon, 0.002], [B.leaf_litter, 0.02]], flowers: [F.orchid], bloom: 0.2, trees: [['jungle', 7], ['junglebig', 1.6], ['jungleshrub', 6], ['palm', 0.4], ['log', 0.3], ['boulder', 0.12]], density: 3.2, rough: 0.5, fauna: ['pig', 'chicken', 'boar', 'duck'] })
add('swamp', 'Swamp', { grass: '#6f7f3f', leaf: '#66803a', water: '#5a7050', under: B.mud, flat: 1, lift: -4, plants: [[t, 0.2], [B.fern, 0.05], [B.mushroom_brown, 0.006], [S('tall_grass'), 0.03]], flowers: [F.orchid], bloom: 0.3, trees: [['willow', 5], ['mushroom', 0.15], ['log', 0.4], ['stump', 0.4], ['deadtree', 0.4]], density: 0.8, fauna: ['duck', 'pig', 'boar'] })
add('ashlands', 'Ashlands', { grass: '#7d7a5c', leaf: '#6f6a48', water: '#5a6a70', top: B.ash, fill: B.basalt, under: B.basalt, rough: 0.6, plants: [[S('ash_layer'), 0.12], [B.dead_bush, 0.006], [B.pebbles, 0.01]], trees: [['deadtree', 3], ['boulder', 1]], density: 0.2, fauna: [] })
// Heights
add('meadow', 'Alpine Meadow', { grass: '#7fbf5a', plants: [[t, 0.26], [B.pebbles, 0.006]], flowers: [F.daisy, F.bell, F.poppy], bloom: 0.9, trees: [['oak', 1], ['pine', 2], ['rock', 3], ['boulder', 1]], density: 0.08, fauna: ['goat', 'sheep', 'rabbit'] })
add('snowy_grove', 'Snowy Grove', { grass: '#7fae88', leaf: '#4f8060', snow: true, trees: [['snowpine', 1]], density: 1.1, fauna: ['wolf', 'goat', 'rabbit'] })
add('windswept', 'Windswept Hills', { grass: '#7ba05c', rough: 1.6, plants: [[t, 0.12], [B.pebbles, 0.012]], trees: [['pine', 2], ['oak', 1], ['boulder', 1], ['rock', 2]], density: 0.17, fauna: ['goat', 'sheep'] })
add('snowy_peaks', 'Snowy Peaks', { grass: '#7fae88', top: B.snow, fill: B.snow, snow: true, rough: 0.8, fauna: ['goat'] })
add('stony_peaks', 'Stony Peaks', { top: ST, fill: ST, rough: 0.9, fauna: ['goat'] })
// Added with the second generator
add('lake', 'Lake', { water: '#3585c8', under: SA, plants: [[B.seagrass, 0.12]], fauna: ['fish', 'duck'] })
add('frozen_lake', 'Frozen Lake', { water: '#3a62b0', under: B.gravel, snow: true, fauna: ['fish'] })
add('jagged_peaks', 'Jagged Peaks', { grass: '#7fae88', top: B.snow, fill: 0, snow: true, rough: 0.5, fauna: ['goat'] })
add('coral_reef', 'Coral Reef', { water: '#33c3d6', top: SA, fill: SA, under: SA, plants: [[B.coral_fire, 0.035], [B.coral_sun, 0.035], [B.coral_violet, 0.035], [B.coral_azure, 0.035], [B.seagrass, 0.1]], fauna: ['fish'] })
add('kelp_forest', 'Kelp Forest', { water: '#28699c', top: B.gravel, fill: B.gravel, under: B.gravel, plants: [[B.kelp, 0.2], [B.seagrass, 0.16]], fauna: ['fish'] })
add('mushroom_isle', 'Mushroom Isle', { grass: '#9a86a6', leaf: '#8f7a9c', water: '#5a86b4', plants: [[t, 0.05], [B.mushroom_red, 0.03], [B.mushroom_brown, 0.03]], trees: [['mushroom', 6], ['rock', 1]], density: 0.5, lift: 4, fauna: ['cow'] })

/** Which places can appear for each climate, from frozen to hot and dry to wet, with how common they are. */
export const CLIMATE: [string, number][][][] = [
  [[['snowy_plains', 3], ['glacier', 1]], [['snowy_plains', 2], ['snowy_pines', 2]], [['snowy_pines', 3], ['glacier', 0.6]]],
  [[['moor', 2], ['lavender', 1.2], ['ashlands', 0.07]], [['pine_forest', 2.6], ['lavender', 0.8], ['moor', 0.5]], [['redwoods', 2.2], ['pine_forest', 1.4]]],
  [[['plains', 3], ['flower_fields', 1.1], ['lavender', 0.7], ['ashlands', 0.03]], [['oak_forest', 2], ['birch_forest', 1.1], ['plains', 1.4], ['cherry_grove', 1.1], ['maple_forest', 1.3]], [['dark_forest', 1.6], ['oak_forest', 1.2], ['maple_forest', 1], ['swamp', 0.9]]],
  [[['savanna', 3], ['scrubland', 1.2], ['ashlands', 0.1]], [['savanna', 1.2], ['plains', 1], ['flower_fields', 0.6], ['scrubland', 0.7]], [['jungle', 2], ['swamp', 1.5]]],
  [[['desert', 2.6], ['badlands', 2], ['ashlands', 0.1]], [['desert', 1.2], ['wooded_mesa', 1], ['badlands', 0.8], ['savanna', 1], ['oasis', 0.35]], [['jungle', 3], ['oasis', 0.4]]],
]
/** Offered as sliders when a world is made. */
export const LAND = ['plains', 'flower_fields', 'savanna', 'scrubland', 'oak_forest', 'birch_forest', 'dark_forest', 'maple_forest', 'cherry_grove', 'lavender', 'moor', 'pine_forest', 'redwoods', 'snowy_plains', 'snowy_pines', 'glacier', 'desert', 'oasis', 'badlands', 'wooded_mesa', 'jungle', 'swamp', 'ashlands']
export const RARE = new Set(['cherry_grove', 'lavender', 'maple_forest', 'ashlands', 'glacier', 'oasis', 'flower_fields', 'redwoods'])
