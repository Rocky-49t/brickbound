import { B, rotateState, S } from '../../content/blocks'
import { CS, WY } from '../world'
import { isSoft } from './flora'
import { colKey } from '../world'

/** How a recorded block lands in the world. */
export const enum Op { Set, Soft, Pillar, Top, Dig }
/** Blocks of a structure, recorded once and laid down column by column. */
export class Record3 {
  cols = new Map<number, number[]>() // x,z packed · y · state · op
  x0 = Infinity; z0 = Infinity; x1 = -Infinity; z1 = -Infinity
  put(x: number, y: number, z: number, s: number, op: Op) {
    const k = colKey(x >> 5, z >> 5)
    let a = this.cols.get(k)
    if (!a) this.cols.set(k, (a = []))
    a.push(((z & 31) << 5) | (x & 31), y, s, op)
    this.x0 = Math.min(this.x0, x); this.x1 = Math.max(this.x1, x); this.z0 = Math.min(this.z0, z); this.z1 = Math.max(this.z1, z)
  }
  lay(cx: number, cz: number, b: Uint16Array, top: Int16Array, sea: number) {
    const a = this.cols.get(colKey(cx, cz))
    if (!a) return
    for (let i = 0; i < a.length; i += 4) {
      const q = a[i], y = a[i + 1], s = a[i + 2], op = a[i + 3] as Op
      if (op === Op.Top) { // roads follow the ground
        const t = top[q], p = (t << 10) | q
        if (t < sea) { const w = (sea << 10) | q; if (b[w] === B.water || b[w] === B.ice) b[w] = B.oak_planks; continue }
        if (b[p] && b[p] !== B.water) { b[p] = s; for (let h = 1; h < 4; h++) if (isSoft(b[p + 1024 * h])) b[p + 1024 * h] = 0 }
        continue
      }
      if (y < 1 || y >= WY) continue
      const p = (y << 10) | q
      if (op === Op.Set) b[p] = s
      else if (op === Op.Soft) { if (isSoft(b[p]) || b[p] === B.water) b[p] = s }
      else if (op === Op.Dig) { if (b[p] !== B.water && b[p] !== B.lava && b[p] !== B.bedrock) b[p] = 0 }
      else for (let h = y; h > 4 && h > y - 40; h--) { const j = (h << 10) | q; if (h < y && b[j] && !isSoft(b[j]) && b[j] !== B.water && b[j] !== B.lava) break; b[j] = s }
    }
  }
}

/** Anything a building can be drawn into. */
export interface Plot { put(x: number, y: number, z: number, s: number, op: Op): void }
/** Local drawing space: x to the right, z away from the front, turned as a whole. */
export class Site {
  constructor(public out: Plot, public X: number, public Y: number, public Z: number, public rot = 0) {}
  world(x: number, z: number): [number, number] { for (let i = 0; i < this.rot; i++) [x, z] = [-z, x]; return [this.X + x, this.Z + z] }
  turn(s: number) { for (let i = 0; i < this.rot; i++) s = rotateState(s); return s }
  put(x: number, y: number, z: number, s: number, op: Op = Op.Set) { const [X, Z] = this.world(x, z); this.out.put(X, this.Y + y, Z, this.turn(s), op) }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: number | ((x: number, y: number, z: number) => number), op: Op = Op.Set) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const v = typeof s === 'number' ? s : s(x, y, z); if (v >= 0) this.put(x, y, z, v, op) }
  }
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: number | ((x: number, y: number, z: number) => number)) {
    this.box(x0, y0, z0, x1, y1, z1, (x, y, z) => (x === x0 || x === x1 || z === z0 || z === z1 ? (typeof s === 'number' ? s : s(x, y, z)) : -1))
  }
  /** Footings down to solid ground. */
  base(x0: number, z0: number, x1: number, z1: number, s: number, y = -1) { this.box(x0, y, z0, x1, y, z1, s, Op.Pillar) }
  air(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.box(x0, y0, z0, x1, y1, z1, 0) }
  /** A door in the front wall, both halves. */
  door(x: number, y: number, z: number, key: string, rot = 0) { this.put(x, y, z, S(key + '_door1', rot)); this.put(x, y + 1, z, S(key + '_door1', rot | 16)) }
  bed(x: number, y: number, z: number, rot = 0) { const [dx, dz] = [[0, 1], [-1, 0], [0, -1], [1, 0]][rot]; this.put(x, y, z, S('bed', rot)); this.put(x + dx, y, z + dz, S('bed', rot | 4)) }
  chest(x: number, y: number, z: number, rot: number, loot: number) { this.put(x, y, z, S('chest', rot | (loot << 2))) }
  /** Gable roof along z with an overhang. */
  gable(x0: number, x1: number, y: number, z0: number, z1: number, stairs: string, fill: number, end: number) {
    let a = x0 - 1, b = x1 + 1, h = y
    while (a < b) {
      for (let z = z0 - 1; z <= z1 + 1; z++) { this.put(a, h, z, S(stairs, 3)); this.put(b, h, z, S(stairs, 1)); if (a > x0 - 1) { this.put(a, h - 1, z, S(stairs, 5)); this.put(b, h - 1, z, S(stairs, 7)) } }
      for (let x = a + 1; x < b; x++) { this.put(x, h, z0, end); this.put(x, h, z1, end); for (let z = z0 + 1; z < z1; z++) this.put(x, h, z, 0) }
      a++; b--; h++
    }
    if (a === b) for (let z = z0 - 1; z <= z1 + 1; z++) this.put(a, h - 1 + 1, z, S(stairs.replace('_stairs', '_slab')) || fill)
    return h
  }
}
