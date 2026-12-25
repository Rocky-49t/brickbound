import { noseState, pinState, ROT_DIR } from '../content/blocks'
import { machineOf } from '../content/machines'
import { AIR, aquatic, B, blockId, BOXES, byKey, hanging, connectMask, defOf, DIR6, DIR_ROT, SOLID, stateOf, variantOf, boxesOf } from '../content/blocks'
import type { Hit } from '../engine/physics'
import type { World } from '../engine/world'
import { isRail, lay } from '../motion/rails'
import { BED_HEAD, leafCells } from '../net/use'

export type Cell = [number, number, number, number]
const spin = (x: number, z: number, r: number) => { for (let i = 0; i < r; i++) [x, z] = [-z, x]; return [x, z] }
/** Rotation (0–3) the camera is looking towards; matches ROT_DIR. */
export const facing = (yaw: number) => { const fx = -Math.sin(yaw), fz = -Math.cos(yaw); return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 3 : 1) : fz > 0 ? 0 : 2 }
const SOFT = new Set(['cross', 'fluid', 'tall', 'crop', 'layer', 'rocks', 'fire'])
/** Gives way to whatever is placed there. */
export const soft = (s: number) => s === AIR || (SOFT.has(defOf(s).shape) && defOf(s).key !== 'snow') || defOf(s).key === 'vine' || defOf(s).key === 'leaf_litter'
const SOIL = new Set(['grass', 'dirt', 'moss', 'podzol', 'coarse', 'snowy_grass', 'mud', 'farmland', 'clay', 'ash'])

/** Machines that look the way the builder looks; the others turn their front to the builder. */
const AHEAD = new Set(['helm', 'wheel', 'rail_truck', 'plow', 'belt', 'catapult'])

/** Which cells to change when placing `state` at a hit, or null when it does not fit. */
export function placeCells(w: World, state: number, h: Hit, yaw: number, vertical: boolean): Cell[] | null {
  const d = defOf(state), id = d.id, n = DIR6[h.dir], f = facing(yaw)
  if (d.key === 'lily') { const y = h.state >> 6 === B.water >> 6 ? h.y + 1 : h.y + n[1]; return w.get(h.x, y, h.z) === AIR && w.get(h.x, y - 1, h.z) === B.water ? [[h.x, y, h.z, state]] : null }
  // Completing a slab in place
  const hd = defOf(h.state)
  if (d.shape === 'slab' && hd.id === id) {
    const v = variantOf(h.state), open = [2, 3, 5, 0, 4, 1][v]
    if (h.dir === open) return [[h.x, h.y, h.z, stateOf(byKey.get(d.base)!.id)]]
  }
  if (d.shape === 'cable') { // lies against whatever was clicked, and shares a cell with more of its own color
    const at = (x: number, y: number, z: number, f: number): Cell[] | null => { const s = w.get(x, y, z), own = s >> 6 === id, [i, j, k] = DIR6[f]; return w.inside(x, y, z) && y > 0 && (own ? !(s & (1 << f)) : soft(s)) && SOLID[w.get(x + i, y + j, z + k)] ? [[x, y, z, (own ? s : stateOf(id)) | (1 << f)]] : null }
    if (hd.shape === 'cable') return at(h.x, h.y, h.z, h.dir) ?? at(h.x + n[0], h.y + n[1], h.z + n[2], h.dir ^ 1) ?? at(h.x + n[0], h.y + n[1], h.z + n[2], [0, 1, 2, 3, 4, 5].find((f) => hd.id === id && h.state & (1 << f) && f >> 1 !== h.dir >> 1) ?? 3)
    return at(h.x + n[0], h.y + n[1], h.z + n[2], h.dir ^ 1)
  }
  if (d.shape === 'candle' && hd.id === id && variantOf(h.state) < 3) return [[h.x, h.y, h.z, h.state + 1]]
  if (d.shape === 'layer' && hd.id === id && variantOf(h.state) < 7) return [[h.x, h.y, h.z, variantOf(h.state) === 6 && d.key === 'snow_layer' ? B.snow : h.state + 1]]
  const plant = d.shape === 'cross' || d.shape === 'tall' || d.shape === 'crop', into = soft(h.state) && !(plant && hd.shape === d.shape)
  const [x, y, z] = into ? [h.x, h.y, h.z] : [h.x + n[0], h.y + n[1], h.z + n[2]]
  if (!w.inside(x, y, z) || y < 1 || !soft(w.get(x, y, z))) return null
  const hy = h.py - Math.floor(h.py), upper = h.dir === 3 || (h.dir !== 2 && hy > 0.5)
  let v = 0
  switch (d.shape) {
    case 'cube': if (d.key.includes('leaves')) v = 1; break // placed by hand, so it never withers
    case 'log': v = [1, 0, 2][h.dir >> 1]; break
    case 'mach': {
      const t = machineOf.get(d.key)!.turns
      v = t === 'dir' ? h.dir : t === 'axis' ? h.dir >> 1 : t === 'rot' ? (AHEAD.has(d.key) ? f : (f + 2) & 3) : 0
      if (d.key === 'headlight' && hd.id === id) v |= variantOf(h.state) & 48
      if (d.key === 'logic') v = noseState(h.dir, vertical ? ROT_DIR[f] : 2)
      if (d.key === 'belt') v = lean(w, x, y, z, f)
      if (d.key === 'chute' && v === 2) v = 3
      if (d.key === 'hinge') v = pinState(h.dir, h.dir >> 1 === 1 ? (f & 1 ? 2 : 0) : vertical ? (h.dir >> 1 ? 0 : 2) : 1)
      break
    }
    case 'seat': v = f; break
    case 'wing': v = d.key === 'wing_slope' ? f : hd.shape === 'wing' && hd.id === id ? variantOf(h.state) & 3 : vertical ? (f & 1 ? 2 : 1) : 0; if (hd.shape === 'wing') v |= variantOf(h.state) & 60; break
    case 'flap': { // behind the wing it is put on, and as upright as that is
      const side = h.dir >> 1 !== 1 ? DIR_ROT[h.dir ^ 1] : f, up = hd.shape === 'flap' ? !!(variantOf(h.state) & 4) : hd.shape === 'wing' && hd.key !== 'wing_slope' ? (variantOf(h.state) & 3) > 0 : vertical
      v = (hd.shape === 'flap' ? variantOf(h.state) & 3 : side) | (up ? 4 : 0); break
    }
    case 'balloon': if (hd.id === id) v = variantOf(h.state); break
    case 'track': if (!SOLID[w.get(x, y - 1, z)]) return null; if (d.key === 'rail') return lay(w, x, y, z, ROT_DIR[f]); v = (f + 2) & 3; { const l = DIR6[ROT_DIR[(f + 3) & 3]]; if (isRail(w.get(x + l[0], y, z + l[2])) && !isRail(w.get(x - l[0], y, z - l[2]))) v |= 8 } break
    case 'front': case 'grave': v = (f + 2) & 3; break
    case 'chest': {
      v = (f + 2) & 3
      // Next to another chest looking the same way: one big chest. Sneaking keeps them apart.
      if (!vertical) for (const q of [1, -1]) {
        const [i, k] = spin(q, 0, v), n = w.get(x + i, y, z + k)
        if (n === (B.chest | v)) return [[x, y, z, B.chest2 | v | (q < 0 ? 4 : 0)], [x + i, y, z + k, B.chest2 | v | (q < 0 ? 0 : 4)]]
      }
      break
    }
    case 'chain': v = [1, 0, 2][h.dir >> 1]; break
    case 'candle': case 'pot': if (!SOLID[w.get(x, y - 1, z)]) return null; break
    case 'flag': {
      const around = Math.round(-yaw / (Math.PI / 8)) & 15
      if (h.dir === 2) { if (!SOLID[w.get(x, y - 1, z)] && hd.shape === 'fluid') return null; v = vertical ? 48 | (around & 12) : around } else if (h.dir === 3) v = 32 | around; else v = 16 | (DIR_ROT[h.dir] << 2)
      break
    }
    case 'gate': v = f; break
    case 'smalllamp': v = h.dir === 3 || (h.dir !== 2 && !SOLID[w.get(x, y - 1, z)] && SOLID[w.get(x, y + 1, z)]) ? 1 : 0; break
    case 'ladder': if (h.dir >> 1 === 1) { // from above or below: carry on the one that is there, or find a wall
      if (hd.id === id) { v = variantOf(h.state); break }
      const r = [f, (f + 1) & 3, (f + 3) & 3, (f + 2) & 3].find((q) => { const [i, , k] = DIR6[[4, 1, 5, 0][q]]; return SOLID[w.get(x - i, y, z - k)] })
      if (r === undefined) return null
      v = r
    } else v = DIR_ROT[h.dir]; break
    case 'cross': case 'crop': if (d.key === 'web') break; if (w.scale === 1 && !holds(w, d.key, x, y, z)) return null; break
    case 'rocks': if (!SOLID[w.get(x, y - 1, z)]) return null; v = (x * 7 + z * 13 + y) & 3; break
    case 'cactus': if (w.scale === 1) { const u = defOf(w.get(x, y - 1, z)); if (u.key !== 'cactus' && u.sound !== 'sand') return null } break
    case 'layer': case 'flat': case 'campfire': if (d.key === 'lily' ? defOf(w.get(x, y - 1, z)).key !== 'water' : !SOLID[w.get(x, y - 1, z)]) return null; break
    case 'tall': if (!SOLID[w.get(x, y - 1, z)] || !w.inside(x, y + 1, z) || !soft(w.get(x, y + 1, z))) return null; return [[x, y, z, stateOf(id, 0)], [x, y + 1, z, stateOf(id, 1)]]
    case 'bed': {
      const [i, k] = BED_HEAD[f], a = x + i, c = z + k
      if (!w.inside(a, y, c) || !soft(w.get(a, y, c)) || !SOLID[w.get(x, y - 1, z)] || !SOLID[w.get(a, y - 1, c)]) return null
      return [[x, y, z, stateOf(id, f)], [a, y, c, stateOf(id, f | 4)]]
    }
    case 'bed2': {
      const out: Cell[] = []
      for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) { const [dx, dz] = spin(c, r, f), p = [x + dx, y, z + dz] as const; if (!w.inside(...p) || !soft(w.get(...p)) || !SOLID[w.get(p[0], y - 1, p[2])]) return null; out.push([...p, stateOf(id, f | (c << 2) | (r << 3))]) }
      return out
    }
    case 'door1': {
      if (!SOLID[w.get(x, y - 1, z)] || !w.inside(x, y + 1, z) || !soft(w.get(x, y + 1, z))) return null
      // Hinge on the side with a wall, or away from a door already standing there, so that pairs open like gates.
      const [lx, lz] = spin(-1, 0, f), L = w.get(x + lx, y, z + lz), R = w.get(x - lx, y, z - lz), twin = (s: number) => defOf(s).shape === 'door1' && (variantOf(s) & 3) === f
      const across = f === 0 ? h.px - x : f === 1 ? h.pz - z : f === 2 ? 1 - (h.px - x) : 1 - (h.pz - z)
      const right = twin(L) ? true : twin(R) ? false : SOLID[R] && !SOLID[L] ? true : SOLID[L] && !SOLID[R] ? false : across > 0.5, q = f | (right ? 8 : 0)
      return [[x, y, z, stateOf(id, q)], [x, y + 1, z, stateOf(id, q | 16)]]
    }
    case 'trapdoor1': v = (h.dir >> 1 === 1 ? f : (DIR_ROT[h.dir] + 2) & 3) | (upper ? 8 : 0); break
    case 'slab': v = vertical && h.dir !== 2 && h.dir !== 3 ? [3, 5, 0, 0, 4, 2][h.dir] : upper ? 1 : 0; break
    case 'stairs': case 'slope': v = f | (upper ? 4 : 0); break
    case 'pane': v = f & 1; break
    case 'button': case 'lever': v = h.dir; break
    case 'torch': if (h.dir === 3) return null; v = h.dir === 2 ? 0 : 1 + DIR_ROT[h.dir]; break
    case 'sign': if (h.dir === 3) return null; v = h.dir === 2 ? (f + 2) & 3 : DIR_ROT[h.dir] | 4; break
    case 'door': {
      const out: Cell[] = []
      for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) { const [dx, dz] = spin(c, 0, f), p = [x + dx, y + r, z + dz] as const; if (!w.inside(...p) || !soft(w.get(...p))) return null; out.push([...p, stateOf(id, f | (c << 3) | (r << 4))]) }
      return out
    }
    case 'trapdoor': {
      const out: Cell[] = []
      for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) { const [dx, dz] = spin(c, r, f), p = [x + dx, y, z + dz] as const; if (!w.inside(...p) || !soft(w.get(...p))) return null; out.push([...p, stateOf(id, f | (c << 3) | (r << 4))]) }
      return out
    }
  }
  return [[x, y, z, stateOf(id, v)]]
}
/** Can this plant stand here? */
function holds(w: World, key: string, x: number, y: number, z: number) {
  const under = w.get(x, y - 1, z), u = defOf(under), here = defOf(w.get(x, y, z)).key
  if (key === 'reeds') return u.key === 'reeds' || SOIL.has(u.key) || u.sound === 'sand'
  if (aquatic(key)) return (!!SOLID[under] || (key === 'kelp' && u.key === key)) && here === 'water'
  if (hanging(key)) { const up = w.get(x, y + 1, z); return !!SOLID[up] || (key !== 'icicle' && defOf(up).key === key) }
  if (key === 'stalagmite' || key === 'crystal') return !!SOLID[under]
  if (/^(wheat|carrots|potatoes|melon_stem|pumpkin_stem)$/.test(key)) return u.key === 'farmland'
  if (key.startsWith('mushroom') || key === 'dead_bush') return !!SOLID[under]
  return SOIL.has(u.key)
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
/** A belt laid against a step climbs it, and one laid below the end of another comes down from there. */
function lean(w: World, x: number, y: number, z: number, f: number): number {
  const [i, , k] = DIR6[ROT_DIR[f]], a = w.get(x + i, y, z + k), up = w.get(x + i, y + 1, z + k), back = w.get(x - i, y + 1, z - k), BELT = byKey.get('belt')!.id, FULL = new Set(['cube', 'log', 'slab', 'slope', 'stairs'])
  if (back >> 6 === BELT && (variantOf(back) & 3) === f && w.get(x - i, y, z - k) >> 6 !== BELT) return f | 8
  if ((up >> 6 === BELT && (variantOf(up) & 3) === f) || (SOLID[a] && FULL.has(defOf(a).shape) && !BOXES.has(defOf(a).key) && soft(up))) return f | 4
  return f
}
