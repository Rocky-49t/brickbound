import { CLOTH, ENAMEL, tiles } from './blocks'
import { machineTiles, NEW_ORES } from './machinetex'
import { TONES } from './woods'

// Every texture is drawn here in code: 16×16 pixels, row 0 at the top.
export type RGB = [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]

export class Tex {
  d: Uint8ClampedArray
  private seed: number
  constructor(public w: number, public h: number, name: string) {
    this.d = new Uint8ClampedArray(w * h * 4)
    let s = 2166136261
    for (const c of name) s = Math.imul(s ^ c.charCodeAt(0), 16777619)
    this.seed = s >>> 0
  }
  r = () => { let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  ri = (n: number) => Math.floor(this.r() * n)
  set(x: number, y: number, c: RGB, a = 255) {
    x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h
    const i = (y * this.w + x) * 4
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a
  }
  get(x: number, y: number): RGB { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; const i = (y * this.w + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]] }
  each(f: (x: number, y: number) => RGB | [RGB, number]) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = f(x, y); if (Array.isArray(c[0])) this.set(x, y, c[0], c[1] as number); else this.set(x, y, c as RGB) }
  }
  /** Tileable value noise, 0–1. */
  noise(cell: number) {
    const n = Math.round(this.w / cell), g = Array.from({ length: n * n }, this.r)
    const sm = (t: number) => t * t * (3 - 2 * t)
    return (x: number, y: number) => {
      const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), u = sm(fx - x0), v = sm(fy - y0)
      const at = (i: number, j: number) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)]
      return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v
    }
  }
  shade(x: number, y: number, k: number) { this.set(x, y, mul(this.get(x, y), k)) }
}

/** How a texture is drawn. Those made by a family of recipes say which, so that another pack can draw the same material its own way. */
export type Recipe = ((t: Tex) => void) & { kind?: string; args?: any[] }
const kind = <A extends any[]>(name: string, f: (...a: A) => (t: Tex) => void) => (...a: A): Recipe => Object.assign(f(...a), { kind: name, args: a })
/** Picks from a small palette, which keeps things looking like pixel art rather than static. */
const pal = (cs: string[]) => { const p = cs.map(hex); return (t: number) => p[Math.max(0, Math.min(p.length - 1, Math.floor(t * p.length)))] }

const speckle = kind('speckle', (cs: string[], blob = 4, grit = 0.45) => (t: Tex) => {
  const n = t.noise(blob), p = pal(cs)
  t.each((x, y) => p(n(x, y) * (1 - grit) + t.r() * grit))
})
const planks = kind('planks', (cs: string[]) => (t: Tex) => {
  const p = pal(cs)
  for (let row = 0; row < 4; row++) {
    const base = 0.35 + t.r() * 0.35, joint = (row * 7 + 3) % 16, len = [0, 0, 0, 0].map(() => t.r())
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
      let v = base + (len[y] - 0.5) * 0.35 + (t.r() - 0.5) * 0.22
      if (y === 0) v += 0.18
      if (y === 3) v = 0.02
      if (x === joint) v = 0.02
      t.set(x, row * 4 + y, p(v))
    }
  }
})
const bark = kind('bark', (cs: string[], marks?: string) => (t: Tex) => {
  const p = pal(cs), col = Array.from({ length: 16 }, t.r)
  t.each((x, y) => { const j = Math.floor(y / 5 + col[x] * 3); return p((col[x] * 0.6 + ((j * 7 + x * 3) % 5) / 5 * 0.25 + t.r() * 0.2)) })
  if (marks) for (let i = 0; i < 6; i++) { const x = t.ri(16), y = t.ri(16), l = 2 + t.ri(4); for (let k = 0; k < l; k++) t.set(x + k, y, hex(marks)) }
})
const rings = kind('rings', (inner: string[], rim: string) => (t: Tex) => {
  const p = pal(inner)
  t.each((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), e = Math.hypot(x - 7.5, y - 7.5)
    if (d > 7) return mul(hex(rim), 0.85 + t.r() * 0.3)
    return p((Math.floor(d * 0.5 + e * 0.5) % 2 ? 0.7 : 0.25) + (t.r() - 0.5) * 0.25)
  })
})
const leaves = kind('leaves', (cs: string[]) => (t: Tex) => {
  const n = t.noise(4), p = pal(cs)
  t.each((x, y) => { const v = n(x, y) * 0.5 + t.r() * 0.6; return v < 0.26 ? mul(hex(cs[0]), 0.55) : p(v - 0.1) })
})
/** Brick courses with lit top edges and shaded bottoms. */
const bricks = kind('bricks', (cs: string[], mortar: string, w = 8, h = 4, bevel = 0.1) => (t: Tex) => {
  const p = pal(cs), m = hex(mortar), tone = new Map<string, number>()
  t.each((x, y) => {
    const row = Math.floor(y / h), ox = (x + (row % 2 ? w / 2 : 0)) % 16, yy = y % h, xx = ox % w
    if (yy === h - 1 || xx === w - 1) return mul(m, 0.93 + t.r() * 0.14)
    const k = `${row},${Math.floor(ox / w)}`
    if (!tone.has(k)) tone.set(k, 0.25 + t.r() * 0.5)
    const c = p(tone.get(k)! + (t.r() - 0.5) * 0.3)
    return mul(c, yy === 0 || xx === 0 ? 1 + bevel : yy === h - 2 ? 1 - bevel : 1)
  })
})
const cobbles = kind('cobbles', (cs: string[], gap: string) => (t: Tex) => {
  const pts = Array.from({ length: 11 }, () => [t.r() * 16, t.r() * 16, t.r()]), p = pal(cs)
  t.each((x, y) => {
    let a = 99, b = 99, id = pts[0]
    let dy = 0
    for (const q of pts) for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
      const d = Math.hypot(x - q[0] - ox, (y - q[1] - oy) * 1.15)
      if (d < a) { b = a; a = d; id = q; dy = y - q[1] - oy } else if (d < b) b = d
    }
    if (b - a < 0.9) return mul(hex(gap), 0.9 + t.r() * 0.2)
    return p(0.35 + id[2] * 0.3 - dy * 0.07 + (t.r() - 0.5) * 0.15)
  })
})
/** Broken, overlapping sheets with short cracks between them. */
const sheets = (cs: string[], cracks = 15, deep = 0.42) => (t: Tex) => {
  const p = pal(cs), n = t.noise(6), v = new Float32Array(256)
  for (let i = 0; i < 256; i++) v[i] = 0.34 + n(i & 15, i >> 4) * 0.4 + t.r() * 0.16
  for (let k = 0; k < cracks; k++) { const y = Math.floor(t.r() * 16), x0 = Math.floor(t.r() * 16), len = 3 + Math.floor(t.r() * 5), step = t.r() < 0.5 ? 1 : -1; for (let i = 0; i < len; i++) { const Y = (y + (i > len / 2 ? step : 0) + 16) % 16, X = (x0 + i) % 16; v[Y * 16 + X] -= deep; v[((Y + 1) % 16) * 16 + X] += deep * 0.38 } }
  t.each((x, y) => p(Math.min(0.99, Math.max(0, v[y * 16 + x]))))
}
const overlay = kind('overlay', (base: (t: Tex) => void, cs: string[], amount: number) => (t: Tex) => {
  base(t); const n = t.noise(4), p = pal(cs)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (n(x, y) + t.r() * 0.25 > 1 - amount) t.set(x, y, p(t.r()))
})
const plate = kind('plate', (c: string, rivets = true) => (t: Tex) => {
  const b = hex(c), n = t.noise(8)
  t.each((x, y) => mul(b, 0.94 + n(x, y) * 0.1 + (y % 2) * 0.015 + (t.r() - 0.5) * 0.03))
  for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.14); t.shade(0, i, 1.1); t.shade(i, 15, 0.76); t.shade(15, i, 0.8) }
  if (rivets) for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) { t.set(x, y, mul(b, 1.25)); t.shade(x, y + 1, 0.7) }
})
const flat = kind('flat', (c: string) => (t: Tex) => {
  const b = hex(c), n = t.noise(8)
  t.each((x, y) => mul(b, 0.985 + n(x, y) * 0.03))
  for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.05); t.shade(0, i, 1.035); t.shade(i, 15, 0.92); t.shade(15, i, 0.945) }
})
const glassTex = kind('glassTex', (c: string, a: number, edge = 210) => (t: Tex) => {
  const b = hex(c)
  t.each((x, y) => {
    const rim = x === 0 || y === 0 || x === 15 || y === 15
    if (rim) return [mix(b, [255, 255, 255], 0.35), edge]
    const g = x + y
    return [mix(b, [255, 255, 255], g === 9 || g === 10 || g === 14 ? 0.4 : 0), g === 9 || g === 10 || g === 14 ? a + 45 : a]
  })
})
const lightTex = kind('lightTex', (core: string, edge: string, frame?: string) => (t: Tex) => {
  t.each((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) / 7.5
    if (frame && d > 0.93) return hex(frame)
    return mul(mix(hex(core), hex(edge), d * d + (t.r() - 0.5) * 0.08), 1)
  })
})
const flower = kind('flower', (petal: string, heart: string, kind: number) => (t: Tex) => {
  const g = pal(['#3f7a35', '#58994a', '#6fb159'])
  t.each(() => [hex(petal), 0])
  for (let y = 8; y < 16; y++) t.set(7, y, g(t.r()))
  t.set(6, 12, g(0.6)); t.set(5, 11, g(0.9)); t.set(8, 13, g(0.5)); t.set(9, 12, g(0.9))
  const P = hex(petal), H = hex(heart)
  if (kind === 1) for (const [x, y] of [[7, 4], [6, 5], [8, 5], [7, 6], [5, 7], [6, 7], [9, 7], [8, 7], [7, 8], [7, 5]]) t.set(x, y, mul(P, 0.85 + t.r() * 0.3))
  else { for (let y = 3; y < 10; y++) for (let x = 4; x < 11; x++) { const d = Math.hypot(x - 7, y - 6); if (d < 3.3 && (kind === 0 || (x - 7) * (y - 6) === 0 || Math.abs(x - 7) === Math.abs(y - 6))) t.set(x, y, mul(P, d > 2.4 ? 0.82 : 1.02)) } t.set(7, 6, H); t.set(7, 5, H); t.set(6, 6, H) }
})
const woodDoor = kind('woodDoor', (cs: string[], metal = false) => (t: Tex) => {
  const p = pal(cs), W = t.w, H = t.h, dark = p(0)
  const n = Array.from({ length: W }, t.r)
  t.each((x, y) => p(0.45 + (n[x] - 0.5) * 0.3 + (t.r() - 0.5) * 0.18))
  const rect = (x0: number, y0: number, x1: number, y1: number, glass: boolean) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const e = x === x0 || y === y0, f = x === x1 || y === y1
      if (e) t.set(x, y, dark); else if (f) t.set(x, y, mul(p(0.95), 1.08))
      else if (glass) t.set(x, y, [150, 200, 225], 0)
      else t.set(x, y, mul(p(0.35), 0.95 + t.r() * 0.08))
    }
  }
  if (H > W) { for (const ox of [0, 16]) { rect(ox + 3, 4, ox + 12, 15, true); rect(ox + 3, 19, ox + 12, 36, false); rect(ox + 3, 41, ox + 12, 58, false); for (let y = 4; y <= 15; y++) t.set(ox + 7, y, p(0.6)); for (let x = 3; x <= 12; x++) t.set(ox + x, 10, p(0.6)) } }
  else for (const ox of [0, 16]) for (const oy of [3, 18]) rect(ox + 3, oy, ox + 12, oy + 11, metal)
  const knob: RGB = metal ? [60, 66, 74] : [226, 184, 88]
  if (H > W) for (const x of [14, 17]) { t.set(x, 38, knob); t.set(x, 39, mul(knob, 0.8)); t.set(x, 37, mul(knob, 1.15)) }
  for (let y = 0; y < H; y++) { t.shade(0, y, 0.75); t.shade(W - 1, y, 0.75); t.shade(15, y, 0.7); t.shade(16, y, 1.1) }
})

/** Noise that comes round again after `w` steps across and `h` steps up. */
function weave(name: string, w: number, h: number) {
  const r = new Tex(1, 1, name).r, g = Array.from({ length: w * h }, r), sm = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j), at = (a: number, b: number) => g[(((b % h) + h) % h) * w + (((a % w) + w) % w)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v }
}
const sparks = [weave('flame a', 5, 8), weave('flame b', 9, 16), weave('flame c', 3, 8)]
/**
 * How hot a flame is at a place in its picture, below 0 where there is none. `x` runs across and `y` up, both 0 to 1, and
 * `t` is the time, after 1 of which it has come back to where it was. A narrow flame stands alone, a wide one is part of a blaze.
 */
export function heat(x: number, y: number, t: number, narrow: boolean): number {
  const [a, b, c] = sparks, w = x + (c(x * 3, y * 2 - t * 8) - 0.5) * 0.4 * y, m = Math.abs(w - 0.5) * 2
  const tall = narrow ? 0.94 * (1 - m * m * 1.25) + (c(w * 3 + 0.4, t * 8) - 0.5) * 0.24 : 0.14 + 0.5 * c(w * 3, t * 8) + 0.42 * a(w * 5 + 0.5, t * 8 + 3)
  if (tall <= 0) return -1
  const up = y / Math.min(0.97, tall)
  return 0.86 - up * 0.92 + (a(w * 5, y * 4 - t * 8) - 0.5) * (0.35 + up * 0.7) + (b(w * 9, y * 8 - t * 16) - 0.5) * 0.36 * (0.5 + up) - up * up * 0.14
}
const flame = (i: number, narrow: boolean): Recipe => (t) => t.each((x, y) => { const h = heat((x + 0.5) / 16, (15.5 - y) / 16, i / 8, narrow); return [hex(h > 0.74 ? '#fff6c4' : h > 0.52 ? '#ffdc5e' : h > 0.33 ? '#ffad30' : h > 0.15 ? '#fb7a1e' : '#dd4a14'), h > 0.02 ? 255 : 0] })

const { oak: OAK, birch: BIRCH, walnut: WALNUT, pine: PINE, kapok: KAPOK, acacia: ACACIA, redwood: REDWOOD, maple: MAPLE, cherry: CHERRY, palm: PALM } = TONES
const STONE = ['#74787f', '#80848b', '#8b8f95', '#969a9f']
const GRASS = ['#4a8534', '#57953e', '#64a449', '#74b557']
const DIRT = ['#6a4629', '#7b5432', '#8a613c', '#997049']
const SLATE = ['#3e4550', '#47505c', '#515a67', '#5c6673']
const MOSS = ['#4a7434', '#5b8a3f', '#6d9c4a']

const DEEP = ['#33353c', '#3d3f47', '#484a53', '#54565f']
const DUSK = ['#565a62', '#61656d', '#6b6f77', '#777b83']
const LIME = ['#c9c0a8', '#d5cdb6', '#dfd8c4', '#e8e2d1']
const REDSAND = ['#a55a2b', '#b56835', '#c27640', '#cd854f']
/** Alpha that marks pixels coloured by the climate. */
const TINTED = 153
const clear = (t: Tex, c: string) => t.each(() => [hex(c), 0])
/** Lumps of mineral set in rock, lit from the top left. */
const ore = kind('ore', (rock: string[], cs: string[], shape: 0 | 1 | 2 = 0) => (t: Tex) => {
  speckle(rock, 4, 0.35)(t)
  const [d, m, l, h] = cs.map(hex)
  const spots = shape === 2 ? [[3, 3], [10, 2], [6, 7], [12, 9], [3, 11], [9, 13]] : [[2, 3], [9, 2], [6, 7], [12, 8], [2, 11], [9, 12]]
  for (const [x0, y0] of spots) {
    const x = x0 + t.ri(2), y = y0 + t.ri(2)
    if (shape === 1) { // cut gems
      t.set(x + 1, y, l); t.set(x, y + 1, h); t.set(x + 1, y + 1, l); t.set(x + 2, y + 1, m); t.set(x + 1, y + 2, m); t.set(x + 2, y + 2, d); t.shade(x + 3, y + 2, 0.75); t.shade(x + 2, y + 3, 0.7)
    } else if (shape === 2) { for (const [a, b, c] of [[0, 0, l], [1, 0, h], [1, 1, m], [2, 1, l], [2, 2, d]] as [number, number, RGB][]) t.set(x + a, y + b, c); t.shade(x, y + 1, 0.72); t.shade(x + 1, y + 2, 0.72) }
    else { t.set(x, y, l); t.set(x + 1, y, h); t.set(x + 2, y, l); t.set(x, y + 1, m); t.set(x + 1, y + 1, l); t.set(x + 2, y + 1, d); if (t.r() > 0.35) { t.set(x + 1, y + 2, m); t.set(x + 2, y + 2, d) } t.shade(x + 3, y + 1, 0.72); t.shade(x, y + 2, 0.72); t.shade(x + 1, y + 3, 0.75) }
  }
})
/** Cut crystal faces for mineral blocks. */
const gemBlock = kind('gemBlock', (cs: string[]) => (t: Tex) => {
  const [d, m, l, h] = cs.map(hex)
  t.each((x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); if (e === 0) return x + y < 15 ? l : d; const k = (x + y * 2) % 11, q = (x * 2 - y + 32) % 13; return mix(k < 4 ? l : k < 8 ? m : mix(m, d, 0.4), h, q === 3 || (q === 4 && k < 3) ? 0.7 : 0) })
})
/** Blades leaning out of the ground; `top` draws the upper half of a two-block plant. */
const blades = kind('blades', (cs: string[], n: number, hmin: number, hmax: number, top = false) => (t: Tex) => {
  clear(t, cs[1]); const p = pal(cs)
  for (let i = 0; i < n; i++) { const x = 1.5 + (i / Math.max(1, n - 1)) * 13 + (t.r() - 0.5) * 2, h = hmin + t.r() * (hmax - hmin), lean = (t.r() - 0.5) * 0.7; for (let y = 0; y < h; y++) { const xx = Math.round(x + lean * y * y * 0.05); if (xx >= 0 && xx < 16) t.set(xx, 15 - y, p((top ? 0.4 : 0) + (y / h) * (top ? 0.6 : 0.85))) } }
})
const fronds = kind('fronds', (cs: string[], n: number, h0: number) => (t: Tex) => {
  clear(t, cs[1]); const p = pal(cs)
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, y0 = 15 - Math.floor((i / n) * h0), len = 3 + Math.round((1 - i / n) * 4)
    for (let k = 0; k <= len; k++) { const x = 7 + (side > 0 ? 1 : 0) + side * k, y = y0 - Math.round(k * 0.55); if (x >= 0 && x < 16) { t.set(x, y, p(0.4 + k / len * 0.5)); if (k % 2 && y < 15) t.set(x, y + 1, p(0.15)) } }
  }
  for (let y = 15 - h0; y < 16; y++) t.set(7, y, p(0.1 + t.r() * 0.3))
})
const stemmed = kind('stemmed', (draw: (t: Tex, g: (v: number) => RGB) => void, stem = 9) => (t: Tex) => {
  clear(t, '#5a8a3c'); const g = pal(['#3c7030', '#4f8a3e', '#69a752'])
  for (let y = 16 - stem; y < 16; y++) t.set(7, y, g(t.r()))
  draw(t, g)
})
const dots = (t: Tex, c: string, ps: number[][], v = 0.15) => { const b = hex(c); for (const [x, y] of ps) t.set(x, y, mul(b, 1 - v + t.r() * v * 2)) }
const sapling = kind('sapling', (leaf: string[], trunk: string, shape: 0 | 1 | 2 = 0) => (t: Tex) => {
  clear(t, leaf[1]); const p = pal(leaf), b = hex(trunk)
  for (let y = 9; y < 16; y++) { t.set(7, y, mul(b, 0.85 + t.r() * 0.3)); if (y > 12) t.set(8, y, mul(b, 0.7)) }
  t.each((x, y) => {
    const [r, g, bl] = t.get(x, y), a = t.d[(y * 16 + x) * 4 + 3], w = shape === 1 ? Math.floor((y - 1) * 0.55) - (y % 3 === 0 ? 1 : 0) : 0
    const on = shape === 0 ? Math.hypot((x - 7.5) * 0.95, y - 6) < 5 + (t.r() - 0.5) * 1.6 : shape === 1 ? y > 0 && y < 13 && Math.abs(x - 7.5) <= w + 0.5 : y > 2 && y < 9 && Math.abs(Math.abs(x - 7.5) * 0.7 - (y - 3)) < 1.5
    return on && t.r() > 0.1 ? [p((13 - y) / 13 * 0.6 + t.r() * 0.45), 255] : [[r, g, bl], a]
  })
})
const crop = (i: number, n: number, draw: (t: Tex, k: number) => void) => (t: Tex) => { clear(t, '#6a9a3c'); draw(t, (i + 1) / n) }
const leafy = (cs: string[], k: number, t: Tex) => { const p = pal(cs); for (let i = 0; i < 10; i++) { const x = 1 + ((i * 5) % 14) + t.ri(2), h = 2 + k * 9 * (0.6 + t.r() * 0.5), l = t.r() - 0.5; for (let y = 0; y < h; y++) t.set(Math.round(x + l * y * 0.7), 15 - y, p(y / h)) } }
const wheat = (i: number) => crop(i, 8, (t, k) => {
  const g = pal(i > 6 ? ['#8f6f26', '#b8922f', '#d6b043'] : i > 4 ? ['#6f7a2a', '#96993a', '#bdb04b'] : ['#33741f', '#4b922e', '#6db044']), h = 3 + k * 12
  for (let x = 1; x < 16; x += 2) { const hh = h - t.r() * 2.5; for (let y = 0; y < hh; y++) { t.set(x, 15 - y, g(y / hh)); if (i > 4 && y > hh - 6 && y % 2) t.set(x + (y % 4 > 1 ? 1 : -1), 15 - y, g(0.9)) } }
})
const melonSide = kind('melonSide', (cs: string[], ribs: number) => (t: Tex) => { const p = pal(cs); t.each((x, y) => { const k = Math.abs(((x + 0.5) % ribs) / ribs - 0.5) * 2, w = Math.sin(y * 1.1 + Math.floor(x / ribs) * 2) * 0.12; return p(0.95 - k * 0.8 + w + (t.r() - 0.5) * 0.18) }) })
/** Small plank door, 16×32, cut into a lower and an upper tile. */
const smallDoor = kind('smallDoor', (cs: string[], metal: boolean) => (t: Tex) => {
  const p = pal(cs), n = Array.from({ length: 16 }, t.r)
  t.each((x, y) => p(0.45 + (n[x] - 0.5) * 0.3 + (t.r() - 0.5) * 0.18))
  const rect = (x0: number, y0: number, x1: number, y1: number, glass: boolean) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (x === x0 || y === y0) t.set(x, y, p(0)); else if (x === x1 || y === y1) t.set(x, y, mul(p(0.95), 1.08)); else if (glass) t.set(x, y, [150, 200, 225], 0); else t.set(x, y, mul(p(0.3), 0.95 + t.r() * 0.1)) } }
  for (const x of [2, 8]) { rect(x, 2, x + 5, 6, true); rect(x, 8, x + 5, 12, true); rect(x, 17, x + 5, 22, false); rect(x, 24, x + 5, 29, false) }
  if (metal) for (const [x, y] of [[1, 1], [14, 1], [1, 30], [14, 30], [1, 14], [14, 14]]) t.set(x, y, mul(p(0.9), 1.15))
  const k: RGB = metal ? [60, 66, 74] : [226, 184, 88]
  t.set(13, 15, mul(k, 1.15)); t.set(13, 16, k); t.set(13, 17, mul(k, 0.75))
  for (let y = 0; y < 32; y++) { t.shade(0, y, 0.78); t.shade(15, y, 0.74) }
  for (let x = 0; x < 16; x++) { t.shade(x, 0, 1.1); t.shade(x, 31, 0.72) }
})
const hatch = kind('hatch', (cs: string[], metal: boolean) => (t: Tex) => {
  planks(cs)(t); const p = pal(cs)
  for (let i = 0; i < 16; i++) { for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, p(0.8)); if (i > 0 && i < 15) { t.shade(i, 1, 0.65); t.shade(1, i, 0.65) } }
  if (!metal) for (const [x, y] of [[3, 3], [9, 3], [3, 9], [9, 9]]) for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) t.set(x + a, y + b, a === 0 || b === 0 ? p(0) : [150, 200, 225], a === 0 || b === 0 ? 255 : 0)
  const k: RGB = metal ? [50, 54, 60] : [96, 92, 90]; for (const y of [3, 11]) { t.set(1, y, k); t.set(2, y, k); t.set(1, y + 1, mul(k, 0.7)); t.set(2, y + 1, mul(k, 0.7)) }
})
const furnace = kind('furnace', (front: number) => (t: Tex) => {
  cobbles(['#5d6066', '#6f7278', '#808389', '#90939a'], '#4a4d53')(t)
  for (let i = 0; i < 16; i++) { t.set(i, 0, mul([128, 131, 137], 0.95 + t.r() * 0.1)); t.set(i, 15, mul([74, 77, 83], 0.95 + t.r() * 0.1)) }
  if (!front) return
  for (let x = 3; x < 13; x++) t.set(x, 5, [58, 60, 66])
  for (let y = 7; y < 14; y++) for (let x = 3; x < 13; x++) {
    if (y === 7 && (x === 3 || x === 12)) continue
    const e = x === 3 || x === 12 || y === 7
    t.set(x, y, e ? [48, 50, 55] : front === 1 ? [26, 26, 29] : (13 - y) < 2 + ((x * 7) % 4) ? hex((13 - y) < 1 + ((x * 5) % 3) ? '#ffe28a' : '#ff9a2e') : [92, 34, 18])
  }
})
const ENDWOOD: [string, string[], string[], string[]][] = [ // name, planks, bark, leaves
  ['pine', PINE, ['#3a2819', '#4a3423', '#5a412d', '#694e37'], ['#1d4a30', '#27593a', '#336a46', '#417d54']],
  ['kapok', KAPOK, ['#51483a', '#625847', '#736855', '#847863'], ['#23601f', '#2f7429', '#3d8a34', '#4fa143']],
  ['acacia', ACACIA, ['#5a5148', '#6a6056', '#7a7065', '#8a8074'], ['#5d8230', '#6d943a', '#7fa646', '#92b955']],
  ['redwood', REDWOOD, ['#4a261b', '#5e3224', '#733f2e', '#884c38'], ['#24522f', '#2f633a', '#3c7547', '#4a8855']],
  ['maple', MAPLE, ['#5b4f45', '#6c5f53', '#7c6f62', '#8d8072'], ['#a8301c', '#c44322', '#d95a2b', '#eb7839']],
  ['cherry', CHERRY, ['#3e2430', '#50303d', '#623d4b', '#744b59'], ['#d978a4', '#e892b8', '#f3adc9', '#fbc9dc']],
  ['palm', PALM, ['#7a6443', '#8f7751', '#a48a60', '#b79d72'], ['#4a7f2a', '#5b9334', '#6fa841', '#86bd52']],
]

const R: Record<string, Recipe> = {
  air: () => {},
  grass_top: (t) => { speckle(GRASS, 4, 0.55)(t); for (let i = 3; i < 1024; i += 4) t.d[i] = TINTED },
  grass_side: (t) => { speckle(DIRT, 4, 0.55)(t); const p = pal(GRASS); for (let x = 0; x < 16; x++) { const h = 3 + t.ri(3); for (let y = 0; y < h; y++) t.set(x, y, p(y === h - 1 ? 0.05 : t.r()), TINTED) } },
  dirt: speckle(DIRT, 4, 0.55),
  path: overlay(speckle(['#957a52', '#a58a5f', '#b3986b'], 4, 0.6), ['#84693f', '#c0a77b'], 0.22),
  moss: speckle(['#466f31', '#54823b', '#639446', '#74a653'], 3.2, 0.5),
  sand: speckle(['#dcc88f', '#e4d29c', '#eadbaa', '#f0e3b8'], 8, 0.6),
  redsand: speckle(['#b9703c', '#c47d47', '#ce8a53', '#d79860'], 8, 0.6),
  gravel: cobbles(['#77736f', '#8b8681', '#9d9892', '#aea8a0'], '#66625f'),
  clay: speckle(['#9aa3b3', '#a3acbb', '#abb4c2'], 8, 0.4),
  snow: speckle(['#e6eef6', '#eff5fa', '#f8fbfd'], 8, 0.35),
  ice: (t) => { const n = t.noise(8); t.each((x, y) => [mix([140, 190, 235], [205, 232, 250], n(x, y)), 200]); for (let i = 0; i < 9; i++) { t.set(3 + i, 11 - i, [235, 246, 255], 230); if (i < 5) t.set(9 + i, 13 - i, [235, 246, 255], 230) } },
  water: (t) => { const n = t.noise(4); t.each((x, y) => [mix([38, 98, 176], [84, 150, 214], n(x, y) * 0.8 + t.r() * 0.1), 165]) },
  tuft: (t) => { t.each(() => [hex(GRASS[1]), 0]); const p = pal(['#4a8a38', '#5fa446', '#7cbd5a']); for (let i = 0; i < 9; i++) { let x = 2 + t.ri(12); const h = 5 + t.ri(8), lean = t.r() - 0.5; for (let y = 0; y < h; y++) t.set(Math.round(x + lean * y * 0.6), 15 - y, p(y / h)) } },
  poppy: flower('#ef5f50', '#40281f', 0), bluebell: flower('#6f86ee', '#e8e0a0', 1), daisy: flower('#f7f7ef', '#f0bd35', 2),
  oak_log: bark(['#4b3520', '#5b4229', '#6c4f32', '#7c5d3c']), oak_end: rings(OAK, '#5b4229'), oak_planks: planks(OAK), oak_leaves: leaves(['#2f6328', '#3c7632', '#4b8a3d', '#5d9d49']),
  birch_log: bark(['#cfcac0', '#ddd9d0', '#e8e5dd', '#f1efe9'], '#4a4743'), birch_end: rings(BIRCH, '#d6d2c8'), birch_planks: planks(BIRCH), birch_leaves: leaves(['#5e8b34', '#729f40', '#88b34f', '#9ec663']),
  walnut_log: bark(['#241a16', '#30231d', '#3c2c25', '#48362d']), walnut_end: rings(WALNUT, '#30231d'), walnut_planks: planks(WALNUT), walnut_leaves: leaves(['#1f4a34', '#29593e', '#356a49', '#437c56']),
  crate: (t) => { planks(OAK)(t); const p = pal(OAK); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 1], [i, 14], [i, 15], [0, i], [1, i], [14, i], [15, i], [i, i], [i, i + 1]]) if (y < 16) t.set(x, y, p(0.75 + t.r() * 0.2)); for (let i = 2; i < 14; i++) { t.shade(i, 2, 0.6); t.shade(2, i, 0.6) } for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) t.set(x, y, [70, 62, 54]) },
  shelf: (t) => { planks(OAK)(t); const cs = ['#a5423a', '#3f6f9e', '#4d8a55', '#c99a3e', '#74548f', '#d8cfb8', '#2f4858'].map(hex); for (const y0 of [1, 9]) for (let x = 1; x < 15;) { const w = 1 + t.ri(2), c = cs[t.ri(7)], h = 4 + t.ri(3); for (let k = 0; k < w && x < 15; k++, x++) for (let y = 0; y < 6; y++) t.set(x, y0 + y, y < 6 - h ? [52, 36, 24] : mul(c, y === 6 - h + 1 ? 1.25 : k ? 0.85 : 1)) } },
  stone: speckle(STONE, 4, 0.35), cobble: cobbles(['#6b6f76', '#7f838a', '#92969b', '#a4a7ab'], '#565a61'),
  mossy_cobble: overlay(cobbles(['#6b6f76', '#7f838a', '#92969b', '#a4a7ab'], '#565a61'), MOSS, 0.42),
  stone_brick: bricks(STONE, '#5f636a', 16, 8, 0.12), slate: speckle(SLATE, 8, 0.35), slate_brick: bricks(SLATE, '#2f353e', 8, 4, 0.12),
  marble: (t) => { const n = t.noise(8), m = t.noise(4); t.each((x, y) => { const v = Math.abs(Math.sin((x + y * 0.6) * 0.39 + n(x, y) * 5)); return mix([244, 243, 240], [196, 200, 208], v < 0.16 ? 0.75 : m(x, y) * 0.22) }) },
  sandstone: (t) => { const p = pal(['#cdb47c', '#d8c28b', '#e2ce9a', '#ead9a9']); const r = Array.from({ length: 16 }, t.r); t.each((_, y) => p(r[y >> 1] * 0.7 + t.r() * 0.3)); for (let x = 0; x < 16; x++) { t.shade(x, 15, 0.86); t.shade(x, 5, 0.92) } },
  basalt: (t) => { const c = Array.from({ length: 16 }, (_, x) => (x % 5 === 0 ? 0.05 : 0.4 + t.r() * 0.5)), p = pal(['#2b2d33', '#383b42', '#444850', '#50545d']); t.each((x) => p(c[x] + (t.r() - 0.5) * 0.2)) },
  brick: bricks(['#93432f', '#a24d36', '#b0583f', '#bb654a'], '#c3b4a3', 8, 4, 0.07),
  tile_check: (t) => t.each((x, y) => { const a = (x >> 3) + (y >> 3) & 1, e = (x & 7) === 0 || (y & 7) === 0; return mul(a ? [236, 233, 225] : [58, 62, 72], (e ? 0.9 : 1) + (t.r() - 0.5) * 0.03) }),
  roof_tile: (t) => { const p = pal(['#8c3f33', '#a04a3a', '#b25743', '#c1674f']); t.each((x, y) => { const row = y >> 2, xx = (x + (row & 1) * 2) & 3, yy = y & 3; return yy === 3 ? mul(p(0), 0.72) : p((xx === 0 ? 0.1 : xx === 1 ? 0.85 : 0.55) + (t.r() - 0.5) * 0.2 - yy * 0.06) }) },
  concrete: (t) => { speckle(['#a3a5a5', '#a9abab', '#afb1b0'], 8, 0.5)(t); for (let i = 0; i < 16; i++) { t.shade(i, 15, 0.9); t.shade(15, i, 0.93) } },
  plaster: speckle(['#e9e2d3', '#eee8da', '#f3eee2'], 8, 0.4),
  timber_frame: (t) => { speckle(['#e9e2d3', '#eee8da', '#f3eee2'], 8, 0.4)(t); const p = pal(WALNUT); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 1], [i, 14], [i, 15], [0, i], [1, i], [14, i], [15, i], [i, 15 - i], [i, 14 - i]]) if (y >= 0) t.set(x, y, p(0.3 + t.r() * 0.5)) },
  steel: plate('#9aa4ae'), copper: plate('#c57b52'), gold: plate('#e9bd49'),
  grate: (t) => t.each((x, y) => { const b = x % 5 === 0 || y % 5 === 0; return [mul([92, 98, 106], x % 5 === 0 ? 1.15 : 0.95), b ? 255 : 0] }),
  thatch: (t) => { const p = pal(['#8d6f34', '#a88642', '#bf9c52', '#d3b266']); const c = Array.from({ length: 16 }, t.r); t.each((x, y) => p(c[x] * 0.6 + t.r() * 0.4 - (y % 8 === 7 ? 0.4 : 0))) },
  asphalt: speckle(['#3b3d42', '#43454a', '#4b4d52', '#595b60'], 8, 0.8),
  glass: (t) => t.each((x, y) => { const ex = Math.min(x, 15 - x), ey = Math.min(y, 15 - y), rim = Math.min(ex, ey) === 0 && Math.max(ex, ey) < 3, g = x + y; const sh = (g === 8 || g === 9) && x > 1 && y > 1 || g === 13 && x > 4 && y > 4; return [[214, 236, 244], rim || sh ? 255 : 0] }),
  frosted: glassTex('#dfeaf0', 178), glass_rose: glassTex('#e2607c', 120), glass_amber: glassTex('#eda53c', 120), glass_mint: glassTex('#54c990', 115), glass_azure: glassTex('#4a93e8', 118), glass_violet: glassTex('#9366e0', 122), glass_smoke: glassTex('#3c434d', 150),
  torch: (t) => { const p = pal(OAK); t.each((x, y) => (y < 6 ? hex('#ffd76a') : p(t.r()))); for (let x = 0; x < 16; x++) for (let y = 6; y < 9; y++) t.set(x, y, hex(y === 6 ? '#fff3bd' : y === 7 ? '#ffc545' : '#f08a2a')) },
  lantern: (t) => { lightTex('#fff4c8', '#f7b84a')(t); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i], [i, 1], [i, 14], [5, i], [10, i]]) t.set(x, y, mul([58, 52, 50], 0.9 + t.r() * 0.3)) },
  glow: lightTex('#fffbe6', '#ffe6a0'), lamp: lightTex('#fffdf2', '#f4ecd0', '#6c727b'),
  lamp_off: lightTex('#8e8b80', '#7b786e', '#565b63'), neon_pink: lightTex('#ffd9f0', '#ff4fae'), neon_cyan: lightTex('#dcfdff', '#35d6ee'),
  ember: overlay(cobbles(['#2c2424', '#3a2e2c', '#463733'], '#ff8a2b'), ['#ffb347', '#ff7a1f'], 0.18),
  lever: (t) => { const p = pal(OAK); t.each((_, y) => (y < 6 ? mul([196, 74, 58], 0.9 + t.r() * 0.2) : p(t.r()))) },
}
for (const [k, , c] of ENAMEL) R[`enamel_${k}`] = flat(c)
// Wool: tufts lying this way and that, soft shadows between them.
for (const [k] of CLOTH) {
  const c = hex(ENAMEL.find((e) => e[0] === k)![2]), base = k === 'white' ? [236, 233, 226] as RGB : k === 'black' ? [38, 40, 47] as RGB : c
  R[`wool_${k}`] = (t) => {
    const n = t.noise(4), m = t.noise(2)
    t.each((x, y) => { const v = Math.floor((n(x, y) * 0.5 + m(x, y) * 0.35 + t.r() * 0.25) * 5) / 4; return mul(base, 0.86 + v * 0.15) })
    for (let i = 0; i < 13; i++) { const x = t.ri(16), y = t.ri(16), d = t.r() < 0.5 ? 1 : -1, l = 2 + t.ri(2); for (let q = 0; q < l; q++) { t.shade(x + q, y + q * d, 1.07); t.shade(x + q, y + q * d + 1, 0.9) } }
  }
}
for (const [k, pl, bk, lf] of ENDWOOD) {
  R[`${k}_planks`] = planks(pl); R[`${k}_log`] = k === 'palm' ? (t) => { const p = pal(bk); t.each((x, y) => { const j = (y + ((x >> 1) % 2)) % 4; return p(j === 3 ? 0.05 : 0.45 + j * 0.12 + (t.r() - 0.5) * 0.25) }) } : bark(bk, k === 'cherry' ? '#8a6470' : undefined)
  R[`${k}_end`] = rings(pl, bk[1]); R[`${k}_leaves`] = leaves(lf); R[`${k}_sapling`] = sapling(lf, bk[2], k === 'pine' || k === 'redwood' ? 1 : k === 'palm' ? 2 : 0)
}
R.oak_sapling = sapling(['#2f6328', '#3c7632', '#4b8a3d', '#5d9d49'], '#6c4f32')
R.birch_sapling = sapling(['#5e8b34', '#729f40', '#88b34f', '#9ec663'], '#ddd9d0')
R.walnut_sapling = sapling(['#1f4a34', '#29593e', '#356a49', '#437c56'], '#3c2c25')
R.maple_leaves_gold = leaves(['#c07a16', '#d8931f', '#eaac30', '#f7c64c'])
R.pine_leaves_snowy = (t) => { R.pine_leaves(t); const n = t.noise(4); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (n(x, y) + t.r() * 0.4 > 0.75) t.set(x, y, mul([240, 246, 251], 0.93 + t.r() * 0.07)) }
const ORE_CS: Record<string, [string[], 0 | 1 | 2]> = {
  coal: [['#17181b', '#24262a', '#33363c', '#4b4f57'], 0], copper: [['#8f4d2c', '#c4703f', '#de8f5a', '#7fc4a0'], 0], iron: [['#a9826a', '#cda58a', '#e2c0a7', '#f3dccb'], 0],
  gold: [['#b27a16', '#e0ab2b', '#f7cf4d', '#fff0a3'], 0], azurite: [['#1c3aa0', '#2c56cf', '#4a7cee', '#8fb4ff'], 2], diamond: [['#2a9da8', '#4bd0d6', '#84ecec', '#e2ffff'], 1], emberite: [['#a32408', '#f0501a', '#ff8f2e', '#ffe08a'], 2],
}
for (const [k, [cs, sh]] of Object.entries({ ...ORE_CS, ...NEW_ORES })) { R[`${k}_ore`] = ore(STONE, cs, sh); R[`deep_${k}_ore`] = ore(DEEP, cs, sh) }
for (const [k, c] of [['terra', '#a0604a'], ['terra_white', '#d8bca8'], ['terra_yellow', '#c79141'], ['terra_orange', '#b0632f'], ['terra_red', '#96402f'], ['terra_brown', '#5c3a2a']]) R[k] = (t) => { const b = hex(c), n = t.noise(8), r = Array.from({ length: 16 }, t.r); t.each((x, y) => mul(b, 0.93 + n(x, y) * 0.07 + r[y] * 0.06 + (t.r() - 0.5) * 0.04)) }
for (let i = 0; i < 8; i++) R[`wheat_${i}`] = wheat(i)
for (let i = 0; i < 4; i++) {
  const g = ['#2f7a28', '#459433', '#63b045']
  R[`carrots_${i}`] = crop(i, 4, (t, k) => { fronds(g, 5 + i * 3, 4 + i * 3)(t); if (i === 3) for (const x of [4, 7, 11]) { t.set(x, 15, hex('#f08a2a')); t.set(x, 14, hex('#ffa347')); t.set(x + 1, 15, hex('#d9701c')) } void k })
  R[`potatoes_${i}`] = crop(i, 4, (t, k) => { leafy(['#3b7a34', '#529640', '#74b356'], k, t); if (i === 3) for (const x of [3, 8, 12]) { t.set(x, 15, hex('#d6b06a')); t.set(x + 1, 15, hex('#b98f4c')); t.set(x, 14, hex('#e8c888')) } })
  for (const [m, c] of [['melon_stem', '#7fae3f'], ['pumpkin_stem', '#b49a3a']]) R[m + '_' + i] = crop(i, 4, (t, k) => { const h = 3 + k * 9, b = hex(i === 3 ? c : '#5d9a3c'); for (let y = 0; y < h; y++) { const x = 7 + Math.round(Math.sin(y * 0.8) * 1.4); t.set(x, 15 - y, mul(b, 0.85 + t.r() * 0.3)); if (y % 3 === 1) for (let q = 1; q < 2 + k * 3; q++) t.set(x + (y % 2 ? q : -q), 15 - y - (q >> 1), mul(b, 1.05)) } })
  R[`berry_bush_${i}`] = (t) => { const r = 2.6 + i * 1.5, p = pal(['#1f4f2c', '#2c6638', '#3b7d45', '#4d9354']); clear(t, '#2c6638'); t.each((x, y) => Math.hypot(x - 7.5, (y - (15.5 - r)) * 1.05) < r + (t.r() - 0.5) * 1.6 && t.r() > 0.08 ? [p(t.r() * 0.6 + (15 - y) / 30), 255] : [[44, 102, 56], 0]); if (i > 1) for (const [x, y] of [[4, 9], [10, 8], [7, 12], [11, 12], [6, 6], [3, 13]].slice(0, i === 2 ? 3 : 6)) { t.set(x, y, hex(i === 2 ? '#c96a7a' : '#d62f4b')); if (i === 3) { t.set(x + 1, y, hex('#a81e38')); t.set(x, y - 1, hex('#f0657a')) } } }
}
R.oil_shale = overlay(speckle(['#2a2623', '#332e2a', '#3d3732', '#463f39'], 4, 0.4), ['#0f0d0c', '#171412'], 0.34)
machineTiles(R, { hex, mul, mix, pal, plate, speckle, planks, hue: (k) => (k === 'white' ? [236, 233, 226] : k === 'black' ? [46, 48, 56] : hex(ENAMEL.find((e) => e[0] === k)![2])) })
const SMALL: Record<string, string[]> = { oak: OAK, birch: BIRCH, walnut: WALNUT, steel: ['#59626c', '#7d8791', '#8c96a0', '#9ba5af', '#aab3bc'], ...Object.fromEntries(ENDWOOD.map(([k, p]) => [k, p])) }
for (const [k, cs] of Object.entries(SMALL)) R[`hatch_${k}`] = hatch(cs, k === 'steel')
Object.assign(R, {
  scorched: overlay(speckle(['#1d1a18', '#2a2522', '#38312c', '#4a403a'], 3.4, 0.6), ['#5d5048', '#171413', '#6b3a1e'], 0.2),
  blast_glass: overlay(speckle(['#2b4a35', '#3a6146', '#4c7a58', '#64966e'], 4.5, 0.5), ['#a7dca8', '#1f3527', '#d4ffc8'], 0.12),
  coarse: overlay(speckle(DIRT, 3.2, 0.6), ['#5d4028', '#a58560', '#8d8378'], 0.26),
  podzol_top: overlay(speckle(['#5a3d1f', '#6b4a26', '#7d5a30', '#8c6a3c'], 4, 0.6), ['#4a3319', '#a07a3f'], 0.2),
  podzol_side: (t) => { speckle(DIRT, 4, 0.55)(t); const p = pal(['#5a3d1f', '#6b4a26', '#7d5a30']); for (let x = 0; x < 16; x++) { const h = 2 + t.ri(3); for (let y = 0; y < h; y++) t.set(x, y, p(t.r())) } },
  snowy_side: (t) => { speckle(DIRT, 4, 0.55)(t); for (let x = 0; x < 16; x++) { const h = 3 + t.ri(3); for (let y = 0; y < h; y++) t.set(x, y, mul([242, 247, 252], y === h - 1 ? 0.86 : 0.97 + t.r() * 0.03)) } },
  mud: (t) => { speckle(['#3d3029', '#483930', '#544338', '#5f4d40'], 5.33, 0.35)(t); for (let i = 0; i < 5; i++) { const x = t.ri(16), y = t.ri(16); t.set(x, y, [116, 98, 84]); t.set(x + 1, y, [98, 82, 70]) } },
  farmland: (t) => { const p = pal(['#5b3d25', '#6d4a2d', '#805a38', '#8f6844']); t.each((_, y) => p((y % 4 === 0 ? 0 : y % 4 === 1 ? 0.45 : y % 4 === 2 ? 0.8 : 0.4) + t.r() * 0.22)) },
  farmland_wet: (t) => { const p = pal(['#2f1f14', '#3b281a', '#4a3322', '#573d2a']); t.each((_, y) => p((y % 4 === 0 ? 0 : y % 4 === 1 ? 0.45 : y % 4 === 2 ? 0.8 : 0.4) + t.r() * 0.22)) },
  packed_ice: (t) => { const n = t.noise(4); t.each((x, y) => mix([132, 176, 236], [172, 206, 250], n(x, y) * 0.8 + t.r() * 0.15)); for (let i = 0; i < 6; i++) { t.set(2 + i, 9 - i, [206, 228, 254]); t.set(9 + i, 14 - i, [206, 228, 254]) } },
  ash: speckle(['#4c4a4d', '#575558', '#625f63', '#6f6c70'], 4, 0.6),
  lava: (t) => { const n = t.noise(4), m = t.noise(8); t.each((x, y) => { const v = Math.abs(n(x, y) - 0.5) * 2; return v < 0.16 ? [255, 214, 92] : mix([255, 138, 28], [204, 58, 10], Math.min(1, v * 1.2) * (0.5 + m(x, y) * 0.6)) }) },
  fern: fronds(['#3d7a30', '#4f923c', '#68ab4f'], 11, 12),
 
  dead_bush: (t) => { clear(t, '#8a6538'); const b = hex('#8a6538'); const br = (x: number, y: number, a: number, l: number) => { for (let i = 0; i < l; i++) { t.set(Math.round(x), Math.round(y), mul(b, 0.75 + t.r() * 0.4)); x += Math.cos(a); y += Math.sin(a) } return [x, y] }; const [x, y] = br(7, 15, -1.57, 5); for (const a of [-2.6, -2.0, -1.2, -0.6]) { const [q, r] = br(x, y, a, 5 + t.ri(3)); br(q, r, a - 0.6, 3); br(q, r, a + 0.7, 2) } },
  tulip: stemmed((t, g) => { dots(t, '#f2a03c', [[6, 4], [7, 4], [8, 4], [6, 5], [7, 5], [8, 5], [6, 6], [7, 6], [8, 6], [7, 7]]); dots(t, '#ffc266', [[6, 3], [8, 3], [6, 4]]); dots(t, '#d9802a', [[8, 6], [8, 5]]); for (const [x, y] of [[5, 11], [5, 10], [6, 12], [9, 12], [9, 11], [8, 13]]) t.set(x, y, g(0.8)) }),
  rose: stemmed((t, g) => { for (const [x, y] of [[7, 4], [4, 8], [10, 7]]) { dots(t, '#d42c55', [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1], [x - 1, y], [x, y - 1]]); t.set(x, y, hex('#ff6f8f')); t.set(x + 1, y + 1, hex('#9c1a3a')) } for (const [x, y] of [[5, 10], [6, 11], [9, 9], [8, 10], [5, 12], [9, 13], [10, 12]]) t.set(x, y, g(t.r())) }),
  lavender: (t) => { clear(t, '#8f6fd1'); const g = pal(['#55794f', '#6f9462']), p = pal(['#6f4fb8', '#8b69d6', '#a988ec', '#c5abf7']); for (const [x, h] of [[3, 11], [6, 14], [9, 12], [12, 14], [14, 9]]) for (let y = 0; y < h; y++) { if (y < h - 6) t.set(x, 15 - y, g(t.r())); else { t.set(x, 15 - y, p(t.r())); if (y % 2) t.set(x - 1, 15 - y, p(t.r() * 0.7)); else t.set(x + 1, 15 - y, p(0.3 + t.r() * 0.7)) } } },
  orchid: stemmed((t, g) => { dots(t, '#4fc3e8', [[6, 3], [8, 3], [5, 4], [7, 4], [9, 4], [6, 5], [8, 5], [7, 6]]); dots(t, '#b9f0ff', [[7, 4], [6, 3]]); t.set(7, 5, hex('#f7e07a')); for (const [x, y] of [[4, 13], [5, 14], [6, 14], [9, 13], [10, 12], [8, 14]]) t.set(x, y, g(0.7)) }, 10),
  mushroom_red: (t) => { clear(t, '#c8352c'); for (let y = 10; y < 16; y++) for (const x of [7, 8]) t.set(x, y, mul([232, 222, 200], x === 7 ? 1 : 0.82)); for (let y = 5; y < 11; y++) for (let x = 3; x < 13; x++) { const w = y === 5 ? 2.5 : y === 6 ? 3.5 : 4.6; if (Math.abs(x - 7.5) < w) t.set(x, y, mul(hex('#d23a30'), y > 9 ? 0.7 : x < 6 ? 1.1 : 0.95)) } dots(t, '#fbf3e6', [[6, 6], [7, 6], [10, 7], [4, 8], [8, 9], [9, 8]], 0.05) },
  mushroom_brown: (t) => { clear(t, '#96714f'); for (let y = 11; y < 16; y++) for (const x of [7, 8]) t.set(x, y, mul([222, 208, 184], x === 7 ? 1 : 0.8)); for (let y = 8; y < 12; y++) for (let x = 2; x < 14; x++) if (Math.abs(x - 7.5) < (y === 8 ? 3.6 : 5.6)) t.set(x, y, mul(hex('#a07a55'), y === 11 ? 0.65 : y === 8 ? 1.18 : 1)) },
  sunflower_0: stemmed((t, g) => { for (const [x, y] of [[8, 9], [9, 8], [10, 8], [11, 9], [6, 5], [5, 4], [4, 4], [3, 5]]) { t.set(x, y, g(0.7)); t.set(x, y + 1, g(0.2)) } }, 16),
  sunflower_1: (t) => { clear(t, '#f4c02c'); const g = pal(['#3c7030', '#4f8a3e']); for (let y = 9; y < 16; y++) t.set(7, y, g(t.r())); t.each((x, y) => { const d = Math.hypot(x - 7.5, y - 6.5), a = t.d[(y * 16 + x) * 4 + 3]; if (d < 2.7) return mul(hex('#5a3618'), 0.85 + t.r() * 0.4); if (d < 5.6 && (d < 4.4 || (x + y) % 2)) return mul(hex('#f6c32e'), d > 4.4 ? 0.88 : 1.03); return [t.get(x, y), a] }) },
  reeds: (t) => { clear(t, '#8fbf6a'); const p = pal(['#6a9a4a', '#83b35c', '#9cc873', '#b3d98c']); for (const x of [2, 6, 10, 13]) for (let y = 0; y < 16; y++) { const j = (y + x * 3) % 6 === 0; t.set(x, y, p(j ? 0 : 0.45 + t.r() * 0.3)); t.set(x + 1, y, p(j ? 0 : 0.75 + t.r() * 0.25)); if (j) t.set(x + (x % 4 ? 2 : -1), y - 1, p(0.4)) } },
  cactus_side: (t) => { const p = pal(['#2c6a30', '#377c39', '#458f45', '#56a453']); t.each((x, y) => { const k = x % 4; return p((k === 0 ? 0.05 : k === 1 ? 0.6 : k === 2 ? 0.85 : 0.45) + (t.r() - 0.5) * 0.12 - (y === 15 ? 0.1 : 0)) }); for (let y = 1; y < 16; y += 4) for (let x = 2; x < 16; x += 4) t.set(x, y + (x % 8 === 2 ? 2 : 0), [236, 232, 200]) },
  cactus_top: (t) => { // ribs running in to a pale, spiny crown
    const p = pal(['#285f2c', '#347636', '#43903f', '#58a950', '#7cc06a'])
    t.each((x, y) => {
      const dx = x - 7.5, dy = y - 7.5, d = Math.max(Math.abs(dx), Math.abs(dy)), along = Math.abs(dx) > Math.abs(dy) ? y : x
      if (d > 6) return p((along % 4 === 0 ? 0.05 : 0.3) + t.r() * 0.08)
      if (d > 2) return p((along % 4 === 0 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.5 ? 0.22 : along % 4 === 2 ? 0.72 : 0.5) + (6 - d) * 0.02 + (t.r() - 0.5) * 0.1)
      return p((d > 1 ? 0.62 : 0.88) + (t.r() - 0.5) * 0.12)
    })
    for (const [x, y] of [[2, 6], [2, 10], [13, 5], [13, 9], [6, 2], [10, 2], [5, 13], [9, 13], [7, 7], [8, 8], [5, 5], [10, 10], [10, 5], [5, 10]]) t.set(x, y, [226, 230, 196])
  },
  vine: (t) => { clear(t, '#3f8a34'); const p = pal(['#2f6f28', '#3f8a34', '#54a344']); for (const x of [2, 5, 9, 13]) for (let y = 0; y < 16; y++) { const xx = x + Math.round(Math.sin(y * 0.7 + x) * 1.1); t.set(xx, y, p(t.r() * 0.6)); if ((y + x) % 3 === 0) { t.set(xx + 1, y, p(0.9)); t.set(xx + 1, y + 1, p(0.5)); t.set(xx - 1, y, p(0.6)) } } },
  lily: (t) => { clear(t, '#3b8437'); t.each((x, y) => { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5); if (d > 7 || (Math.abs(a - 0.7) < 0.28 && d > 1)) return [[59, 132, 55], 0]; return [mul([72, 150, 62], (d > 6 ? 0.8 : 1) * (Math.abs(Math.sin(a * 4)) < 0.16 ? 1.18 : 1) * (0.94 + t.r() * 0.1)), 255] }) },
  seagrass: blades(['#1d6a4a', '#2a8258', '#3b9b68', '#56b57c'], 7, 8, 16),
  web: (t) => { clear(t, '#e8ecef'); const L = (x0: number, y0: number, x1: number, y1: number) => { for (let i = 0; i <= 16; i++) t.set(Math.round(x0 + (x1 - x0) * i / 16), Math.round(y0 + (y1 - y0) * i / 16), mul([232, 236, 240], 0.9 + t.r() * 0.1)) }; L(0, 0, 15, 15); L(15, 0, 0, 15); L(7, 0, 8, 15); L(0, 7, 15, 8); for (const r of [3, 6]) for (let a = 0; a < 8; a++) { const p = (k: number) => [7.5 + Math.cos(k * 0.785) * r, 7.5 + Math.sin(k * 0.785) * r]; const [a0, b0] = p(a), [a1, b1] = p(a + 1); L(a0, b0, a1, b1) } },
  melon_side: melonSide(['#3c6f22', '#4f8a2c', '#6ca33a', '#8dbb4e'], 5.34), melon_top: (t) => { const p = pal(['#4f8a2c', '#6ca33a', '#8dbb4e']); t.each((x, y) => p(Math.abs(Math.sin(Math.atan2(y - 7.5, x - 7.5) * 3)) * 0.8 + t.r() * 0.2)); t.set(7, 7, [122, 98, 50]); t.set(8, 7, [150, 122, 66]); t.set(7, 8, [150, 122, 66]) },
  pumpkin_side: melonSide(['#a8540f', '#c96a16', '#e08322', '#f09a38'], 4), pumpkin_top: (t) => { const p = pal(['#b45d12', '#d1741b', '#e88c2a']); t.each((x, y) => p(Math.abs(Math.sin(Math.atan2(y - 7.5, x - 7.5) * 4)) * 0.8 + t.r() * 0.2)); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, mul([92, 112, 44], x + y < 14 ? 1.15 : 0.8)) },
  jack_face: (t) => { R.pumpkin_side(t); const l = hex('#ffe27a'), o = hex('#ffb52e'); for (const x of [3, 10]) for (const [a, b] of [[1, 4], [0, 5], [1, 5], [2, 5], [0, 6], [1, 6], [2, 6]]) t.set(x + a, b, b === 6 ? o : l); for (let x = 3; x < 13; x++) for (let y = 9; y < 13; y++) if (y === 10 || (y === 9 && (x < 5 || x > 10)) || (y === 11 && x > 3 && x < 12) || (y === 12 && x > 5 && x < 10)) if (!((x === 6 || x === 9) && y === 10)) t.set(x, y, y > 10 ? o : l) },
  mushroom_cap: (t) => { speckle(['#b72d27', '#c93831', '#d6463d'], 8, 0.4)(t); for (const [x, y, r] of [[4, 4, 1.8], [12, 7, 1.4], [6, 12, 1.6], [13, 14, 1.1]]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (Math.hypot(a, b) <= r) t.set(x + a, y + b, mul([248, 238, 226], 0.95 + t.r() * 0.05)) },
  mushroom_stem: (t) => { const c = Array.from({ length: 16 }, t.r), p = pal(['#cbbf9f', '#d9ceb2', '#e6ddc6', '#efe8d6']); t.each((x) => p(c[x] * 0.7 + t.r() * 0.3)) },
  bedrock: (t) => { const p = pal(['#1f2024', '#36383e', '#55585f', '#7c7f87']), n = t.noise(3.2); t.each((x, y) => p(n(x, y) * 0.8 + t.r() * 0.3 - 0.05)) },
  deepslate: sheets(DEEP), duskstone: sheets(DUSK, 11, 0.28), dusk_brick: bricks(DUSK, '#43464d', 16, 8, 0.13),
  deep_cobble: cobbles(['#393b43', '#474952', '#555761', '#646670'], '#282a30'), deep_brick: bricks(DEEP, '#24262b', 8, 4, 0.16),
  granite: overlay(speckle(['#8a5a4a', '#996757', '#a87565', '#b58474'], 4, 0.55), ['#c79a8a', '#6d463a'], 0.14), andesite: overlay(speckle(['#7b7e7f', '#87898a', '#939595'], 4, 0.55), ['#a9aba9', '#66696b'], 0.18),
  limestone: (t) => { const p = pal(LIME), r = Array.from({ length: 16 }, t.r); t.each((_, y) => p(r[y >> 1] * 0.55 + t.r() * 0.4)); for (let x = 0; x < 16; x++) t.shade(x, 11, 0.92) },
  red_sandstone: (t) => { const p = pal(REDSAND), r = Array.from({ length: 16 }, t.r); t.each((_, y) => p(r[y >> 1] * 0.7 + t.r() * 0.3)); for (let x = 0; x < 16; x++) { t.shade(x, 15, 0.86); t.shade(x, 5, 0.92) } },
  cracked_brick: (t) => { bricks(STONE, '#5f636a', 16, 8, 0.12)(t); for (const [x, y] of [[4, 1], [11, 9]]) { let a = x; for (let b = 0; b < 6; b++) { t.set(a, y + b, [82, 86, 92]); t.shade(a + 1, y + b, 1.12); a += t.ri(3) - 1 } } },
  mossy_brick: overlay(bricks(STONE, '#5f636a', 16, 8, 0.12), MOSS, 0.36),
  chiseled: (t) => { speckle(STONE, 8, 0.3)(t); const d = [92, 96, 103] as RGB, l = [172, 176, 181] as RGB; for (let i = 0; i < 16; i++) { t.set(i, 0, l); t.set(0, i, l); t.set(i, 15, d); t.set(15, i, d) } for (const [r, c] of [[5, d], [2, d]] as [number, RGB][]) for (let i = -r; i <= r; i++) { t.set(7 + i, 7 - r, c); t.set(7 - r, 7 + i, c); t.set(8 + i, 8 + r, l); t.set(8 + r, 8 + i, l) } },
  obsidian: (t) => { const n = t.noise(4), p = pal(['#0e0a18', '#171126', '#221937', '#30244c']); t.each((x, y) => p(n(x, y) * 0.7 + t.r() * 0.3)); for (let i = 0; i < 4; i++) { const x = t.ri(14), y = t.ri(14); t.set(x, y, [92, 74, 140]); t.set(x + 1, y + 1, [64, 50, 104]) } },
  coal_block: gemBlock(['#111216', '#1d1f24', '#2b2e35', '#50555f']), azurite_block: gemBlock(['#1a3595', '#2a50c4', '#4675e6', '#a4c2ff']), diamond_block: gemBlock(['#2c9aa4', '#4cc8cf', '#80e6e8', '#ecffff']), emberite_block: gemBlock(['#8f1f08', '#d8431a', '#ff7f2a', '#ffe9a0']),
  mud_brick: bricks(['#75553f', '#84624a', '#937057', '#a07d63'], '#5b412f', 8, 4, 0.08),
  hay_side: (t) => { const p = pal(['#a37a1c', '#c1962a', '#d6ae3e', '#e8c55a']), c = Array.from({ length: 16 }, t.r); t.each((x, y) => (y === 3 || y === 4 || y === 11 || y === 12 ? mul([150, 62, 40], 0.9 + t.r() * 0.2 - (y % 8 === 4 ? 0.2 : 0)) : p(c[x] * 0.6 + t.r() * 0.4))) },
  hay_end: (t) => { const p = pal(['#a37a1c', '#c1962a', '#d6ae3e', '#e8c55a']); t.each((x, y) => p(((x * 7 + y * 13) % 5) / 5 * 0.4 + t.r() * 0.6)) },
  hand_lantern: (t) => t.each((x, y) => { const e = x < 6 || x > 9 || y > 14 || y < 9; return x >= 5 && x <= 10 && y >= 9 ? (e && (x === 5 || x === 10 || y === 15 || y === 9) ? mul([66, 60, 66], 0.9 + t.r() * 0.25) : mix([255, 240, 176], [250, 160, 56], Math.abs(y - 12) / 4 + t.r() * 0.15)) : mul([66, 60, 66], 0.85 + t.r() * 0.3) }),
  craft_top: (t) => { planks(OAK)(t); const d = hex('#5b3d20'); for (let i = 0; i < 16; i++) { for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, mul(d, 0.95 + t.r() * 0.15)); if (i > 1 && i < 14) for (const k of [2, 6, 9, 13]) { t.set(i, k, mul(d, 1.2)); t.set(k, i, mul(d, 1.2)) } } },
  craft_side: (t) => { planks(OAK)(t); const d = hex('#5b3d20'); for (let i = 0; i < 16; i++) { t.set(i, 0, d); t.set(i, 1, mul(d, 1.25)); t.set(0, i, d); t.set(15, i, d) } for (let i = 0; i < 6; i++) { t.set(3 + i, 4, [168, 174, 182]); t.set(3 + i, 5, i % 2 ? [120, 126, 134] : [168, 174, 182]) } t.set(2, 4, d); t.set(2, 5, d); for (let i = 0; i < 6; i++) t.set(11, 6 + i, mul(d, 1.3)); for (let x = 9; x < 14; x++) { t.set(x, 5, [176, 182, 190]); t.set(x, 6, [122, 128, 136]) } },
  furnace_side: furnace(0), furnace_top: (t) => { furnace(0)(t); for (let i = 0; i < 16; i++) { t.set(0, i, [128, 131, 137]); t.set(15, i, [74, 77, 83]) } }, furnace_front: furnace(1), furnace_fire: furnace(2),
  chest_side: (t) => { planks(WALNUT.map((c, i) => (i ? ['', '#7a4c24', '#8d5a2c', '#9c6735', '#aa753f'][i] : '#4e2f16')))(t); const d = hex('#3f2612'); for (let i = 0; i < 16; i++) { for (const x of [1, 14]) t.set(x, i, d); t.set(i, 6, d); t.set(i, 2, mul(d, 1.2)); t.set(i, 15, d) } },
  chest_top: (t) => { planks(['#4e2f16', '#7a4c24', '#8d5a2c', '#9c6735', '#aa753f'])(t); const d = hex('#3f2612'); for (let i = 1; i < 15; i++) for (const [x, y] of [[i, 1], [i, 14], [1, i], [14, i]]) t.set(x, y, d) },
  barrel_side: (t) => { const p = pal(PINE), c = Array.from({ length: 16 }, (_, x) => (x % 4 === 0 ? 0 : 0.35 + t.r() * 0.45)); t.each((x, y) => (y === 2 || y === 3 || y === 12 || y === 13 ? mul([104, 110, 118], (y % 10 === 2 ? 1.15 : 0.85) * (0.95 + t.r() * 0.1)) : p(c[x] + (t.r() - 0.5) * 0.2))) },
  barrel_top: (t) => { planks(PINE)(t); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, mul([92, 97, 104], x + y < 15 ? 1.15 : 0.85)); for (let x = 6; x < 10; x++) for (let y = 6; y < 10; y++) t.set(x, y, x === 6 || y === 6 ? [70, 46, 28] : [36, 24, 16]) },
  ladder: (t) => { clear(t, '#a47a45'); const p = pal(OAK); for (let y = 0; y < 16; y++) for (const x of [2, 3, 12, 13]) t.set(x, y, p(x % 2 ? 0.35 + t.r() * 0.2 : 0.7 + t.r() * 0.2)); for (const y of [2, 6, 10, 14]) for (let x = 1; x < 15; x++) { t.set(x, y, p(0.85 + t.r() * 0.1)); t.set(x, y + 1, p(0.15)) } },
  cage: (t) => t.each((x, y) => { const f = x < 2 || x > 13 || y < 2 || y > 13, b = x % 4 === 1 || (y % 6 === 1 && x > 1); return [mul([54, 60, 72], (x % 4 === 1 ? 1.2 : 0.95) + t.r() * 0.12), f || b ? 255 : 0] }),
} as Record<string, (t: Tex) => void>)

Object.assign(R, {
  loom_top: (t) => { planks(OAK)(t); const d = hex('#5b3d20'); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, mul(d, 0.95 + t.r() * 0.15)); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) t.set(x, y, mul(x & 1 ? [232, 226, 212] : [206, 199, 184], y === 3 ? 0.75 : 0.96 + t.r() * 0.06)) },
  loom_side: (t) => { planks(OAK)(t); const d = hex('#5b3d20'); for (let i = 0; i < 16; i++) { for (const x of [0, 1, 14, 15]) t.set(x, i, mul(d, (x === 1 || x === 15 ? 0.85 : 1.1) + t.r() * 0.1)); t.set(i, 0, mul(d, 1.2)); t.set(i, 15, mul(d, 0.8)) } },
  loom_front: (t) => {
    R.loom_side(t)
    for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) t.set(x, y, y < 8 ? mul(x & 1 ? [226, 219, 204] : [92, 66, 40], 0.96 + t.r() * 0.06) : mul(y === 8 || y === 11 ? [207, 58, 51] : y === 9 || y === 12 ? [63, 127, 214] : [240, 236, 226], ((x + y) & 1 ? 0.92 : 1.02)))
    for (let x = 2; x < 14; x++) { t.set(x, 7, hex('#8a6236')); t.set(x, 1, hex('#8a6236')); t.set(x, 14, hex('#6e4a27')) }
  },
  tnt_side: (t) => { // sticks of powder bound with a paper band
    t.each((x, y) => { const k = x % 4; return mul([206, 58, 44], (k === 0 ? 0.68 : k === 1 ? 1.12 : k === 2 ? 1 : 0.86) * (y === 0 ? 1.12 : y === 15 ? 0.78 : 0.97 + t.r() * 0.06)) })
    for (let y = 5; y < 11; y++) for (let x = 0; x < 16; x++) t.set(x, y, mul([238, 232, 214], y === 5 ? 1.02 : y === 10 ? 0.84 : 0.96 + t.r() * 0.04))
    const ink = hex('#2b2320'), W = ['###.#..#.###', '.#..##.#..#.', '.#..#.##..#.', '.#..#..#..#.']
    W.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') t.set(2 + i, 6 + j, ink) }))
  },
  tnt_top: (t) => { t.each((x, y) => { const cx = (x % 4) - 1.5, cy = (y % 4) - 1.5, e = Math.max(Math.abs(cx), Math.abs(cy)); return e > 1 && Math.min(Math.abs(cx), Math.abs(cy)) > 1 ? [92, 30, 24] : mul([206, 62, 48], (e > 1 ? 0.84 : 1.05) + t.r() * 0.06) }); for (const [x, y, c] of [[7, 7, '#3a322c'], [8, 7, '#57493d'], [7, 8, '#57493d'], [8, 8, '#d8cfb8'], [9, 8, '#d8cfb8'], [9, 9, '#efe8d2'], [10, 9, '#ffb347']] as [number, number, string][]) t.set(x, y, hex(c)) },
  tnt_bottom: (t) => t.each((x, y) => { const cx = (x % 4) - 1.5, cy = (y % 4) - 1.5, e = Math.max(Math.abs(cx), Math.abs(cy)); return e > 1 && Math.min(Math.abs(cx), Math.abs(cy)) > 1 ? [80, 27, 22] : mul([176, 50, 40], (e > 1 ? 0.84 : 1) + t.r() * 0.06) }),
  candle: (t) => t.each((x, y) => mul([238, 226, 196], 0.88 + (y > 9 ? 0.06 : 0) + ((x * 5 + y * 3) % 7 === 0 ? -0.08 : 0) + t.r() * 0.07)),
  wick: (t) => t.each((x, y) => { const k = (x * 3 + y) % 4; return k ? [255, 210, 110] : [255, 244, 196] }),
  pot_top: (t) => { R.terra(t); const p = pal(DIRT); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, mul(p(t.r()), 0.8)) },
  chain: (t) => { t.each(() => [[92, 98, 108], 0]); const l = [168, 174, 184] as RGB, d = [92, 98, 108] as RGB; for (let k = 0; k < 2; k++) { const y = k * 8; for (let i = 0; i < 6; i++) { t.set(6, y + i, l); t.set(9, y + i, d) } for (const q of [0, 5]) { t.set(7, y + q, mul(l, 0.9)); t.set(8, y + q, mul(l, 0.75)) } for (let i = 5; i < 9; i++) { t.set(7, y + i, l); t.set(8, y + i, mul(d, 1.15)) } } },
  sponge: (t) => { speckle(['#b89a2c', '#cdb03c', '#ddc24e', '#ead36a'], 4, 0.5)(t); for (let i = 0; i < 15; i++) { const x = t.ri(16), y = t.ri(16); t.set(x, y, hex('#7d6618')); if (t.r() < 0.6) t.set(x + 1, y, hex('#8d7520')); if (t.r() < 0.5) t.set(x, y + 1, hex('#8d7520')); t.shade(x, y - 1, 1.12) } },
  gel_block: (t) => { const n = t.noise(8); t.each((x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return mul([96, 196, 118], (d > 7 ? 0.72 : d > 6 ? 1.18 : d > 3.6 ? 0.96 : 0.8) + n(x, y) * 0.12) }); for (const [x, y] of [[3, 3], [4, 3], [3, 4], [11, 5], [6, 11]]) t.set(x, y, [214, 250, 220]) },
  smooth_stone: (t) => { speckle(['#9a9ea3', '#a2a6aa', '#a9adb1'], 8, 0.4)(t); for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.1); t.shade(0, i, 1.06); t.shade(i, 15, 0.8); t.shade(15, i, 0.84) } },
  polished_granite: (t) => { overlay(speckle(['#99685a', '#a57262', '#b07e6d'], 4, 0.5), ['#c99d8e', '#7a5145'], 0.1)(t); for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.14); t.shade(0, i, 1.1); t.shade(i, 15, 0.76); t.shade(15, i, 0.8) } },
  polished_andesite: (t) => { overlay(speckle(['#838687', '#8d9091', '#979a9a'], 4, 0.5), ['#adb0ae', '#6f7274'], 0.1)(t); for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.14); t.shade(0, i, 1.1); t.shade(i, 15, 0.76); t.shade(15, i, 0.8) } },
  copper_old: (t) => { plate('#5fae97')(t); const n = t.noise(4); for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) if (n(x, y) + t.r() * 0.2 > 0.86) t.set(x, y, mul([186, 122, 88], 0.9 + t.r() * 0.15)); else if (n(x, y) < 0.3) t.shade(x, y, 0.92) },
} as Record<string, (t: Tex) => void>)

const shard = (t: Tex, x: number, y0: number, y1: number, w: number, p: (v: number) => RGB) => { const up = y1 < y0; for (let y = y0; up ? y >= y1 : y <= y1; y += up ? -1 : 1) { const k = Math.abs(y - y0) / Math.max(1, Math.abs(y1 - y0)), h = Math.max(0, (w / 2) * (1 - k)); for (let q = Math.ceil(x - h); q <= Math.floor(x + h + 0.01); q++) t.set(q, y, p(0.2 + (q - x + h) / (2 * h + 1) * 0.6 + t.r() * 0.2)) } }
const SPIKE = ['#7b776f', '#928d83', '#aaa498', '#c1bbae'], GEM = ['#6b3fb0', '#8f5fd8', '#b58af0', '#dcc2ff', '#f6ecff']
const coral = kind('coral', (cs: string[]) => (t: Tex) => { clear(t, cs[1]); const p = pal(cs); const arm = (x: number, y: number, dx: number, n: number, d: number) => { for (let i = 0; i < n && y > 0; i++) { t.set(Math.round(x), y, p(0.2 + i / n * 0.7)); t.set(Math.round(x) + 1, y, p(0.05 + i / n * 0.6)); y--; x += dx * (0.35 + t.r() * 0.5); if (d < 2 && i > 1 && t.r() < 0.42) arm(x, y, dx ? -dx : t.r() < 0.5 ? 1 : -1, n - i, d + 1) } t.set(Math.round(x), y, p(0.99)) }; arm(5, 15, -0.5, 10, 0); arm(8, 15, 0, 14, 0); arm(10, 15, 0.6, 11, 0) })
const coralBlock = kind('coralBlock', (cs: string[]) => (t: Tex) => { speckle(cs, 4, 0.5)(t); const l = hex(cs[3]), d = mul(hex(cs[0]), 0.8); for (let i = 0; i < 7; i++) { const x = t.ri(16), y = t.ri(16); t.set(x, y, d); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) t.set(x + a, y + b, l) } })
const CORAL: Record<string, string[]> = { fire: ['#b3242c', '#d8393d', '#ef5a4f', '#ff9080'], sun: ['#c98a12', '#e6ab22', '#f8c93f', '#ffe88a'], violet: ['#7a2a9c', '#9c40c4', '#c062e4', '#e49cff'], azure: ['#1f57b8', '#2f78dc', '#4c9df5', '#95cfff'] }
for (const k in CORAL) { R[`coral_${k}`] = coral(CORAL[k]); R[`coral_${k}_block`] = coralBlock(CORAL[k]) }
Object.assign(R, {
  leaf_litter: (t) => { clear(t, '#8a5a2a'); const c = ['#8a4a1e', '#a8652a', '#c08434', '#77502a', '#b5562a'].map(hex); for (let i = 0; i < 17; i++) { const x = t.ri(16), y = t.ri(16), q = c[t.ri(5)], h = t.r() < 0.5; t.set(x, y, q); t.set(h ? x + 1 : x, h ? y : y + 1, mul(q, 1.16)); if (t.r() < 0.6) t.set(x + 1, y + 1, mul(q, 0.8)) } },
  shells: (t) => { clear(t, '#e8d6c0'); for (const [x, y, c] of [[3, 4, '#f4d9c4'], [11, 10, '#f0b9a4']] as [number, number, string][]) { const b = hex(c); for (let j = 0; j < 4; j++) for (let i = -j - 1 >> 1; i <= (j + 1) >> 1; i++) t.set(x + i, y + j, mul(b, (i & 1 ? 0.84 : 1.04) - j * 0.03)); t.set(x, y - 1, mul(b, 0.7)) } const s = hex('#e9823f'); for (const [x, y] of [[12, 3], [12, 2], [12, 4], [11, 3], [13, 3], [10, 2], [14, 2], [11, 5], [13, 5], [12, 1]]) t.set(x, y, mul(s, 0.9 + t.r() * 0.2)); for (const [x, y] of [[4, 12], [5, 12], [4, 13]]) t.set(x, y, [205, 198, 214]) },
  kelp: (t) => { clear(t, '#3f7a34'); const p = pal(['#2f5f28', '#3f7a34', '#5a9440', '#7fb050']); for (const [x0, k] of [[5, 0], [10, 2]]) for (let y = 0; y < 16; y++) { const x = Math.round(x0 + Math.sin((y + k * 2) * 0.78) * 1.2); t.set(x, y, p(0.1)); t.set(x + 1, y, p(0.35)); if ((y + k) % 4 < 2) { const s = ((y + k) >> 2) & 1 ? 1 : -1; for (let i = 1; i < 4; i++) t.set(x + (s > 0 ? 1 + i : -i), y - (i > 2 ? 1 : 0), p(0.45 + t.r() * 0.5)) } } },
  stalagmite: (t) => { clear(t, SPIKE[1]); const p = pal(SPIKE); shard(t, 7.5, 15, 1, 7, p); shard(t, 3.5, 15, 8, 4, p); shard(t, 12, 15, 6, 4, p) },
  stalactite: (t) => { clear(t, SPIKE[1]); const p = pal(SPIKE); shard(t, 7.5, 0, 14, 7, p); shard(t, 3, 0, 7, 4, p); shard(t, 12.5, 0, 9, 4, p) },
  icicle: (t) => { clear(t, '#a8d4f4'); const p = pal(['#7fb4e4', '#a3cdf2', '#c8e4fb', '#f2faff']); shard(t, 7, 0, 13, 5, p); shard(t, 2.5, 0, 8, 4, p); shard(t, 12, 0, 10, 4, p) },
  glow_vine: (t) => { clear(t, '#4b8f3a'); const p = pal(['#3a7430', '#4b8f3a', '#69ad4c']); for (const [x0, k, n] of [[3, 0, 11], [8, 3, 16], [12, 5, 13]]) for (let y = 0; y < n; y++) { const x = x0 + (((y + k) >> 2) & 1); t.set(x, y, p(t.r())); if ((y + k) % 3 === 0) { t.set(x - 1, y, p(t.r())); t.set(x + 1, y, p(t.r())) } if ((y + k) % 6 === 4) for (const [a, b, c] of [[0, 0, '#ffd257'], [1, 0, '#ffb02e'], [0, 1, '#ffe89a'], [1, 1, '#ffcf4d']] as [number, number, string][]) t.set(x + a, y + b, hex(c)) } },
  crystal: (t) => { clear(t, GEM[2]); const p = pal(GEM); shard(t, 7.5, 15, 1, 6, p); shard(t, 3, 15, 7, 4, p); shard(t, 12, 15, 5, 5, p) },
  crystal_block: (t) => { const p = pal(GEM); t.each((x, y) => { const a = (x + y * 2) % 11, b = (x * 2 - y + 32) % 13; return p(0.12 + (a < 4 ? 0.3 : 0.12) + (b < 5 ? 0.28 : 0.06) + (a === 0 || b === 0 ? 0.28 : 0) + t.r() * 0.1) }) },
  bone_side: (t) => { const p = pal(['#c9bfa0', '#d8cfb2', '#e6dfc7', '#f1ecda']), c = Array.from({ length: 16 }, t.r); t.each((x, y) => p((x % 5 === 0 ? 0 : 0.35 + c[x] * 0.4) + t.r() * 0.2 + (y % 8 === 0 ? -0.15 : 0))) },
  bone_end: (t) => { const p = pal(['#b9ae8c', '#d8cfb2', '#e6dfc7', '#f1ecda']); t.each((x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return p(d > 6.5 ? 0.45 : d > 5 ? 0.1 : d < 2.5 ? 0.05 + t.r() * 0.15 : 0.6 + t.r() * 0.35) }) },
  rail: (t) => { clear(t, '#8d949c'); const w = pal(['#5f4526', '#74562f', '#8a683a']), m = pal(['#7d848c', '#a5acb4', '#c9cfd5']); for (const y of [2, 6, 10, 14]) for (let x = 1; x < 15; x++) { t.set(x, y, w(t.r())); t.set(x, y + 1, w(t.r() * 0.6)) } for (let y = 0; y < 16; y++) for (const x of [3, 12]) { t.set(x, y, m(0.5 + t.r() * 0.5)); t.set(x + 1, y, m(t.r() * 0.4)) } },
} as Record<string, (t: Tex) => void>)

for (let i = 0; i < 8; i++) { R[`fire_${i}`] = flame(i, false); R[`flame_${i}`] = flame(i, true) }
/** Upright picture of a tall plant, drawn in one go and cut in two, so that every blade runs through both halves. */
const TALL: Record<string, (t: Tex) => void> = {
  tall_grass: (t) => {
    clear(t, '#52943c'); const p = pal(['#336b27', '#3f7d2f', '#52943c', '#68ab4b', '#7cbd5a', '#93cd6d'])
    // Short dark blades first, then the tall ones in front of them.
    for (const [x0, h, lean, seed] of [[4, 9, -2, 0], [6, 13, 0.6, 0], [9, 11, -0.6, 0], [11, 14, 1, 0], [12, 8, 2, 0], [3, 19, -1.4, 0], [5, 27, -2.4, 1], [6, 22, 1.2, 0], [8, 30, 0.8, 1], [9, 20, 2.6, 0], [10, 25, 3, 0], [12, 29, 1.6, 1], [13, 17, 1.2, 0]] as const) {
      const back = h < 15, tall = h - t.r() * 2
      let was: number = x0
      for (let y = 0; y < tall; y++) {
        const k = y / tall, x = Math.max(1, Math.min(14, Math.round(x0 + lean * k * k * 1.5 - (lean > 0 ? 0.2 : -0.2) * (1 - k))))
        t.set(x, 31 - y, p((back ? 0.02 : 0.2) + k * (back ? 0.45 : 0.75) + (t.r() - 0.5) * 0.12)); if (x !== was) t.set(was, 31 - y, p((back ? 0.02 : 0.1) + k * 0.5)); was = x
      }
      if (seed) for (const [a, b] of [[0, 0], [0, 1], [0, 2], [1, 1], [-1, 2]]) if (was + a > 0 && was + a < 15) t.set(was + a, 32 - Math.ceil(tall) + b, mul(hex('#cdbb7a'), 0.88 + t.r() * 0.2))
    }
  },
  tall_fern: (t) => {
    clear(t, '#4f923c'); const p = pal(['#2f6526', '#3d7a30', '#4f923c', '#68ab4f', '#7dbd62'])
    for (let y = 1; y < 32; y++) t.set(7, y, p(0.05 + (1 - y / 32) * 0.35 + t.r() * 0.12))
    for (let i = 0; i < 12; i++) {
      const y0 = 29 - i * 2.45, len = Math.min(6.6, 3.4 + i * 1.1) * Math.min(1, (13 - i) / 7.5)
      for (const side of [-1, 1]) for (let k = 1; k <= len; k++) {
        const u = k / len, x = 7 + side * k, y = Math.round(y0 - k * 0.9 + u * u * len * 0.62 + (side > 0 ? 1 : 0))
        if (x < 1 || x > 14 || y < 0 || y > 31) continue
        t.set(x, y, p(0.42 + u * 0.5)); if (y < 31 && k < len - 0.6) t.set(x, y + 1, p(k % 2 ? 0.05 : 0.22))
      }
    }
  },
}
const GRAVE = ['#6f737a', '#7d8188', '#8b8f96', '#9a9ea4']
Object.assign(R, {
  grave_side: speckle(GRAVE, 4, 0.4),
  grave_top: overlay(speckle(GRAVE, 4, 0.4), MOSS, 0.2),
  grave_front: (t) => {
    speckle(GRAVE, 4, 0.4)(t)
    // The face that shows is the part from the third row to the thirteenth. A border, a flower and lines like worn words.
    for (let x = 3; x < 13; x++) { t.shade(x, 3, 1.14); t.shade(x, 12, 0.8) }
    for (let y = 4; y < 12; y++) { t.shade(3, y, 1.08); t.shade(12, y, 0.82) }
    for (const [x, y] of [[4, 12], [3, 11], [11, 12], [12, 10], [5, 12]]) t.set(x, y, mul(hex(MOSS[(x + y) % 3]), 0.95))
  },
} as Record<string, (t: Tex) => void>)

const DOORS: Record<string, [string[], boolean]> = Object.fromEntries(Object.entries(SMALL).map(([k, cs]) => [k, [cs, k === 'steel']]))

export const TS = 16
export { R as recipes }
let cache: Uint8ClampedArray[] | null = null
/** All tiles in registry order, 16×16 RGBA, top row first. */
export function paintTiles(): Uint8ClampedArray[] {
  if (cache) return cache
  const big = new Map<string, Tex>()
  cache = tiles.map((name) => {
    const m = /^(door|trap)_(\w+)_(\d)_(\d)$/.exec(name)
    if (m) {
      const key = m[1] + m[2]
      let t = big.get(key)
      if (!t) { t = new Tex(32, m[1] === 'door' ? 64 : 32, key); woodDoor(...DOORS[m[2]])(t); big.set(key, t) }
      const out = new Uint8ClampedArray(1024), ox = +m[3] * 16, oy = t.h - 16 - +m[4] * 16
      for (let y = 0; y < 16; y++) out.set(t.d.subarray(((oy + y) * 32 + ox) * 4, ((oy + y) * 32 + ox + 16) * 4), y * 64)
      return out
    }
    const sm = /^gate_(\w+)_(\d)$/.exec(name)
    if (sm) {
      let t = big.get(name.slice(0, -1))
      if (!t) { t = new Tex(16, 32, name.slice(0, -1)); smallDoor(SMALL[sm[1]], sm[1] === 'steel')(t); big.set(name.slice(0, -1), t) }
      return t.d.slice(+sm[2] ? 0 : 1024, +sm[2] ? 1024 : 2048)
    }
    const tp = /^(tall_\w+)_(\d)$/.exec(name)
    if (tp) {
      let t = big.get(tp[1])
      if (!t) { t = new Tex(16, 32, tp[1]); TALL[tp[1]](t); big.set(tp[1], t) }
      return t.d.slice(+tp[2] ? 0 : 1024, +tp[2] ? 1024 : 2048)
    }
    const t = new Tex(16, 16, name)
    const f = R[name]
    if (!f) throw new Error(`No texture recipe for ${name}`)
    f(t)
    return t.d
  })
  return cache
}

/** Sides of ground blocks that look like their tops, for hills without brown edges. */
export const GREEN_SIDES: [string, string, number][] = [['grass_side', 'grass_top', 0.9], ['podzol_side', 'podzol_top', 0.92], ['snowy_side', 'snow', 0.965]]
/** Everything the ground is drawn with, bottom row first, as the graphics card wants it. */
export function tileData(green: boolean): Uint8Array {
  const px = [...paintTiles()], data = new Uint8Array(px.length * TS * TS * 4)
  if (green) for (const [side, top, k] of GREEN_SIDES) { const i = tiles.indexOf(side), d = px[tiles.indexOf(top)].slice(); for (let j = 0; j < d.length; j += 4) { d[j] *= k; d[j + 1] *= k; d[j + 2] *= k } px[i] = d }
  px.forEach((d, i) => { for (let y = 0; y < TS; y++) data.set(d.subarray((TS - 1 - y) * TS * 4, (TS - y) * TS * 4), (i * TS + y) * TS * 4) })
  return data
}

/** Average colour of a tile, 0–255. */
export function tileColor(i: number): RGB {
  const d = paintTiles()[i]
  let r = 0, g = 0, b = 0, n = 0
  for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 20) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++ }
  return n ? [r / n, g / n, b / n] : [128, 128, 128]
}
