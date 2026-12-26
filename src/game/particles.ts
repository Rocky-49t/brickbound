import * as THREE from 'three'
import { defOf, DIR6 } from '../content/blocks'
import { paintTiles, tileColor, TS } from '../content/textures'
import { paintSprite } from '../content/sprites'
import type { Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import type { World } from '../engine/world'
import { flatTile, hasArt, itemInfo } from './items'

/** What a particle looks like: a bit of a block, a lick of fire, smoke, a glint, a crumb of one colour, a drop of water or a heart. */
export type Look = 'chip' | 'flame' | 'smoke' | 'spark' | 'crumb' | 'drop' | 'heart' | 'ash'
const LOOKS: Look[] = ['chip', 'flame', 'smoke', 'spark', 'crumb', 'drop', 'heart', 'ash']
/** How each kind moves: pull of the ground, drag, and how long it lasts. */
const WAY: [number, number, number, number][] = [[20, 0.4, 0.5, 0.5], [-2.5, 1.6, 0.35, 0.4], [-1.1, 2, 0.8, 0.9], [7, 1.2, 0.4, 0.5], [20, 0.4, 0.5, 0.5], [20, 0.2, 0.45, 0.4], [-1.2, 2.4, 0.9, 0.5], [0.9, 1, 3, 3]]
/** Quarters of a tile, four across, that have something painted on them. */
const full = new Map<number, number[]>()
function cells(tile: number): number[] {
  let l = full.get(tile)
  if (!l) {
    const d = paintTiles()[tile], q = TS / 4; l = []
    for (let c = 0; c < 16; c++) { let n = 0; for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) if (d[(((c >> 2) * q + y) * TS + (c & 3) * q + x) * 4 + 3] > 100) n++; if (n >= q * q * 0.6) l.push(c) }
    if (!l.length) l = [5, 6, 9, 10]
    full.set(tile, l)
  }
  return l
}
const any = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)], sway = () => (Math.random() - 0.5) * 2

export class Particles {
  /** Where a place really is; blocks of moving things are given by their place in the yard. */
  where: (x: number, y: number, z: number) => [number, number, number] = (x, y, z) => [x, y, z]
  private N = 2600
  /** Speed that new ones are given on top of their own, in blocks a second. */
  drift: [number, number, number] | null = null
  /** How much longer than usual new ones last. */
  stay = 1
  private pos = new Float32Array(this.N * 3)
  private col = new Float32Array(this.N * 4)
  /** Kind, share of its life left, a number of its own, and the tile it is cut from. */
  private look = new Float32Array(this.N * 4)
  private vel = new Float32Array(this.N * 3)
  private life = new Float32Array(this.N)
  private span = new Float32Array(this.N)
  private head = 0
  private geo = new THREE.BufferGeometry()
  private live = 0
  private pts: THREE.Points
  constructor(r: Renderer) {
    for (const [k, a, n] of [['position', this.pos, 3], ['color', this.col, 4], ['look', this.look, 4]] as [string, Float32Array, number][]) { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, b) }
    this.pts = new THREE.Points(this.geo, r.raw(S.POINT_VS, S.POINT_FS, { transparent: true, depthWrite: false })); this.pts.frustumCulled = false; this.pts.renderOrder = 12; r.root.add(this.pts)
  }
  /** `up` and `side` are speeds, `size` is in blocks and `light` above 1 glows. */
  emit(x: number, y: number, z: number, rgb: number[], n: number, spread = 0.4, up = 3, size = 0.13, light = 1, side = 3, kind: Look = light >= 1.4 ? 'spark' : 'crumb', tile = 0) {
    ;[x, y, z] = this.where(x, y, z)
    const l = LOOKS.indexOf(kind), w = WAY[l], c = kind === 'chip' ? cells(tile) : null
    for (let i = 0; i < n; i++) {
      const k = this.head; this.head = (this.head + 1) % this.N
      const t = (kind === 'chip' ? 0.85 + Math.random() * 0.3 : 0.75 + Math.random() * 0.4) * light, lin = (v: number) => (v / 255) ** 2.2 * t
      this.pos.set([x + sway() * spread, y + sway() * spread, z + sway() * spread], k * 3); const D = this.drift; this.vel.set([sway() * side + (D ? D[0] : 0), up * (0.4 + Math.random()) + (D ? D[1] : 0), sway() * side + (D ? D[2] : 0)], k * 3)
      this.col.set(c ? [t, t, t, size * (0.6 + Math.random() * 0.8)] : [lin(rgb[0]), lin(rgb[1]), lin(rgb[2]), size * (0.6 + Math.random() * 0.8)], k * 4)
      this.look.set([l, 1, (c ? any(c) : 0) + Math.random() * 0.999, tile], k * 4); this.life[k] = this.span[k] = (w[2] + Math.random() * w[3]) * this.stay
    }
    this.live = Math.max(this.live, (w[2] + w[3]) * this.stay + 0.1)
  }
  /** A lick of fire, now and then with a spark or a wisp of smoke. */
  flame(x: number, y: number, z: number, r: number) { const k = Math.random(); if (k < 0.72) this.emit(x, y, z, [255, 170, 60], 1, r, 1.1, 0.2, 2, 0.35, 'flame'); else if (k < 0.86) this.emit(x, y, z, [255, 190, 80], 1, r, 2.6, 0.06, 2.6, 1.2, 'spark'); else this.smoke(x, y + 0.2, z, 1, r, 0.2) }
  /** Smoke that drifts up and thins out. `tone` runs from soot to steam. */
  smoke(x: number, y: number, z: number, n: number, spread: number, tone = 0.35, size = 0.22, light = 1, up = 1.1) { const v = 40 + tone * 200; this.emit(x, y, z, [v, v, v * 1.02], n, spread, up, size, light, 0.5, 'smoke') }
  /** Bits flying off the face being dug into. */
  chip(x: number, y: number, z: number, dir: number, s: number, light: number) { const n = DIR6[dir], d = defOf(s); this.emit(x + 0.5 + n[0] * 0.55, y + 0.5 + n[1] * 0.55, z + 0.5 + n[2] * 0.55, [], 2, 0.32, 1.4, 0.085, light, 3, 'chip', dir === 2 ? d.top : d.side) }
  /** Bits of a broken block, `n` blocks wide. */
  block(x: number, y: number, z: number, s: number, light: number, n = 1) { const k = Math.sqrt(n); this.emit(x + n / 2, y + n / 2, z + n / 2, [], n < 1 ? 8 : 16 * n, 0.4 * n, 3.4 * k, 0.15 * k, light, 3 * k, 'chip', defOf(s).side) }
  /** Crumbs of what is being eaten, in its own colours. */
  crumbs(x: number, y: number, z: number, id: string, n: number) {
    const i = itemInfo(id), t = i ? flatTile(i) : -1, px = i && (t >= 0 ? paintTiles()[t] : hasArt(id) ? paintSprite(id) : null)
    for (let k = 0; k < n; k++) {
      let c = [205, 150, 90]
      if (px) for (let q = 0; q < 24; q++) { const o = Math.floor(Math.random() * 256) * 4; if (px[o + 3] > 120 && px[o] + px[o + 1] + px[o + 2] > 150) { c = [px[o], px[o + 1], px[o + 2]]; break } }
      this.emit(x, y, z, c, 1, 0.05, 1, 0.055)
    }
  }
  /** An explosion `p` blocks strong. */
  blast(x: number, y: number, z: number, p: number) {
    const r = p * 0.42
    this.emit(x, y, z, [255, 200, 110], 22, 0.5 * r, 3, 0.9, 2.6, 3 * r, 'flame'); this.emit(x, y, z, [255, 210, 120], 34, 0.6 * r, 7, 0.09, 3, 6 * r, 'spark')
    this.emit(x, y, z, [92, 86, 84], 26, 1.2 * r, 2.4, 0.8, 1, 3 * r, 'smoke'); this.emit(x, y, z, [190, 186, 182], 14, 1.5 * r, 1.4, 0.6, 1, 4 * r, 'smoke')
  }
  /** The average colour of a block, for things that have to match it. */
  tone(s: number) { return tileColor(defOf(s).side) }
  update(dt: number, w: World) {
    this.pts.visible = this.live > 0
    if (this.live <= 0) return
    this.live -= dt
    const { pos, vel, life, look } = this
    for (let i = 0; i < this.N; i++) {
      if (life[i] <= 0) continue
      life[i] -= dt
      if (life[i] <= 0) { this.col[i * 4 + 3] = 0; continue }
      const [g, drag] = WAY[look[i * 4]], a = i * 3, slow = Math.max(0, 1 - drag * dt)
      look[i * 4 + 1] = life[i] / this.span[i]
      vel[a + 1] -= g * dt; vel[a] *= slow; vel[a + 2] *= slow; if (g < 10) vel[a + 1] *= slow
      const y = pos[a + 1] + vel[a + 1] * dt
      if (solid(w, pos[a], y, pos[a + 2])) { vel[a + 1] = 0; vel[a] *= 0.7; vel[a + 2] *= 0.7 } else pos[a + 1] = y
      const x = pos[a] + vel[a] * dt, z = pos[a + 2] + vel[a + 2] * dt
      if (solid(w, x, pos[a + 1] + 0.02, z)) vel[a] = vel[a + 2] = 0; else { pos[a] = x; pos[a + 2] = z }
    }
    for (const k of ['position', 'color', 'look']) this.geo.attributes[k].needsUpdate = true
  }
}
const solid = (w: World, x: number, y: number, z: number) => { const s = w.get(Math.floor(x), Math.floor(y), Math.floor(z)); return s && defOf(s).solid }
