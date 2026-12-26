import { B } from '../../content/blocks'
import { CS, uniformOf, type WorldDef } from '../world'
import { biomes } from './biomes'
import type { Column } from './index'
import { hash, Rng } from './noise'

// Sulfur, bauxite and oil shale. They came with version 0.2, so they are laid into finished land:
// new worlds have them everywhere, older ones only deep down in places nobody had been to yet.

const OIL = new Set(['ocean', 'deep_ocean', 'warm_ocean', 'frozen_ocean', 'coral_reef', 'kelp_forest', 'beach', 'tropical_beach', 'desert', 'oasis', 'scrubland', 'badlands', 'swamp'].map((k) => biomes.findIndex((b) => b.key === k)))
const RED = new Set(['jungle', 'savanna', 'scrubland', 'badlands', 'wooded_mesa', 'windswept', 'stony_peaks', 'meadow', 'moor', 'redwoods', 'ashlands', 'jagged_peaks', 'tropical_beach'].map((k) => biomes.findIndex((b) => b.key === k)))
/** Blocks between two places where oil shale may lie. */
const FIELD = 112
const DEEP = new Set([B.deepslate, B.duskstone, B.basalt]), ROCK = new Set([B.stone, B.granite, B.andesite, B.limestone])

export interface Field { x: number; y: number; z: number; r: number; h: number }
/** The oil shale that may reach into a square of land. */
export function fields(seed: number, x0: number, z0: number, x1: number, z1: number): Field[] {
  const out: Field[] = []
  for (let i = Math.floor((x0 - 16) / FIELD); i <= Math.floor((x1 + 16) / FIELD); i++) for (let j = Math.floor((z0 - 16) / FIELD); j <= Math.floor((z1 + 16) / FIELD); j++) {
    const r = new Rng(hash(i, j, seed ^ 0x011e)); if (!r.chance(0.8)) continue
    out.push({ x: i * FIELD + r.range(8, FIELD - 8), z: j * FIELD + r.range(8, FIELD - 8), y: r.range(62, 104), r: r.range(8, 14), h: r.range(3, 5) })
  }
  return out
}

/** Lays the newer ores into a finished column. */
export function lodes(def: WorldDef, cx: number, cz: number, c: Column, fresh: boolean) {
  const much = def.gen?.ores ?? 1; if (much <= 0) return
  const r = new Rng(hash(cx, cz, def.seed ^ 0x70de)), cover = fresh ? 3 : 16, own = new Set<number>()
  const at = (x: number, y: number, z: number) => c.chunks[y >> 5][((y & 31) << 10) | (z << 5) | x]
  const lay = (x: number, y: number, z: number, s: number, d: number) => {
    if (y < 4 || y > c.top[(z << 5) | x] - cover) return
    const q = y >> 5, v = at(x, y, z), to = v === B.stone || (fresh && ROCK.has(v)) ? s : v === B.deepslate || (fresh && DEEP.has(v)) ? d : 0; if (!to) return
    if (!own.has(q)) { own.add(q); if (uniformOf(c.chunks[q]) >= 0) c.chunks[q] = c.chunks[q].slice() }
    c.chunks[q][((y & 31) << 10) | (z << 5) | x] = to
  }
  const vein = (x: number, y: number, z: number, size: number, s: number, d: number) => {
    for (let k = 0; k < size; k++) { lay(x, y, z, s, d); const a = r.int(6); if (a === 0) x = Math.min(31, x + 1); else if (a === 1) x = Math.max(0, x - 1); else if (a === 2) z = Math.min(31, z + 1); else if (a === 3) z = Math.max(0, z - 1); else if (a === 4) y++; else y-- }
  }
  const many = (n: number) => Math.floor(n) + (r.chance(n % 1) ? 1 : 0), mid = c.biome[528]
  for (let i = many(9 * much); i > 0; i--) vein(r.int(32), Math.round(8 + (r.next() + r.next()) * 44), r.int(32), 8, B.sulfur_ore, B.deep_sulfur_ore)
  // Where lava comes close, sulfur settles.
  for (let i = 0, n = 0; i < 500 && n < 7 * much; i++) { const x = r.range(1, 30), z = r.range(1, 30), y = r.range(5, 60); if (at(x, y, z) && [at(x + 1, y, z), at(x - 1, y, z), at(x, y, z + 1), at(x, y, z - 1), at(x, y + 1, z)].some((v) => v >> 6 === B.lava >> 6)) { vein(x, y, z, 6, B.sulfur_ore, B.deep_sulfur_ore); n++ } }
  const red = RED.has(mid); for (let i = many((red ? 30 : 8) * much); i > 0; i--) vein(r.int(32), Math.round(fresh ? 90 + (r.next() + r.next()) * (red ? 70 : 40) : 60 + (r.next() + r.next()) * 34), r.int(32), red ? 11 : 8, B.bauxite_ore, B.deep_bauxite_ore)
  const X = cx * CS, Z = cz * CS
  for (const f of fields(def.seed, X, Z, X + 31, Z + 31)) for (let z = Math.max(Z, f.z - f.r); z <= Math.min(Z + 31, f.z + f.r); z++) for (let x = Math.max(X, f.x - f.r); x <= Math.min(X + 31, f.x + f.r); x++) {
    const d = Math.hypot(x - f.x, z - f.z) / f.r, wob = ((hash(x, z, 77) % 100) / 100) * 0.18; if (d + wob > 1 || !OIL.has(c.biome[((z & 31) << 5) | (x & 31)])) continue
    const h = Math.round(f.h * Math.sqrt(1 - d * d)); for (let y = f.y - h; y <= f.y + Math.floor(h / 2); y++) lay(x & 31, y, z & 31, B.oil_shale, B.oil_shale)
  }
}

/** Which squares of land hold uranium: about one in twelve, two or three side by side. */
export const hot = (seed: number, cx: number, cz: number) => hash(cx >> 1, cz >> 1, seed ^ 0x0a92) % 100 < 14 && hash(cx, cz, seed ^ 0x0a93) % 100 < 62
/** Uranium. It came with version 0.3.1, lies deep down, and most of the land has none at all. */
export function uranium(def: WorldDef, cx: number, cz: number, c: Column) {
  const much = def.gen?.ores ?? 1; if (much <= 0 || !hot(def.seed, cx, cz)) return
  const r = new Rng(hash(cx, cz, def.seed ^ 0x0a94)), own = new Set<number>()
  for (let i = Math.max(1, Math.round((5 + r.int(4)) * much)); i > 0; i--) {
    let x = r.int(32), y = 5 + r.int(34), z = r.int(32)
    for (let k = 4 + r.int(4); k > 0; k--) {
      const q = y >> 5, n = ((y & 31) << 10) | (z << 5) | x, v = c.chunks[q][n], to = y < 4 || y > c.top[(z << 5) | x] - 12 ? 0 : v === B.stone || ROCK.has(v) ? B.uranium_ore : DEEP.has(v) ? B.deep_uranium_ore : 0
      if (to) { if (!own.has(q)) { own.add(q); if (uniformOf(c.chunks[q]) >= 0) c.chunks[q] = c.chunks[q].slice() } c.chunks[q][n] = to }
      const a = r.int(6); if (a === 0) x = Math.min(31, x + 1); else if (a === 1) x = Math.max(0, x - 1); else if (a === 2) z = Math.min(31, z + 1); else if (a === 3) z = Math.max(0, z - 1); else if (a === 4) y++; else y = Math.max(4, y - 1)
    }
  }
}
