import { LOOT } from '../engine/gen/structures'
import { hash, Rng } from '../engine/gen/noise'
import type { Slots } from '../net/codec'

type Row = [id: string, weight: number, min: number, max: number]
/** What is found in the chests of each kind of place. */
const T: Record<string, { rolls: [number, number]; rows: Row[]; sure?: Row[] }> = {
  village: { rolls: [3, 7], rows: [['mosscoin', 9, 1, 4], ['bread', 15, 1, 4], ['apple', 12, 1, 5], ['wheat', 12, 2, 7], ['carrot', 10, 2, 6], ['potato', 10, 2, 6], ['oak_sapling', 5, 1, 3], ['wheat_seeds', 8, 2, 6], ['leather', 4, 1, 3], ['iron_nugget', 5, 1, 6], ['book', 4, 1, 2], ['paper', 5, 1, 5], ['cookie', 6, 2, 6], ['pumpkin_seeds', 3, 1, 3], ['melon_seeds', 3, 1, 3], ['azurite', 3, 1, 3], ['fishing_rod', 2, 1, 1], ['trail_mix', 4, 1, 3], ['raft', 1, 1, 1], ['rubber_item', 3, 1, 3]] },
  smithy: { rolls: [4, 8], rows: [['mosscoin', 8, 2, 5], ['saddle', 4, 1, 1], ['iron_ingot', 14, 1, 5], ['gold_ingot', 5, 1, 3], ['copper_ingot', 12, 2, 6], ['bread', 12, 1, 3], ['apple', 10, 1, 3], ['iron_pick', 5, 1, 1], ['iron_sword', 5, 1, 1], ['iron_chest', 4, 1, 1], ['iron_helmet', 4, 1, 1], ['iron_legs', 4, 1, 1], ['iron_boots', 4, 1, 1], ['obsidian', 4, 3, 7], ['diamond', 2, 1, 3], ['coal', 10, 3, 9], ['shears', 3, 1, 1], ['brass_ingot', 7, 1, 4], ['gear', 6, 1, 4], ['sulfur', 5, 2, 6]] },
  temple: { rolls: [4, 7], rows: [['mosscoin', 8, 2, 7], ['saddle', 7, 1, 1], ['gold_ingot', 14, 2, 7], ['azurite', 12, 3, 8], ['diamond', 5, 1, 3], ['bone', 14, 2, 6], ['rotten_flesh', 12, 2, 6], ['golden_apple', 4, 1, 1], ['iron_ingot', 10, 1, 5], ['raw_emberite', 2, 1, 2], ['blink_shard', 5, 1, 2], ['spyglass', 3, 1, 1], ['gold_sword', 3, 1, 1], ['charge', 4, 1, 3], ['book', 5, 1, 3]] },
  dungeon: { rolls: [4, 8], rows: [['saddle', 9, 1, 1], ['mosscoin', 6, 1, 4], ['bread', 12, 1, 3], ['iron_ingot', 10, 1, 4], ['string', 12, 1, 6], ['bone', 12, 1, 6], ['rotten_flesh', 12, 1, 5], ['blast_powder', 12, 1, 6], ['wheat', 10, 1, 4], ['bucket', 7, 1, 1], ['golden_apple', 3, 1, 1], ['melon_seeds', 6, 2, 4], ['pumpkin_seeds', 6, 2, 4], ['copper_chest', 3, 1, 1], ['iron_sword', 3, 1, 1], ['arrow', 10, 4, 12], ['coal', 10, 2, 6], ['glider', 2, 1, 1], ['sulfur', 8, 1, 5]] },
  mine: { rolls: [4, 8], rows: [['mosscoin', 5, 1, 3], ['torch', 14, 4, 16], ['coal', 14, 3, 9], ['iron_ingot', 10, 1, 5], ['raw_copper', 10, 3, 9], ['gold_ingot', 5, 1, 3], ['azurite', 6, 3, 9], ['diamond', 3, 1, 2], ['bread', 12, 1, 3], ['iron_pick', 4, 1, 1], ['copper_pick', 5, 1, 1], ['charge', 6, 1, 4], ['melon_seeds', 5, 2, 4], ['hand_lantern', 5, 1, 2], ['string', 6, 1, 4], ['sulfur', 9, 2, 7], ['bauxite', 7, 2, 6], ['gear', 5, 1, 3], ['oil_bucket', 2, 1, 1]] },
  ship: { rolls: [4, 7], rows: [['old_map', 9, 1, 1], ['mosscoin', 9, 1, 5], ['raw_gold', 8, 1, 4], ['gold_nugget', 10, 2, 9], ['iron_nugget', 10, 2, 9], ['diamond', 3, 1, 2], ['azurite', 7, 2, 7], ['spyglass', 6, 1, 1], ['fishing_rod', 5, 1, 1], ['cooked_salmon', 10, 1, 4], ['paper', 8, 2, 8], ['leather_boots', 4, 1, 1], ['leather_chest', 4, 1, 1], ['raft', 3, 1, 1], ['sugar', 6, 1, 5], ['string', 7, 1, 5], ['grappling_hook', 4, 1, 1], ['brass_ingot', 6, 1, 4]] },
  camp: { rolls: [3, 6], rows: [['old_map', 4, 1, 1], ['mosscoin', 6, 1, 3], ['cooked_rabbit', 10, 1, 3], ['steak', 8, 1, 2], ['trail_mix', 10, 1, 3], ['arrow', 10, 3, 9], ['bow', 4, 1, 1], ['leather', 8, 1, 4], ['torch', 12, 2, 8], ['coal', 10, 1, 5], ['stone_axe', 5, 1, 1], ['flint_steel', 5, 1, 1], ['hearty_stew', 3, 1, 1], ['glider', 2, 1, 1], ['bread', 9, 1, 3], ['grappling_hook', 3, 1, 1]] },
  tower: { rolls: [4, 7], rows: [['old_map', 5, 1, 1], ['saddle', 4, 1, 1], ['arrow', 14, 4, 16], ['bow', 8, 1, 1], ['shield', 5, 1, 1], ['copper_helmet', 5, 1, 1], ['copper_sword', 5, 1, 1], ['iron_ingot', 9, 1, 4], ['spyglass', 7, 1, 1], ['bread', 10, 1, 3], ['bone', 8, 1, 4], ['gold_ingot', 5, 1, 2], ['glider', 4, 1, 1], ['blink_shard', 3, 1, 1], ['book', 5, 1, 2], ['parachute', 4, 1, 1], ['circuit', 3, 1, 1]] },
  ruin: { rolls: [2, 5], rows: [['gold_nugget', 12, 1, 6], ['iron_nugget', 12, 1, 6], ['wheat', 10, 1, 4], ['coal', 10, 1, 4], ['bone', 9, 1, 3], ['rotten_flesh', 8, 1, 3], ['stone_axe', 5, 1, 1], ['leather_chest', 4, 1, 1], ['azurite', 5, 1, 4], ['golden_apple', 1, 1, 1], ['copper_ingot', 9, 1, 4], ['book', 5, 1, 2], ['charge', 3, 1, 2]] },
  igloo: { rolls: [3, 6], rows: [['old_map', 6, 1, 1], ['apple', 12, 1, 3], ['coal', 12, 1, 5], ['gold_nugget', 8, 1, 4], ['stone_axe', 3, 1, 1], ['rotten_flesh', 8, 1, 2], ['wheat', 8, 2, 4], ['cooked_salmon', 10, 1, 4], ['golden_apple', 3, 1, 1], ['snowball', 8, 4, 12], ['leather_boots', 5, 1, 1], ['leather_chest', 5, 1, 1], ['azurite', 5, 1, 4], ['bed', 2, 1, 1]] },
  hut: { rolls: [3, 6], rows: [['old_map', 5, 1, 1], ['mushroom_red', 12, 1, 4], ['mushroom_brown', 12, 1, 4], ['bog_gel', 12, 1, 3], ['string', 8, 1, 4], ['bowl', 8, 1, 2], ['mushroom_stew', 6, 1, 1], ['sugar', 8, 1, 4], ['blink_shard', 4, 1, 2], ['blast_powder', 6, 1, 3], ['orchid', 6, 1, 3], ['golden_apple', 2, 1, 1], ['book', 5, 1, 2], ['stick', 8, 1, 5], ['glider', 2, 1, 1]] },
  vault: { rolls: [6, 10], rows: [['mosscoin', 14, 3, 9], ['old_map', 7, 1, 1], ['diamond', 9, 1, 4], ['gold_ingot', 12, 2, 8], ['iron_ingot', 12, 2, 8], ['azurite', 10, 4, 12], ['golden_apple', 8, 1, 2], ['raw_emberite', 5, 1, 2], ['iron_chest', 5, 1, 1], ['iron_helmet', 5, 1, 1], ['iron_legs', 4, 1, 1], ['iron_boots', 5, 1, 1], ['diamond_pick', 1, 1, 1], ['diamond_sword', 1, 1, 1], ['iron_sword', 6, 1, 1], ['shield', 5, 1, 1], ['glider', 5, 1, 1], ['spyglass', 4, 1, 1], ['blink_shard', 8, 1, 4], ['crystal', 8, 2, 6], ['book', 8, 1, 4], ['bow', 5, 1, 1], ['arrow', 10, 8, 24], ['aluminum_ingot', 7, 2, 6], ['circuit', 6, 1, 3], ['gear', 6, 2, 6], ['parachute', 3, 1, 1]] },
}
/** Contents of a chest nobody has opened yet. The same world and place always give the same things. */
export function rollLoot(n: number, seed: number, x: number, y: number, z: number): Slots {
  const t = T[LOOT[n]], out: Slots = new Array(27).fill(null)
  if (!t) return out
  const r = new Rng(hash(x, z, (seed | 0) + y * 131)), total = t.rows.reduce((a, q) => a + q[1], 0)
  for (let i = r.range(...t.rolls); i > 0; i--) {
    let k = r.next() * total
    const row = t.rows.find((q) => (k -= q[1]) < 0) ?? t.rows[0], at = r.range(0, 26)
    if (row[3] && !out[at]) out[at] = [row[0], r.range(row[2], row[3])]
  }
  return out
}
export const LOOT_IDS = Object.values(T).flatMap((t) => t.rows.filter((r) => r[1]).map((r) => r[0]))
