import { defOf, FLUID, isLava, variantOf } from '../content/blocks'
import { tileColor } from '../content/textures'
import { isBits, mainOf } from '../engine/fine'
import { biomes } from '../engine/gen/biomes'
import type { Streamer } from '../engine/stream'
import { chunkKey, colPos, CS, CY, uniformOf, type Batch, type World } from '../engine/world'
import { chunkPos } from '../engine/world'

const T = 256, TC = T / CS // pixels and columns per tile
const RC = 32 // columns per region of the explored set
interface Tile { c: HTMLCanvasElement; g: CanvasRenderingContext2D; dirty: number; loaded: Promise<void> | null; done: Uint8Array }
export interface Mark { x: number; z: number; color: string; name?: string; yaw?: number; me?: boolean; kind: 'player' | 'way' | 'bed' }

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const TINT = biomes.map((b) => [hex(b.grass), hex(b.leaf), hex(b.water)])
const PLAIN = [[100, 164, 73], [75, 138, 61], [47, 120, 196]]
/** Average colour of each block seen from above, before climate colours. */
const flat = new Map<number, number[]>()
const colorOf = (s: number) => { let c = flat.get(s >> 6); if (!c) { const d = defOf(s); flat.set(s >> 6, (c = tileColor(d.top))) } return c }
const sm = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

/**
 * The world from above. Pictures are painted from loaded land and kept in this browser; which columns someone has
 * walked near is kept with the world, so the map returns on another computer as a rougher sketch.
 */
export class WorldMap {
  private tiles = new Map<string, Tile>()
  private seen = new Map<string, Uint8Array>()
  private queue: number[] = []
  private waiting = new Set<number>()
  private at = ''
  private db: Promise<IDBDatabase | null>
  private rough: [number, number][] = []
  /** Goes up whenever there is something new to draw. */
  rev = 0
  /** Something new was explored since the last save. */
  fresh = false
  constructor(private w: World, private stream: Streamer, private key: string) {
    this.db = new Promise((ok) => { try { const r = indexedDB.open('bb-map', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null) } catch { ok(null) } })
  }

  // ------------------------------------------------------------ what has been explored
  private bit(cx: number, cz: number, set: boolean) {
    const k = `${Math.floor(cx / RC)},${Math.floor(cz / RC)}`, i = (cz & (RC - 1)) * RC + (cx & (RC - 1))
    let a = this.seen.get(k)
    if (!a) { if (!set) return false; this.seen.set(k, (a = new Uint8Array((RC * RC) / 8))) }
    const had = !!(a[i >> 3] & (1 << (i & 7)))
    if (set && !had) { a[i >> 3] |= 1 << (i & 7); this.fresh = true }
    return had
  }
  known(x: number, z: number) { return this.bit(x >> 5, z >> 5, false) }
  save() { return [...this.seen].map(([k, a]) => k + ':' + btoa(String.fromCharCode(...a))).join(';') }
  load(s = '') { for (const e of s.split(';')) { const [k, d] = e.split(':'); if (!d) continue; const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), a = this.seen.get(k); if (a) b.forEach((v, i) => (a[i] |= v)); else if (b.length === (RC * RC) / 8) this.seen.set(k, b) } this.rev++ }

  // ------------------------------------------------------------ painting
  /** Called every few frames: notes what is near and paints a little. */
  update(x: number, z: number, reach: number) {
    const cx = Math.floor(x) >> 5, cz = Math.floor(z) >> 5, k = cx + ',' + cz
    if (k !== this.at) { this.at = k; this.look(cx, cz, reach) }
    const until = performance.now() + 1.2
    while (this.queue.length && performance.now() < until) { const c = this.queue.shift()!; this.waiting.delete(c); const [a, b] = colPos(c); if (this.w.cols.has(c)) this.paint(a, b) }
  }
  private look(cx: number, cz: number, reach: number) {
    const R = Math.max(2, Math.min(5, Math.floor(reach / CS)))
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) if (Math.hypot(x, z) <= R + 0.2 && !this.bit(cx + x, cz + z, true)) this.ask(cx + x, cz + z)
  }
  private ask(cx: number, cz: number) { const k = ((cx + 4096) << 13) | (cz + 4096); if (this.w.cols.has(k) && !this.waiting.has(k)) { this.waiting.add(k); this.queue.push(k) } }
  /** Land arrived. */
  column(cx: number, cz: number) { if (this.bit(cx, cz, false)) this.ask(cx, cz) }
  edited(b: Batch) { if (b.size > 300) { for (const k of b.keys()) { const [x, , z] = chunkPos(k); if (this.bit(x, z, false)) this.ask(x, z) } return } for (const k of b.keys()) { const [x, , z] = chunkPos(k); this.column(x, z) } }

  private tile(tx: number, tz: number): Tile {
    const k = `${tx},${tz}`
    let t = this.tiles.get(k)
    if (!t) {
      const c = document.createElement('canvas'); c.width = c.height = T
      t = { c, g: c.getContext('2d')!, dirty: 0, loaded: null, done: new Uint8Array(TC * TC) }
      this.tiles.set(k, t)
      const q = t
      q.loaded = this.read(k).then((img) => {
        if (img) { q.g.globalCompositeOperation = 'destination-over'; q.g.drawImage(img, 0, 0); q.g.globalCompositeOperation = 'source-over' } else for (let z = 0; z < TC; z++) for (let x = 0; x < TC; x++) if (this.bit(tx * TC + x, tz * TC + z, false)) this.rough.push([tx * TC + x, tz * TC + z])
        this.rev++; q.loaded = null
      })
    }
    return t
  }
  private async read(k: string): Promise<ImageBitmap | null> {
    const db = await this.db
    if (!db) return null
    return new Promise((ok) => { const r = db.transaction('t').objectStore('t').get(this.key + '|' + k); r.onsuccess = () => (r.result ? createImageBitmap(r.result as Blob).then(ok, () => ok(null)) : ok(null)); r.onerror = () => ok(null) })
  }
  /** Writes changed pictures to this browser. */
  async store() {
    const db = await this.db
    if (!db) return
    for (const [k, t] of this.tiles) if (t.dirty) { t.dirty = 0; if (t.loaded) await t.loaded; const b = await new Promise<Blob | null>((ok) => t.c.toBlob(ok)); if (b) try { db.transaction('t', 'readwrite').objectStore('t').put(b, this.key + '|' + k) } catch { /* storage is full or blocked */ } }
  }

  private paint(cx: number, cz: number) {
    const w = this.w, img = new ImageData(CS, CS), d = img.data, bio = this.stream.biomes.get(((cx + 4096) << 13) | (cz + 4096)), ch: (Uint16Array | undefined)[] = [], empty: boolean[] = []
    for (let cy = 0; cy < CY; cy++) { const a = w.chunks.get(chunkKey(cx, cy, cz)); ch.push(a); empty.push(!a || uniformOf(a) === 0) }
    const top = new Int16Array(CS * CS), under = new Uint8Array(CS * CS)
    const find = (x: number, z: number): [number, number, number] => { // block, height, depth of water above it
      let water = 0, fluid = 0
      for (let cy = CY - 1; cy >= 0; cy--) {
        if (empty[cy]) continue
        const a = ch[cy]!
        for (let y = 31; y >= 0; y--) {
          const s = a[(y << 10) | (z << 5) | x]
          if (!s) continue
          const D = defOf(s)
          if (D.shape === 'cross' && D.key !== 'web' || D.shape === 'torch' || D.key === 'tall_grass' || D.key === 'tall_fern') { if (D.tint) continue }
          if (FLUID[s] && !isLava(s)) { if (!water) fluid = cy * CS + y; water++; if (water > 24) return [s, fluid, water]; continue }
          return [isBits(s) ? mainOf(w.fineAt(cx * CS + x, cy * CS + y, cz * CS + z)) : s, water ? fluid : cy * CS + y, water]
        }
      }
      return [0, 0, water]
    }
    const north = this.w.cols.has(((cx + 4096) << 13) | (cz - 1 + 4096))
    const st = new Uint16Array(CS * CS)
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { const i = z * CS + x, [s, y, q] = find(x, z); st[i] = s; top[i] = y; under[i] = Math.min(255, q) }
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const i = z * CS + x, s = st[i], q = under[i], b = bio ? bio[i] : -1, tn = TINT[b] ?? PLAIN, D = defOf(s)
      let [r, g, bl] = s ? colorOf(s) : [22, 24, 30]
      const t = D.tint
      if (t) { const m = tn[t - 1], k = D.key === 'grass' || t === 1 ? 1 : 0.95; r = m[0] * k; g = m[1] * k; bl = m[2] * k }
      if (q) { const m = tn[2], k = Math.min(0.94, 0.5 + q * 0.055), dk = Math.max(0.55, 1.06 - q * 0.03); r = (r * (1 - k) + m[0] * k) * dk; g = (g * (1 - k) + m[1] * k) * dk; bl = (bl * (1 - k) + m[2] * k) * dk }
      else {
        const up = z ? top[i - CS] : north ? this.topAt(cx * CS + x, cz * CS - 1, top[i]) : top[i], dy = top[i] - up, le = x ? top[i] - top[i - 1] : 0
        const k = 1 + Math.max(-0.26, Math.min(0.2, dy * 0.085 + le * 0.035)) + (((x * 7 + z * 13) & 7) - 3.5) * 0.004 + Math.max(-0.12, Math.min(0.14, (top[i] - (bio ? 140 : 64)) * 0.0011))
        r *= k; g *= k; bl *= k
      }
      const o = i * 4; d[o] = sm(r); d[o + 1] = sm(g); d[o + 2] = sm(bl); d[o + 3] = 255
    }
    const t = this.tile(Math.floor(cx / TC), Math.floor(cz / TC))
    t.g.putImageData(img, (cx & (TC - 1)) * CS, (cz & (TC - 1)) * CS); t.done[(cz & (TC - 1)) * TC + (cx & (TC - 1))] = 1; t.dirty++; this.rev++
  }
  private topAt(x: number, z: number, near: number) { let y = Math.min(CY * CS - 1, near + 12); while (y > 0 && y > near - 16) { const s = this.w.get(x, y, z); if (s && defOf(s).shape !== 'cross' && !(variantOf(s) && FLUID[s])) return y; y-- } return near }
  /** Places seen on another computer: a sketch from the shape of the untouched land. */
  sketch() {
    const e = this.rough.pop(), g = this.stream.generator()
    if (!e) return
    const [cx, cz] = e, t = this.tile(Math.floor(cx / TC), Math.floor(cz / TC)), px = (cx & (TC - 1)) * CS, pz = (cz & (TC - 1)) * CS, n = 8, q = CS / n
    if (t.done[(cz & (TC - 1)) * TC + (cx & (TC - 1))]) return
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { t.g.fillStyle = g ? landColor(g.terrain, cx * CS + i * q + 2, cz * CS + j * q + 2, q) : 'rgb(100,164,73)'; t.g.fillRect(px + i * q, pz + j * q, q, q) }
    this.rev++
  }
  get sketching() { return this.rough.length > 0 }

  /** Draws the map with (`x`, `z`) in the middle, `zoom` pixels per block and `turn` radians of rotation. */
  draw(g: CanvasRenderingContext2D, W: number, H: number, x: number, z: number, zoom: number, turn = 0) {
    g.save(); g.translate(W / 2, H / 2); g.rotate(turn); g.scale(zoom, zoom); g.translate(-x, -z)
    g.imageSmoothingEnabled = zoom < 1
    const R = Math.hypot(W, H) / 2 / zoom, hw = turn ? R : W / 2 / zoom, hh = turn ? R : H / 2 / zoom
    for (let tz = Math.floor((z - hh) / T); tz <= Math.floor((z + hh) / T); tz++) for (let tx = Math.floor((x - hw) / T); tx <= Math.floor((x + hw) / T); tx++) {
      if (!this.any(tx, tz)) continue
      g.drawImage(this.tile(tx, tz).c, tx * T, tz * T, T + 0.4 / zoom, T + 0.4 / zoom)
    }
    g.restore()
  }
  private any(tx: number, tz: number) {
    if (this.tiles.has(`${tx},${tz}`)) return true
    for (let z = 0; z < TC; z++) for (let x = 0; x < TC; x++) if (this.bit(tx * TC + x, tz * TC + z, false)) return true
    return false
  }
  dispose() { void this.store(); this.tiles.clear() }
}

/** Colour of untouched land, for sketches and for the picture shown while creating a world. */
export function landColor(t: { sea: number; height(x: number, z: number): number; biomeAt(x: number, z: number): (typeof biomes)[number] }, x: number, z: number, step: number): string {
  const h = t.height(x, z), b = t.biomeAt(x, z)
  let c: number[]
  if (b.key === 'lake') c = TINT[b.id][2].map((v) => v * 0.9)
  else if (b.key === 'frozen_lake') c = [176, 200, 228]
  else if (h < t.sea) { const m = TINT[b.id][2], d = Math.max(0.42, 1 - (t.sea - h) * 0.014); c = m.map((v) => v * d); if (b.key === 'frozen_ocean' || b.key === 'frozen_river') c = [176, 200, 228] }
  else {
    const up = t.height(x, z - step)
    c = b.snow ? [232, 238, 244] : defOf(b.top).key === 'grass' ? TINT[b.id][0].map((v, i) => v * 0.55 + TINT[b.id][1][i] * (b.density > 0.8 ? 0.45 : 0.2) + (b.density > 0.8 ? 0 : v * 0.25)) : colorOf(b.top)
    if (h > t.sea + 95 && !b.snow) c = h > t.sea + 125 ? [235, 240, 245] : [138, 138, 140]
    const k = 1 + Math.max(-0.3, Math.min(0.25, ((h - up) / step) * 0.35)) + Math.min(0.12, (h - t.sea) * 0.0009)
    c = c.map((v) => v * k)
  }
  return `rgb(${c.map((v) => Math.round(sm(v))).join(',')})`
}
