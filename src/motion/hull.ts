import { defOf, FLUID, SOLID, variantOf } from '../content/blocks'
import { isBits } from '../engine/fine'
import { WY, type World } from '../engine/world'
import type { Census } from './census'
import { clamp, cross, spin, type Quat, type V3 } from './math'
import type { Rig } from './rigs'
import { volumeOf, WATER } from './weights'

const THIN = new Set(['fence', 'gate', 'ladder', 'chain', 'cable', 'track', 'flat', 'sign', 'flag', 'torch', 'lever', 'button', 'candle', 'seat', 'flap', 'cross', 'tall', 'crop', 'layer', 'rocks', 'fire', 'text', 'pot', 'smalllamp', 'bed', 'bed2', 'campfire', 'cactus'])
const LEAKY = new Set(['grate', 'cage', 'web', 'sponge']), SHUT = new Set(['door', 'door1', 'trapdoor', 'trapdoor1'])
/** Machines that fill their cell well enough to keep water out. */
const STOUT = new Set(['cable_bundle', 'piston', 'slider', 'hub', 'steam_engine', 'gearbox', 'tank', 'crusher', 'press', 'mixer', 'refinery', 'saw', 'breech', 'ballast', 'weapon_bench', 'sonar', 'hardpoint', 'catapult', 'arrester', 'reactor', 'bomb_bench'])
const TIGHT = new Int8Array(65536).fill(-1)
/** Does this block keep water and air on their side? Doors do while they are shut. */
export function tight(w: World, x: number, y: number, z: number, s: number): boolean {
  if (!s || FLUID[s]) return false
  if (isBits(s)) { const f = w.fineAt(x, y, z); if (!f) return false; let n = 0; for (const v of f.vox) if (v) n++; return n > 1500 }
  let t = TIGHT[s]
  if (t < 0) { const d = defOf(s); t = TIGHT[s] = !SOLID[s] && !SHUT.has(d.shape) || THIN.has(d.shape) || LEAKY.has(d.key) || (SHUT.has(d.shape) && variantOf(s) & 4) || (d.shape === 'mach' && !STOUT.has(d.key)) ? 0 : 1 }
  return !!t
}

/** For every cell of a box: how high water would have to stand outside to get in there. `up` false turns it round: how far down hot air would have to reach to get out. */
export function rims(shut: (x: number, y: number, z: number) => boolean, n: V3, up: boolean): Float32Array {
  const [X, Y, Z] = n, W = X + 2, H = Y + 2, D = Z + 2, lvl = new Float32Array(W * H * D).fill(Infinity), at = (x: number, y: number, z: number) => (y * D + z) * W + x
  const wall = new Uint8Array(W * H * D); for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) if (shut(x, y, z)) wall[at(x + 1, y + 1, z + 1)] = 1
  // Heights are whole numbers, so a list per height does for a queue.
  const q: number[][] = Array.from({ length: H }, () => []), h = (i: number) => { const y = Math.floor(i / (W * D)); return up ? y : H - 1 - y }
  for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (x === 0 || z === 0 || x === W - 1 || z === D - 1 || y === 0 || y === H - 1) { const i = at(x, y, z); lvl[i] = h(i); q[h(i)].push(i) }
  const STEP = [1, -1, W, -W, W * D, -W * D]
  for (let l = 0; l < H; l++) for (let k = 0; k < q[l].length; k++) {
    const i = q[l][k]; if (lvl[i] !== l) continue
    const x = i % W, z = Math.floor(i / W) % D, y = Math.floor(i / (W * D))
    for (let d = 0; d < 6; d++) {
      if ((d === 0 && x === W - 1) || (d === 1 && x === 0) || (d === 2 && z === D - 1) || (d === 3 && z === 0) || (d === 4 && y === H - 1) || (d === 5 && y === 0)) continue
      const j = i + STEP[d]; if (wall[j]) continue
      const t = Math.max(l, h(j)); if (t < lvl[j]) { lvl[j] = t; q[t].push(j) }
    }
  }
  return lvl
}

export interface Room {
  /** Cells, as offsets from the hull's corner: x, y, z. */
  cells: Int16Array
  /** Places where water can come in: the lower edge of each opening. */
  rim: number[]
  water: number
  /** Cells that stand under water inside, lowest first, and the centre of that water. */
  wet: Set<number>; at: V3; level: number
  /** How many cells the surface of that water covers. */
  area: number
}
/** The inside of a rig: rooms, the water in them, and how it all floats. Everything in the coordinates of its place in the yard. */
export class Hull {
  rev = -1
  rooms: Room[] = []
  /** Cells that push water aside: x, y, z and share, four numbers each. */
  bulk = new Float32Array(0)
  bulkN = 0
  /** The same for the sums of every step: in something large, eight cells at a time. `lump` is how wide each one is. */
  private mass = new Float32Array(0); private massN = 0; private lump = 1
  /** Which room a cell is in, plus one. */
  private inside = new Map<number, number>()
  private o: V3 = [0, 0, 0]; private n: V3 = [0, 0, 0]
  /** Space in which hot air gathers under balloon blocks. */
  hot = 0; hotAt: V3 = [0, 0, 0]
  /** From the last step: how much is under water (m³), how deep the lowest part is, and the water surface found there. */
  sunk = 0; depth = 0; level = -1e9; inflow = 0; /** Where the water pushes it up. */ mid: V3 = [0, 0, 0]
  /** Everything it could push aside. */
  total = 0
  private sortT = 0
  private key = (x: number, y: number, z: number) => ((y - this.o[1]) * this.n[2] + (z - this.o[2])) * this.n[0] + (x - this.o[0])

  /** Its first corner in the yard, and how many cells it measures each way. */
  get span() { return { o: this.o, n: this.n } }
  /** Looks at the blocks again. Rooms that sprang a leak keep their air until the water has driven it out. */
  build(w: World, r: Rig, c: Census) {
    if (this.rev === r.rev) return
    this.rev = r.rev
    const old = this.rooms, was = this.inside, oldKey = this.key, [x0, y0, z0, x1, y1, z1] = c.box, o0 = this.o, n0 = this.n
    this.o = [x0, y0, z0]; this.n = [x1 - x0, y1 - y0, z1 - z0]; this.inside = new Map(); this.rooms = []
    const o = this.o, n = this.n, [X, Y, Z] = n, W = X + 2, D = Z + 2; this.key = (x, y, z) => ((y - o[1]) * n[2] + (z - o[2])) * n[0] + (x - o[0]); void oldKey
    if (!c.n) { this.bulkN = this.massN = 0; return }
    const wall = new Uint8Array(X * Y * Z); for (let i = 0; i < c.n; i++) { const x = c.at[i * 3], y = c.at[i * 3 + 1], z = c.at[i * 3 + 2]; if (tight(w, x, y, z, c.st[i])) wall[this.key(x, y, z)] = 1 }
    const lvl = rims((x, y, z) => !!wall[(y * Z + z) * X + x], n, true), L = (x: number, y: number, z: number) => lvl[((y + 1) * D + z + 1) * W + x + 1]
    const oldAt = (x: number, y: number, z: number) => { const [a, b, e] = [x - o0[0], y - o0[1], z - o0[2]]; return a < 0 || b < 0 || e < 0 || a >= n0[0] || b >= n0[1] || e >= n0[2] ? 0 : was.get((b * n0[2] + e) * n0[0] + a) ?? 0 }
    // Inside: where water has to climb before it gets there, and wherever there was air a moment ago.
    const air = new Uint8Array(X * Y * Z); let any = false
    for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { const i = (y * Z + z) * X + x; if (!wall[i] && (L(x, y, z) > y + 1 || (old.length && oldAt(x + x0, y + y0, z + z0)))) { air[i] = 1; any = true } }
    if (any) {
      const seen = new Uint8Array(air.length)
      for (let i = 0; i < air.length; i++) {
        if (!air[i] || seen[i]) continue
        const list = [i], rim: number[] = [], cells: number[] = []; seen[i] = 1
        for (let k = 0; k < list.length; k++) {
          const j = list[k], x = j % X, z = Math.floor(j / X) % Z, y = Math.floor(j / (X * Z)); cells.push(x, y, z)
          for (let d = 0; d < 6; d++) {
            const a = x + (d === 0 ? 1 : d === 1 ? -1 : 0), b = y + (d === 2 ? 1 : d === 3 ? -1 : 0), e = z + (d === 4 ? 1 : d === 5 ? -1 : 0), out = a < 0 || b < 0 || e < 0 || a >= X || b >= Y || e >= Z, m = (b * Z + e) * X + a
            if (!out && wall[m]) continue
            if (out || !air[m]) { rim.push(x + 0.5 + (a - x) * 0.5, d === 2 ? y + 1 : d === 3 ? y : y, z + 0.5 + (e - z) * 0.5); continue }
            if (!seen[m]) { seen[m] = 1; list.push(m) }
          }
        }
        if (cells.length < 6 && rim.length) continue
        this.rooms.push({ cells: Int16Array.from(cells), rim, water: 0, wet: new Set(), at: [0, 0, 0], level: -1e9, area: 1 })
        const id = this.rooms.length; for (let k = 0; k < cells.length; k += 3) this.inside.set((cells[k + 1] * Z + cells[k + 2]) * X + cells[k], id)
      }
      // Water stays in the room it was in.
      for (let q = 0; q < old.length; q++) {
        if (old[q].water < 0.01) continue
        const share = new Map<number, number>(); let all = 0
        for (let k = 0; k < old[q].cells.length; k += 3) { const id = this.roomAt(old[q].cells[k] + o0[0], old[q].cells[k + 1] + o0[1], old[q].cells[k + 2] + o0[2]); if (id) { share.set(id, (share.get(id) ?? 0) + 1); all++ } }
        for (const [id, v] of share) this.rooms[id - 1].water = Math.min(this.rooms[id - 1].cells.length / 3, this.rooms[id - 1].water + (old[q].water * v) / all)
      }
    }
    const b: number[] = []; let total = 0
    for (let i = 0; i < c.n; i++) { const x = c.at[i * 3], y = c.at[i * 3 + 1], z = c.at[i * 3 + 2], v = this.inside.has(this.key(x, y, z)) ? 0 : c.vol[i]; if (v > 0.01) { b.push(x + 0.5, y + 0.5, z + 0.5, v); total += v } }
    for (const q of this.rooms) for (let k = 0; k < q.cells.length; k += 3) { b.push(q.cells[k] + x0 + 0.5, q.cells[k + 1] + y0 + 0.5, q.cells[k + 2] + z0 + 0.5, 1); total++ }
    this.bulk = Float32Array.from(b); this.bulkN = b.length / 4; this.total = total; this.gather()
    this.warm(w, c, wall)
  }
  /** A big ship is a hundred thousand cells, most of them full of air. Cubes of two by two by two float just as well. */
  private gather() {
    this.mass = this.bulk; this.massN = this.bulkN; this.lump = 1; if (this.bulkN < 9000) return
    const m = new Map<number, number>(), [X, Y, Z] = this.o, [W, , D] = this.n, w = (W >> 1) + 1, d = (D >> 1) + 1, b = this.bulk
    for (let i = 0; i < this.bulkN; i++) { const j = i * 4, k = (((Math.floor(b[j + 1]) - Y) >> 1) * d + ((Math.floor(b[j + 2]) - Z) >> 1)) * w + ((Math.floor(b[j]) - X) >> 1); m.set(k, (m.get(k) ?? 0) + b[j + 3]) }
    const l = new Float32Array(m.size * 4); let n = 0; for (const [k, v] of m) { l[n++] = X + (k % w) * 2 + 1; l[n++] = Y + Math.floor(k / (w * d)) * 2 + 1; l[n++] = Z + (Math.floor(k / w) % d) * 2 + 1; l[n++] = v }
    this.mass = l; this.massN = m.size; this.lump = 2
  }
  /** Counts balloon blocks and the space they close off above. */
  private warm(w: World, c: Census, wall: Uint8Array) {
    const list = c.list('balloon'); this.hot = 0; if (!list.length) return
    const [X, Y, Z] = this.n, W = X + 2, D = Z + 2, cloth = new Uint8Array(wall.length); let sx = 0, sy = 0, sz = 0, n = 0
    for (const i of list) { const x = c.at[i * 3], y = c.at[i * 3 + 1], z = c.at[i * 3 + 2]; cloth[this.key(x, y, z)] = 1; sx += x + 0.5; sy += y + 0.5; sz += z + 0.5; n++ }
    const lvl = rims((x, y, z) => !!cloth[(y * Z + z) * X + x], this.n, false)
    for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { const i = (y * Z + z) * X + x; if (wall[i] || cloth[i] || lvl[((y + 1) * D + z + 1) * W + x + 1] <= Y - y) continue; sx += x + this.o[0] + 0.5; sy += y + this.o[1] + 0.5; sz += z + this.o[2] + 0.5; n++ }
    this.hot = n; this.hotAt = [sx / n, sy / n, sz / n]; void w
  }
  roomAt(x: number, y: number, z: number) { const [a, b, c] = [x - this.o[0], y - this.o[1], z - this.o[2]]; return a < 0 || b < 0 || c < 0 || a >= this.n[0] || b >= this.n[1] || c >= this.n[2] ? 0 : this.inside.get((b * this.n[2] + c) * this.n[0] + a) ?? 0 }
  /** Is a place, given in the yard, inside and out of the water? */
  dry(x: number, y: number, z: number) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), id = this.roomAt(X, Y, Z); return id > 0 && !this.rooms[id - 1].wet.has(this.key(X, Y, Z)) }
  /** Somebody else knows how much water is aboard. What is new came in through holes below the surface, and what is gone was pumped out of wherever it stood. */
  fill(all: number, r: Rig, level: (x: number, z: number) => number = () => -1e9) {
    const room = (q: Room) => q.cells.length / 3 - q.water, o = this.o; let more = all - this.water
    if (more < 0) { const k = Math.max(0, all / this.water); for (const q of this.rooms) q.water *= k }
    else for (const l of [this.rooms.filter((q) => { for (let i = 0; i < q.rim.length; i += 3) { const p = r.real(q.rim[i] + o[0], q.rim[i + 1] + o[1], q.rim[i + 2] + o[2]); if (level(p[0], p[2]) - p[1] > 0.02) return true } return false }), this.rooms.filter((q) => q.water > 0.5), this.rooms]) { const n = l.reduce((a, q) => a + room(q), 0), k = n > 0 ? Math.min(1, more / n) : 0; for (const q of l) { const v = room(q) * k; q.water += v; more -= v } if (more < 0.01) break }
    for (const q of this.rooms) { q.wet.clear(); q.level = -1e9; if (q.water >= 0.01) this.drain(q, r, 0, () => -1e9, () => {}, true) }
  }
  /** A pump takes water out of the room it stands in, or out of the fullest one if its own is dry. */
  suck(v: number, x: number, y: number, z: number) { const own = this.rooms[this.roomAt(x, y, z) - 1], q = own && own.water > 0.01 ? own : [...this.rooms].sort((a, b) => b.water - a.water)[0]; if (q) q.water = Math.max(0, q.water - v) }
  /** Water in the room around a place in the yard, or in all of them if it is outside. */
  waterAt(x: number, y: number, z: number) { const q = this.rooms[this.roomAt(x, y, z) - 1]; return q ? q.water : this.water }
  get water() { let n = 0; for (const r of this.rooms) n += r.water; return n }

  /** One step of floating: adds the push of the water, lets it in and out. `level` tells how high water stands at a real place. */
  step(r: Rig, dt: number, level: (x: number, z: number) => number, push: (f: V3, at: V3) => void, g: number, load: (kg: number, at: V3) => void) {
    const O = r.O, ax = spin(O, [1, 0, 0]), ay = spin(O, [0, 1, 0]), az = spin(O, [0, 0, 1]), b = this.mass, K = this.lump, P = r.P, pv = r.pv
    const m = r.middle(), half = r.radius + 1
    this.sunk = 0; this.depth = 0; this.inflow = 0
    // The water around: five places are enough, and in between it is a plane.
    const h0 = level(m[0], m[2]), e = Math.max(1, half * 0.5), hx1 = level(m[0] + e, m[2]), hx0 = level(m[0] - e, m[2]), hz1 = level(m[0], m[2] + e), hz0 = level(m[0], m[2] - e), near = [h0, hx1, hx0, hz1, hz0].filter((v) => v > -1e8)
    this.level = near.length ? Math.max(...near) : -1e9
    if (!near.length || Math.max(...near) < m[1] - half) { for (const q of this.rooms) if (q.water > 0) this.drain(q, r, dt, () => -1e9, load); return }
    const H = (x: number, z: number) => { const dx = clamp((x - m[0]) / e, -1, 1), dz = clamp((z - m[2]) / e, -1, 1), a = dx > 0 ? hx1 : hx0, c = dz > 0 ? hz1 : hz0, u = Math.abs(dx), v = Math.abs(dz), use = u > v ? a : c, k = Math.max(u, v); return k < 0.5 ? (h0 > -1e8 ? h0 : use) : use > -1e8 ? use : h0 }
    const flat = near.length === 5 && near.every((v) => Math.abs(v - h0) < 0.01)
    let V = 0, X = 0, Y = 0, Z = 0
    for (let i = 0; i < this.massN; i++) {
      const j = i * 4, lx = b[j] - pv[0], ly = b[j + 1] - pv[1], lz = b[j + 2] - pv[2], y = P[1] + ax[1] * lx + ay[1] * ly + az[1] * lz
      if (flat && y - K / 2 > h0) continue
      const x = P[0] + ax[0] * lx + ay[0] * ly + az[0] * lz, z = P[2] + ax[2] * lx + ay[2] * ly + az[2] * lz, top = flat ? h0 : H(x, z), s = top - y + K / 2
      if (s <= 0) continue
      const v = b[j + 3] * (s < K ? s / K : 1); V += v; X += x * v; Y += (s < K ? y - K / 2 + s / 2 : y) * v; Z += z * v; if (s > this.depth) this.depth = s
    }
    if (V > 0.001) { this.sunk = V; this.mid = [X / V, Y / V, Z / V]; push([0, V * WATER * g, 0], this.mid) }
    this.sortT -= dt; const sort = this.sortT <= 0; if (sort) this.sortT = 0.25
    for (const q of this.rooms) this.drain(q, r, dt, H, load, sort)
  }
  private drain(q: Room, r: Rig, dt: number, H: (x: number, z: number) => number, load: (kg: number, at: V3) => void, sort = false) {
    const cap = q.cells.length / 3, o = this.o
    let flow = 0
    for (let i = 0; i < q.rim.length; i += 3) {
      const p = r.real(q.rim[i] + o[0], q.rim[i + 1] + o[1], q.rim[i + 2] + o[2]), out = H(p[0], p[2]) - p[1], inn = q.level - p[1]
      if (out <= 0.02 && inn <= 0.02) continue
      const h = Math.max(0, out) - Math.max(0, inn); if (Math.abs(h) > 0.01) flow += Math.sign(h) * Math.sqrt(Math.abs(h)) * 2.5
    }
    if (flow) { flow = clamp(flow, -cap * 0.5, cap * 0.25 + 1); const was = q.water; q.water = clamp(q.water + flow * dt, 0, cap); q.level += (q.water - was) / q.area; this.inflow += (q.water - was) / dt }
    if (q.water < 0.01) { if (q.wet.size) q.wet.clear(); q.level = -1e9; return }
    if (sort || !q.wet.size) {
      const up = spin([-r.O[0], -r.O[1], -r.O[2], r.O[3]], [0, 1, 0]), h: [number, number][] = []
      for (let k = 0; k < cap; k++) h.push([q.cells[k * 3] * up[0] + q.cells[k * 3 + 1] * up[1] + q.cells[k * 3 + 2] * up[2], k])
      h.sort((a, b) => a[0] - b[0]); q.wet.clear()
      const n = Math.min(cap, Math.max(1, Math.round(q.water))); let x = 0, y = 0, z = 0
      for (let i = 0; i < n; i++) { const k = h[i][1] * 3, a = q.cells[k], b = q.cells[k + 1], c = q.cells[k + 2]; x += a; y += b; z += c; q.wet.add((b * this.n[2] + c) * this.n[0] + a) }
      if (q.water < 0.5 * Math.min(cap, 8)) q.wet.clear()
      q.at = [x / n + o[0] + 0.5, y / n + o[1] + 0.5, z / n + o[2] + 0.5]
// The surface: as high as this much water stands in these cells.
      const H = h.map((v) => v[0]); let lo = H[0] - 0.5, hi = H[cap - 1] + 0.5; for (let i = 0; i < 14; i++) { const l = (lo + hi) / 2; let v = 0; for (const e of H) { const d = l - e + 0.5; if (d <= 0) break; v += d < 1 ? d : 1 } if (v < q.water) lo = l; else hi = l }
      let area = 0; for (const e of H) if (Math.abs(lo - e) <= 0.5) area++
      const c = h[0][1] * 3, t = r.real(q.cells[c] + o[0] + 0.5, q.cells[c + 1] + o[1] + 0.5, q.cells[c + 2] + o[2] + 0.5); q.area = Math.max(1, area); q.level = t[1] + lo - H[0]
    }
    load(q.water * WATER, q.at)
  }
}

/** How high water stands at a place, looking around a height. −1e9 where there is none. */
export function waterAt(w: World, x: number, z: number, y: number, up = 24, down = 24): number {
  const X = Math.floor(x), Z = Math.floor(z); if (!w.has(X, Z)) return -1e9
  let t = Math.min(WY - 2, Math.floor(y) + up); const end = Math.max(0, Math.floor(y) - down)
  if (isWet(w.get(X, t, Z))) return t + 0.875
  for (; t >= end; t--) { const s = w.get(X, t, Z); if (isWet(s)) return t + 0.875; if (t < y - 2 && SOLID[s]) return -1e9 }
  return -1e9
}
const isWet = (s: number) => FLUID[s] === 1
export const turnBy = (O: Quat, v: V3) => spin(O, v)
export { cross, volumeOf }
