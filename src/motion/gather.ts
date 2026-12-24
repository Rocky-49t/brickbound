import { B, defOf, FLUID, isWater, rotateState, SOLID, variantOf } from '../content/blocks'
import { isBits, packFine, readFine, rotateFine, stateFor } from '../engine/fine'
import { BatchBuilder, chunkKey, inYard, keyPos, posKey, type World } from '../engine/world'
import type { Meta, MetaMap } from '../net/codec'
import { heldBy } from './groups'
import type { V3 } from './math'

// Finds out what belongs together, and carries it from one place to another with everything it holds.
export const DIR: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
export const MOST = 4000, WIDEST = 96
/** A quarter turn takes +x to +z to −x to −z. */
export const turned = (d: number, r: number) => { for (let i = 0; i < (r & 3); i++) d = [4, 5, 2, 3, 1, 0][d]; return d }

/** Joined by glue (1), parted by the brush (−1), or merely side by side (0). */
export function bond(meta: MetaMap, x: number, y: number, z: number, d: number): -1 | 0 | 1 { const g = meta.get(posKey(x, y, z))?.g ?? 0; return g & (1 << d) ? 1 : g & (64 << d) ? -1 : 0 }
/** What has to be written to join or part two neighbours, or to forget about it. */
export function setBond(meta: MetaMap, x: number, y: number, z: number, d: number, v: -1 | 0 | 1): [number, Meta | null][] {
  const [i, j, k] = DIR[d]
  return ([[posKey(x, y, z), d], [posKey(x + i, y + j, z + k), d ^ 1]] as const).map(([key, e]) => {
    const m = meta.get(key), g = ((m?.g ?? 0) & ~(65 << e)) | (v > 0 ? 1 << e : v < 0 ? 64 << e : 0), { g: _, ...rest } = m ?? {}
    return [key, g ? { ...rest, g } : Object.keys(rest).length ? rest : null]
  })
}

/** Did nobody ever change this block? Then it belongs to the land. */
export function natural(w: World, x: number, y: number, z: number) { if (inYard(x)) return false; const m = w.mods.get(chunkKey(x >> 5, y >> 5, z >> 5)); return !m || m.get(((y & 31) << 10) | ((z & 31) << 5) | (x & 31)) < 0 }
const EARTH = new Set(['dirt', 'grass', 'sand', 'gravel', 'mud', 'snow'])
/** Soil that somebody turned over, or on which grass grew back, still belongs to the land it lies on. */
export function soil(w: World, x: number, y: number, z: number, s: number) {
  const d = defOf(s)
  if (d.cat !== 'Natural' || !EARTH.has(d.sound)) return false
  return DIR.some(([i, j, k]) => { const q = w.get(x + i, y + j, z + k); return !!SOLID[q] && natural(w, x + i, y + j, z + k) })
}
const PLANTS = new Set(['cross', 'tall', 'crop', 'layer', 'rocks', 'fire'])
/** Stands on the ground without being joined to it. */
const ROLLS = new Set(['wheel', 'rail_truck'])
/** What lies in front of these is only in front of them: another coupling, a load, a rock. */
const NOSES = new Set(['coupling', 'winch', 'drill_head'])
const nosed = (s: number, d: number) => NOSES.has(defOf(s).key) && Math.min(5, variantOf(s) & 7) === d
/** May a block move at all? */
export const loose = (s: number) => !!s && !FLUID[s] && defOf(s).shape !== 'fire' && defOf(s).key !== 'bedrock'

export interface Found { cells: number[]; /** More than fit, or wider than allowed. */ over: '' | 'many' | 'wide'; box: [number, number, number, number, number, number] }
/**
 * Everything joined to where one starts: what touches, unless the brush parted it, and never the land itself.
 * `stop` keeps certain cells out.
 */
export function gather(w: World, meta: MetaMap, start: V3[], o: { most?: number; glued?: boolean; stop?: (x: number, y: number, z: number) => boolean } = {}): Found {
  const seen = new Set<number>(), cells: number[] = [], most = o.most ?? MOST, box: Found['box'] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]
  const take = (x: number, y: number, z: number) => { seen.add(posKey(x, y, z)); cells.push(posKey(x, y, z)); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], x + 1); box[4] = Math.max(box[4], y + 1); box[5] = Math.max(box[5], z + 1) }
  for (const p of start) if (!seen.has(posKey(...p)) && loose(w.get(...p))) take(...p)
  for (let i = 0; i < cells.length; i++) {
    const [x, y, z] = keyPos(cells[i]), s = w.get(x, y, z), rolls = ROLLS.has(defOf(s).key)
    // Whatever a piston or a crane arm has moved away still belongs to it.
    const far = heldBy(w, meta, s, [x, y, z], !!o.glued)
    if (far && !seen.has(posKey(...far)) && loose(w.get(...far)) && !natural(w, ...far) && !o.stop?.(...far)) take(...far)
    for (let d = 0; d < 6; d++) {
      const [a, b, c] = DIR[d], X = x + a, Y = y + b, Z = z + c, q = w.get(X, Y, Z)
      if (!q || !loose(q) || seen.has(posKey(X, Y, Z)) || o.stop?.(X, Y, Z)) continue
      const g = bond(meta, x, y, z, d)
      if (g < 0 || (o.glued && g < 1)) continue
      if (!g) {
        if (d === 3 && rolls || d === 2 && ROLLS.has(defOf(q).key)) continue
        if (nosed(s, d) || nosed(q, d ^ 1)) continue
        if (natural(w, X, Y, Z) || soil(w, X, Y, Z, q)) continue
        if (PLANTS.has(defOf(q).shape) && d !== 2) continue
      }
      take(X, Y, Z)
      if (cells.length > most) return { cells, over: 'many', box }
      if (box[3] - box[0] > WIDEST || box[4] - box[1] > WIDEST || box[5] - box[2] > WIDEST) return { cells, over: 'wide', box }
    }
  }
  return { cells, over: '', box }
}

/** Gives every direction that is written about a block a new one: glue, and the sides that signals and shafts use. */
export function swapSides(m: Meta, dir: (d: number) => number): Meta {
  const o = { ...m }
  if (m.g) { let g = 0; for (let d = 0; d < 6; d++) { if (m.g & (1 << d)) g |= 1 << dir(d); if (m.g & (64 << d)) g |= 64 << dir(d) } o.g = g }
  if (m.cfg) { const c = { ...m.cfg }; for (const k of ['in', 'out']) if (Array.isArray(c[k])) c[k] = (c[k] as [number, number][]).map(([d, h]) => [dir(d), h]); if (c.ports) c.ports = Object.fromEntries(Object.entries(c.ports as Record<string, [number, number]>).map(([q, [d, h]]) => [q, [d < 0 ? d : dir(d), h]])); if (typeof c.fast === 'string' && c.fast) c.fast = String(dir(+c.fast)); o.cfg = c }
  return o
}
/** Turns what is written about a block along with it. Links are left as they are. */
export function turnMeta(m: Meta, r: number): Meta {
  if (!(r & 3)) return m
  const o = swapSides(m, (d) => turned(d, r))
  if (m.bits) { let f = readFine(m.bits); if (f) { for (let i = 0; i < (r & 3); i++) f = rotateFine(f); o.bits = packFine(f) } }
  if (m.turn !== undefined && m.flag) o.turn = m.turn
  return o
}

/** A change of blocks and of what they hold that belongs together. */
export interface Shift { cells: BatchBuilder; meta: [number, Meta | null][]; /** Where each cell went. */ to: Map<number, number> }
/** Carries cells to where `to` says, turned by quarter turns. What they leave behind is up to `leave`. */
export function carry(w: World, meta: MetaMap, cells: number[], to: (x: number, y: number, z: number) => V3, r = 0, leave: (x: number, y: number, z: number) => number = () => 0): Shift {
  const b = new BatchBuilder(), map = new Map<number, number>(), list = new Map<number, Meta | null>()
  const onward = (m: Meta): Meta => { const o = m.links ? { ...m, links: m.links.map((l) => map.get(l) ?? l) } : m; return o.tie !== undefined && map.has(o.tie) ? { ...o, tie: map.get(o.tie)!, ...(o.hook && r & 3 ? { hook: [0.5, o.hook[1], 0.5] } : {}) } : o }
  for (const k of cells) map.set(k, posKey(...to(...keyPos(k))))
  for (const k of cells) b.set(...keyPos(k), leave(...keyPos(k)))
  for (const k of cells) if (meta.has(k)) list.set(k, null)
  for (const k of cells) {
    const p = keyPos(k), n = map.get(k)!, m = meta.get(k)
    let s = w.get(...p)
    for (let i = 0; i < (r & 3); i++) s = rotateState(s)
    const q = m ? turnMeta(m, r) : undefined
    if (q?.bits && isBits(s)) { const f = readFine(q.bits); if (f) s = stateFor(f) }
    b.set(...keyPos(n), s)
    if (q) list.set(n, onward(q))
  }
  // Switches elsewhere that are wired to something that moved, and what holds on to it.
  for (const [k, m] of meta) if (!map.has(k) && ((m.links && m.links.some((l) => map.has(l))) || (m.tie !== undefined && map.has(m.tie)))) list.set(k, onward(m))
  return { cells: b, meta: [...list], to: map }
}

/**
 * Where water stands once a hull has been lifted out of it: everything below the surface that the water next to the hull can run into.
 * Returns a function for `carry`, and the other empty cells that fill up.
 */
export function refill(w: World, cells: number[], box: Found['box']): { leave: (x: number, y: number, z: number) => number; also: V3[] } {
  const gone = new Set(cells), wet = new Set<number>(), q: V3[] = [], also: V3[] = []
  const open = (x: number, y: number, z: number) => gone.has(posKey(x, y, z)) || !w.get(x, y, z)
  const reach = (x: number, y: number, z: number) => { if (x < box[0] || y < box[1] || z < box[2] || x >= box[3] || y >= box[4] || z >= box[5]) return; const k = posKey(x, y, z); if (wet.has(k) || !open(x, y, z)) return; wet.add(k); q.push([x, y, z]) }
  for (const k of cells) { const [x, y, z] = keyPos(k); if (DIR.some(([i, j, l], d) => { if (d === 3) return false; const s = w.get(x + i, y + j, z + l); return isWater(s) && s === B.water })) reach(x, y, z) }
  for (let i = 0; i < q.length; i++) { const [x, y, z] = q[i]; if (!gone.has(posKey(x, y, z))) also.push(q[i]); for (const [d, [a, b, c]] of DIR.entries()) if (d !== 2) reach(x + a, y + b, z + c) }
  return { leave: (x, y, z) => (wet.has(posKey(x, y, z)) ? B.water : 0), also }
}
