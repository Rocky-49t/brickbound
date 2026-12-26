import { AROUND } from '../factory/keep'
import type { Renderer } from './render/renderer'
import GenWorker from './gen/worker?worker'
import type { Generator } from './gen'
import { early, keeps, makeGenerator } from './gen/make'
import { inSquares, readSquares, type Squares } from './kept'
import type { GenColumn, ToGen } from './gen/worker'
import type { Spawn } from './gen/structures'
import { dyed, lookCol, readLook, type Look } from './looks'
import type { FromWorker, ToWorker } from './worker'
import { boundsOf, chunkKey, colKey, colPos, CS, CY, flatColumn, unpack, World, yardCol, type Batch, type WorldDef } from './world'

/**
 * Keeps the land around a set of points loaded: asks the generator for columns, hands them to the world,
 * the light and mesh worker and the renderer, and lets go of what is out of reach.
 */
export class Streamer {
  /** Sky (high four bits) and lamp light (low four) for each loaded chunk. */
  light = new Map<number, Uint8Array | number>()
  biomes = new Map<number, Uint8Array>()
  private gens: Worker[] = []
  private asked = new Set<number>()
  private drawn = new Set<number>()
  private seam = 0
  private last = ''
  private raw = new Map<number, GenColumn>()
  private inbox: GenColumn[] = []
  private eye = [0, 0]
  private local: Generator | null = null
  /** Share of the nearest surroundings that is lit and built, 0–1. */
  ready = 0
  /** How far one can look, in blocks, before the first gap in the land. Below zero while that is unknown. */
  reach = 0
  onColumn: (cx: number, cz: number, spawns: Spawn[]) => void = () => {}
  onDrop: (cx: number, cz: number) => void = () => {}
  /** Called when the meshes for an edit have arrived. */
  onDone: (n: number) => void = () => {}
  private edits = 0

  constructor(public world: World, private worker: Worker, private r: Renderer | null) {
    worker.addEventListener('message', (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.t === 'light') { for (const l of m.list) this.light.set(l.k, l.data) }
      else if (m.t === 'done') this.onDone(m.n)
      else if (m.t === 'near') { this.ready = m.done / m.all; this.reach = m.reach }
      else for (const c of m.list) if (this.drawn.has(this.colOf(c.k))) this.r?.setChunk(c)
    })
  }
  private colOf(k: number) { return k >> 4 }
  private post(m: ToWorker, t: Transferable[] = []) { this.worker.postMessage(m, t) }

  private warmed = ''
  /** Columns of an older world that keep the rock they had. */
  private keep: string | undefined; private stay: Squares | null = null; private again = false
  private kept = false
  /** Starts growing the land around a place before it is known what players changed there. */
  warm(def: WorldDef, place: () => [number, number]) {
    if (def.type !== 'standard' || this.last) return
    this.stop(); this.world.setup(def); this.warmed = JSON.stringify(def); this.spin(def)
    const [x, z] = place(), cx = Math.floor(x) >> 5, cz = Math.floor(z) >> 5, list: [number, number, number][] = []
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) list.push([cx + i, cz + j, Math.hypot(i, j)])
    list.sort((p, q) => p[2] - q[2]); this.seam = cx
    this.gens.forEach((g, i) => g.postMessage({ t: 'want', list: list.filter((c) => this.share(c[0]) === i).flat() } satisfies ToGen))
  }
  /** Which generator a column belongs to. */
  private share(cx: number) { return this.gens.length > 1 ? ((cx - this.seam) >> 3) & 1 : 0 }
  private spin(def: WorldDef, kept?: string) {
    const n = (navigator.hardwareConcurrency || 2) >= 4 ? 2 : 1
    for (let i = 0; i < n; i++) { const g = new GenWorker(); g.postMessage({ t: 'init', def, kept } satisfies ToGen); g.onmessage = (e: MessageEvent<GenColumn>) => this.inbox.push(e.data); this.gens.push(g) }
  }
  /** Begins a new world. Saved changes must already be in `world.mods`. */
  start(def: WorldDef, kept = '') {
    this.keep = kept; this.stay = early(def) ? readSquares(keeps(kept)[(def.gen?.v ?? 1) < 4 ? 0 : 1]) : null
    const ahead = this.warmed === JSON.stringify(def) && this.gens.length ? { gens: this.gens, inbox: this.inbox, local: this.local } : null
    if (ahead) this.gens = []
    this.stop()
    const mods = this.world.changes()
    this.world.setup(def)
    this.post({ t: 'init', def, mods, fine: this.fine() })
    this.r?.setBorder(def.size && !def.legacy ? boundsOf(def) : null)
    if (def.type === 'standard') {
      if (ahead) { this.gens = ahead.gens; this.inbox = ahead.inbox; this.local = this.stay ? null : ahead.local; this.kept = true; if (this.stay) for (const g of this.gens) g.postMessage({ t: 'init', def, kept } satisfies ToGen); for (const g of this.gens) g.onmessage = (e: MessageEvent<GenColumn>) => this.inbox.push(e.data) } else this.spin(def, kept)
      this.world.source = (cx, cz) => this.generator()!.column(cx, cz).chunks
    }
  }
  /** The generator on this thread, for the odd column that cannot wait, and for questions about the land. */
  generator() { return this.world.def.type === 'standard' ? (this.local ??= makeGenerator(this.world.def, this.keep)) : null }
  stop() {
    for (const g of this.gens) g.terminate()
    this.gens = []; this.warmed = ''; this.reach = 0; this.asked.clear(); this.inbox = []; this.raw.clear(); this.last = ''; this.local = null; this.ready = 0
    if (this.world.cols.size) this.post({ t: 'drop', list: [...this.world.cols] })
    this.light.clear(); this.biomes.clear(); this.drawn.clear(); this.yarded.clear(); this.r?.clearChunks()
    this.world.chunks.clear(); this.world.cols.clear()
  }

  /** `eye` is what the player looks from; `others` need land around them without it being drawn here, and `kept` are the Area Keepers. */
  update(eye: { x: number; y: number; z: number }, view: number, others: { x: number; z: number }[] = [], go: [number, number] = [0, 0], shots: [number, number, number][] = [], kept: { x: number; z: number }[] = []) {
    if (Math.hypot(eye.x - this.eye[0], eye.z - this.eye[1]) > 64) { this.ready = 0; if (this.reach) this.reach = -1 } // jumped somewhere else
    this.eye = [eye.x, eye.z]
    this.post({ t: 'cam', x: eye.x, y: eye.y, z: eye.z, r: view })
    const until = performance.now() + 3
    while (this.inbox.length && performance.now() < until) { const c = this.inbox.shift()!; this.asked.delete(colKey(c.cx, c.cz)); if (c.early && this.stay && !inSquares(this.stay, c.cx, c.cz)) this.again = true; else this.install(c) }
    const R = Math.ceil(view / CS) + 1, ex = Math.floor(eye.x) >> 5, ez = Math.floor(eye.z) >> 5
    // Shells that come down far away from everyone need land to hit.
    const hits = new Set<number>(); for (const s of shots) { const x = Math.floor(s[0]) >> 5, z = Math.floor(s[2]) >> 5; if (Math.hypot(x - ex, z - ez) > R - 1 && hits.size < 12) hits.add(colKey(x, z)) }
    const key = [ex, ez, R, ...hits, ...others.map((o) => `${Math.floor(o.x) >> 5},${Math.floor(o.z) >> 5}`), ...kept.map((o) => `k${Math.floor(o.x) >> 5},${Math.floor(o.z) >> 5}`)].join('|')
    if (key === this.last && !this.again) return
    this.again = false
    if (!this.last && !this.kept) this.seam = ex
    this.kept = false
    this.last = key
    const want = new Map<number, number>(), b = this.world.bounds
    const need = (cx: number, cz: number, d: number) => { const k = colKey(cx, cz); if (yardCol(cx) || cx * CS < b.x0 - 640 || cx * CS > b.x1 + 640 || cz * CS < b.z0 - 640 || cz * CS > b.z1 + 640) return; want.set(k, Math.min(d, want.get(k) ?? Infinity)) }
    // Whoever moves fast gets the land ahead first.
    const V = Math.hypot(...go), f = V < 6 ? 0 : Math.min(R * 0.6, (V * 3) / CS) / V, gx = go[0] * f, gz = go[1] * f
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x, z); if (d <= R + 0.3) need(ex + x, ez + z, d < 1.6 ? d : Math.hypot(x - gx, z - gz)) }
    for (const o of others) { const ox = Math.floor(o.x) >> 5, oz = Math.floor(o.z) >> 5; for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) need(ox + x, oz + z, 1 + Math.hypot(x, z)) }
    for (const o of kept) { const ox = Math.floor(o.x) >> 5, oz = Math.floor(o.z) >> 5; for (let z = -AROUND; z <= AROUND; z++) for (let x = -AROUND; x <= AROUND; x++) need(ox + x, oz + z, 6 + Math.hypot(x, z)) }
    for (const k of hits) { const [x, z] = colPos(k); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) need(x + i, z + j, 1 + Math.abs(i) + Math.abs(j)) }
    // Out of reach, with a little slack so that walking back and forth costs nothing.
    const gone: number[] = []
    for (const k of this.world.cols) if (!want.has(k)) { const [x, z] = colPos(k); if (!yardCol(x) && Math.hypot(x - ex, z - ez) > R + 2 && !others.some((o) => Math.hypot(x - (o.x >> 5), z - (o.z >> 5)) < 4.5)) gone.push(k) }
    for (const k of gone) {
      const [x, z] = colPos(k)
      this.world.unload(x, z); this.drawn.delete(k); this.biomes.delete(k); this.raw.delete(k); this.r?.dropColumn(x, z); this.onDrop(x, z)
      for (let y = 0; y < CY; y++) this.light.delete(chunkKey(x, y, z))
    }
    if (gone.length) this.post({ t: 'drop', list: gone })
    // Ask for what is missing, nearest first.
    const list = [...want].filter(([k]) => !this.world.cols.has(k)).sort((p, q) => p[1] - q[1])
    if (!this.gens.length) { for (const [k] of list) { const [cx, cz] = colPos(k); this.install({ cx, cz, chunks: [], tint: new Uint8Array(0), biome: new Uint8Array(0), spawns: [] }) } }
    else {
      const per: number[][] = this.gens.map(() => [])
      this.asked.clear()
      for (const [k, d] of list) { if (this.inbox.some((c) => colKey(c.cx, c.cz) === k)) continue; const [cx, cz] = colPos(k); this.asked.add(k); per[this.share(cx)].push(cx, cz, d) }
      this.gens.forEach((g, i) => g.postMessage({ t: 'want', list: per[i] } satisfies ToGen))
    }
    // Columns loaded for someone else earlier may now be in view.
    for (const k of this.world.cols) if (!this.drawn.has(k)) { const [x, z] = colPos(k); if (!yardCol(x) && Math.hypot(x - ex, z - ez) <= R + 2) this.show(x, z) }
  }
  /** Keeps exactly these columns of the yard loaded and drawn. */
  yard(want: Set<number>) {
    const add: number[] = [], gone: number[] = []
    for (const k of want) if (!this.world.cols.has(k)) add.push(k)
    for (const k of this.yarded) if (!want.has(k)) gone.push(k)
    for (const k of gone) { const [x, z] = colPos(k); this.world.unload(x, z); this.drawn.delete(k); this.yarded.delete(k); this.r?.dropColumn(x, z); for (let y = 0; y < CY; y++) this.light.delete(chunkKey(x, y, z)) }
    if (gone.length) this.post({ t: 'drop', list: gone })
    for (const k of add) { this.world.clear(...colPos(k)); this.drawn.add(k); this.yarded.add(k) }
    if (add.length) this.post({ t: 'yard', list: add })
  }
  private yarded = new Set<number>()
  private install(c: GenColumn) {
    const flat = !c.chunks.length, k = colKey(c.cx, c.cz)
    if (this.world.cols.has(k)) return
    this.world.install(c.cx, c.cz, flat ? flatColumn(this.world.def.legacy).slice() : c.chunks.map(unpack))
    this.post({ t: 'col', cx: c.cx, cz: c.cz, chunks: flat ? null : c.chunks })
    if (!flat) { this.biomes.set(k, c.biome); this.raw.set(k, { ...c, chunks: [] }) }
    const [ex, ez, R] = this.last.split('|').map(Number)
    if (!this.last || Math.hypot(c.cx - ex, c.cz - ez) <= R + 2) this.show(c.cx, c.cz)
    this.onColumn(c.cx, c.cz, c.spawns)
  }
  private show(cx: number, cz: number) {
    const k = colKey(cx, cz)
    this.drawn.add(k)
    this.color(cx, cz)
  }
  private color(cx: number, cz: number) { const k = colKey(cx, cz), own = this.raw.get(k)?.tint ?? null, l = this.looks.get(k); this.r?.setTint(cx, cz, l ? dyed(own, l) : own) }
  /** Painted colours by column. */
  looks = new Map<number, Look>()
  private looked = new Map<number, string>()
  /** Takes over the painted colours of the whole world. Returns the columns that look different now. */
  dress(all: Iterable<[number, { look?: string }]>): [number, number][] {
    const now = new Map<number, string>(), out: [number, number][] = []
    for (const [k, m] of all) if (m.look) now.set(lookCol(k), m.look)
    if (!now.size && !this.looked.size) return out
    for (const k of new Set([...now.keys(), ...this.looked.keys()])) {
      const s = now.get(k); if (s === this.looked.get(k)) continue
      const l = readLook(s); if (l) this.looks.set(k, l); else this.looks.delete(k)
      const [cx, cz] = colPos(k); out.push([cx, cz]); if (this.drawn.has(k)) this.color(cx, cz)
    }
    this.looked = now; return out
  }
  /** Everything known about cells of small blocks; filled in by the game. */
  fine: () => [number, string][] = () => []
  /** Passes on what cells of small blocks hold. */
  sculpt(list: [number, number, number, string | null][]) { if (list.length) this.post({ t: 'fine', list }) }
  /** Tells the worker about a change already made to the world. */
  edit(b: Batch) { this.post({ t: 'edit', batch: b, n: ++this.edits }); return this.edits }
  /** Sky and lamp light, 0–15 each, packed the way chunks store them. */
  lightAt(x: number, y: number, z: number) {
    if (y >= CY * CS) return 0xf0
    if (y < 0) return 0
    const l = this.light.get(chunkKey(x >> 5, y >> 5, z >> 5))
    return l === undefined ? 0xf0 : typeof l === 'number' ? l : l[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]
  }
  spawnsAt(cx: number, cz: number) { return this.raw.get(colKey(cx, cz))?.spawns ?? [] }
  biomeAt(x: number, z: number) { return this.biomes.get(colKey(x >> 5, z >> 5))?.[((z & 31) << 5) | (x & 31)] ?? -1 }
}
