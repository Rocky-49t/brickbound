import { biomes } from './gen/biomes'
import { colKey, keyPos, posKey } from './world'

/**
 * Colours of grass, leaves and water that builders painted over the land's own. They are kept in patches of
 * 4 × 4 blocks, one entry for each column of 32 × 32, attached to the lowest cell of that column.
 */
export type Look = { /** Biomes the colours come from; patches count from 1. */ keys: string[]; /** Grass, then leaves, then water: 8 × 8 patches each, 0 for the land's own colour. */ at: Uint8Array }
export const PATCHES = 192
export const emptyLook = (): Look => ({ keys: [], at: new Uint8Array(PATCHES) })
/** Where the entry of a column is kept. */
export const lookKey = (cx: number, cz: number) => posKey(cx * 32, 0, cz * 32)
/** The column an entry belongs to, in the form chunks are counted by. */
export const lookCol = (k: number) => { const [x, , z] = keyPos(k); return colKey(x >> 5, z >> 5) }

const GLYPHS = '0123456789abcdefghijklmnopqrstuvwxyz'
/** `savanna,jungle|` and then runs: a glyph for the colour and how many patches in a row have it. */
export function packLook(l: Look): string {
  const used = [...new Set(l.at)].filter((v) => v).sort((a, b) => a - b); if (!used.length) return ''
  let s = used.map((v) => l.keys[v - 1]).join() + '|'
  for (let i = 0; i < PATCHES;) { let n = 1; while (i + n < PATCHES && l.at[i + n] === l.at[i]) n++; s += GLYPHS[l.at[i] ? used.indexOf(l.at[i]) + 1 : 0] + (n > 1 ? n : '') + (i + n < PATCHES ? '.' : ''); i += n }
  return s
}
export function readLook(s?: string): Look | null {
  const [k, runs] = (s ?? '').split('|'); if (!runs) return null
  const o = emptyLook(); let i = 0
  o.keys = k.split(',').slice(0, 35)
  for (const r of runs.split('.')) { const v = GLYPHS.indexOf(r[0]), n = Math.max(1, +r.slice(1) || 1); if (v < 0 || i + n > PATCHES) return null; o.at.fill(v <= o.keys.length ? v : 0, i, i + n); i += n }
  return i === PATCHES ? o : null
}
/** Paints one patch. `key` empty: back to the land's own colours. */
export function dye(l: Look, layer: number, x: number, z: number, key: string) {
  let v = 0
  if (key) { v = l.keys.indexOf(key) + 1; if (!v) v = l.keys.length < 35 ? l.keys.push(key) : 0 }
  l.at[layer * 64 + (z & 7) * 8 + (x & 7)] = v
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
// The same scale as the generator's: textures are drawn in the colours of an oak forest, and 64 leaves them as they are.
const BASE = ['#64a449', '#4b8a3d', '#3c7cc0'].map(rgb), SHARE = new Map(biomes.map((b) => [b.key, [b.grass, b.leaf, b.water].map((c, i) => rgb(c).map((v, k) => Math.min(255, Math.round((v / BASE[i][k]) * 64))))]))
/** Grass, leaves and water of a biome as they look in the world. */
export const swatch = (key: string) => SHARE.get(key)?.map((c, i) => `rgb(${c.map((v, k) => Math.min(255, Math.round(BASE[i][k] * (v / 64) ** (1 / 2.2)))).join()})`)
/** The colours of a column, with what was painted on top. `own` is null where the land has no colours of its own. */
export function dyed(own: Uint8Array | null, l: Look): Uint8Array {
  const o = own?.length ? own.slice() : new Uint8Array(PATCHES * 3).fill(64)
  for (let i = 0; i < PATCHES; i++) { const c = l.at[i] && SHARE.get(l.keys[l.at[i] - 1]); if (c) for (let q = 0; q < 3; q++) o[i * 3 + q] = c[Math.floor(i / 64)][q] }
  return o
}
