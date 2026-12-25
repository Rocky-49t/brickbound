import { blocks, defOf } from '../content/blocks'
import { mineOf } from '../content/survival'

// What blocks can take. Steel is heavy and dear, and this is what it is for.
interface Worth { /** Points it can take. */ hp: number; /** Taken off every hit that is not made to pierce. */ armor: number; /** What it costs a blast to get through a third of a block. */ res: number }
const BY: Record<string, [number, number, number]> = {
  metal: [44, 4, 11], stone: [18, 1.5, 5.5], deep: [24, 2, 6.5], brick: [20, 1.5, 5.5], ceramic: [14, 1, 4], crystal: [16, 1, 4], wood: [12, 0, 2.4], glass: [3, 0, 0.3], cloth: [5, 0, 0.7], leaves: [1, 0, 0.2], plant: [0.5, 0, 0],
  grass: [9, 0, 0.6], dirt: [9, 0, 0.5], sand: [8, 0, 0.5], gravel: [9, 0, 0.6], mud: [8, 0, 0.5], snow: [3, 0, 0.2], water: [0, 0, 0],
}
const OWN: Record<string, [number, number, number]> = {
  helm: [60, 3, 9], seat: [14, 0, 2], obsidian: [220, 10, 60], emberite_block: [160, 8, 40], aluminum: [26, 2, 6], wing: [16, 1, 3], wing_slope: [16, 1, 3], flap: [12, 1, 3], balloon: [6, 0, 0.8], rubber: [16, 0, 4], hay: [6, 0, 0.6], thatch: [5, 0, 0.6], tnt: [2, 0, 0], shell: [6, 0, 1],
  gold: [30, 2, 8], copper: [34, 3, 9], copper_old: [34, 3, 9], brass: [36, 3, 9], grate: [20, 2, 4], cage: [30, 3, 6], rail: [14, 1, 2], concrete: [30, 2.5, 8], asphalt: [24, 2, 6], breech: [60, 4, 12],
}
/** Color fired onto sheets of metal: about as tough as aluminum. */
const ENAMEL: [number, number, number] = [26, 2, 6]
const cache: Worth[] = []
export function worthOf(s: number): Worth {
  const id = s >> 6; let w = cache[id]
  if (!w) {
    const d = blocks[id], m = mineOf(d), q = OWN[d.key] ?? OWN[d.base] ?? (d.base.startsWith('enamel_') ? ENAMEL : BY[d.sound]) ?? BY[d.sound] ?? [12, 0, 3], thin = d.shape === 'cable' ? 0.1 : ['pane', 'fence', 'torch', 'ladder', 'flat', 'track', 'sign', 'button', 'lever', 'flag', 'chain', 'candle', 'layer'].some((k) => d.shape.startsWith(k)) ? 0.4 : d.shape === 'slab' ? 0.7 : d.shape === 'mach' && !OWN[d.key] ? 0.6 : 1
    w = cache[id] = m.hard < 0 ? { hp: Infinity, armor: 1e9, res: 1e9 } : { hp: Math.max(0.5, q[0] * thin), armor: q[1], res: q[2] * thin }
  }
  return w
}
/** How many charges of powder a wall of this stands. Wood bursts at the second one, steel takes all six. */
export function holds(s: number): number {
  const d = defOf(s), k = d.key
  if (d.base === 'aluminum' || d.base.startsWith('enamel_')) return 3; if (k === 'obsidian') return 6
  if (d.sound === 'metal') return /^(copper|brass|gold|grate)/.test(d.base) ? 4 : 6
  return { stone: 3, deep: 4, brick: 3, ceramic: 2, crystal: 2, wood: 1 }[d.sound as 'stone'] ?? 1
}
