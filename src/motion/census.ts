import { blocks, CUBE, defOf } from '../content/blocks'
import { chunkKey, chunkPos, CS, CY, SLOT, slotAt, type World } from '../engine/world'
import type { Rig } from './rigs'
import type { V3 } from './math'
import { weigh } from './weights'

/** Blocks that do something aboard and are listed by name. */
const NAMED = new Set(['breech', 'hardpoint', 'shell', 'gun_mount', 'targeting', 'radar', 'sonar', 'camera', 'screen', 'ballast', 'jet_engine', 'belt', 'chute', 'arm', 'keeper', 'sensor', 'helm', 'seat', 'wheel', 'hub', 'wing', 'wing_slope', 'flap', 'balloon', 'burner', 'crank', 'steam_engine', 'combustion_engine', 'motor', 'generator', 'battery', 'solar_panel', 'tank', 'pump', 'headlight', 'coupling', 'winch', 'rail_truck', 'drill_head', 'plow', 'piston', 'slider', 'hinge', 'sensor', 'gauge', 'sounder', 'radio', 'logic', 'chest', 'chest2', 'barrel', 'shaft', 'gearbox', 'pipe', 'power_cable', 'crusher', 'press', 'saw', 'mixer', 'refinery', 'grave', 'centrifuge', 'reactor', 'nuke'])
const LISTED = new Uint8Array(1024)
for (const b of blocks) if (NAMED.has(b.key)) LISTED[b.id] = 1
/** Cloth that stands upright, by state: it catches the wind. */
const SAIL = new Uint8Array(65536); for (const b of blocks) if (b.shape === 'slab' && (b.base === 'carpet' || b.base.startsWith('wool_'))) for (let v = 0; v < 64; v++) if ((v & 7) > 1) SAIL[(b.id << 6) | v] = 1

/** Everything about the blocks of one rig that the physics needs. Coordinates are those of the yard. */
export class Census {
  n = 0
  /** x, y, z of every block, and what it is. */
  at = new Int32Array(0)
  st = new Uint16Array(0)
  kg = new Float32Array(0)
  vol = new Float32Array(0)
  mass = 0
  /** Centre of weight. */
  com: V3 = [0, 0, 0]
  /** How hard it is to turn, around the centre of weight: xx, yy, zz, xy, xz, yz. */
  inertia = [1, 1, 1, 0, 0, 0]
  box: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0]
  /** Indices of blocks that do something, by name. */
  has = new Map<string, number[]>()
  cubes = 0
  pos(i: number): V3 { return [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]] }
  mid(i: number): V3 { return [this.at[i * 3] + 0.5, this.at[i * 3 + 1] + 0.5, this.at[i * 3 + 2] + 0.5] }
  list(...k: string[]) { return k.length === 1 ? this.has.get(k[0]) ?? NONE : k.flatMap((q) => this.has.get(q) ?? NONE) }
}
const NONE: number[] = []

/** Goes through all blocks of a rig. */
export function takeCensus(w: World, r: Rig, extra: (x: number, y: number, z: number) => number = () => 0): Census {
  const c = new Census(), at: number[] = [], st: number[] = [], [sx, sz] = slotAt(r.id)
  for (let cx = sx >> 5; cx < (sx + SLOT) >> 5; cx++) for (let cz = sz >> 5; cz < (sz + SLOT) >> 5; cz++) for (let cy = 0; cy < CY; cy++) {
    const m = w.mods.get(chunkKey(cx, cy, cz)); if (!m?.size) continue
    const [bx, by, bz] = chunkPos(chunkKey(cx, cy, cz)).map((v) => v * CS)
    m.each((i, s) => { if (s) { at.push(bx + (i & 31), by + (i >> 10), bz + ((i >> 5) & 31)); st.push(s) } })
  }
  const n = (c.n = st.length)
  c.at = Int32Array.from(at); c.st = Uint16Array.from(st); c.kg = new Float32Array(n); c.vol = new Float32Array(n)
  if (!n) { c.mass = 1; return c }
  let M = 0, X = 0, Y = 0, Z = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9
  for (let i = 0; i < n; i++) {
    const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], s = st[i], [kg, v] = weigh(w, x, y, z, s), m = kg + (LISTED[s >> 6] ? extra(x, y, z) : 0)
    c.kg[i] = m; c.vol[i] = v; M += m; X += m * (x + 0.5); Y += m * (y + 0.5); Z += m * (z + 0.5)
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z
    if (CUBE[s]) c.cubes++
    if (LISTED[s >> 6]) { const k = defOf(s).key, l = c.has.get(k); if (l) l.push(i); else c.has.set(k, [i]) } else if (SAIL[s]) { const l = c.has.get('sail'); if (l) l.push(i); else c.has.set('sail', [i]) }
  }
  c.mass = Math.max(1, M); c.com = [X / c.mass, Y / c.mass, Z / c.mass]; c.box = [x0, y0, z0, x1 + 1, y1 + 1, z1 + 1]
  const I = [0, 0, 0, 0, 0, 0]
  for (let i = 0; i < n; i++) { const m = c.kg[i], x = at[i * 3] + 0.5 - c.com[0], y = at[i * 3 + 1] + 0.5 - c.com[1], z = at[i * 3 + 2] + 0.5 - c.com[2], o = m / 6; I[0] += m * (y * y + z * z) + o; I[1] += m * (x * x + z * z) + o; I[2] += m * (x * x + y * y) + o; I[3] -= m * x * y; I[4] -= m * x * z; I[5] -= m * y * z }
  c.inertia = I
  return c
}
/** Weight, centre and inertia of several pieces that move as one. `at` maps a piece's coordinates to those of the whole. */
export function combine(parts: { c: Census; at: (p: V3) => V3 }[]): { mass: number; com: V3; inertia: number[] } {
  let M = 0; const com: V3 = [0, 0, 0]
  for (const { c, at } of parts) { const p = at(c.com); M += c.mass; for (let i = 0; i < 3; i++) com[i] += p[i] * c.mass }
  for (let i = 0; i < 3; i++) com[i] /= M || 1
  const I = [0, 0, 0, 0, 0, 0]
  for (const { c, at } of parts) {
    // Turned pieces: the tensor is worked out from three thin rods that have the same one.
    const p = at(c.com), ex = at([c.com[0] + 1, c.com[1], c.com[2]]), ey = at([c.com[0], c.com[1] + 1, c.com[2]]), ez = at([c.com[0], c.com[1], c.com[2] + 1]), R = [[ex[0] - p[0], ey[0] - p[0], ez[0] - p[0]], [ex[1] - p[1], ey[1] - p[1], ez[1] - p[1]], [ex[2] - p[2], ey[2] - p[2], ez[2] - p[2]]]
    const L = [[c.inertia[0], c.inertia[3], c.inertia[4]], [c.inertia[3], c.inertia[1], c.inertia[5]], [c.inertia[4], c.inertia[5], c.inertia[2]]], T = (i: number, j: number) => { let s = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += R[i][a] * L[a][b] * R[j][b]; return s }
    const x = p[0] - com[0], y = p[1] - com[1], z = p[2] - com[2], m = c.mass
    I[0] += T(0, 0) + m * (y * y + z * z); I[1] += T(1, 1) + m * (x * x + z * z); I[2] += T(2, 2) + m * (x * x + y * y); I[3] += T(0, 1) - m * x * y; I[4] += T(0, 2) - m * x * z; I[5] += T(1, 2) - m * y * z
  }
  return { mass: M || 1, com, inertia: I }
}
