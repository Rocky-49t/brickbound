import { bedOf, blocks, byKey, CLOTH, ENAMEL, signOf, woolOf, WOODS } from '../content/blocks'
import { TIERS } from '../content/survival'
import { ARMOR, itemInfo } from './items'

/** An ingredient is an item, or a group written with #. */
export type Ing = string
export interface Recipe { out: string; n: number; w: number; h: number; cells: (Ing | null)[]; loose: boolean; group: 'Building' | 'Machines' | 'Tools' | 'Food' | 'Other' }
export type Cell = { id: string; n: number; w?: number } | null

export const TAGS: Record<string, string[]> = {
  planks: WOODS.map((w) => w[0] + '_planks'), logs: WOODS.map((w) => w[0] + '_log'), slabs: WOODS.map((w) => w[0] + '_planks_slab'), cobble: ['cobble', 'deep_cobble', 'duskstone', 'basalt', 'granite', 'andesite'], coal: ['coal', 'charcoal'],
  enamel: ENAMEL.map((e) => 'enamel_' + e[0]), sand: ['sand', 'redsand'], leaves: blocks.filter((b) => b.sound === 'leaves').map((b) => b.key), flower: ['poppy', 'bluebell', 'daisy', 'tulip', 'rose', 'lavender', 'orchid'], mushroom: ['mushroom_red', 'mushroom_brown'],
}
TAGS.wool = CLOTH.map((c) => woolOf(c[0])); TAGS.rug = CLOTH.map((c) => 'rug_' + c[0]); TAGS.bed = CLOTH.map((c) => bedOf(c[0]))
export const TAG_NAME: Record<string, string> = { wool: 'Any Wool Block', rug: 'Any Carpet', bed: 'Any Bed', planks: 'Any Planks', logs: 'Any Log', slabs: 'Any Wooden Slab', cobble: 'Any Rough Stone', coal: 'Coal or Charcoal', enamel: 'Any Enamel', sand: 'Any Sand', leaves: 'Any Leaves', flower: 'Any Flower', mushroom: 'Any Mushroom' }
export const accepts = (i: Ing, id: string) => (i[0] === '#' ? TAGS[i.slice(1)].includes(id) : i === id)
export const options = (i: Ing) => (i[0] === '#' ? TAGS[i.slice(1)] : [i])

export const RECIPES: Recipe[] = []
const shaped = (out: string, n: number, pat: string, key: Record<string, Ing>, group: Recipe['group'] = 'Other') => {
  const rows = pat.split('/'), w = Math.max(...rows.map((r) => r.length)), cells = rows.flatMap((r) => [...r.padEnd(w)].map((c) => (c === ' ' ? null : key[c])))
  RECIPES.push({ out, n, w, h: rows.length, cells, loose: false, group })
}
const loose = (out: string, n: number, ing: Ing[], group: Recipe['group'] = 'Other') => RECIPES.push({ out, n, w: Math.min(3, ing.length), h: Math.ceil(ing.length / 3), cells: [...ing], loose: true, group })

// Wood -----------------------------------------------------------------------
for (const [w] of WOODS) loose(`${w}_planks`, 4, [`${w}_log`], 'Building')
shaped('stick', 4, 'P/P', { P: '#planks' }); shaped('craft', 1, 'PP/PP', { P: '#planks' }, 'Tools'); shaped('furnace', 1, 'CCC/C C/CCC', { C: '#cobble' }, 'Tools'); shaped('chest', 1, 'PPP/P P/PPP', { P: '#planks' }, 'Tools')
shaped('barrel', 1, 'PSP/P P/PSP', { P: '#planks', S: '#slabs' }, 'Tools'); shaped('crate', 2, 'PSP/S S/PSP', { P: '#planks', S: 'stick' }, 'Building'); shaped('ladder', 3, 'S S/SSS/S S', { S: 'stick' }, 'Tools')
shaped('bed', 1, 'WWW/PPP', { W: 'wool', P: '#planks' }, 'Tools'); shaped('loom', 1, 'SS/PP', { S: 'string', P: '#planks' }, 'Tools'); shaped('shelf', 1, 'PPP/BBB/PPP', { P: '#planks', B: 'book' }, 'Building'); shaped('bowl', 4, 'P P/ P ', { P: '#planks' })
for (const [i, [w]] of WOODS.entries()) shaped(i ? `${w}_raft` : 'raft', 1, 'LLL/SSS', { L: `${w}_log`, S: 'string' }, 'Tools')
shaped('raft', 1, 'LLL/SSS', { L: '#logs', S: 'string' }, 'Tools') // mixed logs
for (const [w] of WOODS) shaped(signOf(w), 3, 'PPP/PPP/ S ', { P: `${w}_planks`, S: 'stick' }, 'Tools')
shaped('oak_sign', 3, 'PPP/PPP/ S ', { P: '#planks', S: 'stick' }, 'Tools') // mixed planks
shaped('timber_frame', 4, 'SPS/PSP/SPS', { S: 'stick', P: '#planks' }, 'Building')
// Light
shaped('torch', 4, 'C/S', { C: '#coal', S: 'stick' }, 'Tools'); shaped('hand_lantern', 1, 'NNN/NTN/NNN', { N: 'iron_nugget', T: 'torch' }, 'Building'); shaped('lantern', 2, 'NGN/GTG/NGN', { N: 'iron_nugget', G: 'glass', T: 'torch' }, 'Building'); shaped('campfire', 1, ' S /SCS/LLL', { S: 'stick', C: '#coal', L: '#logs' }, 'Tools')
shaped('jack', 1, 'P/T', { P: 'pumpkin', T: 'torch' }, 'Building'); shaped('ember', 1, 'EE/EE', { E: 'ember_dust' }, 'Building'); shaped('glow', 2, 'TGT/GEG/TGT', { T: 'torch', G: 'glass', E: 'ember_dust' }, 'Building'); shaped('lamp', 2, 'IGI/GTG/IGI', { I: 'iron_nugget', G: 'glass', T: 'glow' }, 'Building')
loose('neon_pink', 2, ['glow', 'glass', 'dye_red'], 'Building'); loose('neon_cyan', 2, ['glow', 'glass', 'dye_blue'], 'Building')
// Metal and mineral
for (const [b, i] of [['steel', 'iron_ingot'], ['copper', 'copper_ingot'], ['gold', 'gold_ingot'], ['emberite_block', 'emberite_ingot'], ['diamond_block', 'diamond'], ['azurite_block', 'azurite'], ['coal_block', 'coal']]) { shaped(b, 1, 'III/III/III', { I: i }, 'Building'); loose(i, 9, [b]) }
for (const m of ['iron', 'gold']) { shaped(`${m}_ingot`, 1, 'NNN/NNN/NNN', { N: `${m}_nugget` }); loose(`${m}_nugget`, 9, [`${m}_ingot`]) }
shaped('grate', 16, 'III/III', { I: 'iron_ingot' }, 'Building')
// Stone and earth
shaped('stone_brick', 4, 'SS/SS', { S: 'stone' }, 'Building'); shaped('deep_brick', 4, 'SS/SS', { S: 'deepslate' }, 'Building'); shaped('dusk_brick', 4, 'SS/SS', { S: 'duskstone' }, 'Building'); shaped('slate_brick', 4, 'SS/SS', { S: 'slate' }, 'Building'); shaped('chiseled', 1, 'S/S', { S: 'stone_brick_slab' }, 'Building')
loose('mossy_cobble', 1, ['cobble', 'moss'], 'Building'); loose('mossy_brick', 1, ['stone_brick', 'moss'], 'Building'); loose('mossy_cobble', 1, ['cobble', 'vine'], 'Building'); loose('mossy_brick', 1, ['stone_brick', 'vine'], 'Building')
shaped('grave', 1, ' S /SSS', { S: 'stone' }, 'Building'); shaped('brick', 1, 'BB/BB', { B: 'brick_item' }, 'Building'); shaped('clay', 1, 'BB/BB', { B: 'clay_ball' }, 'Building'); shaped('sandstone', 1, 'SS/SS', { S: 'sand' }, 'Building'); shaped('red_sandstone', 1, 'SS/SS', { S: 'redsand' }, 'Building')
loose('mud_brick', 2, ['mud', 'mud', 'wheat'], 'Building'); loose('mud', 1, ['dirt', 'water_bucket'], 'Building'); loose('coarse', 2, ['dirt', 'gravel'], 'Building'); shaped('path', 4, 'DD/GG', { D: 'dirt', G: 'gravel' }, 'Building'); shaped('concrete', 8, 'SSS/GCG/SSS', { S: '#sand', G: 'gravel', C: 'clay_ball' }, 'Building'); shaped('plaster', 8, 'SSS/CBC/SSS', { S: '#sand', C: 'clay_ball', B: 'bone_meal' }, 'Building')
shaped('asphalt', 8, 'GGG/GCG/GGG', { G: 'gravel', C: '#coal' }, 'Building'); shaped('roof_tile', 4, 'BBB/ C ', { B: 'brick_item', C: 'clay_ball' }, 'Building'); shaped('tile_check', 4, 'AB/BA', { A: 'marble', B: 'slate' }, 'Building'); shaped('thatch', 2, 'WW/WW', { W: 'wheat' }, 'Building'); shaped('hay', 1, 'WWW/WWW/WWW', { W: 'wheat' }, 'Building'); loose('wheat', 9, ['hay'])
shaped('snow', 1, 'SS/SS', { S: 'snowball' }, 'Building'); shaped('snow_layer', 8, 'SS', { S: 'snow' }, 'Building'); shaped('ash_layer', 8, 'SS', { S: 'ash' }, 'Building'); shaped('packed_ice', 1, 'III/III/III', { I: 'ice' }, 'Building'); shaped('ice', 1, 'SS/WS', { S: 'snowball', W: 'water_bucket' }, 'Building')
shaped('carpet', 1, 'WW/WW', { W: 'wool' }, 'Building'); loose('wool', 4, ['carpet']); shaped('mushroom_cap', 1, 'MM/MM', { M: '#mushroom' }, 'Building'); shaped('mushroom_stem', 1, 'M/M', { M: '#mushroom' }, 'Building'); loose('moss', 2, ['dirt', '#leaves', '#leaves'], 'Building'); shaped('web', 1, 'S S/ S /S S', { S: 'string' }, 'Building')
shaped('cobble', 1, 'PP/PP', { P: 'pebbles' }, 'Building'); loose('pebbles', 4, ['cobble']); shaped('bone_block', 1, 'BBB/BBB/BBB', { B: 'bone_meal' }, 'Building'); loose('bone_meal', 9, ['bone_block']); shaped('crystal_block', 1, 'CC/CC', { C: 'crystal' }, 'Building'); loose('bone_meal', 1, ['shells'])
shaped('rail', 16, 'I I/ISI/I I', { I: 'iron_ingot', S: 'stick' }, 'Building'); loose('leaf_litter', 4, ['#leaves'], 'Building')
shaped('button', 2, 'S', { S: 'stone' }, 'Building'); shaped('lever', 1, 'S/C', { S: 'stick', C: '#cobble' }, 'Building')
loose('podzol', 1, ['dirt', '#leaves'], 'Building'); loose('grass', 1, ['dirt', 'tuft'], 'Building'); loose('grass', 1, ['dirt', 'bone_meal'], 'Building')
// Colours
for (const [d, from] of [['white', 'daisy'], ['white', 'bone_meal'], ['black', '#coal'], ['red', 'poppy'], ['red', 'rose'], ['red', 'tulip'], ['yellow', 'sunflower'], ['blue', 'azurite'], ['blue', 'bluebell'], ['purple', 'lavender'], ['purple', 'orchid'], ['brown', 'mushroom_brown'], ['green', 'lily']]) loose('dye_' + d, d === 'yellow' ? 2 : 1, [from])
shaped('enamel_white', 4, 'TW/WT', { T: 'terra', W: 'dye_white' }, 'Building')
const MIX: Record<string, string> = { silver: 'wwk', gray: 'wk', charcoal: 'kkw', black: 'k', cream: 'wwy', tan: 'wn', caramel: 'ny', brown: 'n', umber: 'nk', blush: 'wwr', coral: 'wry', red: 'r', maroon: 'rk', peach: 'wwry', orange: 'ry', rust: 'rn', lemon: 'wy', yellow: 'y', lime: 'gy', green: 'g', forest: 'gk', seafoam: 'wgb', teal: 'gb', pine: 'gbk', sky: 'wb', blue: 'b', navy: 'bk', lilac: 'wp', purple: 'p', pink: 'wr', magenta: 'pr' }
// Dyes that come from mixing others
for (const [d, n, from] of [['orange', 2, 'red yellow'], ['pink', 2, 'red white'], ['sky', 2, 'blue white'], ['lime', 2, 'green white'], ['gray', 2, 'black white'], ['silver', 3, 'black white white'], ['silver', 2, 'gray white'], ['teal', 2, 'blue green'], ['magenta', 2, 'purple pink'], ['magenta', 3, 'blue red pink'], ['purple', 2, 'red blue']] as [string, number, string][]) loose('dye_' + d, n, from.split(' ').map((c) => 'dye_' + c))
// Cloth: a dye changes the colour of whatever is already made
for (const [c] of CLOTH) {
  const w = woolOf(c), dye = 'dye_' + c
  loose(w, 1, ['#wool', dye], 'Building'); shaped(w, 8, 'WWW/WDW/WWW', { W: '#wool', D: dye }, 'Building')
  shaped('rug_' + c, 3, 'WW', { W: w }, 'Building'); shaped('rug_' + c, 8, 'RRR/RDR/RRR', { R: '#rug', D: dye }, 'Building')
  shaped(bedOf(c), 1, 'WWW/PPP', { W: w, P: '#planks' }, 'Tools'); loose(bedOf(c), 1, ['#bed', dye], 'Tools')
  if (c !== 'white') loose('wool', 4, [w])
}
shaped('tnt', 1, 'PSP/SPS/PSP', { P: 'blast_powder', S: '#sand' }, 'Tools'); shaped('candle', 2, 'S/G', { S: 'string', G: 'bog_gel' }, 'Building'); shaped('candle', 3, 'S/B', { S: 'string', B: 'bone_meal' }, 'Building')
shaped('pot', 2, 'B B/ B ', { B: 'brick_item' }, 'Building'); shaped('chain', 3, 'N/I/N', { N: 'iron_nugget', I: 'iron_ingot' }, 'Building'); shaped('sponge', 1, 'SGS/GSG/SGS', { S: 'seagrass', G: 'dye_yellow' }, 'Building'); shaped('gel_block', 1, 'GG/GG', { G: 'bog_gel' }, 'Building'); loose('bog_gel', 4, ['gel_block'])
shaped('polished_granite', 4, 'GG/GG', { G: 'granite' }, 'Building'); shaped('polished_andesite', 4, 'GG/GG', { G: 'andesite' }, 'Building'); loose('copper_old', 1, ['copper', 'water_bucket'], 'Building')
const DYE: Record<string, string> = { w: 'dye_white', k: 'dye_black', r: 'dye_red', y: 'dye_yellow', b: 'dye_blue', g: 'dye_green', p: 'dye_purple', n: 'dye_brown' }
for (const [k, m] of Object.entries(MIX)) loose('enamel_' + k, 4, ['#enamel', '#enamel', '#enamel', '#enamel', ...[...m].map((c) => DYE[c])], 'Building')
for (const [g, c] of [['rose', 'r'], ['amber', 'y'], ['mint', 'g'], ['azure', 'b'], ['violet', 'p'], ['smoke', 'k']]) shaped('glass_' + g, 8, 'GGG/GDG/GGG', { G: 'glass', D: DYE[c] }, 'Building')
shaped('frosted', 4, 'GS/SG', { G: 'glass', S: 'snowball' }, 'Building')
for (const [t, c] of [['white', 'w'], ['yellow', 'y'], ['orange', 'ry'], ['red', 'r'], ['brown', 'n']]) loose('terra_' + t, 4, ['terra', 'terra', 'terra', 'terra', ...[...c].map((q) => DYE[q])], 'Building')
// Every block that comes in other shapes can be cut into them.
for (const b of blocks) {
  const base = byKey.get(b.base)
  if (!base || base.key === b.key || b.hidden || b.only === 2 || !itemInfo(b.key)) continue
  const X = { X: base.key, S: 'stick' }, wood = b.sound === 'wood' && base.key.endsWith('_planks'), glass = b.sound === 'glass' || base.key === 'grate'
  if (b.shape === 'slab') shaped(b.key, 6, 'XXX', X, 'Building')
  else if (b.shape === 'stairs') shaped(b.key, 4, 'X  /XX /XXX', X, 'Building')
  else if (b.shape === 'slope') shaped(b.key, 4, 'X /XX', X, 'Building')
  else if (b.shape === 'pane') shaped(b.key, glass ? 16 : 8, glass ? 'XXX/XXX' : 'X/X/X', X, 'Building')
  else if (b.shape === 'fence') shaped(b.key, wood ? 3 : 6, wood ? 'XSX/XSX' : 'XXX/XXX', X, 'Building')
}
for (const [w] of WOODS) { const X = { X: `${w}_planks`, S: 'stick' }; shaped(`${w}_gate`, 1, 'SXS/SXS', X, 'Building'); shaped(`${w}_door1`, 3, 'XX/XX/XX', X, 'Building'); shaped(`${w}_trapdoor1`, 2, 'XXX/XXX', X, 'Building') }
shaped('steel_door1', 3, 'XX/XX/XX', { X: 'iron_ingot' }, 'Building'); shaped('steel_trapdoor1', 1, 'XX/XX', { X: 'iron_ingot' }, 'Building')
// Tools and armour
const STUFF: Record<string, Ing> = { wood: '#planks', stone: '#cobble', copper: 'copper_ingot', iron: 'iron_ingot', gold: 'gold_ingot', diamond: 'diamond', emberite: 'emberite_ingot', leather: 'leather', hazmat: 'rubber_item' }
for (const t of Object.keys(TIERS)) { const k = { X: STUFF[t], S: 'stick' }; shaped(`${t}_pick`, 1, 'XXX/ S / S ', k, 'Tools'); shaped(`${t}_axe`, 1, 'XX/XS/ S', k, 'Tools'); shaped(`${t}_shovel`, 1, 'X/S/S', k, 'Tools'); shaped(`${t}_hoe`, 1, 'XX/ S/ S', k, 'Tools'); shaped(`${t}_sword`, 1, 'X/X/S', k, 'Tools') }
for (const m of Object.keys(ARMOR)) { const k = { X: STUFF[m] }; shaped(`${m}_helmet`, 1, 'XXX/X X', k, 'Tools'); shaped(`${m}_chest`, 1, 'X X/XXX/XXX', k, 'Tools'); shaped(`${m}_legs`, 1, 'XXX/X X/X X', k, 'Tools'); shaped(`${m}_boots`, 1, 'X X/X X', k, 'Tools') }
shaped('bow', 1, ' SW/S W/ SW', { S: 'stick', W: 'string' }, 'Tools'); shaped('arrow', 4, 'F/S/E', { F: 'flint', S: 'stick', E: 'feather' }, 'Tools'); shaped('shield', 1, 'PIP/PPP/ P ', { P: '#planks', I: 'iron_ingot' }, 'Tools'); shaped('fishing_rod', 1, '  S/ SW/S W', { S: 'stick', W: 'string' }, 'Tools'); shaped('shears', 1, ' I/I ', { I: 'iron_ingot' }, 'Tools'); loose('flint_steel', 1, ['iron_ingot', 'flint'], 'Tools')
shaped('saddle', 1, 'LLL/LIL/S S', { L: 'leather', I: 'iron_ingot', S: 'string' }, 'Tools'); shaped('bucket', 1, 'I I/ I ', { I: 'iron_ingot' }, 'Tools'); shaped('spyglass', 1, 'G/C/C', { G: 'glass', C: 'copper_ingot' }, 'Tools'); shaped('glider', 1, 'LLL/SWS/S S', { L: 'leather', W: 'wool', S: 'stick' }, 'Tools'); shaped('charge', 3, 'PBP/BFB/PBP', { P: 'paper', B: 'blast_powder', F: 'flint' }, 'Tools'); loose('leather', 1, ['bog_gel', 'rotten_flesh', 'rotten_flesh', 'rotten_flesh'])
// Machines, vehicles and what they are made of
TAGS.cable = CLOTH.map((c) => 'cable_' + c[0]); TAG_NAME.cable = 'Any Cable'
for (const [b, i] of [['rubber', 'rubber_item'], ['brass', 'brass_ingot']]) { shaped(b, 1, 'III/III/III', { I: i }, 'Building'); loose(i, 9, [b]) }
shaped('aluminum', 4, 'II/II', { I: 'aluminum_ingot' }, 'Building'); shaped('riveted', 4, 'NSN/S S/NSN', { N: 'iron_nugget', S: 'steel' }, 'Building')
const V: Recipe['group'] = 'Machines'
loose('cable_white', 12, ['copper_ingot', 'copper_ingot', 'azurite'], V); for (const [c] of CLOTH) { loose('cable_' + c, 1, ['#cable', 'dye_' + c], V); shaped('cable_' + c, 8, 'WWW/WDW/WWW', { W: '#cable', D: 'dye_' + c }, V) }
shaped('cable_bundle', 2, 'CCC/CSC/CCC', { C: '#cable', S: 'string' }, V); shaped('power_cable', 8, 'RRR/CCC/RRR', { R: 'rubber_item', C: 'copper_ingot' }, V); shaped('pipe', 8, 'CCC/   /CCC', { C: 'copper_ingot' }, V)
shaped('logic', 2, 'CAC/SSS', { C: '#cable', A: 'azurite', S: 'stone' }, V); shaped('sensor', 1, ' G /CAC/SSS', { G: 'glass', C: '#cable', A: 'azurite', S: 'stone' }, V); shaped('gauge', 1, 'GPG/SCS', { G: 'glass', P: 'paper', S: 'stick', C: '#cable' }, V)
shaped('radio', 1, 'I /IC/PP', { I: 'iron_ingot', C: 'circuit', P: 'copper_ingot' }, V); shaped('sounder', 1, 'G  /GGC/G  ', { G: 'copper_ingot', C: '#cable' }, V)
shaped('piston', 1, 'PPP/CIC/CSC', { P: '#planks', C: '#cobble', I: 'iron_ingot', S: '#cable' }, V); shaped('slider', 1, 'PPP/III/CSC', { P: '#planks', C: '#cobble', I: 'iron_ingot', S: '#cable' }, V)
shaped('hinge', 2, 'PIP/ICI', { P: '#planks', I: 'iron_ingot', C: '#cable' }, V); shaped('hub', 2, 'PPP/PIP/PPP', { P: '#planks', I: 'iron_ingot' }, V); shaped('coupling', 2, 'I I/ C /I I', { I: 'iron_ingot', C: 'chain' }, V)
shaped('winch', 1, 'ISI/ISI/PCP', { I: 'iron_ingot', S: 'string', P: '#planks', C: '#cable' }, V); shaped('shaft', 6, 'S/I/S', { S: 'stick', I: 'iron_ingot' }, V); shaped('gearbox', 2, 'PSP/SIS/PSP', { P: '#planks', S: 'shaft', I: 'iron_ingot' }, V)
shaped('crank', 1, 'SSS/  H/ PP', { S: 'stick', H: 'shaft', P: '#planks' }, V); shaped('steam_engine', 1, 'BBB/GFG/CCC', { B: 'brass_ingot', G: 'gear', F: 'furnace', C: 'copper_ingot' }, V)
shaped('combustion_engine', 1, 'PHP/GSG/RSR', { P: 'plate', H: 'shaft', G: 'gear', S: 'steel', R: 'rubber_item' }, V); shaped('motor', 1, 'PHP/CGC/PEP', { P: 'plate', H: 'shaft', C: 'copper_ingot', G: 'gear', E: 'circuit' }, V)
shaped('generator', 1, 'PHP/CGC/PCP', { P: 'plate', H: 'shaft', C: 'copper_ingot', G: 'gear' }, V); shaped('battery', 1, 'C C/PSP/PSP', { C: 'copper_ingot', P: 'plate', S: 'sulfur' }, V); shaped('solar_panel', 1, 'GGG/AAA/PCP', { G: 'glass', A: 'azurite', P: 'plate', C: 'circuit' }, V)
shaped('tank', 1, 'CGC/G G/CGC', { C: 'copper_ingot', G: 'glass' }, V); shaped('pump', 1, ' C /PIP/ H ', { C: 'copper_ingot', P: 'pipe', I: 'iron_ingot', H: 'shaft' }, V)
shaped('crusher', 1, 'ISI/CIC/CCC', { I: 'iron_ingot', S: 'shaft', C: '#cobble' }, V); shaped('press', 1, 'III/ P /CCC', { I: 'iron_ingot', P: 'piston', C: '#cobble' }, V); shaped('saw', 1, ' I /ISI/PPP', { I: 'iron_ingot', S: 'shaft', P: '#planks' }, V)
shaped('mixer', 1, 'PSP/IBI/PIP', { P: '#planks', S: 'shaft', I: 'iron_ingot', B: 'bucket' }, V); shaped('refinery', 1, 'PTP/GFG/SSS', { P: 'pipe', T: 'tank', G: 'gear', F: 'furnace', S: 'plate' }, V)
shaped('drill_head', 1, ' D /PGP/SSS', { D: 'diamond', P: 'plate', G: 'gear', S: 'steel' }, V); shaped('drill_head', 1, ' S /PGP/SSS', { P: 'plate', G: 'gear', S: 'steel' }, V); shaped('plow', 1, 'PPP/PPP/I I', { P: 'plate', I: 'iron_ingot' }, V)
shaped('blueprint_table', 1, 'AAA/PPP/S S', { A: 'paper', P: '#planks', S: 'stick' }, V)
shaped('helm', 1, 'SIS/PCP/PPP', { S: 'stick', I: 'iron_ingot', P: '#planks', C: '#cable' }, V); shaped('seat', 1, 'W /WW/PP', { W: '#wool', P: '#planks' }, V)
shaped('wheel', 2, 'SPS/PIP/SPS', { S: 'stick', P: '#planks', I: 'iron_ingot' }, V); shaped('wheel', 4, 'RRR/RIR/RRR', { R: 'rubber_item', I: 'iron_ingot' }, V); shaped('rail_truck', 1, 'PPP/I I', { P: '#planks', I: 'iron_ingot' }, V)
shaped('burner', 1, 'C C/CFC/PPP', { C: 'copper_ingot', F: '#coal', P: 'iron_ingot' }, V); shaped('headlight', 2, 'IGI/ILI', { I: 'iron_ingot', G: 'glass', L: 'lantern' }, V)
shaped('wing', 4, 'AWA/AWA', { A: 'aluminum_ingot', W: '#wool' }, V); shaped('wing_slope', 3, 'W /WW', { W: 'wing' }, V); shaped('flap', 2, 'WHW', { W: 'wing', H: 'hinge' }, V); shaped('balloon', 4, 'WWW/WRW/WWW', { W: '#wool', R: 'rubber_item' }, V); shaped('balloon', 4, 'WWW/WLW/WWW', { W: '#wool', L: 'leather' }, V)
shaped('rail_switch', 2, 'RCR', { R: 'rail', C: '#cable' }, V)
shaped('breech', 1, 'SSS/SGP/SSS', { S: 'steel', G: 'gear', P: 'plate' }, V); shaped('hardpoint', 2, 'PPP/ G ', { P: 'plate', G: 'gear' }, V); shaped('weapon_bench', 1, 'PPP/SCS/S S', { P: 'plate', S: 'steel', C: 'craft' }, V)
shaped('gun_mount', 1, ' H /PGP', { H: 'hinge', P: 'plate', G: 'gear' }, V); shaped('targeting', 1, 'GCG/CSC/PPP', { G: 'glass', C: 'circuit', S: 'sensor', P: 'plate' }, V)
shaped('radar', 1, 'PPP/ C /PMP', { P: 'plate', C: 'circuit', M: 'motor' }, V); shaped('sonar', 1, 'RCR/PPP', { R: 'rubber_item', C: 'circuit', P: 'plate' }, V); shaped('camera', 1, 'PCG/ P ', { P: 'plate', C: 'circuit', G: 'glass' }, V); shaped('screen', 1, 'GGG/ACA/PPP', { G: 'glass', A: 'azurite', C: 'circuit', P: 'plate' }, V)
shaped('ballast', 1, 'PIP/ITI/PIP', { P: 'plate', I: 'iron_ingot', T: 'tank' }, V); shaped('jet_engine', 1, 'SFS/PCP/SFS', { S: 'steel', F: 'emberite_ingot', P: 'plate', C: 'combustion_engine' }, V)
shaped('belt', 6, 'RRR/SIS', { R: 'rubber_item', S: 'shaft', I: 'iron_ingot' }, V); shaped('belt', 4, 'LLL/SIS', { L: 'leather', S: 'shaft', I: 'iron_ingot' }, V); shaped('chute', 2, 'P P/ P ', { P: 'plate' }, V)
shaped('arm', 1, 'IIG/I  /PMP', { I: 'iron_ingot', G: 'gear', P: 'plate', M: 'motor' }, V); shaped('catapult', 4, 'PMP/SGS', { P: 'plate', M: 'motor', S: 'steel', G: 'gear' }, V); shaped('arrester', 2, 'PRP/SGS', { P: 'plate', R: 'chain', S: 'steel', G: 'gear' }, V); shaped('keeper', 1, 'BDB/DCD/BDB', { B: 'brass_ingot', D: 'diamond', C: 'circuit' }, V)
shaped('centrifuge', 1, 'SPS/PAP/GMG', { S: 'steel', P: 'plate', A: 'aluminum_ingot', G: 'gear', M: 'motor' }, V); shaped('reactor', 1, 'RCR/PTP/RSR', { R: 'riveted', C: 'circuit', P: 'pipe', T: 'tank', S: 'steam_engine' }, V)
shaped('bomb_bench', 1, 'GCG/RWR/S S', { G: 'gear', C: 'circuit', R: 'riveted', W: 'weapon_bench', S: 'steel' }, V)
shaped('bomb_core', 1, 'PPP/PSP/PPP', { P: 'plutonium', S: 'steel' }, V); shaped('bomb_casing', 1, 'SPS/R R/SPS', { S: 'steel', P: 'plate', R: 'riveted' }, V); shaped('detonator', 1, 'GCG/CBC/GWG', { G: 'gold_ingot', C: 'circuit', B: 'battery', W: 'power_cable' }, V)
shaped('geiger_counter', 1, 'GCG/IAI/ R ', { G: 'glass', C: 'circuit', I: 'iron_ingot', A: 'azurite', R: 'rubber_item' }, 'Tools'); loose('iodine', 4, ['seagrass', 'seagrass', 'bone_meal', 'sugar'], 'Food')
shaped('tool:wrench', 1, 'I I/ I / I ', { I: 'iron_ingot' }, 'Tools'); shaped('tool:link', 1, 'C/A/I', { C: '#cable', A: 'azurite', I: 'iron_ingot' }, 'Tools'); shaped('tool:glue', 1, 'W/S/G', { W: '#wool', S: 'stick', G: 'bog_gel' }, 'Tools'); shaped('tool:glue', 1, 'W/S/G', { W: '#wool', S: 'stick', G: 'rubber_item' }, 'Tools')
shaped('grappling_hook', 1, 'I I/ I /SSS', { I: 'iron_ingot', S: 'string' }, 'Tools'); shaped('parachute', 1, 'WWW/S S/ L ', { W: '#wool', S: 'string', L: 'leather' }, 'Tools')
// Food and farming
loose('bone_meal', 3, ['bone']); shaped('sugar', 1, 'R', { R: 'reeds' }); shaped('paper', 3, 'RRR', { R: 'reeds' }); loose('book', 1, ['paper', 'paper', 'paper', 'leather']); loose('handbook', 1, ['book', 'azurite'], 'Tools'); shaped('bread', 1, 'WWW', { W: 'wheat' }, 'Food'); shaped('cookie', 8, 'WSW', { W: 'wheat', S: 'sugar' }, 'Food'); loose('pumpkin_pie', 1, ['pumpkin', 'sugar', 'egg'], 'Food'); loose('trail_mix', 2, ['berries', 'wheat_seeds', 'sugar'], 'Food')
loose('mushroom_stew', 1, ['mushroom_red', 'mushroom_brown', 'bowl'], 'Food'); loose('hearty_stew', 1, ['bowl', 'baked_potato', 'carrot', 'cooked_rabbit'], 'Food'); loose('hearty_stew', 1, ['bowl', 'baked_potato', 'carrot', 'cooked_mutton'], 'Food'); loose('ember_stew', 1, ['mushroom_stew', 'ember_dust', 'berries'], 'Food'); shaped('golden_apple', 1, 'GGG/GAG/GGG', { G: 'gold_ingot', A: 'apple' }, 'Food')
loose('wheat_seeds', 1, ['wheat']); loose('pumpkin_seeds', 4, ['pumpkin']); loose('melon_seeds', 1, ['melon_slice']); shaped('melon', 1, 'MMM/MMM/MMM', { M: 'melon_slice' }, 'Building'); loose('string', 4, ['wool'])

/** Items used to mend a tool or piece of armour. */
export function mends(id: string): Ing | null { const i = itemInfo(id); if (!i?.dur) return null; if (i.tier) return STUFF[i.tier]; if (i.kind === 'armor') return STUFF[id.split('_')[0]]; return ({ bow: 'string', shield: '#planks', grappling_hook: 'iron_ingot', fishing_rod: 'string', shears: 'iron_ingot', flint_steel: 'iron_ingot', glider: 'leather' } as Record<string, string>)[id] ?? null }

export interface Made { out: { id: string; n: number; w?: number }; recipe: Recipe | null }
/** What a crafting grid makes. `size` is 2 or 3. */
export function craft(grid: Cell[], size: number): Made | null {
  const used = grid.map((c, i) => (c ? i : -1)).filter((i) => i >= 0)
  if (!used.length) return null
  const xs = used.map((i) => i % size), ys = used.map((i) => Math.floor(i / size)), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1, at = (x: number, y: number) => grid[(y0 + y) * size + x0 + x]
  for (const r of RECIPES) {
    if (r.loose) { if (r.cells.length === used.length && matchLoose(r.cells as Ing[], used.map((i) => grid[i]!.id))) return { out: { id: r.out, n: r.n }, recipe: r }; continue }
    if (r.w !== w || r.h !== h) continue
    for (const flip of [false, true]) {
      let ok = true
      for (let y = 0; y < h && ok; y++) for (let x = 0; x < w; x++) { const need = r.cells[y * w + (flip ? w - 1 - x : x)], have = at(x, y); if (!need !== !have || (need && !accepts(need, have!.id))) { ok = false; break } }
      if (ok) return { out: { id: r.out, n: r.n }, recipe: r }
    }
  }
  // Mending: two of the same, or one with its material (a quarter each).
  const worn = used.filter((i) => itemInfo(grid[i]!.id)?.dur), a = worn[0] === undefined ? null : grid[worn[0]]!
  if (a) {
    const max = itemInfo(a.id)!.dur!
    if (worn.length === 2 && used.length === 2 && grid[worn[1]]!.id === a.id) return { out: { id: a.id, n: 1, w: Math.max(0, (a.w ?? 0) + (grid[worn[1]]!.w ?? 0) - max - Math.floor(max * 0.05)) }, recipe: null }
    const m = mends(a.id)
    if (worn.length === 1 && used.length > 1 && a.w && m && used.every((i) => i === worn[0] || accepts(m, grid[i]!.id))) return { out: { id: a.id, n: 1, w: Math.max(0, a.w - Math.ceil((max / 4) * (used.length - 1))) }, recipe: null }
  }
  return null
}
function matchLoose(need: Ing[], have: string[]): boolean {
  if (!need.length) return true
  // Exact ingredients first, groups last.
  const [n, ...rest] = [...need].sort((a, b) => +(a[0] === '#') - +(b[0] === '#'))
  for (let i = 0; i < have.length; i++) if (accepts(n, have[i]) && have.indexOf(have[i]) === i && matchLoose(rest, have.filter((_, j) => j !== i))) return true
  return false
}
/** What stays in the grid after crafting, such as empty buckets. */
export const leftover = (id: string) => (['water_bucket', 'lava_bucket', 'milk_bucket', 'oil_bucket', 'fuel_bucket'].includes(id) ? 'bucket' : id === 'mushroom_stew' ? '' : '')
/** Items each recipe needs, with how many. */
export function needs(r: Recipe): Map<Ing, number> { const m = new Map<Ing, number>(); for (const c of r.cells) if (c) m.set(c, (m.get(c) ?? 0) + 1); return m }
/** How often a recipe can be made from what someone carries. */
export function canMake(r: Recipe, have: Map<string, number>): boolean {
  const left = new Map(have)
  for (const c of (r.cells.filter(Boolean) as Ing[]).sort((a, b) => +(a[0] === '#') - +(b[0] === '#'))) { const id = options(c).filter((o) => (left.get(o) ?? 0) > 0).sort((a, b) => left.get(b)! - left.get(a)!)[0]; if (!id) return false; left.set(id, left.get(id)! - 1) }
  return true
}
