import { MOBS } from '../content/mobs'
import { itemInfo } from '../game/items'
import { readGun } from '../weapons/guns'

/** What a mechanical arm does with a tool. */
export type Use = 'carry' | 'hoe' | 'shears' | 'pick' | 'shovel' | 'axe' | 'sword' | 'bucket' | 'bow' | 'gun' | 'food' | 'meal' | 'wrench' | 'rod'
const EATEN = new Set(MOBS.flatMap((m) => m.food)), TOOLS = new Set(['hoe', 'shears', 'pick', 'shovel', 'axe', 'sword', 'bow', 'meal', 'rod'])
/** What an arm would do with something in its claw, or null if it has no use for it. */
export function useOf(id: string | undefined): Use | null {
  if (!id) return 'carry'
  if (id === 'bucket') return 'bucket'; if (id === 'tool:wrench') return 'wrench'
  const g = readGun(id); if (g) return g.act === 't' ? null : 'gun'
  const k = itemInfo(id)?.kind; return k && TOOLS.has(k) ? (k as Use) : EATEN.has(id) ? 'food' : null
}
export const DOES: Record<Use, string> = {
  carry: 'Carries things from the places you choose to other places, and picks up what lies on the ground',
  hoe: 'Harvests what is ripe and plants it again, sows seeds, and makes new fields near water', shears: 'Shears sheep and taps rubber from kapok logs',
  pick: 'Mines ore, and everything on a side that you choose', shovel: 'Clears snow, and digs on a side that you choose', axe: 'Fells trees and plants saplings',
  sword: 'Strikes monsters that come near', bucket: 'Milks cows and goats into empty buckets, and fills tanks with water', bow: 'Shoots at monsters up to 20 blocks away', gun: 'Shoots at monsters up to 40 blocks away',
  food: 'Feeds animals, so that they have young', meal: 'Makes plants grow faster', wrench: 'Mends cracked blocks', rod: 'Catches fish',
}
/** Tools that work on one side only, or do more when a side is chosen. */
export const SIDED = new Set<Use>(['pick', 'shovel', 'hoe', 'axe', 'shears'])
