import { B, blockId, defOf, stateOf, variantOf } from '../content/blocks'
import { BatchBuilder, keyPos, posKey, type World } from '../engine/world'
import type { MetaMap } from './codec'

const turn = (x: number, z: number, r: number): [number, number] => { for (let i = 0; i < r; i++) [x, z] = [-z, x]; return [x, z] }
export const BED_HEAD: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]] // from foot to head, by rotation
/** All cells of the thing that contains this one, when it is bigger than a block: doors, trapdoors, beds, tall plants. */
export function leafCells(w: World, x: number, y: number, z: number): [number, number, number][] {
  const s = w.get(x, y, z), d = defOf(s), v = variantOf(s), door = d.shape === 'door'
  const pair = (dx: number, dy: number, dz: number): [number, number, number][] => (blockId(w.get(x + dx, y + dy, z + dz)) === d.id ? [[x, y, z], [x + dx, y + dy, z + dz]] : [[x, y, z]])
  if (d.shape === 'door1') return pair(0, v & 16 ? -1 : 1, 0)
  if (d.shape === 'tall') return pair(0, v & 1 ? -1 : 1, 0)
  if (d.shape === 'bed') { const [dx, dz] = BED_HEAD[v & 3], q = v & 4 ? -1 : 1; return pair(dx * q, 0, dz * q) }
  if (d.shape === 'trapdoor1' || d.shape === 'gate') return [[x, y, z]]
  if (!door && d.shape !== 'trapdoor') return []
  const col = (v >> 3) & 1, row = v >> 4, out: [number, number, number][] = []
  for (let c = 0; c < 2; c++) for (let r = 0; r < (door ? 4 : 2); r++) {
    const [dx, dz] = door ? turn(c - col, 0, v & 3) : turn(c - col, r - row, v & 3), p: [number, number, number] = [x + dx, y + (door ? r - row : 0), z + dz]
    const q = w.get(...p)
    if (blockId(q) === d.id && (variantOf(q) & 3) === (v & 3)) out.push(p)
  }
  return out
}
function setTarget(w: World, b: BatchBuilder, x: number, y: number, z: number, on: boolean | null) {
  const s = w.get(x, y, z), d = defOf(s)
  if (LEAF.has(d.shape)) {
    const open = on ?? !(variantOf(s) & 4)
    for (const p of leafCells(w, x, y, z)) { const q = w.get(...p); b.set(...p, open ? q | 4 : q & ~4) }
  } else if (d.key === 'lamp' || d.key === 'lamp_off') b.set(x, y, z, on ?? d.key === 'lamp_off' ? B.lamp : B.lamp_off)
}
/** Things that open and close. */
export const LEAF = new Set(['door', 'trapdoor', 'door1', 'trapdoor1', 'gate'])
export const usable = (s: number) => LEAF.has(defOf(s).shape) || defOf(s).shape === 'button' || defOf(s).shape === 'lever' || defOf(s).base === 'lamp'
/** Result of a player using a block. `release` cells are for a button popping back. */
export function useBlock(w: World, meta: MetaMap, x: number, y: number, z: number, release = false): BatchBuilder | null {
  const s = w.get(x, y, z), d = defOf(s), v = variantOf(s), b = new BatchBuilder()
  if (d.shape === 'lever' || d.shape === 'button') {
    const on = !release && !(v & 8)
    if (d.shape === 'button' && !release && v & 8) return null
    b.set(x, y, z, stateOf(d.id, on ? v | 8 : v & ~8))
    for (const k of meta.get(posKey(x, y, z))?.links ?? []) setTarget(w, b, ...keyPos(k), on)
    return b
  }
  if (!usable(s)) return null
  setTarget(w, b, x, y, z, null)
  return b
}
