/** What villagers buy and sell. Their trade follows from how they look, their offers from a number each of them is born with. */
export type Pay = [id: string, n: number]
export interface Offer { a: Pay; b?: Pay; c: Pay; max: number; xp: number }
export const COIN = 'mosscoin'
export const RANKS = ['Newcomer', 'Regular', 'Trusted', 'Expert', 'Master'], NEED = [0, 10, 34, 80, 150]
type Row = [give: string, n: number, get: string, m: number, max?: number, also?: Pay]
const $ = COIN
export interface Job { key: string; name: string; icon: string; tiers: Row[][] }
const J = (key: string, name: string, icon: string, ...tiers: Row[][]): Job => ({ key, name, icon, tiers })
export const JOBS: Job[] = [
  J('farmer', 'Farmer', 'wheat',
    [['wheat', 20, $, 1], ['potato', 24, $, 1], ['carrot', 20, $, 1], [$, 1, 'bread', 6]],
    [['pumpkin', 6, $, 1], [$, 1, 'pumpkin_pie', 4], [$, 1, 'apple', 4], [$, 1, 'bone_meal', 8]],
    [['melon', 4, $, 1], [$, 1, 'cookie', 8], [$, 2, 'hearty_stew', 1]],
    [[$, 1, 'trail_mix', 3], ['egg', 16, $, 1], [$, 1, 'oak_sapling', 4]],
    [[$, 7, 'golden_apple', 1, 6], [$, 3, 'cherry_sapling', 4]]),
  J('smith', 'Smith', 'iron_pick',
    [['coal', 15, $, 1], [$, 5, 'iron_helmet', 1, 4], [$, 4, 'iron_boots', 1, 4], [$, 7, 'iron_legs', 1, 4], [$, 9, 'iron_chest', 1, 4]],
    [['iron_ingot', 4, $, 1], [$, 3, 'iron_shovel', 1, 4], [$, 6, 'iron_pick', 1, 4], ['copper_ingot', 8, $, 1]],
    [['lava_bucket', 1, $, 1], ['diamond', 1, $, 2], [$, 5, 'shield', 1, 6], [$, 7, 'iron_sword', 1, 4]],
    [[$, 15, 'diamond_axe', 1, 2], [$, 13, 'diamond_boots', 1, 2], [$, 12, 'diamond_helmet', 1, 2]],
    [['raw_emberite', 1, $, 9], [$, 20, 'diamond_pick', 1, 2], [$, 24, 'diamond_chest', 1, 2], [$, 21, 'diamond_legs', 1, 2]]),
  J('scholar', 'Scholar', 'book',
    [['paper', 24, $, 1], [$, 5, 'shelf', 3], [$, 1, 'lantern', 1]],
    [['book', 4, $, 1], [$, 1, 'glass', 6], [$, 5, 'spyglass', 1, 4]],
    [['azurite', 10, $, 1], [$, 8, 'old_map', 1, 6]],
    [['feather', 24, $, 1], [$, 1, 'glow', 2], [$, 1, 'glass_violet', 6]],
    [[$, 3, 'blink_shard', 1, 8], [$, 2, 'crystal_block', 1]]),
  J('weaver', 'Weaver', 'shears',
    [['wool', 16, $, 1], ['string', 16, $, 1], [$, 2, 'shears', 1, 6]],
    [['dye_red', 12, $, 1], ['dye_blue', 12, $, 1], [$, 1, 'carpet', 6], ['dye_white', 14, $, 1], [$, 1, 'wool_red', 6], [$, 1, 'wool_sky', 6], [$, 1, 'wool_yellow', 6]],
    [[$, 3, 'bed', 1, 6], [$, 3, 'bed_teal', 1, 6], [$, 1, 'rug_blue', 12], [$, 1, 'rug_magenta', 12], [$, 2, 'loom', 1, 6]],
    [['leather', 6, $, 1], [$, 1, 'dye_purple', 4], [$, 1, 'dye_orange', 5], [$, 1, 'dye_teal', 4], [$, 1, 'dye_black', 5]],
    [[$, 9, 'glider', 1, 3], [$, 3, 'bed_purple', 1, 6]]),
  J('herbalist', 'Herbalist', 'mushroom_red',
    [['rotten_flesh', 28, $, 1], ['bone', 20, $, 1], [$, 1, 'mushroom_stew', 1]],
    [['gold_ingot', 3, $, 1], [$, 1, 'azurite', 1], ['bog_gel', 8, $, 1]],
    [['mushroom_brown', 14, $, 1], ['mushroom_red', 14, $, 1], [$, 1, 'milk_bucket', 1]],
    [[$, 5, 'blink_shard', 1], [$, 1, 'glow_vine', 4], [$, 3, 'ember_dust', 2]],
    [[$, 4, 'ember_stew', 1, 6], [$, 8, 'golden_apple', 1, 6]]),
  J('hunter', 'Hunter', 'bow',
    [['stick', 32, $, 1], [$, 1, 'arrow', 16], [$, 1, 'flint', 8]],
    [['flint', 20, $, 1], [$, 2, 'bow', 1, 6], [$, 3, 'leather_chest', 1, 4], ['pork', 7, $, 1]],
    [['string', 14, $, 1], ['rabbit', 4, $, 1], [$, 1, 'steak', 5], [$, 1, 'cooked_rabbit', 6]],
    [['feather', 24, $, 1], [$, 1, 'campfire', 1], ['beef', 10, $, 1]],
    [[$, 4, 'charge', 3, 8], [$, 1, 'arrow', 28]]),
  J('mason', 'Mason', 'brick',
    [['clay_ball', 10, $, 1], [$, 1, 'brick', 8], ['cobble', 48, $, 1]],
    [['stone', 20, $, 1], [$, 1, 'chiseled', 6], [$, 1, 'mossy_brick', 10]],
    [['granite', 16, $, 1], ['andesite', 16, $, 1], [$, 1, 'terra_orange', 8], [$, 1, 'terra_white', 8]],
    [[$, 1, 'marble', 8], [$, 1, 'roof_tile', 10], [$, 1, 'tile_check', 8], [$, 1, 'polished_granite', 10]],
    [[$, 1, 'enamel_white', 10], [$, 1, 'enamel_teal', 10], [$, 1, 'steel', 6], ['obsidian', 6, $, 1]]),
  J('wanderer', 'Wanderer', 'saddle',
    [['leather', 6, $, 1], [$, 1, 'apple', 5], [$, 3, 'fishing_rod', 1, 4], ['hay', 3, $, 1]],
    [[$, 6, 'saddle', 1, 3], [$, 2, 'raft', 1, 6]],
    [['trout', 6, $, 1], ['salmon', 6, $, 1], [$, 1, 'cooked_salmon', 5]],
    [[$, 7, 'old_map', 1, 6], [$, 1, 'hand_lantern', 1], ['shells', 12, $, 1]],
    [[$, 8, 'glider', 1, 3], [$, 1, 'kapok_sapling', 3], [$, 5, 'spyglass', 1, 4]]),
]
/** Materials for machines and vehicles. Everybody has one of these once they know you a little, after all their other offers, so that villagers from older worlds keep theirs. */
export const NEWER: Record<string, Row[]> = {
  farmer: [['rubber_item', 10, $, 1], [$, 1, 'rubber_item', 4]], smith: [[$, 1, 'brass_ingot', 3], [$, 1, 'gear', 3], ['bauxite', 10, $, 1]], scholar: [[$, 3, 'circuit', 1], ['sulfur', 14, $, 1], ['raw_uranium', 3, $, 4], [$, 9, 'geiger_counter', 1, 3]],
  weaver: [[$, 2, 'balloon', 4], [$, 6, 'parachute', 1, 4]], herbalist: [['sulfur', 12, $, 1], [$, 1, 'rubber_item', 4]], hunter: [[$, 7, 'grappling_hook', 1, 4], ['sulfur', 14, $, 1]],
  mason: [[$, 1, 'riveted', 6], [$, 1, 'aluminum_ingot', 2]], wanderer: [[$, 3, 'oil_bucket', 1, 6], [$, 7, 'grappling_hook', 1, 4], [$, 6, 'parachute', 1, 4]],
}
const NAMES = 'Odell Brin Tamsin Corwin Hesper Nolan Wilda Jory Perrin Maud Sable Fenn Ottoline Garrick Linnet Rusk Ansel Dova Merrit Thea Kip Ysolde Barnaby Clover Emrys Juniper Lowell Petra Quill Rowena Silas Tansy Ulric Vesper Wren Alder Bettany Cosmo Della Edwin'.split(' ')
export const nameOf = (seed: number) => NAMES[(seed >>> 4) % NAMES.length]
/** The same number always gives the same offers, two more with every rank. */
export function offersOf(job: number, seed: number, rank: number): Offer[] {
  const out: Offer[] = []; let s = seed >>> 0
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  JOBS[job % JOBS.length].tiers.forEach((rows, k) => {
    const pool = [...rows], two = []
    // Everyone always has something to buy from you at first, so that nobody is stuck without coins.
    if (k === 0) { const buys = pool.filter((r) => r[2] === $), r = buys[Math.floor(rnd() * buys.length)]; two.push(r); pool.splice(pool.indexOf(r), 1) }
    while (two.length < 2 && pool.length) two.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
    const wobble = rnd()
    if (k < rank) for (const [g, n, get, m, max, also] of two) {
      // Prices differ a little from one villager to the next.
      const cost = g === $ && n > 2 ? Math.max(1, n + Math.round((wobble - 0.5) * n * 0.35)) : n
      out.push({ a: [g, cost], ...(also ? { b: also } : {}), c: [get, m], max: max ?? (g === $ ? 12 : 16), xp: [1, 3, 6, 9, 14][k] * (get === $ ? 1 : 1.5) })
    }
  })
  if (rank > 1) { const l = NEWER[JOBS[job % JOBS.length].key], [g, n, get, m, max] = l[(seed >>> 7) % l.length]; out.push({ a: [g, n], c: [get, m], max: max ?? (g === $ ? 12 : 16), xp: 4 }) }
  return out
}
export const rankOf = (xp: number) => { let r = 1; while (r < 5 && xp >= NEED[r]) r++; return r }
/** What the window shows. */
export interface TradeView { id: number; name: string; job: number; rank: number; xp: number; offers: (Offer & { left: number })[]; tip: string }
