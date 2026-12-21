import { AIR, B, blockId, byKey, connectMask, defOf, DIR6, DIR_ROT, SOLID, stateOf, variantOf, boxesOf } from '../content/blocks'
import type { Hit } from '../engine/physics'
import { inWorld, type World } from '../engine/world'
import { leafCells } from '../net/use'

export type Cell = [number, number, number, number]
const spin = (x: number, z: number, r: number) => { for (let i = 0; i < r; i++) [x, z] = [-z, x]; return [x, z] }
/** Rotation (0–3) the camera is looking towards; matches ROT_DIR. */
export const facing = (yaw: number) => { const fx = -Math.sin(yaw), fz = -Math.cos(yaw); return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 3 : 1) : fz > 0 ? 0 : 2 }
const soft = (s: number) => s === AIR || defOf(s).shape === 'cross' || s === B.water

/** Which cells to change when placing `state` at a hit, or null when it does not fit. */
export function placeCells(w: World, state: number, h: Hit, yaw: number, vertical: boolean): Cell[] | null {
  const d = defOf(state), id = d.id, n = DIR6[h.dir], f = facing(yaw)
  // Completing a slab in place
  const hd = defOf(h.state)
  if (d.shape === 'slab' && hd.id === id) {
    const v = variantOf(h.state), open = [2, 3, 5, 0, 4, 1][v]
    if (h.dir === open) return [[h.x, h.y, h.z, stateOf(byKey.get(d.base)!.id)]]
  }
  const into = soft(h.state) && d.shape !== 'cross'
  const [x, y, z] = into ? [h.x, h.y, h.z] : [h.x + n[0], h.y + n[1], h.z + n[2]]
  if (!inWorld(x, y, z) || y < 1 || !soft(w.get(x, y, z))) return null
  const hy = h.py - Math.floor(h.py), upper = h.dir === 3 || (h.dir !== 2 && hy > 0.5)
  let v = 0
  switch (d.shape) {
    case 'log': v = [1, 0, 2][h.dir >> 1]; break
    case 'slab': v = vertical && h.dir !== 2 && h.dir !== 3 ? [3, 5, 0, 0, 4, 2][h.dir] : upper ? 1 : 0; break
    case 'stairs': case 'slope': v = f | (upper ? 4 : 0); break
    case 'pane': v = f & 1; break
    case 'button': case 'lever': v = h.dir; break
    case 'torch': if (h.dir === 3) return null; v = h.dir === 2 ? 0 : 1 + DIR_ROT[h.dir]; break
    case 'sign': if (h.dir === 3) return null; v = h.dir === 2 ? (f + 2) & 3 : DIR_ROT[h.dir] | 4; break
    case 'door': {
      const out: Cell[] = []
      for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) { const [dx, dz] = spin(c, 0, f), p = [x + dx, y + r, z + dz] as const; if (!inWorld(...p) || !soft(w.get(...p))) return null; out.push([...p, stateOf(id, f | (c << 3) | (r << 4))]) }
      return out
    }
    case 'trapdoor': {
      const out: Cell[] = []
      for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) { const [dx, dz] = spin(c, r, f), p = [x + dx, y, z + dz] as const; if (!inWorld(...p) || !soft(w.get(...p))) return null; out.push([...p, stateOf(id, f | (c << 3) | (r << 4))]) }
      return out
    }
  }
  return [[x, y, z, stateOf(id, v)]]
}
export const breakCells = (w: World, x: number, y: number, z: number): Cell[] => { const l = leafCells(w, x, y, z); return (l.length ? l : [[x, y, z] as [number, number, number]]).map(([a, b, c]) => [a, b, c, AIR]) }
/** Would these cells trap a standing player? */
export function hitsBody(w: World, cells: Cell[], b: { x: number; y: number; z: number; w: number; h: number }) {
  const r = b.w / 2 - 0.01
  return cells.some(([x, y, z, s]) => SOLID[s] && boxesOf(s, connectMask(w.get, x, y, z, s)).some((q) => x + q[0] / 16 < b.x + r && x + q[3] / 16 > b.x - r && y + q[1] / 16 < b.y + b.h - 0.02 && y + q[4] / 16 > b.y + 0.02 && z + q[2] / 16 < b.z + r && z + q[5] / 16 > b.z - r))
}
/** The same shape in another material, for the paint roller. */
export function repaint(old: number, item: string): number | null {
  const d = defOf(old), to = byKey.get(byKey.get(item)?.base ?? '')
  if (!to || blockId(old) === 0) return null
  const key = d.shape === 'cube' || d.shape === 'log' ? to.key : `${to.key}_${d.shape}`, t = byKey.get(key)
  return t && ['cube', 'log', 'slab', 'stairs', 'slope', 'pane', 'fence'].includes(d.shape) ? stateOf(t.id, t.shape === d.shape ? variantOf(old) : 0) : null
}
