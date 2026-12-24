import { tiles } from '../../content/blocks'
import { bytes, type Level } from '../../content/squeeze'
import { GREEN_SIDES } from '../../content/textures'

/**
 * The realistic texture pack. `color` and `bump` hold every tile small, for icons and things in a hand: colours, and next
 * to them slopes, height and shine, first row at the bottom. `levels` is what the graphics card gets; it is let go of
 * once it is there.
 */
export interface Pack { size: number; color: Uint8Array; bump: Uint8Array; full: number; packed: boolean; levels: Level[] | null }
/** What lies behind the last tile: ground blocks whose sides look like their tops. */
const EXTRA = GREEN_SIDES.map(([side]) => '~' + side)

// Drawing the pack takes some seconds, so it is kept in the browser. Raise the number when tiles that exist already are
// drawn differently: a new version of the game only draws the tiles that are new to it.
const REV = 1
const KEY = (size: number, packed: boolean) => `real-tiles-${REV}-${size}${packed ? '' : '-plain'}`
interface Kept { names: string[]; p: Pack }
export const open = () => new Promise<IDBDatabase>((ok, no) => { const q = indexedDB.open('bb-packs', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
async function stored(key: string): Promise<Kept | null> {
  try { const db = await open(); return await new Promise((ok) => { const q = db.transaction('p').objectStore('p').get(key); q.onsuccess = () => { db.close(); ok(q.result ?? null) }; q.onerror = () => { db.close(); ok(null) } }) } catch { return null }
}
async function store(k: Kept) {
  try { const db = await open(), t = db.transaction('p', 'readwrite'), s = t.objectStore('p'); s.delete(IDBKeyRange.bound('real', 'real~')); s.put(k, KEY(k.p.full, k.p.packed)); t.oncomplete = () => db.close(); t.onerror = () => db.close() } catch { /* no room, or a private window: it is drawn again next time */ }
}
let job: { key: string; p: Promise<Pack> } | null = null
/** The realistic pack at `size` pixels a block, `packed` for cards that read compressed pictures. `tell` hears how far along it is, from 0 to 1. */
export function realPack(size: number, packed: boolean, tell?: (k: number) => void): Promise<Pack> {
  const key = KEY(size, packed); if (job?.key === key) return job.p
  const p = (async () => {
    const ALL = [...tiles, ...EXTRA], old = await stored(key), n = ALL.length; if (old && old.names.length === n && old.names.every((s, i) => s === ALL[i])) return old.p
    const small = Math.min(64, size), B = small * small * 4, out: Pack = { size: small, color: new Uint8Array(tiles.length * B), bump: new Uint8Array(tiles.length * B), full: size, packed, levels: [] }
    for (let w = size; w; w >>= 1) { const [a, b, c] = bytes(w, packed); out.levels!.push({ w, color: new Uint8Array(n * a), slope: new Uint8Array(n * b), relief: new Uint8Array(n * c) }) }
    const put = (i: number, L: Level[], from: number, c: Uint8Array, b: Uint8Array, at: number) => {
      out.levels!.forEach((o, k) => { for (const m of ['color', 'slope', 'relief'] as const) { const z = o[m].length / n; o[m].set(L[k][m].subarray(from * z, from * z + z), i * z) } })
      if (i < tiles.length) { out.color.set(c.subarray(at * B, at * B + B), i * B); out.bump.set(b.subarray(at * B, at * B + B), i * B) }
    }
    const had = new Map((old?.names ?? []).map((s, i) => [s, i])), need: string[] = []
    ALL.forEach((s, i) => { const j = had.get(s); if (j === undefined || !old!.p.levels) need.push(s); else put(i, old!.p.levels, j, old!.p.color, old!.p.bump, j) })
    // One core is left to the game, one to what makes the land.
    const W = need.length < 80 ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 2)); let done = 0
    await Promise.all(Array.from({ length: W }, (_, from) => new Promise<void>((ok, no) => {
      const w = new Worker(new URL('../../content/hd.worker.ts', import.meta.url), { type: 'module' })
      w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'The texture pack could not be drawn.')) }
      w.onmessage = (e) => {
        if (e.data.done) { w.terminate(); ok(); return }
        const { name, levels, small } = e.data as { name: string; levels: Level[]; small: { rgba: Uint8Array; bump: Uint8Array } }
        put(ALL.indexOf(name), levels, 0, small.rgba, small.bump, 0); tell?.(++done / need.length)
      }
      w.postMessage({ size, packed, tiles, names: need.filter((_, i) => i % W === from) })
    })))
    await store({ names: ALL, p: out }); return out
  })()
  job = { key, p }; p.catch(() => {}).finally(() => { job = null }); return p
}
/** One tile with light falling on it from the top left, for pictures outside the 3D world. First row at the top. */
export function litTile(rgba: ArrayLike<number>, bump: ArrayLike<number>, size: number, flip: boolean, at = 0, k = 1): Uint8ClampedArray<ArrayBuffer> {
  const o = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = at + ((flip ? size - 1 - y : y) * size + x) * 4, j = (y * size + x) * 4, nx = bump[i] / 127.5 - 1, ny = bump[i + 1] / 127.5 - 1, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), g = bump[i + 3] / 255
    const d = (0.42 + 0.86 * Math.max(0, nx * -0.42 + ny * 0.5 + nz * 0.76)) * k, s = Math.pow(Math.max(0, nx * -0.22 + ny * 0.27 + nz * 0.937), 6 + g * 90) * g * g * 95
    for (let c = 0; c < 3; c++) o[j + c] = rgba[i + c] * d + s
    o[j + 3] = rgba[i + 3]
  }
  return o
}
