import { ENAMEL, tiles } from './blocks'

// Every texture is drawn here in code: 16×16 pixels, row 0 at the top.
type RGB = [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]

class Tex {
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

/** Picks from a small palette, which keeps things looking like pixel art rather than static. */
const pal = (cs: string[]) => { const p = cs.map(hex); return (t: number) => p[Math.max(0, Math.min(p.length - 1, Math.floor(t * p.length)))] }

const speckle = (cs: string[], blob = 4, grit = 0.45) => (t: Tex) => {
  const n = t.noise(blob), p = pal(cs)
  t.each((x, y) => p(n(x, y) * (1 - grit) + t.r() * grit))
}
const planks = (cs: string[]) => (t: Tex) => {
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
}
const bark = (cs: string[], marks?: string) => (t: Tex) => {
  const p = pal(cs), col = Array.from({ length: 16 }, t.r)
  t.each((x, y) => { const j = Math.floor(y / 5 + col[x] * 3); return p((col[x] * 0.6 + ((j * 7 + x * 3) % 5) / 5 * 0.25 + t.r() * 0.2)) })
  if (marks) for (let i = 0; i < 6; i++) { const x = t.ri(16), y = t.ri(16), l = 2 + t.ri(4); for (let k = 0; k < l; k++) t.set(x + k, y, hex(marks)) }
}
const rings = (inner: string[], rim: string) => (t: Tex) => {
  const p = pal(inner)
  t.each((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), e = Math.hypot(x - 7.5, y - 7.5)
    if (d > 7) return mul(hex(rim), 0.85 + t.r() * 0.3)
    return p((Math.floor(d * 0.5 + e * 0.5) % 2 ? 0.7 : 0.25) + (t.r() - 0.5) * 0.25)
  })
}
const leaves = (cs: string[]) => (t: Tex) => {
  const n = t.noise(4), p = pal(cs)
  t.each((x, y) => { const v = n(x, y) * 0.5 + t.r() * 0.6; return v < 0.26 ? mul(hex(cs[0]), 0.55) : p(v - 0.1) })
}
/** Brick courses with lit top edges and shaded bottoms. */
const bricks = (cs: string[], mortar: string, w = 8, h = 4, bevel = 0.1) => (t: Tex) => {
  const p = pal(cs), m = hex(mortar), tone = new Map<string, number>()
  t.each((x, y) => {
    const row = Math.floor(y / h), ox = (x + (row % 2 ? w / 2 : 0)) % 16, yy = y % h, xx = ox % w
    if (yy === h - 1 || xx === w - 1) return mul(m, 0.93 + t.r() * 0.14)
    const k = `${row},${Math.floor(ox / w)}`
    if (!tone.has(k)) tone.set(k, 0.25 + t.r() * 0.5)
    const c = p(tone.get(k)! + (t.r() - 0.5) * 0.3)
    return mul(c, yy === 0 || xx === 0 ? 1 + bevel : yy === h - 2 ? 1 - bevel : 1)
  })
}
const cobbles = (cs: string[], gap: string) => (t: Tex) => {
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
}
const overlay = (base: (t: Tex) => void, cs: string[], amount: number) => (t: Tex) => {
  base(t); const n = t.noise(4), p = pal(cs)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (n(x, y) + t.r() * 0.25 > 1 - amount) t.set(x, y, p(t.r()))
}
const plate = (c: string, rivets = true) => (t: Tex) => {
  const b = hex(c), n = t.noise(8)
  t.each((x, y) => mul(b, 0.94 + n(x, y) * 0.1 + (y % 2) * 0.015 + (t.r() - 0.5) * 0.03))
  for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.14); t.shade(0, i, 1.1); t.shade(i, 15, 0.76); t.shade(15, i, 0.8) }
  if (rivets) for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) { t.set(x, y, mul(b, 1.25)); t.shade(x, y + 1, 0.7) }
}
const flat = (c: string) => (t: Tex) => {
  const b = hex(c), n = t.noise(8)
  t.each((x, y) => mul(b, 0.985 + n(x, y) * 0.03))
  for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.05); t.shade(0, i, 1.035); t.shade(i, 15, 0.92); t.shade(15, i, 0.945) }
}
const glassTex = (c: string, a: number, edge = 210) => (t: Tex) => {
  const b = hex(c)
  t.each((x, y) => {
    const rim = x === 0 || y === 0 || x === 15 || y === 15
    if (rim) return [mix(b, [255, 255, 255], 0.35), edge]
    const g = x + y
    return [mix(b, [255, 255, 255], g === 9 || g === 10 || g === 14 ? 0.4 : 0), g === 9 || g === 10 || g === 14 ? a + 45 : a]
  })
}
const lightTex = (core: string, edge: string, frame?: string) => (t: Tex) => {
  t.each((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) / 7.5
    if (frame && d > 0.93) return hex(frame)
    return mul(mix(hex(core), hex(edge), d * d + (t.r() - 0.5) * 0.08), 1)
  })
}
const flower = (petal: string, heart: string, kind: number) => (t: Tex) => {
  const g = pal(['#3f7a35', '#58994a', '#6fb159'])
  t.each(() => [hex(petal), 0])
  for (let y = 8; y < 16; y++) t.set(7, y, g(t.r()))
  t.set(6, 12, g(0.6)); t.set(5, 11, g(0.9)); t.set(8, 13, g(0.5)); t.set(9, 12, g(0.9))
  const P = hex(petal), H = hex(heart)
  if (kind === 1) for (const [x, y] of [[7, 4], [6, 5], [8, 5], [7, 6], [5, 7], [6, 7], [9, 7], [8, 7], [7, 8], [7, 5]]) t.set(x, y, mul(P, 0.85 + t.r() * 0.3))
  else { for (let y = 3; y < 10; y++) for (let x = 4; x < 11; x++) { const d = Math.hypot(x - 7, y - 6); if (d < 3.3 && (kind === 0 || (x - 7) * (y - 6) === 0 || Math.abs(x - 7) === Math.abs(y - 6))) t.set(x, y, mul(P, d > 2.4 ? 0.82 : 1.02)) } t.set(7, 6, H); t.set(7, 5, H); t.set(6, 6, H) }
}
const woodDoor = (cs: string[], metal = false) => (t: Tex) => {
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
}

const OAK = ['#7d5a30', '#a47a45', '#b78a52', '#c59a60', '#d0a86e']
const BIRCH = ['#a08c62', '#cfba89', '#dcc99b', '#e5d5ab', '#eee0bb']
const WALNUT = ['#34221a', '#4c3226', '#5a3c2d', '#684736', '#755240']
const STONE = ['#74787f', '#80848b', '#8b8f95', '#969a9f']
const GRASS = ['#5b8a45', '#68984d', '#74a556', '#83b163']
const DIRT = ['#6b4a31', '#7a563a', '#886344', '#95704f']
const SLATE = ['#3e4550', '#47505c', '#515a67', '#5c6673']
const MOSS = ['#4a7434', '#5b8a3f', '#6d9c4a']

const R: Record<string, (t: Tex) => void> = {
  air: () => {},
  grass_top: speckle(GRASS, 4, 0.55),
  grass_side: (t) => { speckle(DIRT, 4, 0.55)(t); const p = pal(GRASS); for (let x = 0; x < 16; x++) { const h = 3 + t.ri(3); for (let y = 0; y < h; y++) t.set(x, y, p(y === h - 1 ? 0.05 : t.r())) } },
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
  carpet: (t) => t.each((x, y) => mul([222, 214, 200], 0.92 + ((x + y) & 1) * 0.06 + ((x >> 1) + (y >> 1) & 1) * 0.04 + (t.r() - 0.5) * 0.04)),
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

const DOORS: Record<string, [string[], boolean]> = { oak: [OAK, false], walnut: [WALNUT, false], steel: [['#59626c', '#7d8791', '#8c96a0', '#9ba5af', '#aab3bc'], true] }

export const TS = 16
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
    const t = new Tex(16, 16, name)
    const f = R[name]
    if (!f) throw new Error(`No texture recipe for ${name}`)
    f(t)
    return t.d
  })
  return cache
}

/** Average colour of a tile, 0–255. */
export function tileColor(i: number): RGB {
  const d = paintTiles()[i]
  let r = 0, g = 0, b = 0, n = 0
  for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 20) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++ }
  return n ? [r / n, g / n, b / n] : [128, 128, 128]
}
