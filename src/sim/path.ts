import { B, defOf, FLUID, SOLID } from '../content/blocks'
import type { World } from '../engine/world'

/** `wide` is how many blocks across the space is that a creature needs, and `up` how high it can step: both 2 where blocks are half as big. Places are then named by the corner of that space. */
export interface Walker { tall: number; fire?: boolean; doors?: boolean; dry?: boolean; drop: number; wide?: number; up?: number }
export type P3 = [number, number, number]
const BAD = new Uint8Array(65536), TALLB = new Uint8Array(65536), DOOR = new Uint8Array(65536)
{
  for (let s = 0; s < 65536; s++) { const d = defOf(s); if (!d) continue; if (d.shape === 'cactus' || d.shape === 'campfire' || d.shape === 'fire' || d.key === 'web') BAD[s] = 1; if (d.shape === 'fence' || d.shape === 'gate' || d.shape === 'pane') TALLB[s] = 1; if ((d.shape === 'door1' || d.shape === 'door') && d.sound === 'wood') DOOR[s] = 1 }
}
export const isDoor = (s: number) => DOOR[s] === 1
/** Can a creature be here, feet in this block? 0 no, 1 on ground, 2 in water. */
export function spot(w: World, x: number, y: number, z: number, o: Walker): 0 | 1 | 2 {
  const n = o.wide ?? 1
  if (n === 1) return cell(w, x, y, z, o)
  let ok: 0 | 1 | 2 = 0
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    const s = cell(w, x + i, y, z + k, o)
    if (s) { if (ok !== 1) ok = s } else if (!clear(w, x + i, y, z + k, o)) return 0
  }
  return ok
}
/** Nothing in the way, though there may be nothing to stand on either. */
function clear(w: World, x: number, y: number, z: number, o: Walker) { for (let i = 0; i < o.tall; i++) { const s = w.get(x, y + i, z); if ((SOLID[s] && !(o.doors && DOOR[s])) || BAD[s] || (FLUID[s] === 2 && !o.fire)) return false } return w.has(x, z) }
function cell(w: World, x: number, y: number, z: number, o: Walker): 0 | 1 | 2 {
  if (!w.has(x, z)) return 0
  const s = w.get(x, y, z)
  if ((SOLID[s] && !(o.doors && DOOR[s])) || BAD[s] || (FLUID[s] === 2 && !o.fire)) return 0
  for (let i = 1; i < o.tall; i++) { const u = w.get(x, y + i, z); if ((SOLID[u] && !(o.doors && DOOR[u])) || BAD[u]) return 0 }
  if (FLUID[s]) return 2
  const b = w.get(x, y - 1, z)
  if (!SOLID[b]) return FLUID[b] === 1 ? 2 : 0
  if (BAD[b] || TALLB[b]) return 0
  return 1
}
/** Brings a point down (or up) to where a creature could stand. */
export function ground(w: World, x: number, y: number, z: number, o: Walker, up = 3, down = 6): number | null {
  for (let i = 0; i <= Math.max(up, down); i++) { if (i <= down && spot(w, x, y - i, z, o)) return y - i; if (i && i <= up && spot(w, x, y + i, z, o)) return y + i }
  return null
}
interface Node { x: number; y: number; z: number; g: number; f: number; from: Node | null; done: boolean }
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
/** A* over blocks. Ends at the goal, or as close to it as the search got. */
export function findPath(w: World, from: P3, to: P3, o: Walker, max = 260): P3[] | null {
  const key = (x: number, y: number, z: number) => ((x - from[0] + 64) << 15) | ((z - from[2] + 64) << 8) | ((y - from[1] + 100) & 255)
  const far = (x: number, y: number, z: number) => { const a = Math.abs(x - to[0]), b = Math.abs(z - to[2]); return Math.max(a, b) + Math.min(a, b) * 0.414 + Math.abs(y - to[1]) * 0.9 }
  const start: Node = { x: from[0], y: from[1], z: from[2], g: 0, f: far(...from), from: null, done: false }
  const all = new Map<number, Node>([[key(...from), start]]), open: Node[] = [start]
  let best = start, bd = far(...from), n = 0
  const push = (q: Node) => { let i = open.push(q) - 1; while (i) { const p = (i - 1) >> 1; if (open[p].f <= q.f) break; open[i] = open[p]; i = p } open[i] = q }
  const pop = () => { const r = open[0], q = open.pop()!; if (open.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1].f < open[c].f) c++; if (open[c].f >= q.f) break; open[i] = open[c]; i = c } open[i] = q } return r }
  while (open.length && n++ < max) {
    const c = pop()
    if (c.done) continue
    c.done = true
    const d = far(c.x, c.y, c.z)
    if (d < bd) { bd = d; best = c }
    if (d < 1.2) break
    const wet = FLUID[w.get(c.x, c.y, c.z)] > 0
    for (let i = 0; i < 8; i++) {
      const [dx, dz] = DIRS[i], x = c.x + dx, z = c.z + dz
      if (Math.abs(x - from[0]) > 60 || Math.abs(z - from[2]) > 60) continue
      if (i > 3 && (!spot(w, c.x + dx, c.y, c.z, o) || !spot(w, c.x, c.y, c.z + dz, o))) continue
      let y = c.y, k = spot(w, x, y, z, o)
      for (let j = 1; !k && i < 4 && j <= (o.up ?? 1) && !SOLID[w.get(c.x, c.y + o.tall + j - 1, c.z)]; j++) { k = spot(w, x, y + j, z, o); if (k) y += j }
      if (!k) { const s = w.get(x, y, z); if (!SOLID[s] && !BAD[s]) { for (let j = 1; j <= (wet ? 1 : o.drop) && !k; j++) { k = spot(w, x, y - j, z, o); if (k) y -= j; else if (SOLID[w.get(x, y - j, z)]) break } } }
      if (!k) continue
      const g = c.g + (i > 3 ? 1.414 : 1) + (k === 2 ? (o.dry ? 8 : 1.6) : 0) + (y > c.y ? 0.6 : y < c.y ? 0.3 : 0), id = key(x, y, z), old = all.get(id)
      if (old && old.g <= g) continue
      const q: Node = { x, y, z, g, f: g + far(x, y, z), from: c, done: false }
      all.set(id, q); push(q)
    }
  }
  if (best === start) return null
  const out: P3[] = []
  for (let c: Node | null = best; c && c.from; c = c.from) out.push([c.x, c.y, c.z])
  return out.reverse()
}
/** Is the straight way there open and level enough to just walk? */
export function direct(w: World, x: number, y: number, z: number, tx: number, tz: number, o: Walker): boolean {
  const d = Math.hypot(tx - x, tz - z), n = Math.ceil(d / 0.5), q = ((o.wide ?? 1) - 1) / 2
  let Y = Math.floor(y + 0.1)
  for (let i = 1; i <= n; i++) {
    const X = Math.floor(x + ((tx - x) * i) / n - q), Z = Math.floor(z + ((tz - z) * i) / n - q)
    if (spot(w, X, Y, Z, o) === 1) continue
    if (spot(w, X, Y + 1, Z, o) === 1) Y++
    else if (o.up === 2 && spot(w, X, Y + 2, Z, o) === 1) Y += 2
    else if (spot(w, X, Y - 1, Z, o) === 1) Y--
    else return false
  }
  return true
}
/** Clear line of sight between two points. */
export function sees(w: World, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const d = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(d / 0.45)
  for (let i = 1; i < n; i++) { const t = i / n, s = w.get(Math.floor(ax + (bx - ax) * t), Math.floor(ay + (by - ay) * t), Math.floor(az + (bz - az) * t)); if (s && SOLID[s] && s !== B.glass) { const k = defOf(s); if (k.shape === 'cube' || k.shape === 'log' || k.shape === 'farmland') return false } }
  return true
}
