import { defOf, DIR6, pinOf } from '../content/blocks'
import { keyPos, posKey, type World } from '../engine/world'
import type { MetaMap } from '../net/codec'
import { gather } from './gather'
import { add, mad, sub, type V3 } from './math'
import type { Rig, Rigs } from './rigs'
import { volumeOf } from './weights'

export const GROUP = 1024
export const MOVERS = new Set(['piston', 'slider', 'hinge', 'hub'])
/** The way a mover faces: away from what it stands on. */
export const moverDir = (s: number): V3 => [...DIR6[Math.min(5, s & 7)]] as V3
/** The axis it turns around, for hinges and hubs. */
/** Turns a cell a number of quarters around an axis through the middle of another cell. */
export function around(c: V3, o: V3, axis: number, n: number): V3 { let v = sub(c, o); const a = (axis + 1) % 3, b = (axis + 2) % 3; for (let i = 0; i < (n & 3); i++) { const q: V3 = [...v]; q[a] = -v[b]; q[b] = v[a]; v = q } return add(v, o) }
/** Where the first block of what stands on a mover is, when the mover stands at `t`. */
export function plateAt(s: number, at: V3, t: number): V3 {
  const d = moverDir(s), key = defOf(s).key; if (key !== 'hinge' && key !== 'hub') return mad(add(at, d), d, Math.round(t))
  const axis = moverAxis(s), nx = axis.findIndex((v) => v !== 0); return around(add(at, d), at, nx, ((Math.round(t / 90) * (axis[nx] < 0 ? -1 : 1)) % 4 + 4) & 3)
}
/** What a mover that belongs to something takes along with it, however far it has carried it. */
export function heldBy(w: World, meta: MetaMap, s: number, at: V3, glued: boolean): V3 | null {
  if (!MOVERS.has(defOf(s).key)) return null
  const c = meta.get(posKey(...at))?.cfg; if (!glued && !c?.n) return null
  const p = plateAt(s, at, Number(c?.t ?? 0) || 0); return w.get(...p) ? p : null
}
export const moverAxis = (s: number): V3 => (defOf(s).key === 'hinge' ? ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[])[pinOf(s & 63)] : moverDir(s))

/** The blocks a mover would take along: what is glued together with the block on its plate or, when that would drag the mover's own base along, only that block. */
export function groupOf(w: World, meta: MetaMap, x: number, y: number, z: number, s: number, plate?: V3, alone = 0): { cells: number[]; over: boolean; box: [number, number, number, number, number, number] } {
  const d = moverDir(s), p: V3 = plate ?? [x + d[0], y + d[1], z + d[2]], me = posKey(x, y, z), none = { cells: [], over: false, box: [0, 0, 0, 0, 0, 0] as [number, number, number, number, number, number] }
  if (!w.get(...p) || w.get(...p) >> 6 === 0) return none
  const base = posKey(x - d[0], y - d[1], z - d[2])
  // Moved before, and all by itself.
  if (alone === 1) return { cells: [posKey(...p)], over: false, box: [p[0], p[1], p[2], p[0] + 1, p[1] + 1, p[2] + 1] }
  let hit = false
  // Glue first: whoever has painted some means exactly that.
  const g = meta.get(posKey(...p))?.g, stop = (a: number, b: number, c: number) => { const k = posKey(a, b, c); if (k === base) hit = true; return k === me }
  const glued = !!g && !!(g & 63)
  const f = gather(w, meta, [p], { most: GROUP, glued, stop })
  if (glued) return f.over ? { cells: [], over: true, box: f.box } : { cells: f.cells, over: false, box: f.box }
  if (!f.over && !hit && f.cells.length) return { cells: f.cells, over: false, box: f.box }
  const one = posKey(...p); return { cells: [one], over: false, box: [p[0], p[1], p[2], p[0] + 1, p[1] + 1, p[2] + 1] }
}

export interface Spun { blades: number; radius: number; round: boolean; /** How many layers it is thick, counted from its hub. */ wide: number; /** The blocks that turn. */ cells: number[] }
/** What hangs on a hub, looked at as a propeller or a wheel. */
export function spunOn(w: World, meta: MetaMap, rigs: Rigs, r: Rig | null, p: V3, axis: V3): Spun | null {
  const k = posKey(...p), kid = [...rigs.map.values()].find((q) => q.at === k && q.parent === (r?.id ?? 0)), cells: [V3, number][] = [], keys: number[] = []
  let mid: V3 = [p[0] + axis[0], p[1] + axis[1], p[2] + axis[2]]
  if (kid) { const c = rigs.of(kid); for (let i = 0; i < c.n; i++) { cells.push([c.pos(i), c.st[i]]); keys.push(posKey(...c.pos(i))) } mid = [Math.floor(kid.pv[0] + axis[0] * 0.4), Math.floor(kid.pv[1] + axis[1] * 0.4), Math.floor(kid.pv[2] + axis[2] * 0.4)]; const n = axis.findIndex((v) => v !== 0); mid = mid.map((v, i) => (i === n ? v : Math.floor(kid.pv[i]))) as V3 }
  else { const s = w.get(...p), g = groupOf(w, meta, ...p, s); for (const q of g.cells) { const c = keyPos(q) as V3; cells.push([c, w.get(...c)]); keys.push(q) } }
  if (!cells.length) return null
  const n = axis.findIndex((v) => v !== 0), a = (n + 1) % 3, b = (n + 2) % 3
  let wide = 1, R = 0, blades = 0, off = 0, amax = 0, bmax = 0, depth = 0; const flat = new Set<string>()
  for (const [c, s] of cells) {
    wide = Math.max(wide, (c[n] - mid[n]) * Math.sign(axis[n]) + 1)
    const u = c[a] - mid[a], v = c[b] - mid[b], d = Math.hypot(u, v); depth = Math.max(depth, Math.abs(c[n] - mid[n])); if (d < 0.5) continue
    off++; R = Math.max(R, d); amax = Math.max(amax, Math.abs(u)); bmax = Math.max(bmax, Math.abs(v)); flat.add(u + ',' + v)
    const sh = defOf(s).shape; if (sh === 'wing' || sh === 'flap' || sh.startsWith('trapdoor') || (sh !== 'cube' && volumeOf(s) < 0.8 && volumeOf(s) > 0.02)) blades++
  }
  const rad = Math.max(amax, bmax) + 0.5, ring = 2 * Math.PI * (rad - 0.5)
  return { blades, wide, radius: rad, round: off >= 4 && amax === bmax && flat.size >= Math.min(ring * 0.7, Math.PI * rad * rad * 0.6) && depth <= 2, cells: keys }
}
