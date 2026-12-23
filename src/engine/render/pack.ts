import { tiles } from '../../content/blocks'
import { VERSION } from '../../content/changelog'

/** A texture pack ready for the graphics card: colours, and next to them slopes, height and shine. First row at the bottom. */
export interface Pack { size: number; color: Uint8Array; bump: Uint8Array }

// Drawing the pack takes some seconds, so the result is kept in the browser for the next visit.
const KEY = (size: number) => `real-1-${VERSION}-${tiles.length}-${size}`
export const open = () => new Promise<IDBDatabase>((ok, no) => { const q = indexedDB.open('bb-packs', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
async function stored(size: number): Promise<Pack | null> {
  try { const db = await open(); return await new Promise((ok) => { const q = db.transaction('p').objectStore('p').get(KEY(size)); q.onsuccess = () => { db.close(); ok(q.result ?? null) }; q.onerror = () => { db.close(); ok(null) } }) } catch { return null }
}
async function store(p: Pack) {
  try { const db = await open(), t = db.transaction('p', 'readwrite'), s = t.objectStore('p'); s.delete(IDBKeyRange.bound('real', 'real~')); s.put(p, KEY(p.size)); t.oncomplete = () => db.close(); t.onerror = () => db.close() } catch { /* no room, or a private window: it is drawn again next time */ }
}
let made: Pack | null = null, job: { size: number; p: Promise<Pack> } | null = null
/** The realistic pack at `size` pixels a block. `tell` hears how far along it is, from 0 to 1. */
export function realPack(size: number, tell?: (k: number) => void): Promise<Pack> {
  if (made?.size === size) return Promise.resolve(made)
  if (job?.size === size) return job.p
  const p = (async () => {
    const old = await stored(size); if (old) return (made = old)
    const n = tiles.length, B = size * size * 4, out: Pack = { size, color: new Uint8Array(n * B), bump: new Uint8Array(n * B) }, W = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 2)); let done = 0
    await Promise.all(Array.from({ length: W }, (_, from) => new Promise<void>((ok, no) => {
      const w = new Worker(new URL('../../content/hd.worker.ts', import.meta.url), { type: 'module' })
      w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'The texture pack could not be drawn.')) }
      w.onmessage = (e) => {
        if (e.data.done) { w.terminate(); ok(); return }
        const { i, rgba, bump } = e.data as { i: number; rgba: Uint8Array; bump: Uint8Array }, L = size * 4
        for (let y = 0; y < size; y++) { out.color.set(rgba.subarray(y * L, y * L + L), i * B + (size - 1 - y) * L); out.bump.set(bump.subarray(y * L, y * L + L), i * B + (size - 1 - y) * L) }
        tell?.(++done / n)
      }
      w.postMessage({ size, from, step: W })
    })))
    void store(out); return (made = out)
  })()
  job = { size, p }; p.catch(() => {}).finally(() => { job = null }); return p
}
export const forgetPack = () => { made = null }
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
