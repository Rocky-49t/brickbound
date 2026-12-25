import { defOf, SOLID } from '../content/blocks'
import { shapeAt } from '../engine/physics'
import type { World } from '../engine/world'

/** How well tyres hold on to a ground, and how much it holds them back. */
const GRIP: Record<string, [number, number]> = { stone: [1, 0], brick: [1, 0], deep: [1, 0], metal: [0.8, 0], wood: [0.95, 0], grass: [0.8, 0.35], dirt: [0.8, 0.35], gravel: [0.75, 0.4], sand: [0.65, 0.9], mud: [0.5, 1.3], snow: [0.45, 0.8], glass: [0.7, 0], crystal: [0.7, 0], cloth: [0.9, 0.5], ceramic: [0.95, 0], leaves: [0.6, 1], plant: [0.7, 0.4] }
const SLICK = new Set(['ice', 'packed_ice', 'blue_ice'])
export function grip(s: number): [number, number] { const d = defOf(s); if (SLICK.has(d.key)) return [0.13, 0]; if (d.key === 'asphalt' || d.key.startsWith('asphalt')) return [1.1, 0]; return GRIP[d.sound] ?? [0.9, 0.1] }

/** How high whatever a point lies buried in goes on above it, up to `most` blocks. */
export function heightAt(w: World, x: number, y: number, z: number, most: number): number {
  const X = Math.floor(x), Z = Math.floor(z); let Y = Math.floor(y); while (Y - y < most && SOLID[w.get(X, Y, Z)]) Y++
  const s = w.get(X, Y - 1, Z); let top = 0; for (const b of shapeAt(w, X, Y - 1, Z, s, true)) top = Math.max(top, b[4] / 16); return Math.max(y, Y - 1 + top)
}
/** The top of the ground below a point, down to `down` blocks, or null. Looks no higher than the point itself. */
export function floorAt(w: World, x: number, y: number, z: number, down: number): [number, number] | null {
  const X = Math.floor(x), Z = Math.floor(z); if (!w.has(X, Z)) return null
  for (let Y = Math.floor(y); Y >= Math.floor(y - down) - 1 && Y >= 0; Y--) {
    const s = w.get(X, Y, Z); if (!SOLID[s]) continue
    let top = -1; const fx = (x - X) * 16, fz = (z - Z) * 16
    for (const b of shapeAt(w, X, Y, Z, s, true)) if (fx >= b[0] - 0.5 && fx <= b[3] + 0.5 && fz >= b[2] - 0.5 && fz <= b[5] + 0.5) top = Math.max(top, b[4] / 16)
    if (top >= 0 && Y + top <= y + 0.001) return Y + top >= y - down ? [Y + top, s] : null
    if (top >= 0 && Y + top > y) return [y, s] // buried
  }
  return null
}
