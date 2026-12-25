import { B, DIR6, DIR_ROT, noseState, S } from '../../content/blocks'
import { packFine, stateFor, type Fine } from '../../engine/fine'
import { flagId, type Flag } from '../../content/flags'
import type { Rng } from '../../engine/gen/noise'
import type { Cfg, Meta, Slots } from '../../net/codec'
import { ASSETS, slug, type Model } from './assets'

export type At = [number, number, number]
type Box6 = [number, number, number, number, number, number]
const sorted = ([a, b, c, d, e, f]: Box6): Box6 => [Math.min(a, d), Math.min(b, e), Math.min(c, f), Math.max(a, d), Math.max(b, e), Math.max(c, f)]

/** A drawing board for things that work: blocks, what they are set to, and what leads to what. The front is towards −z. */
export class Bench {
  constructor(readonly m: Model, readonly r: Rng, readonly seed: number) {}
  /** The same board moved over, to draw one thing next to another. */
  shifted(x: number, y: number, z: number, f: (b: Bench) => void) {
    const m = this.m, w = { m: m.m, notes: m.notes, k: (a: number, b: number, c: number) => m.k(a + x, b + y, c + z), get: (a: number, b: number, c: number) => m.get(a + x, b + y, c + z), set: (a: number, b: number, c: number, s: number) => m.set(a + x, b + y, c + z, s) } as unknown as Model
    const b = new Bench(w, this.r, this.seed); f(b); b.done()
  }
  // ------------------------------------------------------------ blocks
  put(x: number, y: number, z: number, key: string, v = 0, cfg?: Cfg): At {
    if (!(key in B)) throw new Error(`No block called ${key}`)
    this.m.set(x, y, z, S(key, v)); if (cfg) this.note([x, y, z], { cfg }); return [x, y, z]
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, key: string | ((x: number, y: number, z: number) => [string, number?] | string | null), v = 0) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0]
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = typeof key === 'string' ? key : key(x, y, z); if (k === null) continue; if (typeof k === 'string') this.put(x, y, z, k, typeof key === 'string' ? v : 0); else this.put(x, y, z, k[0], k[1] ?? 0) }
  }
  /** Four walls, without floor and ceiling. */
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, key: string | ((x: number, y: number, z: number) => [string, number?] | string | null), v = 0) {
    this.box(x0, y0, z0, x1, y1, z1, (x, y, z) => (x === x0 || x === x1 || z === z0 || z === z1 ? (typeof key === 'string' ? [key, v] : key(x, y, z)) : null))
  }
  air(x0: number, y0: number, z0: number, x1 = x0, y1 = y0, z1 = z0) { this.box(x0, y0, z0, x1, y1, z1, 'air') }
  /** A ring of blocks lying flat. */
  ring(x0: number, y: number, z0: number, x1: number, z1: number, key: string | ((x: number, y: number, z: number) => [string, number?] | string | null), v = 0) { this.walls(Math.min(x0, x1), y, z0, Math.max(x0, x1), y, z1, key, v) }
  /** Both sides of something that is the same left and right of a line through `c`. */
  both(c: number, f: (x: (d: number) => number, side: 1 | -1) => void) { for (const s of [-1, 1] as const) f((d) => c + d * s, s) }
  state(x: number, y: number, z: number) { return this.m.get(x, y, z) }
  // ------------------------------------------------------------ settings, links, glue
  note(p: At, n: Meta) { const k = this.m.k(...p), o = this.m.notes.get(k); this.m.notes.set(k, { ...o, ...n, ...(n.cfg && o?.cfg ? { cfg: { ...o.cfg, ...n.cfg } } : {}) }) }
  cfg(p: At, cfg: Cfg) { this.note(p, { cfg }); return p }
  /** Joins an output to an input, as with the Link Tool. */
  link(from: At, to: At | At[], out = '', into = '') {
    for (const t of (typeof to[0] === 'number' ? [to] : to) as At[]) {
      const k = this.m.k(...from), o = this.m.notes.get(k) ?? {}, links = [...(o.links ?? []), this.m.k(...t)], ends = [...(o.ends ?? (o.links ?? []).map((): [string, string] => ['', ''])), [out, into] as [string, string]]
      this.m.notes.set(k, { ...o, links, ...(ends.some((e) => e[0] || e[1]) ? { ends } : {}) })
    }
  }
  /** A mechanical arm with a tool in its claw, and where it takes things from and puts them. */
  arm(x: number, y: number, z: number, tool: string | null, o: { cfg?: Cfg; take?: At[]; put?: At[]; has?: [string, number][] } = {}): At {
    const p = this.put(x, y, z, 'arm', 0, o.cfg), items: Slots = [tool ? [tool, 1] : null, null, null, null, null]; o.has?.forEach((e, i) => (items[i + 1] = e)); this.note(p, { items })
    if (o.take) this.link(p, o.take, 'take'); if (o.put) this.link(p, o.put, 'put'); return p
  }
  private drops: Box6[][] = []
  /** Glues everything inside some boxes together, across them as well. Counts for what is put there later, too. */
  glue(...boxes: Box6[]) { this.drops.push(boxes.map(sorted)) }
  private cuts: Box6[] = []
  /** What is in a box touches what lies around it without being joined to it, as if parted with the brush. */
  part(...boxes: Box6[]) { this.cuts.push(...boxes.map(sorted)) }
  /** Everything has been drawn. */
  done() { for (const l of this.drops) this.join(l); this.drops = []
    for (const [x0, y0, z0, x1, y1, z1] of this.cuts) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.m.m.get(this.m.k(x, y, z))) DIR6.forEach(([i, j, k], d) => { const X = x + i, Y = y + j, Z = z + k; if ((X >= x0 && X <= x1 && Y >= y0 && Y <= y1 && Z >= z0 && Z <= z1) || !this.m.m.get(this.m.k(X, Y, Z))) return; this.bit([x, y, z], 64 << d); this.bit([X, Y, Z], 64 << (d ^ 1)) })
    this.cuts = []
  }
  private bit(p: At, b: number) { this.note(p, { g: ((this.m.notes.get(this.m.k(...p))?.g ?? 0) & ~(b >> 6)) | b }) }
  private join(boxes: Box6[]) {
    const cells = new Set<string>()
    for (const [x0, y0, z0, x1, y1, z1] of boxes) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.m.m.get(this.m.k(x, y, z))) cells.add(`${x},${y},${z}`)
    for (const c of cells) { const [x, y, z] = c.split(',').map(Number); let g = 0; DIR6.forEach(([i, j, k], d) => { if (cells.has(`${x + i},${y + j},${z + k}`)) g |= 1 << d }); if (g) this.note([x, y, z], { g: g | (this.m.notes.get(this.m.k(x, y, z))?.g ?? 0) }) }
  }
  /** Lays a cable along straight lines from corner to corner, on one side of the cells it goes through. */
  cable(hue: string, face: number, ...pts: At[]) {
    const key = 'cable_' + hue; if (!(key in B)) throw new Error(`No cable is ${hue}`)
    const lay = (x: number, y: number, z: number) => { const s = this.m.m.get(this.m.k(x, y, z)) ?? 0; if (s && s >> 6 !== B[key] >> 6) throw new Error(`A cable runs into something at ${x},${y},${z}`); this.m.set(x, y, z, (s || B[key]) | (1 << face)) }
    if (pts.length === 1) return lay(...pts[0])
    for (let i = 1; i < pts.length; i++) { const a = [...pts[i - 1]] as At, b = pts[i]; for (;;) { lay(...a); const n = a.findIndex((v, j) => v !== b[j]); if (n < 0) break; a[n] += Math.sign(b[n] - a[n]) } }
  }
  // ------------------------------------------------------------ words and contents
  /** A sign on a wall, seen from direction `dir`. */
  sign(x: number, y: number, z: number, dir: number, text: string, wood = 'birch') { this.put(x, y, z, wood === 'birch' ? 'sign' : wood + '_sign', DIR_ROT[dir] | 4); this.note([x, y, z], { text }) }
  /** A sign on a post. */
  post(x: number, y: number, z: number, dir: number, text: string, wood = 'birch') { this.put(x, y, z, wood === 'birch' ? 'sign' : wood + '_sign', DIR_ROT[dir]); this.note([x, y, z], { text }) }
  /** A flag on a pole of its own, turned by sixteenths. */
  flag(x: number, y: number, z: number, f: Flag, turn = 0) { this.put(x, y, z, 'flag', turn & 15); this.note([x, y, z], { flag: flagId(f) }) }
  tank(x: number, y: number, z: number, what = 'fuel', n = 16): At { this.put(x, y, z, 'tank'); this.note([x, y, z], { tank: [what, n] }); return [x, y, z] }
  battery(x: number, y: number, z: number, share = 1): At { this.put(x, y, z, 'battery'); this.note([x, y, z], { tank: ['charge', 12000 * share] }); return [x, y, z] }
  chest(x: number, y: number, z: number, dir: number, items: Slots = [], key = 'chest'): At { this.put(x, y, z, key, key === 'chest' ? DIR_ROT[dir] : 0); this.note([x, y, z], { items: [...items, ...new Array(Math.max(0, 27 - items.length)).fill(null)].slice(0, 27) }); return [x, y, z] }
  door(x: number, y: number, z: number, wood: string, rot = 0) { this.put(x, y, z, wood + '_door1', rot); this.put(x, y + 1, z, wood + '_door1', rot | 16) }
  /** Small blocks within one cell: a material, how small, and from where to where in sixteenths. */
  small(x: number, y: number, z: number, ...l: [string, number, number, number, number, number, number, number][]) {
    const f: Fine = { pal: [{ s: 0, l: 0, raw: true }], vox: new Uint8Array(4096) }
    for (const [key, lvl, x0, y0, z0, x1, y1, z1] of l) { if (!(key in B)) throw new Error(`No block called ${key}`); f.pal.push({ s: S(key), l: lvl, raw: true }); for (let b = y0; b < y1; b++) for (let c = z0; c < z1; c++) for (let a = x0; a < x1; a++) f.vox[(b << 8) | (c << 4) | a] = f.pal.length - 1 }
    this.m.set(x, y, z, stateFor(f)); this.note([x, y, z], { bits: packFine(f) })
  }
  /** Carves a shape out of small blocks, 4 to a side unless told otherwise. `f` names the block for each of them; the middle of the cell 0, 0 is at x = z = 0, and its floor at y = 0. */
  sculpt([x0, y0, z0, x1, y1, z1]: Box6, f: (x: number, y: number, z: number) => string | null, lvl = 2) {
    const N = 1 << lvl, L = 16 >> lvl
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const keys: string[] = [], vox = new Uint8Array(4096); let n = 0
      for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const key = f(x + (i + 0.5) / N - 0.5, y + (j + 0.5) / N, z + (k + 0.5) / N - 0.5); if (!key) continue; if (!(key in B)) throw new Error(`No block called ${key}`); let q = keys.indexOf(key); if (q < 0) q = keys.push(key) - 1; n++; for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) for (let a = 0; a < L; a++) vox[((j * L + b) << 8) | ((k * L + c) << 4) | (i * L + a)] = q + 1 }
      if (!n) continue; if (n === N ** 3 && keys.length === 1) { this.put(x, y, z, keys[0]); continue }
      const d: Fine = { pal: [{ s: 0, l: 0, raw: true }, ...keys.map((q) => ({ s: S(q), l: lvl, raw: true }))], vox }; this.m.set(x, y, z, stateFor(d)); this.note([x, y, z], { bits: packFine(d) })
    }
  }
  // ------------------------------------------------------------ parts of signals
  /** A logic block mounted on the side `dir` points away from, with its nose towards `nose`. */
  logic(x: number, y: number, z: number, fn: string, more: Cfg = {}, dir = 2, nose = 0): At { return this.put(x, y, z, 'logic', noseState(dir, nose), { fn, ...more }) }
}


export interface Preset { /** What it is called in worlds and pages, if not after its name. */ id?: string; name: string; group: 'Contraptions' | 'Working vehicles' | 'Weapons' | 'Examples' | 'Exhibitions'; text: string; /** Things in it have a helm of their own and are set going when it is placed. */ goes?: boolean; /** Raises the whole drawing, for things whose wheels are drawn below zero: what is below that when it is placed goes into the ground. */ up?: number; draw: (b: Bench) => void }
/** Puts a preset into the library. */
export function preset(p: Preset, model: () => Model, rng: (n: number) => Rng) {
  ASSETS.push({ id: p.id ?? slug(p.name), name: p.name, group: p.group, base: false, text: p.text, goes: p.goes ?? p.group === 'Working vehicles', make: (seed) => { const m = model(), b = new Bench(m, rng(seed * 7919 + 13), seed); if (p.up) b.shifted(0, p.up, 0, p.draw); else p.draw(b); b.done(); return m.clip(false) } })
}
