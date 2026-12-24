import { tiles } from './blocks'
import { dyed, PARTS } from './hdparts'
import { heat, paintTiles, recipes, type RGB } from './textures'

/*
 * The realistic texture pack. Each material is drawn from layers of noise, cracks, stones, fibres and leaves at 64 or
 * 128 pixels a block, along with how high and how shiny every point is, so that light falls on it like on the real thing.
 * Colours come from the ordinary textures, which keeps every block recognisable. Whatever has no recipe of its own here
 * is made from its ordinary picture, smoothed and given relief.
 */
export interface HdTile { rgba: Uint8Array; bump: Uint8Array }

export let N = 128, M = 127
/** Pixels of a 128-pixel tile in this tile's pixels. */
export let S = 1
const TAU = Math.PI * 2
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const seedOf = (n: string) => { let s = 2166136261; for (let i = 0; i < n.length; i++) s = Math.imul(s ^ n.charCodeAt(i), 16777619); return s >>> 0 }

// ------------------------------------------------------------ noise, made once and shared
type Field = Float32Array
const bank = new Map<string, Field>()
/** Tileable noise with `fx` by `fy` waves across a block and finer ones on top, 0–1. */
function noise(fx: number, fy = fx, oct = 5, gain = 0.5): Field {
  const key = `${fx},${fy},${oct},${gain}`; let f = bank.get(key); if (f) return f
  f = new Float32Array(N * N); const R = rng(seedOf(key))
  let amp = 1, sum = 0
  for (let o = 0; o < oct; o++, fx *= 2, fy *= 2, amp *= gain) {
    if (o && fx > N / 2 && fy > N / 2) break
    const gx = Math.min(fx, N), gy = Math.min(fy, N), g = new Float32Array(gx * gy); for (let i = 0; i < g.length; i++) g[i] = R()
    sum += amp
    for (let y = 0; y < N; y++) {
      const v = (y / N) * gy, y0 = Math.floor(v), b = v - y0, w = b * b * b * (b * (b * 6 - 15) + 10), r0 = (y0 % gy) * gx, r1 = ((y0 + 1) % gy) * gx
      for (let x = 0; x < N; x++) { const u = (x / N) * gx, x0 = Math.floor(u), a = u - x0, q = a * a * a * (a * (a * 6 - 15) + 10), i0 = x0 % gx, i1 = (x0 + 1) % gx, t = g[r0 + i0] + (g[r0 + i1] - g[r0 + i0]) * q, z = g[r1 + i0] + (g[r1 + i1] - g[r1 + i0]) * q; f[y * N + x] += (t + (z - t) * w) * amp }
    }
  }
  for (let i = 0; i < f.length; i++) f[i] = clamp((f[i] / sum - 0.5) * 1.55 + 0.5)
  bank.set(key, f); return f
}
interface Cells { d: Field; e: Field; id: Uint16Array; tone: Float32Array; x: Field; y: Field }
const cellBank = new Map<string, Cells>()
/** Stones packed together: distance to the middle, to the nearest edge, and which stone it is. `sy` flattens them. */
function cells(n: number, k = 0, sy = 1): Cells {
  const key = `${n},${k},${sy}`; let c = cellBank.get(key); if (c) return c
  const R = rng(seedOf('c' + key)), ny = Math.max(1, Math.round(n * sy)), px = new Float32Array(n * ny), py = new Float32Array(n * ny), tone = new Float32Array(n * ny)
  for (let i = 0; i < px.length; i++) { px[i] = 0.12 + R() * 0.76; py[i] = 0.12 + R() * 0.76; tone[i] = R() }
  c = { d: new Float32Array(N * N), e: new Float32Array(N * N), id: new Uint16Array(N * N), tone, x: new Float32Array(N * N), y: new Float32Array(N * N) }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * n, v = (y / N) * ny, cx = Math.floor(u), cy = Math.floor(v)
    let a = 9, b = 9, id = 0, ax = 0, ay = 0, bx = 0, by = 0
    for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) {
      const q = (((cy + j) % ny) + ny) % ny * n + (((cx + i) % n) + n) % n, dx = cx + i + px[q] - u, dy = cy + j + py[q] - v, d = dx * dx + dy * dy
      if (d < a) { b = a; bx = ax; by = ay; a = d; ax = dx; ay = dy; id = q } else if (d < b) { b = d; bx = dx; by = dy }
    }
    const i = y * N + x, l = Math.hypot(bx - ax, by - ay) || 1
    c.d[i] = Math.sqrt(a); c.e[i] = ((ax + bx) * (bx - ax) + (ay + by) * (by - ay)) / 2 / l; c.id[i] = id; c.x[i] = -ax; c.y[i] = -ay
  }
  cellBank.set(key, c); return c
}

// ------------------------------------------------------------ the sheet a material is drawn on
export class Sheet {
  r = new Float32Array(N * N); g = new Float32Array(N * N); b = new Float32Array(N * N); a = new Float32Array(N * N).fill(1)
  h = new Float32Array(N * N) // height in blocks
  s = new Float32Array(N * N).fill(0.12) // how shiny: 0 not at all, above 0.75 metal
  R: () => number
  cavity = 1
  relief = 0.62
  constructor(public name: string) { this.R = rng(seedOf(name)) }
  /** A shared noise, moved to where this tile likes it. */
  n(fx: number, fy = fx, oct = 5, gain = 0.5) { const f = noise(fx, fy, oct, gain), ox = Math.floor(this.R() * N), oy = Math.floor(this.R() * N); return (x: number, y: number) => f[(((y + oy) & M) * N) + ((x + ox) & M)] }
  c(n: number, k = 0, sy = 1) { const c = cells(n, k, sy), ox = Math.floor(this.R() * N), oy = Math.floor(this.R() * N), t = Math.floor(this.R() * c.tone.length); return { at: (x: number, y: number) => (((y + oy) & M) * N) + ((x + ox) & M), ...c, toneAt: (i: number) => c.tone[(c.id[i] + t) % c.tone.length], raw: (i: number) => c.id[i] } }
  px(f: (x: number, y: number, i: number) => void) { for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) f(x, y, i) }
  set(i: number, c: RGB, k = 1) { this.r[i] = c[0] * k; this.g[i] = c[1] * k; this.b[i] = c[2] * k }
  mul(i: number, k: number) { this.r[i] *= k; this.g[i] *= k; this.b[i] *= k }
  to(i: number, c: RGB, t: number) { this.r[i] += (c[0] - this.r[i]) * t; this.g[i] += (c[1] - this.g[i]) * t; this.b[i] += (c[2] - this.b[i]) * t }
  /** Draws a tapering, bending line that lies on top of what is lower than it. */
  stroke(x: number, y: number, ang: number, len: number, w: number, col: RGB, z: number, o: { bend?: number; tip?: number; tipCol?: RGB; alpha?: number; shine?: number; rise?: number; wrap?: boolean; down?: boolean } = {}) {
    const n = Math.max(2, Math.ceil(len / 0.7)), wrap = o.wrap ?? true, tc = o.tipCol ?? col
    for (let k = 0; k <= n; k++) {
      const t = k / n, rr = Math.max(0.45, w * (1 - t * (o.tip ?? 0.85))), zz = z + (o.rise ?? 0) * t, x0 = Math.floor(x - rr), x1 = Math.ceil(x + rr), y0 = Math.floor(y - rr), y1 = Math.ceil(y + rr)
      for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
        const d = Math.hypot(X - x, Y - y); if (d > rr) continue
        if ((!wrap && (X < 0 || X > M)) || ((!wrap || o.down) && (Y < 0 || Y > M))) continue
        const i = ((Y & M) * N) + (X & M), q = zz + (1 - (d / rr) ** 2) * rr * 0.6 / N
        if (q < this.h[i] && this.a[i] > 0) continue
        const lit = 0.8 + 0.22 * (1 - d / rr) + t * 0.1
        this.r[i] = (col[0] + (tc[0] - col[0]) * t) * lit; this.g[i] = (col[1] + (tc[1] - col[1]) * t) * lit; this.b[i] = (col[2] + (tc[2] - col[2]) * t) * lit; this.h[i] = q; this.a[i] = o.alpha ?? 1; if (o.shine !== undefined) this.s[i] = o.shine
      }
      x += Math.cos(ang) * (len / n); y += Math.sin(ang) * (len / n); ang += ((o.bend ?? 0) * 1) / n
    }
  }
  /** A pointed leaf with a rib, seen from above. */
  leaf(x: number, y: number, ang: number, len: number, w: number, col: RGB, z: number, o: { wrap?: boolean; round?: number; rib?: number; alpha?: number; tilt?: number; notch?: boolean } = {}) {
    const c = Math.cos(ang), s = Math.sin(ang), L = Math.ceil(len) + 1, wrap = o.wrap ?? true, pw = o.round ?? 1
    for (let Y = Math.floor(y - L); Y <= y + L; Y++) for (let X = Math.floor(x - L); X <= x + L; X++) {
      if (!wrap && (X < 0 || Y < 0 || X > M || Y > M)) continue
      const dx = X - x, dy = Y - y, u = (dx * c + dy * s) / len, v = (-dx * s + dy * c) / w
      if (u < -1 || u > 1) continue
      let e = Math.pow(1 - u * u, pw) * (o.notch ? 0.72 + 0.28 * Math.abs(Math.cos(u * 7)) : 1); const q = Math.abs(v)
      if (q > e) continue
      const i = ((Y & M) * N) + (X & M), f = 1 - q / Math.max(e, 0.01), hh = z + (o.tilt ?? 0) * u + Math.min(f, 0.6) * w * 0.5 / N
      if (hh < this.h[i] && this.a[i] > 0) continue
      const vein = Math.abs(((u * 6 - q * 2.4) % 1 + 1) % 1 - 0.5) < 0.09 ? 0.9 : 1, mid = q < 0.11 ? 1.22 - (o.rib ?? 0) : 1
      this.set(i, col, (0.72 + 0.38 * Math.min(1, f * 1.6)) * mid * vein); this.h[i] = hh; this.a[i] = o.alpha ?? 1; this.s[i] = 0.2
    }
  }
  disc(x: number, y: number, r: number, f: (d: number, i: number, dx: number, dy: number) => void, wrap = false) {
    for (let Y = Math.floor(y - r); Y <= y + r; Y++) for (let X = Math.floor(x - r); X <= x + r; X++) { if (!wrap && (X < 0 || Y < 0 || X > M || Y > M)) continue; const d = Math.hypot(X - x, Y - y) / r; if (d <= 1) f(d, ((Y & M) * N) + (X & M), (X - x) / r, (Y - y) / r) }
  }
  /** Starts with nothing there. */
  clear(c: RGB) { this.a.fill(0); this.h.fill(-1); this.r.fill(c[0]); this.g.fill(c[1]); this.b.fill(c[2]) }
  bevel(w: number, depth: number, k = 0.12) { this.px((x, y, i) => { const e = Math.min(x, y, M - x, M - y); if (e < w) { const t = 1 - e / w; this.h[i] -= depth * t * t; this.mul(i, 1 - k * t * t) } }) }
  finish(): HdTile {
    const { r, g, b, a, h, s } = this, rgba = new Uint8Array(N * N * 4), bump = new Uint8Array(N * N * 4)
    // Hollows are darker than what stands out, over two sizes.
    const soft = blur(h, Math.max(1, Math.round(3 * S))), wide = blur(soft, Math.max(2, Math.round(9 * S)))
    let lo = 9, hi = -9; for (let i = 0; i < h.length; i++) if (a[i] > 0) { lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]) }
    const span = Math.max(0.004, hi - lo)
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const at = (X: number, Y: number) => { const j = ((Y & M) * N) + (X & M); return a[j] > 0 ? h[j] : h[i] }
      const k = clamp(1 + ((h[i] - soft[i]) * 16 + (soft[i] - wide[i]) * 9) * this.cavity, 0.42, 1.3)
      const o = i * 4; rgba[o] = clamp(r[i] * k, 0, 255); rgba[o + 1] = clamp(g[i] * k, 0, 255); rgba[o + 2] = clamp(b[i] * k, 0, 255); rgba[o + 3] = clamp(a[i]) * 255
      const dx = (at(x + 1, y) - at(x - 1, y)) * N * 0.5 * this.relief, dy = (at(x, y + 1) - at(x, y - 1)) * N * 0.5 * this.relief, l = 1 / Math.hypot(dx, dy, 1)
      bump[o] = 127.5 - dx * l * 127; bump[o + 1] = 127.5 + dy * l * 127; bump[o + 2] = clamp((h[i] - lo) / span) * 255; bump[o + 3] = clamp(s[i]) * 255
    }
    return { rgba, bump }
  }
}
function blur(f: Field, r: number): Field {
  const t = new Float32Array(N * N), o = new Float32Array(N * N), n = r * 2 + 1
  for (let y = 0; y < N; y++) { let s = 0; for (let x = -r; x <= r; x++) s += f[y * N + (x & M)]; for (let x = 0; x < N; x++) { t[y * N + x] = s / n; s += f[y * N + ((x + r + 1) & M)] - f[y * N + ((x - r) & M)] } }
  for (let x = 0; x < N; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[(y & M) * N + x]; for (let y = 0; y < N; y++) { o[y * N + x] = s / n; s += t[((y + r + 1) & M) * N + x] - t[((y - r) & M) * N + x] } }
  return o
}
/** Colours running through a palette without steps. */
const ramp = (cs: string[]) => { const p = cs.map(hex); return (t: number): RGB => { t = clamp(t) * (p.length - 1); const i = Math.min(p.length - 2, Math.floor(t)); return p.length < 2 ? p[0] : mixc(p[i], p[i + 1], t - i) } }

// ------------------------------------------------------------ materials
export type Paint = (t: Sheet) => void
const soil = (cs: string[], o: { stones?: number; wet?: number; rough?: number; stone?: string } = {}): Paint => (t) => {
  const p = ramp(cs), a = t.n(4, 4, 6, 0.55), f = t.n(24, 24, 3, 0.6), c = t.c(14), q = t.c(7, 1), st = hex(o.stone ?? '#8d857b'), rough = o.rough ?? 1, few = 1 - (o.stones ?? 0.12)
  t.px((x, y, i) => {
    const j = c.at(x, y), v = a(x, y), g = f(x, y), clod = clamp(c.e[j] * 3.2) * (0.4 + 0.6 * c.toneAt(j))
    t.h[i] = (v * 0.05 + clod * 0.016 + g * 0.016) * rough; t.set(i, p(0.12 + v * 0.5 + clod * 0.12 + (g - 0.5) * 0.45)); t.s[i] = 0.02 + (o.wet ?? 0) * (0.35 + 0.5 * (1 - v))
    const k = q.at(x, y), z = q.toneAt(k)
    if (z > few) { const R = 0.2 + (z - few) * 1.6 * 0.3 + 0.12 * ((q.raw(k) * 7) % 5) / 5, d = q.d[k] / R; if (d < 1) { const u = Math.sqrt(1 - d * d); t.h[i] = Math.max(t.h[i], 0.018 + v * 0.03 + u * 0.03); t.to(i, st, 0.55 + 0.3 * u); t.mul(i, 0.82 + 0.26 * u + (g - 0.5) * 0.2); t.s[i] = 0.18 } else if (d < 1.25) t.mul(i, 0.78) }
  })
}
/** Thin wandering cracks: near zero where noise crosses its middle. */
const crackAt = (f: (x: number, y: number) => number, w: number) => (x: number, y: number) => clamp(Math.abs(f(x, y) - 0.5) / w)
const rock = (cs: string[], o: { crack?: number; layer?: boolean; deep?: number } = {}): Paint => (t) => {
  const p = ramp(cs), a = o.layer ? t.n(2, 6, 6, 0.55) : t.n(3, 3, 6, 0.55), f = t.n(16, o.layer ? 32 : 16, 4, 0.6), k1 = crackAt(t.n(3, o.layer ? 5 : 3, 5, 0.5), 0.016), k2 = crackAt(t.n(6, 6, 4, 0.5), 0.018), m = t.n(8, 8, 3), sp = t.c(30), deep = o.deep ?? 1, few = o.crack ?? 1
  t.px((x, y, i) => {
    const v = a(x, y), g = f(x, y), w = m(x, y), c1 = few ? 1 - (1 - k1(x, y)) * step(0.42, 0.62, w) * few : 1, c2 = few ? 1 - (1 - k2(x, y)) * step(0.55, 0.72, w) * 0.7 * few : 1, j = sp.at(x, y), s = sp.toneAt(j)
    t.h[i] = (v * 0.075 + g * 0.014 - (1 - c1) * 0.03 - (1 - c2) * 0.014) * deep
    t.set(i, p(0.08 + v * 0.62 + (g - 0.5) * 0.5 + 0.12), (0.62 + 0.38 * Math.min(c1, c2)) * (s > 0.93 && sp.d[j] < 0.32 ? 1.16 : s < 0.06 && sp.d[j] < 0.35 ? 0.8 : 1)); t.s[i] = 0.16 + g * 0.1
  })
}
/** Rock made of coarse grains of several minerals. */
const grains = (cs: string[], extra: string[], smooth = false): Paint => (t) => {
  const p = ramp(cs), e = extra.map(hex), c = t.c(26), d = t.c(44, 1), v = t.n(4, 4, 5), g = t.n(24, 24, 3)
  t.px((x, y, i) => {
    const j = c.at(x, y), q = c.toneAt(j), k = d.at(x, y), w = d.toneAt(k), col = q > 0.86 ? e[0] : q < 0.12 ? e[1] : p(0.15 + v(x, y) * 0.4 + q * 0.4)
    t.set(i, col, 0.9 + w * 0.2 + (g(x, y) - 0.5) * 0.14); t.h[i] = smooth ? v(x, y) * 0.006 : v(x, y) * 0.05 + clamp(c.e[j] * 3) * 0.008 + g(x, y) * 0.01; t.s[i] = smooth ? 0.52 + q * 0.12 : 0.16 + (q > 0.86 ? 0.25 : 0)
  })
  if (smooth) t.bevel(4 * S, 0.02, 0.22)
}
const sand = (cs: string[], o: { rip?: number } = {}): Paint => (t) => {
  const p = ramp(cs), a = t.n(3, 3, 4), b = t.n(2, 4, 3), f = t.n(64, 64, 1), g = t.n(32, 32, 2), rip = o.rip ?? 1
  t.px((x, y, i) => { const w = Math.sin((y / N) * TAU * 5 + (b(x, y) - 0.5) * 9) * 0.5 + 0.5, v = a(x, y), q = f(x, y), r = g(x, y); t.h[i] = (v * 0.022 + w * w * 0.011 * rip) + (q - 0.5) * 0.0022 + (r - 0.5) * 0.002; t.set(i, p(0.32 + v * 0.3 + w * 0.2 * rip + (q - 0.5) * 0.36), 0.98 + (r - 0.5) * 0.07); t.s[i] = q > 0.86 ? 0.4 : 0.06 })
  t.cavity = 0.6
}
const snow = (cs: string[]): Paint => (t) => {
  const p = ramp(cs), a = t.n(2, 2, 4, 0.45), f = t.n(64, 64, 1), g = t.n(12, 12, 3)
  t.px((x, y, i) => { const v = a(x, y), q = f(x, y), r = g(x, y); t.h[i] = v * 0.06 + r * 0.012 + q * 0.004; t.set(i, p(0.25 + v * 0.6 + (r - 0.5) * 0.35), 0.97); t.s[i] = q > 0.9 ? 0.62 : 0.2 }); t.cavity = 0.55
}
/** Short blades lying over one another, seen from above. */
const turf = (cs: string[], o: { alpha?: number; n?: number; len?: number; w?: number } = {}): Paint => (t) => {
  const p = ramp(cs), a = t.n(3, 3, 4), n = o.n ?? 1500, A = o.alpha ?? 1; t.relief = 0.5
  t.px((x, y, i) => { t.set(i, p(0.05), 0.55 + a(x, y) * 0.2); t.h[i] = 0; t.a[i] = A })
  for (let k = 0; k < n; k++) { const x = t.R() * N, y = t.R() * N, v = a(Math.floor(x), Math.floor(y)), z = (k / n) * 0.05 + v * 0.03; t.stroke(x, y, t.R() * TAU, (o.len ?? 13) * S * (0.6 + t.R() * 0.8), (o.w ?? 1.5) * S, p(0.12 + (k / n) * 0.42 + v * 0.25 + (t.R() - 0.5) * 0.35), z, { bend: (t.R() - 0.5) * 1.6, rise: 0.022, tipCol: p(0.4 + (k / n) * 0.35 + t.R() * 0.2), alpha: A, shine: 0.1 }) }
}
export const boards = (cs: string[], o: { rows?: number; joint?: boolean; nails?: boolean; upright?: boolean; gap?: number } = {}): Paint => (t) => {
  const p = ramp(cs), rows = o.rows ?? 4, g = t.n(2, 26, 4, 0.6), w = t.n(2, 5, 3), fine = t.n(4, 64, 1), bh = N / rows, tone = Array.from({ length: rows * 2 }, () => t.R()), joint = Array.from({ length: rows }, (_, i) => Math.floor((((i * 7 + 3) % 16) / 16) * N)), kn = Array.from({ length: rows }, () => [t.R() * N, 0.3 + t.R() * 0.4, t.R()]), gap = (o.gap ?? 1.6) * S
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = o.upright ? x * N + y : y * N + x, row = Math.floor(y / bh), yy = y - row * bh, X = o.joint === false ? 0 : (x - joint[row] + N) % N, half = row * 2 + (o.joint === false ? 0 : X < N / 2 ? 0 : 1)
    const shift = Math.floor(tone[half] * N), [kx, ky, kz] = kn[row]; let dx = ((x - kx + N * 1.5) % N) - N / 2, dy = yy - ky * bh, kd = Math.hypot(dx * 0.6, dy) / (5 * S)
    // Grain bends around knots.
    const bend = kz > 0.45 ? Math.exp(-kd * kd * 0.35) * 5 * S * Math.sign(dy || 1) : 0, sx = x + shift, sy = Math.floor(y + bend + (w(sx & M, y) - 0.5) * 6 * S) & M
    const v = g(sx & M, sy), q = fine(sx & M, sy)
    let k = 0.18 + tone[half] * 0.3 + v * 0.42 + (q - 0.5) * 0.18, h = 0.03 + v * 0.007 + q * 0.004, m = 1
    if (kz > 0.45 && kd < 1.15) { const ring = 0.5 + 0.5 * Math.sin(kd * 11); k = 0.02 + 0.2 * kd * ring; h -= 0.003 * (1 - kd * 0.5); m = 0.82 }
    const e = Math.min(yy, bh - 1 - yy), ex = o.joint === false ? 99 : Math.min(X, N - 1 - X), edge = Math.min(e, ex)
    if (edge < gap) { const u = edge / gap; h -= 0.03 * (1 - u); m *= 0.34 + 0.5 * u } else if (edge < gap * 2.4) { h -= 0.004 * (1 - (edge - gap) / (gap * 1.4)); if (yy < bh / 2 && e < ex) m *= 1.07 }
    if (o.nails !== false && o.joint !== false) for (const nx of [4 * S, N - 5 * S]) for (const ny of [0.25, 0.75]) { const d = Math.hypot(X - nx, yy - ny * bh) / (1.7 * S); if (d < 1) { k = 0; m = 0.5 + 0.35 * (1 - d); h = 0.031 + 0.003 * (1 - d); t.s[i] = 0.5 } }
    t.set(i, p(k), m); t.h[i] = h; if (t.s[i] < 0.5) t.s[i] = 0.2 + v * 0.12
  }
}
const barkOf = (cs: string[], marks?: string): Paint => (t) => {
  const p = ramp(cs), a = t.n(9, 2, 5, 0.55), b = t.n(16, 5, 4, 0.55), w = t.n(3, 4, 3), f = t.n(40, 20, 2)
  if (marks) { // smooth, pale bark with dark bands
    const m = hex(marks), l = t.n(3, 30, 3, 0.5), z = t.n(4, 10, 2), n = t.n(4, 4, 5)
    t.px((x, y, i) => { const v = n(x, y), d = step(0.66, 0.78, l(x, y)) * step(0.5, 0.62, z(x, y)); t.set(i, p(0.25 + v * 0.6 + (f(x, y) - 0.5) * 0.25)); t.to(i, m, d * 0.88); t.h[i] = v * 0.014 - d * 0.016 + f(x, y) * 0.003; t.s[i] = 0.2 }); return
  }
  t.px((x, y, i) => { const s = Math.floor((w(x, y) - 0.5) * 14 * S), v = 1 - Math.abs(a((x + s) & M, y) * 2 - 1), q = 1 - Math.abs(b((x + s) & M, y) * 2 - 1), r = f(x, y), h = Math.pow(v, 0.7) * 0.6 + q * 0.4; t.h[i] = h * 0.085 + r * 0.008; t.set(i, p(h * 0.85 + (r - 0.5) * 0.35), 0.55 + 0.55 * h); t.s[i] = 0.07 })
}
const endGrain = (cs: string[], rim: string): Paint => (t) => {
  const p = ramp(cs), rc = hex(rim), w = t.n(3, 3, 4), f = t.n(32, 32, 2), c = (N - 1) / 2, sp = Array.from({ length: 9 }, () => t.R() * TAU), L = sp.map(() => 0.35 + t.R() * 0.6)
  t.px((x, y, i) => {
    const dx = x - c, dy = y - c, sq = Math.max(Math.abs(dx), Math.abs(dy)) / c, ro = Math.hypot(dx, dy) / c, d = sq * 0.45 + ro * 0.55 + (w(x, y) - 0.5) * 0.09, r = f(x, y)
    if (sq > 0.88 + (w(y, x) - 0.5) * 0.05) { t.set(i, rc, 0.62 + r * 0.55); t.h[i] = 0.036 + r * 0.02 - (sq > 0.97 ? 0.012 : 0); t.s[i] = 0.06; return }
    const ring = Math.pow(0.5 + 0.5 * Math.sin(d * 62), 2), an = Math.atan2(dy, dx); let crack = 0
    sp.forEach((s, k) => { const q = Math.abs(((an - s + Math.PI * 3) % TAU) - Math.PI) * ro * c; if (ro < L[k] && q < 0.9 * S + ro) crack = Math.max(crack, 1 - q / (0.9 * S + ro)) })
    t.set(i, p(0.72 - ring * 0.5 + (r - 0.5) * 0.25 - (ro < 0.07 ? 0.4 : 0)), 1 - crack * 0.55); t.h[i] = 0.02 - ring * 0.003 + r * 0.003 - crack * 0.02; t.s[i] = 0.14
  })
}
const foliage = (cs: string[], o: { needles?: boolean; snow?: boolean; round?: boolean; long?: boolean } = {}): Paint => (t) => {
  const p = ramp(cs), a = t.n(3, 3, 3), under = t.n(8, 8, 3); t.relief = 0.45; t.px((x, y, i) => { t.set(i, p(0.1), 0.3 + under(x, y) * 0.35); t.h[i] = 0 })
  if (o.needles) for (let k = 0; k < 95; k++) { // twigs with needles on both sides
    const x = t.R() * N, y = t.R() * N, an = t.R() * TAU, z = 0.02 + (k / 95) * 0.1, L = 20 * S, c = 0.15 + (k / 95) * 0.5
    t.stroke(x, y, an, L, 1.1 * S, [88, 66, 44], z, { tip: 0.4 })
    for (let q = 2; q < 15; q++) for (const d of [-1, 1]) t.stroke(x + Math.cos(an) * L * (q / 15), y + Math.sin(an) * L * (q / 15), an + d * 0.85, (8 - q * 0.25) * S, 0.75 * S, p(c + (t.R() - 0.5) * 0.25), z + 0.004, { tipCol: p(c + 0.35), rise: 0.01, tip: 0.6 })
  } else {
    const n = o.long ? 190 : 330
    for (let k = 0; k < n; k++) { const x = t.R() * N, y = t.R() * N, z = 0.02 + (k / n) * 0.12, v = a(Math.floor(x), Math.floor(y)); t.leaf(x, y, t.R() * TAU, (o.long ? 17 : 9.5) * S * (0.75 + t.R() * 0.5), (o.long ? 3 : o.round ? 6.4 : 4.8) * S, p(0.05 + (k / n) * 0.6 + v * 0.2 + (t.R() - 0.5) * 0.3), z, { round: o.round ? 0.5 : 0.8, tilt: (t.R() - 0.5) * 0.02 }) }
  }
  if (o.snow) { const m = t.n(3, 3, 5); t.px((x, y, i) => { const v = step(0.44, 0.56, m(x, y) + (t.h[i] - 0.08) * 2); if (v > 0) { t.to(i, [240, 246, 252], v); t.h[i] += v * 0.03 } }) }
}
const masonry = (cs: string[], mortar: string, w: number, h: number, o: { crack?: boolean; clay?: boolean } = {}): Paint => (t) => {
  const p = ramp(cs), m = hex(mortar), W = (w / 16) * N, H = (h / 16) * N, a = t.n(4, 4, 6, 0.55), f = t.n(24, 24, 3), g = t.n(48, 48, 1), wob = t.n(8, 8, 3), k1 = crackAt(t.n(2, 2, 6, 0.55), 0.014), tone = new Map<number, number>(), gap = 2.6 * S
  t.px((x, y, i) => {
    const row = Math.floor(y / H), ox = (x + (row % 2 ? W / 2 : 0)) % N, col = Math.floor(ox / W), xx = ox - col * W, yy = y - row * H, id = row * 16 + col; if (!tone.has(id)) tone.set(id, t.R())
    const n = tone.get(id)!, e = Math.min(xx, yy, W - 1 - xx, H - 1 - yy) + (wob(x, y) - 0.5) * 5 * S, v = a((x + Math.floor(n * 97)) & M, y), r = f(x, y), q = g(x, y)
    if (e < gap) { t.set(i, m, 0.72 + r * 0.34 + (q - 0.5) * 0.18); t.h[i] = 0.008 + r * 0.008; t.s[i] = 0.05; return }
    const edge = clamp((e - gap) / (4 * S)), cr = o.crack ? 1 - (1 - k1(x, y)) : 1
    t.h[i] = 0.02 + Math.sqrt(edge) * 0.032 + v * 0.02 + (r - 0.5) * 0.008 + (n - 0.5) * 0.008 - (1 - cr) * 0.03
    t.set(i, p(0.1 + n * 0.42 + v * 0.4 + (r - 0.5) * 0.35), (0.84 + 0.16 * edge) * (0.55 + 0.45 * cr) * (o.clay && q > 0.88 ? 0.7 : 1)); t.s[i] = o.clay ? 0.1 : 0.16 + r * 0.08
  })
}
const stones = (cs: string[], gap: string, o: { n?: number; round?: number; glow?: boolean } = {}): Paint => (t) => {
  const p = ramp(cs), m = hex(gap), c = t.c(o.n ?? 4, 2, 1.25), a = t.n(5, 5, 5, 0.55), f = t.n(24, 24, 3)
  t.px((x, y, i) => {
    const j = c.at(x, y), e = c.e[j] + (f(x, y) - 0.5) * 0.045, n = c.toneAt(j), v = a(x, y), r = f(x, y)
    if (e < 0.045) { t.set(i, m, o.glow ? 1.15 : 0.6 + r * 0.4); t.h[i] = r * 0.012; t.s[i] = 0.05; return }
    const u = Math.min(1, (e - 0.045) / (o.round ?? 0.26)); t.h[i] = 0.012 + Math.sqrt(u) * 0.075 + v * 0.018 + r * 0.007; t.set(i, p(0.08 + n * 0.45 + v * 0.35 + (r - 0.5) * 0.35), 0.62 + 0.4 * Math.sqrt(u)); t.s[i] = 0.17 + r * 0.1
  })
}
const metal = (c: string, o: { rivets?: boolean; old?: boolean } = {}): Paint => (t) => {
  const b = hex(c), g = t.n(2, 64, 1), w = t.n(3, 3, 4), k = t.n(2, 40, 2, 0.6)
  t.px((x, y, i) => { const q = g(x, y), v = w(x, y), sc = k(x, y) > 0.86 ? 0.06 : 0; t.set(i, b, 0.82 + q * 0.1 + v * 0.14 + sc); t.h[i] = 0.02 + q * 0.0022 + v * 0.004; t.s[i] = 0.93 - v * 0.12 })
  if (o.old) { const m = t.n(3, 3, 5), e = hex('#b86f48'); t.px((x, y, i) => { const v = step(0.6, 0.74, m(x, y)); t.to(i, e, v * 0.6); t.s[i] = 0.3 + v * 0.55; t.h[i] += (1 - v) * 0.006 * w(y, x) }) }
  // a pressed frame
  t.px((x, y, i) => { const e = Math.min(x, y, M - x, M - y) / S; if (e < 3) { t.h[i] -= 0.02 * (1 - e / 3) ** 2; t.mul(i, 0.62 + 0.38 * (e / 3)) } else if (e > 9 && e < 12) { t.h[i] -= 0.008 * Math.sin(((e - 9) / 3) * Math.PI); t.mul(i, 0.8) } })
  if (o.rivets !== false) for (const x of [19, 108]) for (const y of [19, 108]) t.disc(x * S, y * S, 4.6 * S, (d, i) => { const u = Math.sqrt(1 - d * d); t.h[i] = 0.02 + u * 0.022; t.mul(i, 0.75 + 0.45 * u) })
}
/** Fired, glazed tiles: even colour, soft waves, rounded edges. */
const glaze = (c: string): Paint => (t) => {
  const b = hex(c), a = t.n(2, 2, 3), f = t.n(6, 6, 2), g = t.n(48, 48, 1)
  t.px((x, y, i) => { const v = a(x, y), q = g(x, y); t.set(i, b, 0.93 + v * 0.12 + (q > 0.93 ? -0.05 : 0)); t.h[i] = 0.02 + v * 0.005 + f(x, y) * 0.0025; t.s[i] = 0.62 }); t.bevel(5 * S, 0.02, 0.3); t.cavity = 0.6
}
const wool = (c: RGB): Paint => (t) => {
  // knitted rows of loops, a little uneven and fuzzy
  const a = t.n(4, 4, 4), f = t.n(48, 48, 1), C = 12, W = N / C, H = N / 16
  t.relief = 0.5; t.cavity = 0.8
  t.px((x, y, i) => { t.set(i, c, 0.6 + a(x, y) * 0.12); t.h[i] = 0; t.s[i] = 0.02 })
  for (let q = 0; q < 16; q++) for (let k = 0; k < C; k++) for (const d of [-1, 1]) {
    const x = (k + 0.5) * W, y = (q + 0.5) * H, v = a(Math.floor(x), Math.floor(y)), m = 0.8 + v * 0.22 + (t.R() - 0.5) * 0.1
    for (let e = 0; e < 3; e++) t.stroke(x + d * (W * 0.34 - e * S * 0.7), y - H * 0.75, Math.PI / 2 + d * 0.42, H * 1.55, (2.5 - e * 0.75) * S, [c[0] * (m + e * 0.05), c[1] * (m + e * 0.05), c[2] * (m + e * 0.05)], 0.02 + e * 0.003 + (15 - q) * 0.0004, { tip: 0.25, shine: 0.02 })
  }
  for (let k = 0; k < 260; k++) { const m = 0.9 + t.R() * 0.2; t.stroke(t.R() * N, t.R() * N, t.R() * TAU, 9 * S * (0.5 + t.R()), 0.5 * S, [c[0] * m, c[1] * m, c[2] * m], 0.034, { bend: (t.R() - 0.5) * 4, tip: 0.3, shine: 0.02 }) }
  t.px((x, y, i) => t.mul(i, 0.93 + f(x, y) * 0.14))
}
/** Straws lying side by side. */
const straw = (cs: string[], ang: number, n = 1300): Paint => (t) => { const p = ramp(cs); t.px((_x, _y, i) => { t.set(i, p(0), 0.5); t.h[i] = 0 }); for (let k = 0; k < n; k++) t.stroke(t.R() * N, t.R() * N, ang + (t.R() - 0.5) * 0.35, 30 * S * (0.5 + t.R()), 1.3 * S, p(0.1 + (k / n) * 0.5 + t.R() * 0.4), (k / n) * 0.05, { tip: 0.2, bend: (t.R() - 0.5) * 0.3, shine: 0.22 }) }
const facets = (cs: string[], n = 5): Paint => (t) => {
  const p = ramp(cs), c = t.c(n, 3), f = t.n(16, 16, 2)
  t.px((x, y, i) => { const j = c.at(x, y), id = c.raw(j), a = ((id * 2654435761) >>> 0) / 4294967296 * TAU, k = 0.16 + c.toneAt(j) * 0.16, u = c.x[j] * Math.cos(a) + c.y[j] * Math.sin(a), e = c.e[j]; t.h[i] = 0.05 + u * k * 0.42 / Math.max(1, n / 5) + Math.min(e, 0.05) * 0.2; t.set(i, p(clamp(0.45 + u * 0.75 + (c.toneAt(j) - 0.5) * 0.3 + (e < 0.03 ? 0.35 : 0))), 0.95 + (f(x, y) - 0.5) * 0.1); t.s[i] = 0.7 }); t.cavity = 0.3
}
const oreIn = (base: Paint, cs: string[], shape: number): Paint => (t) => {
  base(t); const p = ramp(cs), f = t.n(12, 12, 3), spots = shape === 2 ? [[4, 4], [11, 3], [7, 8], [13, 10], [4, 12], [10, 14]] : [[3.5, 4], [10.5, 3], [7.5, 8.3], [13, 9.5], [3.5, 12.5], [10.5, 13.5]]
  for (const [X, Y] of spots) for (let k = 0, n = shape === 1 ? 4 : 6; k < n; k++) {
    const a = (k / n) * TAU + t.R(), d = (k ? 5.5 + t.R() * 3 : 0) * S, x = (X / 16) * N + Math.cos(a) * d + (t.R() - 0.5) * 5 * S, y = (Y / 16) * N + Math.sin(a) * d, r = (shape === 1 ? 6.5 : 4.4 + t.R() * 3.2) * S, sides = 5 + Math.floor(t.R() * 3), turn = t.R() * TAU, tilt = t.R() * TAU, tone = 0.25 + t.R() * 0.4
    t.disc(x, y, r * 1.25, (dd, i, dx, dy) => {
      const an = ((Math.atan2(dy, dx) + turn + TAU) % TAU) / TAU * sides, u = Math.abs((an % 1) - 0.5) * 2, lim = Math.cos(Math.PI / sides) / Math.cos((Math.PI / sides) * u) / 1.25 * 0.95; if (dd > lim) { if (dd < lim * 1.18) t.mul(i, 0.7); return }
      const face = Math.cos((Math.floor(an) / sides) * TAU - turn - tilt), top = dd < lim * 0.5; t.set(i, p(clamp(tone + (top ? 0.25 : face * 0.32) + (dd > lim * 0.88 ? 0.2 : 0))), 0.93 + (f(i & M, i >> 7) - 0.5) * 0.12); t.h[i] = 0.1 + (top ? 0.024 : 0.024 * (1 - (dd / lim - 0.5) * 1.8)); t.s[i] = shape === 0 && t.name.includes('coal') ? 0.4 : 0.85
    })
  }
}
const patches = (base: Paint, over: Paint, cs: string[], amount: number): Paint => (t) => {
  base(t); const o = new Sheet(t.name + '+'); over(o); const m = t.n(3, 3, 5, 0.55), p = ramp(cs); void p
  t.px((x, y, i) => { const v = step(0.5, 0.6, m(x, y) - 0.56 + amount * 0.62 + 0.28 - (t.h[i] - 0.05) * 1.2); if (v > 0) { t.to(i, [o.r[i], o.g[i], o.b[i]], v); t.h[i] = t.h[i] * (1 - v * 0.5) + v * (0.03 + o.h[i] * 0.8); t.s[i] = t.s[i] * (1 - v) + o.s[i] * v } })
}
const pane = (c: string, a: number, frosted: boolean): Paint => (t) => {
  const b = hex(c), f = t.n(3, 3, 4), g = t.n(28, 28, 3), l = mixc(b, [255, 255, 255], 0.45)
  t.px((x, y, i) => { const e = Math.min(x, y, M - x, M - y) / S, v = f(x, y); if (e < 6) { const u = e / 6; t.set(i, l, 0.72 + 0.34 * Math.sin(u * Math.PI)); t.a[i] = 0.9; t.h[i] = 0.03 + Math.sin(u * Math.PI) * 0.018; t.s[i] = 0.6; return } const s = Math.exp(-(((x + y - N * 0.62) / (9 * S)) ** 2)) + 0.6 * Math.exp(-(((x + y - N * 0.86) / (4 * S)) ** 2)); t.set(i, mixc(b, [255, 255, 255], s * 0.35), 1); t.a[i] = a / 255 + s * 0.1 + (frosted ? (g(x, y) - 0.5) * 0.16 : (v - 0.5) * 0.05); t.h[i] = frosted ? g(x, y) * 0.012 : v * 0.002; t.s[i] = 0.7 })
}
const glowing = (core: string, edge: string, frame?: string): Paint => (t) => {
  const a = hex(core), b = hex(edge), f = frame ? hex(frame) : null, g = t.n(2, 48, 2)
  t.px((x, y, i) => {
    const e = Math.min(x, y, M - x, M - y) / S, d = Math.max(Math.abs(x - M / 2), Math.abs(y - M / 2)) / (N / 2)
    if (f && e < 9) { t.set(i, f, 0.75 + g(x, y) * 0.3); t.h[i] = 0.05 + Math.sin(clamp(e / 9) * Math.PI) * 0.02; t.s[i] = 0.85; return }
    const u = ((x / S) % 8) / 8 - 0.5, v = ((y / S) % 8) / 8 - 0.5, q = 1 - Math.sqrt(u * u + v * v); t.set(i, mixc(a, b, d * d), 0.86 + q * 0.2); t.h[i] = 0.02 + q * 0.012; t.s[i] = 0.4 // small lenses in the glass
  })
}
/** Takes the speckles out of an ordinary picture but leaves its edges. */
const even = (px: Uint8ClampedArray) => { const o = new Uint8ClampedArray(px), l = (j: number) => px[j] * 0.3 + px[j + 1] * 0.55 + px[j + 2] * 0.15; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const i = (y * 16 + x) * 4; if (px[i + 3] < 128) continue; const s = [0, 0, 0]; let n = 0; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X > 15 || Y > 15) continue; const j = (Y * 16 + X) * 4; if (px[j + 3] < 128 || Math.abs(l(j) - l(i)) > 17 || Math.abs(px[j] - px[i]) > 34) continue; for (let c = 0; c < 3; c++) s[c] += px[j + c]; n++ } for (let c = 0; c < 3; c++) o[i + c] = s[c] / n } return o }
/** Keeps the straight edges of an ordinary picture crisp, with bevelled edges and the grain of what it is made of. */
const crisp = (raw: Uint8ClampedArray, o: { stuff?: 'wood' | 'metal' | 'glow' | ''; h?: number; flat?: boolean } = {}): Paint => (t) => {
  const px = even(even(raw))
  const wood = o.stuff === 'wood', g = wood ? t.n(3, 40, 4, 0.6) : t.n(2, 60, 1), gv = wood ? t.n(40, 3, 4, 0.6) : g, m = t.n(4, 4, 4), k = 16 / N, tall = o.h ?? 0.05, cut = px.some((v, i) => (i & 3) === 3 && v < 128), P = (x: number, y: number) => ((clamp(y, 0, 15) * 16 + clamp(x, 0, 15)) * 4)
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = (x + 0.5) * k - 0.5, v = (y + 0.5) * k - 0.5, X = Math.floor(u), Y = Math.floor(v), a = step(0.36, 0.64, u - X), b = step(0.36, 0.64, v - Y), js = [P(X, Y), P(X + 1, Y), P(X, Y + 1), P(X + 1, Y + 1)], ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b]
    let r = 0, gg = 0, bb = 0, w = 0, al = 0; js.forEach((j, q) => { const z = ws[q], A = px[j + 3] / 255; al += A * z; r += px[j] * z * A; gg += px[j + 1] * z * A; bb += px[j + 2] * z * A; w += z * A })
    if (w < 0.001) { t.a[i] = 0; t.h[i] = 0; t.set(i, [128, 128, 128]); continue }
    const q = o.flat ? g(x, y) : gv(x, y), n = m(x, y), l = (r * 0.3 + gg * 0.55 + bb * 0.15) / w / 255
    t.set(i, [r / w, gg / w, bb / w], wood ? 0.8 + q * 0.34 + n * 0.08 : o.stuff === 'metal' ? 0.88 + q * 0.1 + n * 0.12 : 0.95 + n * 0.08); t.a[i] = cut ? clamp((al - 0.42) * 8 + 0.5) : al; if (t.a[i] < 0.05) t.a[i] = 0
    t.h[i] = l * tall + al * 0.03 + (wood ? q * 0.006 : 0); t.s[i] = o.stuff === 'metal' ? 0.86 - n * 0.1 : wood ? 0.18 : 0.3
  }
}
/** Turns what an ordinary picture shows into a smooth one: rounded outlines, shading by height and fine detail. */
const refine = (px: Uint8ClampedArray, o: { stuff?: 'wood' | 'plant' | 'stone' | 'metal' | 'polished' | ''; soft?: number; h?: number; shine?: number; marks?: boolean } = {}): Paint => (t) => {
  const k = 16 / N, g = t.n(o.stuff === 'wood' ? 40 : 28, o.stuff === 'wood' ? 4 : 28, 3, 0.6), m = t.n(5, 5, 4), sg = o.soft ?? 0.52, tall = o.h ?? 0.05, stuff = o.stuff ?? '', cut = px.some((v, i) => (i & 3) === 3 && v === 0), A = (x: number, y: number) => (x < 0 || y < 0 || x > 15 || y > 15 ? (cut ? 0 : -1) : (y * 16 + x) * 4 + 3)
  const wt = new Float32Array(25)
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = (x + 0.5) * k - 0.5 + (stuff === 'plant' ? (m(x, y) - 0.5) * 0.35 : 0), v = (y + 0.5) * k - 0.5, X = Math.round(u), Y = Math.round(v)
    let r = 0, gg = 0, b = 0, a = 0, w = 0, wa = 0, l = 0
    for (let q = -2, n = 0; q <= 2; q++) for (let p = -2; p <= 2; p++, n++) {
      const dx = X + p - u, dy = Y + q - v, z = (wt[n] = Math.exp(-(dx * dx + dy * dy) / (2 * sg * sg))), xx = cut ? X + p : (X + p + 16) & 15, yy = cut ? Y + q : (Y + q + 16) & 15, j = A(xx, yy); wa += z
      if (j <= 0) continue
      const al = px[j]; a += z * al; if (al < 8) continue
      r += px[j - 3] * z; gg += px[j - 2] * z; b += px[j - 1] * z; l += (px[j - 3] * 0.3 + px[j - 2] * 0.55 + px[j - 1] * 0.15) * z; w += z
    }
    a /= wa
    if (cut) { const e = clamp((a / 255 - 0.42) * 7 + 0.5); t.a[i] = e < 0.04 ? 0 : e } else t.a[i] = a / 255
    if (!w) { t.h[i] = 0; t.set(i, [128, 128, 128]); continue }
    r /= w; gg /= w; b /= w; l /= w
    const d = g(x, y), n = m(x, y), f = stuff === 'wood' ? 0.86 + d * 0.28 : stuff === 'stone' ? 0.84 + d * 0.2 + n * 0.14 : stuff === 'plant' ? 0.86 + d * 0.16 + n * 0.14 : stuff === 'metal' || stuff === 'polished' ? 0.96 + d * 0.08 : 0.92 + d * 0.16
    t.set(i, [r, gg, b], f); t.h[i] = (l / 255) * tall + (cut ? Math.min(1, a / 255) * tall * 0.9 : 0) + (stuff === 'metal' ? 0 : stuff === 'polished' ? d * 0.0015 : d * (stuff === 'stone' ? 0.02 : 0.008)); t.s[i] = o.shine ?? (stuff === 'metal' ? 0.85 : stuff === 'plant' ? 0.18 : 0.14)
  }
  void wt
}

// ------------------------------------------------------------ plants drawn by hand
const grassy = (cs: string[], n: number, hmin: number, hmax: number, o: { from?: number; seeds?: string; w?: number } = {}): Paint => (t) => {
  const p = ramp(cs); t.clear(p(0.5))
  for (let k = 0; k < n; k++) { const x = (0.08 + (k + t.R()) / n * 0.84) * N, L = (hmin + t.R() * (hmax - hmin)) * N, c = t.R(), lean = (t.R() - 0.5) * 0.5; t.stroke(x, N + 1 + (o.from ?? 0) * N, -Math.PI / 2 + lean * 0.35, L, (o.w ?? 2.6) * S, p(c * 0.4), k * 0.0008, { bend: lean * 1.5, tipCol: p(0.5 + c * 0.5), wrap: false, tip: 0.9, shine: 0.2 }); if (o.seeds) for (let q = 0; q < 6; q++) t.leaf(x + Math.sin(lean) * L * 0.75 + (t.R() - 0.5) * 4 * S, N - L * (0.75 + q * 0.04), -1.5 + (t.R() - 0.5), 3.2 * S, 1.3 * S, hex(o.seeds), 0.05, { wrap: false }) }
}
const ferny = (cs: string[], n: number, top = false): Paint => (t) => {
  const p = ramp(cs); t.clear(p(0.5))
  for (let k = 0; k < n; k++) {
    const s = n < 2 ? 0 : (k / (n - 1)) * 2 - 1, L = N * (0.62 + t.R() * 0.24) * (1 - Math.abs(s) * 0.2), steps = 17; let x = N / 2 + s * 4 * S, y = top ? N + 4 * S : N, an = -Math.PI / 2 + s * 0.75
    for (let q = 0; q < steps; q++) { const u = q / steps, z = 0.01 + k * 0.004, w = (1 - u) * 15 * S + 2; t.stroke(x, y, an, L / steps + 1, 1.1 * S * (1 - u * 0.6), p(0.1), z, { tip: 0, wrap: false }); for (const d of [-1, 1]) t.leaf(x + Math.cos(an + d * 1.1) * w * 0.55, y + Math.sin(an + d * 1.1) * w * 0.55, an + d * 1.0, w * 0.62, 2.1 * S, p(0.3 + u * 0.5 + t.R() * 0.2), z + 0.002, { wrap: false }); x += Math.cos(an) * (L / steps); y += Math.sin(an) * (L / steps); an += s * 0.06 }
  }
}
/** Plants two blocks tall. Both halves draw the whole plant and each keeps its own part, so that nothing breaks off in the middle. */
const tallGrass = (top: boolean): Paint => (t) => {
  t.R = rng(seedOf('tall_grass')); const p = ramp(['#23561b', '#3f7d2f', '#5fa446', '#9bdc74']), o = top ? N : 0; t.clear(p(0.5))
  for (let k = 0; k < 46; k++) {
    const back = k < 20, x = (0.14 + (((k * 7) % 23) + t.R()) / 23 * 0.72) * N, c = t.R(), lean = (x / N - 0.5) * 0.7 + (t.R() - 0.5) * 0.45, L = (back ? 0.55 + t.R() * 0.6 : 1.05 + t.R() * 0.78) * N
    t.stroke(x, N + 1 + o, -Math.PI / 2 + lean * 0.12, L, (back ? 2.6 : 3.1) * S, p(back ? c * 0.15 : 0.1 + c * 0.25), k * 0.0007, { bend: lean * 0.95, tipCol: p(back ? 0.35 + c * 0.2 : 0.55 + c * 0.45), wrap: false, tip: 0.92, shine: 0.2 })
    if (!back && k % 5 === 1) { let X = x, Y = N + 1 + o, an = -Math.PI / 2 + lean * 0.12; for (let q = 0; q < 40; q++) { X += Math.cos(an) * L / 40; Y += Math.sin(an) * L / 40; an += lean * 0.95 / 40; if (q > 31) for (const d of [-0.7, 0.7]) t.leaf(X + Math.cos(an + d) * 3 * S, Y + Math.sin(an + d) * 3 * S, an + d * 0.6, 4.2 * S, 1.5 * S, hex(q & 1 ? '#c9b878' : '#b3a063'), 0.05, { wrap: false }) } }
  }
}
const tallFern = (top: boolean): Paint => (t) => {
  t.R = rng(seedOf('tall_fern')); const p = ramp(['#255a1e', '#3d7a30', '#5b9e45', '#86c567']), o = top ? N : 0; t.clear(p(0.5))
  for (let k = 0; k < 11; k++) {
    const s = (((k * 4) % 11) / 10) * 2 - 1, L = N * (1.86 - Math.abs(s) * 0.85 - t.R() * 0.16), steps = 30; let x = N / 2 + s * 5 * S, y = N + o, an = -Math.PI / 2 + s * 0.24
    for (let q = 0; q < steps; q++) {
      const u = q / steps, z = 0.01 + k * 0.004, w = Math.sin(Math.min(1, (1 - u) * 1.35 + 0.08) * 1.571) * 14.5 * S * Math.min(1, u * 5 + 0.3)
      t.stroke(x, y, an, L / steps + 1, 1.3 * S * (1 - u * 0.7), p(0.08), z, { tip: 0, wrap: false })
      if (q > 1) for (const d of [-1, 1]) t.leaf(x + Math.cos(an + d * 1.1) * w * 0.55, y + Math.sin(an + d * 1.1) * w * 0.55, an + d, w * 0.6, 2.4 * S, p(0.2 + u * 0.55 + t.R() * 0.22), z + 0.002, { wrap: false })
      x += Math.cos(an) * (L / steps); y += Math.sin(an) * (L / steps); an += s * 0.026
    }
  }
}
/** One picture of a burning flame. */
const flames = (i: number, narrow: boolean): Paint => {
  const p = ramp(['#8f1f08', '#dd4a14', '#fb7a1e', '#ffad30', '#ffdc5e', '#fff6c4', '#fffbe6'])
  return (t) => { t.clear([255, 173, 48]); t.cavity = 0; t.px((x, y, j) => { const h = heat((x + 0.5) / N, 1 - (y + 0.5) / N, i / 8, narrow); t.set(j, p(0.06 + h * 1.02)); t.a[j] = step(-0.03, 0.09, h); t.h[j] = 0; t.s[j] = 0 }) }
}
/** The face of a gravestone: dressed rock with a cut border, worn at the foot. */
const headstone: Paint = (t) => {
  rock(['#5b5f66', '#777b82', '#8f9399', '#a9adb2'])(t); const e = t.n(5, 5, 4), hi = 13 * 8 * S, top = 3 * 8 * S, moss = ramp(['#2f5220', '#4f7a37', '#7fae57'])
  t.px((x, y, i) => {
    const d = Math.min(x - 2 * 8 * S, 14 * 8 * S - x, y - top + 8 * S, hi - y + 2 * S), g = d / S
    if (g > 5 && g < 8.5) { const k = 1 - Math.abs(g - 6.75) / 1.75; t.h[i] -= 0.022 * k; t.mul(i, 1 - 0.34 * k) }
    const m = step(0.52, 0.72, e(x, y) + step(0.62, 0.86, y / N) * 0.34 - 0.06); if (m > 0) { t.to(i, moss(e(y, x)), m * 0.9); t.h[i] += 0.012 * m }
  })
}
const GREENS = ['#2f6428', '#4a8a38', '#6cae4e']
/** A stalk with a few leaves; returns where it ends. */
const stalk = (t: Sheet, x: number, top: number, bend: number, leaves = 3, w = 1.5) => { const p = ramp(GREENS), L = N - top; t.stroke(x, N, -Math.PI / 2 - bend * 0.5, L, w * S, p(0.25), 0.01, { bend, tip: 0.35, tipCol: p(0.6), wrap: false }); for (let k = 0; k < leaves; k++) { const d = k & 1 ? 1 : -1; t.leaf(x + d * 9 * S, N - (8 + k * 11) * S, d < 0 ? Math.PI + 0.55 : -0.55, 11 * S, 3 * S, p(0.35 + k * 0.15), 0.012, { wrap: false }) } }
const petals = (t: Sheet, x: number, y: number, n: number, len: number, w: number, c: RGB, heart: RGB, hr: number, o: { layers?: number; round?: number; dark?: number } = {}) => {
  const L = o.layers ?? 1
  for (let l = 0; l < L; l++) for (let k = 0; k < n; k++) { const a = ((k + l * 0.5) / n) * TAU - 0.4, q = 1 - l * 0.24, d = len * q * 0.55; t.leaf(x + Math.cos(a) * d, y + Math.sin(a) * d, a, len * q * 0.62, w * q, [c[0] * (0.84 + t.R() * 0.14 + l * 0.08), c[1] * (0.84 + t.R() * 0.14 + l * 0.08), c[2] * (0.84 + t.R() * 0.14 + l * 0.08)], 0.05 + l * 0.014 + (k & 1) * 0.004, { round: o.round ?? 0.4, wrap: false, rib: 0.24, tilt: 0.01 }) }
  t.disc(x, y, hr, (d, i) => { const u = Math.sqrt(1 - d * d); t.set(i, heart, 0.6 + 0.5 * u + ((i * 7919) % 13) / 60); t.h[i] = 0.08 + u * 0.03; t.a[i] = 1 })
}
const blossom = (petal: string, heart: string, kind: number): Paint => (t) => {
  t.clear(hex(petal)); stalk(t, N * 0.48, N * 0.4, 0.15)
  if (kind === 1) { for (const [x, y] of [[0.42, 0.3], [0.58, 0.34], [0.5, 0.2], [0.36, 0.44], [0.62, 0.48]]) { t.stroke(N * 0.49, N * (y + 0.12), -Math.PI / 2 + (x - 0.5) * 3, 14 * S, S, ramp(GREENS)(0.4), 0.02, { wrap: false }); petals(t, x * N, y * N, 5, 10 * S, 3.6 * S, hex(petal), hex(heart), 1.8 * S) } return }
  petals(t, N * 0.47, N * 0.36, kind === 2 ? 13 : 5, (kind === 2 ? 25 : 27) * S, (kind === 2 ? 3.4 : 13) * S, hex(petal), hex(heart), (kind === 2 ? 7.5 : 5) * S, { layers: kind === 2 ? 1 : 2, round: kind === 2 ? 0.25 : 0.5 })
}
const wheatAt = (i: number): Paint => (t) => {
  const k = (i + 1) / 8, p = ramp(i > 6 ? ['#8f6f26', '#c09a35', '#ecca62'] : i > 4 ? ['#6f7a2a', '#96993a', '#cfc35c'] : ['#2c6a1c', '#4b922e', '#86c452']); t.clear(p(0.5))
  for (let q = 0; q < 17; q++) {
    const x = (0.04 + (q + t.R() * 0.6) / 17 * 0.92) * N, L = (0.16 + k * 0.72) * N * (0.85 + t.R() * 0.2), lean = (t.R() - 0.5) * 0.24, c = t.R(); t.stroke(x, N, -Math.PI / 2 + lean * 0.4, L, 1.35 * S, p(0.1 + c * 0.3), q * 0.002, { bend: lean, tip: 0.3, tipCol: p(0.5 + c * 0.4), wrap: false })
    for (let d = 0; d < 2; d++) t.stroke(x, N - L * (0.25 + d * 0.25), -Math.PI / 2 + (d ? 0.7 : -0.7), L * 0.3, 1.3 * S, p(0.3 + c * 0.3), q * 0.002 + 0.001, { bend: d ? 1 : -1, wrap: false })
    if (i > 4) for (let e = 0; e < 11; e++) { const X = x + Math.sin(lean) * L * 0.8 + (e & 1 ? 1.9 : -1.9) * S, Y = N - L - e * 2.1 * S + 8 * S; t.leaf(X, Y, -Math.PI / 2 + (e & 1 ? 0.5 : -0.5), 3.4 * S, 1.6 * S, p(0.55 + t.R() * 0.4), 0.05 + e * 0.001, { wrap: false }); if (e > 4) t.stroke(X, Y, -Math.PI / 2 + (e & 1 ? 0.25 : -0.25), 9 * S, 0.5 * S, p(0.8), 0.049, { wrap: false, tip: 0.2 }) }
  }
}
const treelet = (leaf: string[], trunk: string, needles: boolean): Paint => (t) => {
  const p = ramp(leaf), b = hex(trunk); t.clear(p(0.5)); t.stroke(N / 2, N, -Math.PI / 2, N * 0.62, 3 * S, b, 0.01, { tip: 0.6, wrap: false })
  for (const [y, a, L] of [[0.6, -2.4, 26], [0.52, -0.7, 26], [0.42, -2.2, 20], [0.36, -0.9, 18]]) t.stroke(N / 2, N * y, a, L * S, 1.5 * S, b, 0.012, { wrap: false })
  for (let k = 0; k < (needles ? 260 : 62); k++) { const u = t.R(), y = needles ? 0.06 + u * 0.72 : 0.08 + u * 0.56, w = needles ? 0.05 + u * 0.36 : Math.sqrt(Math.max(0, 0.09 - (y - 0.36) ** 2)) * 1.35, x = 0.5 + (t.R() * 2 - 1) * w, c = p(0.15 + (1 - y) * 0.45 + t.R() * 0.35); if (needles) t.stroke(x * N, y * N, Math.PI / 2 + (x - 0.5) * 3 + (t.R() - 0.5) * 0.6, 11 * S, 1 * S, c, 0.02 + k * 0.0002, { wrap: false, bend: (0.5 - x) * 2 }); else t.leaf(x * N, y * N, t.R() * TAU, 8.5 * S, 4.6 * S, c, 0.02 + k * 0.001, { wrap: false }) }
}
const fringe = (t: Sheet, under: Paint, cs: string[], alpha: number, deep: number) => {
  under(t); const p = ramp(cs)
  for (let k = 0; k < 420; k++) { const x = t.R() * N, u = k / 420, L = N * (deep * (0.45 + t.R() * 0.75)) * (1 - u * 0.25); t.stroke(x, -2 + u * N * 0.05, Math.PI / 2 + (t.R() - 0.5) * 0.5, L, 1.7 * S, p(0.75 - u * 0.1 + (t.R() - 0.5) * 0.3), 0.09 + u * 0.03, { tipCol: p(0.15 + t.R() * 0.3), bend: (t.R() - 0.5) * 0.9, alpha, tip: 0.75, shine: 0.1, down: true }) }
}
const own: Record<string, Paint> = {
  grass_top: turf(['#345a26', '#4d7f39', '#669c4c', '#8bbd6a'], { alpha: 0.6 }),
  grass_side: (t) => fringe(t, soil(['#4f331d', '#6a4629', '#8a613c', '#a37c52']), ['#345a26', '#4d7f39', '#6da353', '#8bbd6a'], 0.6, 0.27),
  glass: (t) => { const f = t.n(3, 3, 4); t.px((x, y, i) => { const e = Math.min(x, y, M - x, M - y) / S, u = e / 5; if (e < 5) { t.set(i, [214, 228, 234], 0.62 + 0.4 * Math.sin(u * Math.PI)); t.a[i] = 0.95; t.h[i] = Math.sin(u * Math.PI) * 0.02; t.s[i] = 0.6; return } const s = Math.exp(-(((x + y - N * 0.62) / (7 * S)) ** 2)) + 0.6 * Math.exp(-(((x + y - N * 0.84) / (3 * S)) ** 2)); t.set(i, [222, 236, 242]); t.a[i] = clamp(0.05 + s * 0.24 + (f(x, y) - 0.5) * 0.06); t.s[i] = 0.7 }); t.cavity = 0 },
  podzol_side: (t) => fringe(t, soil(['#4f331d', '#6a4629', '#8a613c', '#a37c52']), ['#4a3319', '#6b4a26', '#7d5a30', '#a07a3f'], 1, 0.22),
  snowy_side: (t) => { soil(['#4f331d', '#6a4629', '#8a613c', '#a37c52'])(t); const m = t.n(4, 2, 4), g = t.n(12, 12, 3); t.px((x, y, i) => { const e = (0.2 + m(x, 0) * 0.16) * N, v = clamp((e - y) / (4 * S)); if (v > 0) { t.to(i, [238, 244, 250], Math.min(1, v * 2)); t.h[i] = Math.max(t.h[i], 0.04 + Math.sqrt(v) * 0.05 + g(x, y) * 0.01); t.s[i] = 0.25 } }) },
  dirt: soil(['#4f331d', '#6a4629', '#8a613c', '#a37c52']), coarse: soil(['#4a301c', '#6a4629', '#8a613c', '#a58560'], { stones: 0.42, rough: 1.25, stone: '#978f84' }), podzol_top: (t) => { soil(['#3f2a15', '#5a3d1f', '#7d5a30', '#8c6a3c'])(t); const p = ramp(['#4a3319', '#7a5426', '#a07a3f', '#b9905a']); for (let k = 0; k < 900; k++) t.stroke(t.R() * N, t.R() * N, t.R() * TAU, 10 * S * (0.6 + t.R()), 0.9 * S, p(t.R()), 0.05 + k * 0.00003, { tip: 0.2 }) },
  mud: soil(['#2b211b', '#3d3029', '#544338', '#5f4d40'], { stones: 0.03, wet: 1, rough: 0.7 }), path: soil(['#7d6442', '#957a52', '#b3986b', '#c4aa7d'], { stones: 0.3, rough: 0.55, stone: '#a59a88' }),
  farmland: (t) => furrow(t, ['#4a301c', '#6d4a2d', '#8f6844'], 0), farmland_wet: (t) => furrow(t, ['#23170e', '#3b281a', '#573d2a'], 1),
  ash: soil(['#3a383b', '#4c4a4d', '#625f63', '#7b777b'], { stones: 0.05, rough: 0.8 }), clay: (t) => { const p = ramp(['#8b94a5', '#9aa3b3', '#abb4c2', '#bcc4d0']), a = t.n(3, 3, 5, 0.45), g = t.n(20, 20, 2); t.px((x, y, i) => { const v = a(x, y); t.set(i, p(v * 0.9 + (g(x, y) - 0.5) * 0.2)); t.h[i] = v * 0.03 + g(x, y) * 0.003; t.s[i] = 0.4 }) },
  sand: sand(['#c9b077', '#dcc88f', '#eadbaa', '#f7edc9']), redsand: sand(['#a55f32', '#b9703c', '#ce8a53', '#e2a271']), snow: snow(['#cfdcea', '#e6eef6', '#f8fbfd', '#ffffff']),
  moss: turf(['#2f5220', '#466f31', '#639446', '#8bbd62'], { n: 2600, len: 5.5, w: 1.3 }), gravel: stones(['#625e5a', '#8b8681', '#9d9892', '#c2bcb3'], '#4a4743', { n: 9, round: 0.3 }),
  stone: rock(['#5f646c', '#74787f', '#8b8f95', '#a5a9ad']), slate: rock(['#2f353e', '#3e4550', '#515a67', '#66717f'], { layer: true }), bedrock: rock(['#121316', '#1f2024', '#55585f', '#8a8d95'], { deep: 2 }), deepslate: rock(['#26282d', '#33353c', '#484a53', '#62646d'], { layer: true, deep: 1.3 }), duskstone: rock(['#44474e', '#565a62', '#6b6f77', '#868a92'], { layer: true, deep: 0.8 }),
  granite: grains(['#8a5a4a', '#a87565', '#b58474'], ['#e2c3b6', '#4d3a35']), andesite: grains(['#74787a', '#8d9091', '#a2a5a4'], ['#cfd1ce', '#4e5153']), polished_granite: grains(['#8f6052', '#a57262', '#b98877'], ['#e0bcae', '#59423a'], true), polished_andesite: grains(['#7a7d7e', '#8d9091', '#a2a5a5'], ['#cdd0cd', '#565a5b'], true),
  smooth_stone: (t) => { const p = ramp(['#8e9297', '#a2a6aa', '#b2b6ba']), a = t.n(4, 4, 5), g = t.n(40, 40, 1); t.px((x, y, i) => { const v = a(x, y); t.set(i, p(v + (g(x, y) - 0.5) * 0.3)); t.h[i] = 0.02 + v * 0.006; t.s[i] = 0.34 }); t.bevel(4 * S, 0.02, 0.3) },
  marble: (t) => { const a = t.n(2, 2, 6, 0.55), b = t.n(4, 4, 5), c = t.n(3, 3, 5); t.px((x, y, i) => { const v = 1 - Math.pow(1 - Math.abs(a(x, y) * 2 - 1), 9) * 0.55, w = 1 - Math.pow(1 - Math.abs(b(x, y) * 2 - 1), 14) * 0.3; t.set(i, [236, 235, 233], v * w * (0.95 + c(x, y) * 0.07)); t.h[i] = 0.02 + c(x, y) * 0.002; t.s[i] = 0.68 }); t.bevel(2.5 * S, 0.012, 0.16) },
  sandstone: (t) => strata(t, ['#c2a76c', '#d8c28b', '#e8d8aa', '#f1e6c2']), red_sandstone: (t) => strata(t, ['#8f4a22', '#b56835', '#cd854f', '#dd9c68']), limestone: (t) => strata(t, ['#b5ab92', '#d0c8b1', '#e2dbc9', '#efeadb']),
  basalt: (t) => { const p = ramp(['#1b1d22', '#2b2d33', '#44474f', '#5c6069']), c = t.n(10, 1, 3, 0.6), f = t.n(20, 20, 3), k = crackAt(t.n(2, 5, 4), 0.02); t.px((x, y, i) => { const u = ((x / N) * 5) % 1, e = Math.min(u, 1 - u) * 5, v = c(x, y), r = f(x, y), q = k(x, y); t.h[i] = Math.min(1, e) * 0.05 + v * 0.02 + r * 0.01 - (1 - q) * 0.02; t.set(i, p(0.1 + v * 0.55 + (r - 0.5) * 0.5), (0.5 + 0.5 * Math.min(1, e * 1.4)) * (0.7 + 0.3 * q)); t.s[i] = 0.22 }) },
  obsidian: (t) => { facets(['#07050d', '#140f22', '#241a3c', '#4a3a78'], 4)(t); t.s.fill(0.74) },
  concrete: (t) => { const p = ramp(['#8f9191', '#a3a5a5', '#b4b6b6']), a = t.n(3, 3, 5), g = t.n(40, 40, 2), c = t.c(16); t.px((x, y, i) => { const v = a(x, y), j = c.at(x, y), h = c.toneAt(j) > 0.9 && c.d[j] < 0.14; t.set(i, p(v * 0.8 + (g(x, y) - 0.5) * 0.35), h ? 0.6 : 1); t.h[i] = 0.02 + v * 0.008 + g(x, y) * 0.003 - (h ? 0.014 : 0) }); t.bevel(2.5 * S, 0.014, 0.25) },
  plaster: (t) => stucco(t, ['#d9d0be', '#e9e2d3', '#f3eee2', '#fbf8ef']), asphalt: grains(['#2f3135', '#43454a', '#55575c'], ['#80838a', '#1f2124']),
  timber_frame: (t) => { stucco(t, ['#d9d0be', '#e9e2d3', '#f3eee2', '#fbf8ef']); const o = new Sheet('timber'); boards(['#241610', '#4c3226', '#684736', '#7d5846'], { rows: 1, joint: false })(o); const o2 = new Sheet('timber2'); boards(['#241610', '#4c3226', '#684736', '#7d5846'], { rows: 1, joint: false, upright: true })(o2); t.px((x, y, i) => { const w = 15 * S, a = Math.min(y, M - y), b = Math.min(x, M - x), up = b < w && b < a + 2, q = up ? o2 : o, e = Math.min(a, b); if (e >= w && Math.abs(x - (M - y)) > 9 * S) return; const f = e >= w ? 9 * S - Math.abs(x - (M - y)) : w - e; t.set(i, [q.r[i], q.g[i], q.b[i]], 0.75 + 0.25 * clamp(f / (3 * S))); t.h[i] = 0.05 + q.h[i] * 0.4 - 0.02 * (1 - clamp(f / (2.5 * S))); t.s[i] = 0.14 }) },
  roof_tile: (t) => { const p = ramp(['#7a3329', '#a04a3a', '#b25743', '#d07a5c']), a = t.n(6, 6, 5), tone = new Map<number, number>(); t.px((x, y, i) => { const H = N / 4, W = N / 4, row = Math.floor(y / H), ox = (x + (row & 1 ? W / 2 : 0)) % N, c = Math.floor(ox / W), u = (ox - c * W) / W * 2 - 1, v = (y - row * H) / H, id = row * 8 + c; if (!tone.has(id)) tone.set(id, t.R()); const q = Math.sqrt(1 - Math.min(1, u * u * 0.96)); t.h[i] = v * 0.055 + q * 0.03 + a(x, y) * 0.008; t.set(i, p(0.15 + tone.get(id)! * 0.4 + a(x, y) * 0.4), (0.55 + 0.45 * Math.min(1, v * 5)) * (0.7 + 0.3 * q)); t.s[i] = 0.2 }) },
  tile_check: (t) => { const a = t.n(3, 3, 5), v2 = t.n(2, 2, 5); t.px((x, y, i) => { const H = N / 2, d = (Math.floor(x / H) + Math.floor(y / H)) & 1, e = Math.min(x % H, y % H, H - 1 - (x % H), H - 1 - (y % H)) / S, v = a(x, y), ve = Math.pow(1 - Math.abs(v2(x, y) * 2 - 1), 10); t.set(i, d ? [226, 224, 218] : [58, 61, 68], (0.9 + v * 0.14) * (d ? 1 - ve * 0.25 : 1 + ve * 0.8)); t.h[i] = 0.03; t.s[i] = 0.68; if (e < 2) { t.mul(i, 0.5 + e * 0.25); t.h[i] -= 0.012 * (1 - e / 2) } }) },
  thatch: straw(['#6f5524', '#a88642', '#bf9c52', '#e0c27c'], Math.PI / 2), hay_side: (t) => { straw(['#8a6412', '#c1962a', '#d6ae3e', '#f3d679'], 0.05)(t); for (const y of [0.24, 0.76]) t.px((x, Y, i) => { const d = Math.abs(Y / N - y) * N / (4 * S); if (d < 1) { const tw = Math.sin((x / S) * 0.9 + d * 2) * 0.1; t.set(i, [150, 62, 40], 0.75 + 0.3 * Math.sqrt(1 - d * d) + tw); t.h[i] = 0.06 + Math.sqrt(1 - d * d) * 0.02 } }) },
  hay_end: (t) => { const p = ramp(['#7a5a12', '#c1962a', '#e8c55a', '#f7e08e']), c = t.c(17); t.px((x, y, i) => { const j = c.at(x, y), d = c.d[j]; t.set(i, p(0.15 + c.toneAt(j) * 0.6), d < 0.18 ? 0.5 : d < 0.42 ? 1.02 : 0.72); t.h[i] = d < 0.18 ? 0.012 : d < 0.42 ? 0.03 : 0.014 }); t.relief = 0.4 },
  ice: (t) => iced(t, [150, 196, 236], [214, 236, 252], 0.78), packed_ice: (t) => iced(t, [126, 172, 234], [186, 214, 252], 1),
  water: (t) => { const a = t.n(3, 3, 4), b = t.n(6, 6, 3); t.px((x, y, i) => { const v = a(x, y) * 0.6 + b(x, y) * 0.4, c = Math.pow(1 - Math.abs(b(x, y) * 2 - 1), 5); t.set(i, mixc([30, 84, 156], [84, 156, 214], v * 0.8 + c * 0.25)); t.a[i] = 0.62; t.h[i] = v * 0.03; t.s[i] = 0.7 }); t.cavity = 0 },
  lava: (t) => { const c = t.c(5, 4), w = t.n(4, 4, 5), f = t.n(20, 20, 3); t.px((x, y, i) => { const j = c.at((x + Math.floor(w(x, y) * 26 * S)) & M, y), e = c.e[j] + (f(x, y) - 0.5) * 0.08, hot = 1 - step(0.02, 0.2, e); t.set(i, mixc(mixc([92, 24, 8], [158, 52, 14], f(x, y)), mixc([255, 128, 20], [255, 226, 120], hot * hot), step(0.15, 0.7, hot))); t.h[i] = Math.min(e, 0.25) * 0.2; t.s[i] = 0.1 }); t.cavity = 0.2 },
  crystal_block: facets(['#5a30a0', '#8f5fd8', '#b58af0', '#f6ecff'], 5), sponge: (t) => { const p = ramp(['#9c8020', '#cdb03c', '#ead36a', '#f6e592']), a = t.n(5, 5, 5), c = t.c(9), d = t.c(18, 1); t.px((x, y, i) => { const j = c.at(x, y), k = d.at(x, y), r1 = 0.16 + c.toneAt(j) * 0.22, r2 = 0.12 + d.toneAt(k) * 0.24, o = Math.min(c.d[j] / r1, d.d[k] / r2), v = a(x, y); t.set(i, p(0.2 + v * 0.7), o < 1 ? 0.35 + 0.4 * o : 1); t.h[i] = 0.05 + v * 0.02 - (o < 1 ? 0.05 * (1 - o * o) : 0) }) },
  bone_side: (t) => { const p = ramp(['#a89d7c', '#d8cfb2', '#eae3cd', '#f7f2e4']), a = t.n(12, 2, 4), f = t.n(30, 30, 2); t.px((x, y, i) => { const v = a(x, y); t.set(i, p(0.3 + v * 0.6 + (f(x, y) - 0.5) * 0.3)); t.h[i] = v * 0.03; t.s[i] = 0.3 }); t.px((x, y, i) => { const e = Math.min(y, M - y) / S; if (e < 10) { t.h[i] += 0.02 * Math.sin((e / 10) * Math.PI); t.mul(i, 0.85 + 0.15 * Math.sin((e / 10) * Math.PI)) } }) },
  mushroom_cap: (t) => { const p = ramp(['#8e1f1b', '#c93831', '#e0564b']), a = t.n(4, 4, 5), f = t.n(24, 24, 2); t.px((x, y, i) => { t.set(i, p(a(x, y) + (f(x, y) - 0.5) * 0.3)); t.h[i] = a(x, y) * 0.02; t.s[i] = 0.5 }); for (const [x, y, r] of [[30, 34, 15], [96, 58, 18], [46, 98, 13], [110, 112, 9], [74, 16, 8], [12, 70, 7]]) t.disc(x * S, y * S, r * S, (d, i) => { const u = Math.sqrt(1 - d * d), q = f(i & M, Math.floor(i / N)); t.set(i, [244, 236, 220], 0.72 + 0.25 * u + q * 0.1); t.h[i] = 0.03 + u * 0.04 + q * 0.01; t.s[i] = 0.1 }, true) },
  mushroom_stem: (t) => { const p = ramp(['#b3a683', '#d9ceb2', '#efe8d6']), a = t.n(16, 2, 4); t.px((x, y, i) => { const v = a(x, y); t.set(i, p(v)); t.h[i] = v * 0.03 }) },
  cactus_side: (t) => { const p = ramp(['#1d4a22', '#377c39', '#458f45', '#74bd6a']), a = t.n(5, 5, 4), f = t.n(30, 30, 2); t.px((x, y, i) => { const u = ((x / N) * 4) % 1, q = Math.sin(u * Math.PI); t.set(i, p(0.1 + q * 0.55 + (a(x, y) - 0.5) * 0.3 + (f(x, y) - 0.5) * 0.15)); t.h[i] = Math.pow(q, 0.6) * 0.09; t.s[i] = 0.3 }); for (let c = 0; c < 4; c++) for (let r = 0; r < 5; r++) { const x = (c + 0.5) * N / 4, y = (r + (c & 1 ? 0.75 : 0.3)) * N / 5; t.disc(x, y, 2.4 * S, (d, i) => { t.set(i, [222, 214, 178], 1 - d * 0.3); t.h[i] = 0.1 }, true); for (let k = 0; k < 7; k++) t.stroke(x, y, (k / 7) * TAU + 0.3, 8 * S, 0.7 * S, [240, 232, 200], 0.11, { rise: 0.03, tip: 0.8 }) } },
}
const furrow = (t: Sheet, cs: string[], wet: number) => { soil(cs, { wet, stones: 0.05 })(t); t.px((_x, y, i) => { const v = Math.sin((y / N) * TAU * 4) * 0.5 + 0.5; t.h[i] = t.h[i] * 0.8 + v * 0.07; t.mul(i, 0.62 + 0.45 * v) }) }
const strata = (t: Sheet, cs: string[]) => { const p = ramp(cs), a = t.n(1, 14, 5, 0.6), w = t.n(2, 2, 3), g = t.n(48, 48, 1), f = t.n(8, 20, 3); t.px((x, y, i) => { const s = (y + Math.floor((w(x, y) - 0.5) * 10 * S)) & M, v = a(x, s), q = g(x, y), r = f(x, y); t.set(i, p(0.05 + v * 0.75 + (q - 0.5) * 0.25 + (r - 0.5) * 0.3)); t.h[i] = v * 0.05 + r * 0.02 + q * 0.004; t.s[i] = 0.1 }) }
const stucco = (t: Sheet, cs: string[]) => { const p = ramp(cs), a = t.n(5, 5, 5, 0.6), f = t.n(20, 20, 3); t.px((x, y, i) => { const v = a(x, y), r = f(x, y); t.set(i, p(0.3 + v * 0.45 + (r - 0.5) * 0.3)); t.h[i] = v * 0.025 + r * 0.01; t.s[i] = 0.07 }); t.cavity = 0.6 }
const iced = (t: Sheet, a: RGB, b: RGB, al: number) => { const n = t.n(3, 3, 5), k = crackAt(t.n(2, 2, 5, 0.5), 0.012), k2 = crackAt(t.n(4, 4, 4, 0.5), 0.01), g = t.c(20); t.px((x, y, i) => { const v = n(x, y), c = Math.max(1 - k(x, y), (1 - k2(x, y)) * 0.6), j = g.at(x, y), bub = g.toneAt(j) > 0.88 && g.d[j] < 0.16 ? 1 : 0; t.set(i, mixc(mixc(a, b, v), [250, 253, 255], Math.max(c * 0.75, bub * 0.5))); t.a[i] = Math.min(1, al + c * 0.15); t.h[i] = 0.02 + v * 0.008 - c * 0.006; t.s[i] = 0.72 }); t.cavity = 0.4 }

// ------------------------------------------------------------ furniture and tools
const OAKS = ['#6b4a26', '#a47a45', '#c59a60', '#d8b880'], DARKS = ['#3a220f', '#7a4c24', '#9c6735', '#b98450']
/** Darker beams or iron over a surface: rectangles in 128ths, each with rounded edges. */
const bars = (t: Sheet, list: number[][], c: string, o: { metal?: boolean; h?: number } = {}) => {
  const col = hex(c), g = t.n(o.metal ? 30 : 3, o.metal ? 30 : 40, 3), v = t.n(40, 3, 3)
  for (const [x0, y0, x1, y1] of list) for (let y = Math.max(0, Math.round(y0 * S)); y < Math.min(N, Math.round(y1 * S)); y++) for (let x = Math.max(0, Math.round(x0 * S)); x < Math.min(N, Math.round(x1 * S)); x++) {
    const i = y * N + x, e = Math.min(x - x0 * S, y - y0 * S, x1 * S - 1 - x, y1 * S - 1 - y) / S, u = clamp((e + 1) / 3.5), up = y1 - y0 > x1 - x0, q = o.metal ? g(x, y) : up ? v(x, y) : g(x, y)
    t.set(i, col, (0.6 + 0.4 * u) * (0.8 + q * 0.4)); t.h[i] = 0.045 + (o.h ?? 0.02) * Math.sqrt(u) + q * 0.004; t.s[i] = o.metal ? 0.8 : 0.16
  }
  // what lies beside them is in shadow
  for (const [x0, y0, x1, y1] of list) for (let k = 0; k < 4 * S; k++) { const m = 0.62 + 0.38 * (k / (4 * S)); const yy = Math.round(y1 * S) + k; if (yy < N) for (let x = Math.round(x0 * S); x < x1 * S && x < N; x++) t.mul(yy * N + x, m); const xx = Math.round(x1 * S) + k; if (xx < N) for (let y = Math.round(y0 * S); y < y1 * S && y < N; y++) t.mul(y * N + xx, m) }
}
const screws = (t: Sheet, at: number[][], c = '#8b9099', r = 2.6) => { const b = hex(c); for (const [x, y] of at) t.disc(x * S, y * S, r * S, (d, i) => { const u = Math.sqrt(1 - d * d); t.set(i, b, 0.6 + 0.5 * u); t.h[i] = 0.075 + u * 0.012; t.s[i] = 0.85 }) }
const RIM = [[0, 0, 128, 11], [0, 117, 128, 128], [0, 0, 11, 128], [117, 0, 128, 128]]
const firebox = (front: number): Paint => (t) => {
  stones(['#4f5258', '#6f7278', '#90939a', '#a5a8ad'], '#3a3d42', { n: 4, round: 0.22 })(t); bars(t, [[0, 0, 128, 14], [0, 114, 128, 128]], '#7d8087', { h: 0.03 }); if (!front) return
  bars(t, [[20, 34, 108, 46], [20, 46, 32, 114], [96, 46, 108, 114], [20, 106, 108, 114]], '#4b4e55', { h: 0.03, metal: true }); const f = t.n(5, 5, 4)
  t.px((x, y, i) => { const X = x / S, Y = y / S; if (X < 32 || X >= 96 || Y < 46 || Y >= 106) return; const d = Math.min(X - 32, 96 - X, Y - 46) / 10; t.set(i, [20, 19, 21], 0.5 + f(x, y)); t.h[i] = 0; t.s[i] = 0.05; if (front === 2) { const u = (106 - Y) / 60, q = f(x, (y * 2) & M) * 0.75 + 0.42 - u * 0.95; t.to(i, [70, 22, 10], 1); if (q > 0.15) t.to(i, q > 0.62 ? [255, 238, 160] : q > 0.38 ? [255, 168, 46] : [220, 78, 18], clamp((q - 0.15) * 6)) } else t.mul(i, clamp(0.4 + d * 0.3)) })
  if (front === 1) bars(t, [[32, 74, 96, 78], [32, 90, 96, 94]], '#3a3c42', { metal: true, h: 0.01 })
}
const book = (t: Sheet, x0: number, y0: number, w: number, h: number, c: RGB) => { for (let y = y0 * S; y < (y0 + h) * S; y++) for (let x = x0 * S; x < (x0 + w) * S; x++) { const i = Math.floor(y) * N + Math.floor(x), u = ((x / S - x0) / w) * 2 - 1, v = (y / S - y0) / h, q = Math.sqrt(1 - Math.min(1, u * u)), band = Math.abs(v - 0.2) < 0.03 || Math.abs(v - 0.8) < 0.03 || Math.abs(v - 0.26) < 0.012; t.set(i, band ? [222, 186, 104] : c, (0.45 + 0.6 * q) * (0.94 + ((i * 31) % 7) / 60)); t.h[i] = 0.03 + q * 0.03 + (band ? 0.004 : 0); t.s[i] = band ? 0.7 : 0.25 } }
const ribs = (cs: string[], n: number, o: { mottle?: boolean } = {}): Paint => (t) => { const p = ramp(cs), a = t.n(3, 3, 5), f = t.n(20, 10, 3), st = t.n(6, 2, 5); t.px((x, y, i) => { const u = ((x / N) * n + (a(0, y) - 0.5) * 0.06) % 1, q = Math.sin(((u + 1) % 1) * Math.PI), v = o.mottle ? step(0.42, 0.6, st(x, y) + (q - 0.6) * 0.35) : q * 0.7 + (a(x, y) - 0.5) * 0.35; t.set(i, p(0.08 + v * 0.8 + (f(x, y) - 0.5) * 0.15), 0.62 + 0.42 * Math.pow(q, 0.5)); t.h[i] = Math.pow(q, 0.5) * (o.mottle ? 0.03 : 0.08) + f(x, y) * 0.004; t.s[i] = 0.42 }) }
const crown = (cs: string[], stem: string): Paint => (t) => { const p = ramp(cs), a = t.n(4, 4, 5); t.px((x, y, i) => { const dx = x - M / 2, dy = y - M / 2, d = Math.hypot(dx, dy) / (N / 2), q = Math.abs(Math.sin(Math.atan2(dy, dx) * 5)); t.set(i, p(0.15 + q * 0.6 + (a(x, y) - 0.5) * 0.4), 0.7 + 0.32 * Math.sqrt(q)); t.h[i] = 0.03 + Math.sqrt(q) * 0.04 * Math.min(1, d * 1.6) + d * 0.02; t.s[i] = 0.4 }); const b = hex(stem); t.disc(N / 2, N / 2, 13 * S, (d, i, dx, dy) => { const q = Math.abs(Math.sin(Math.atan2(dy, dx) * 3)); t.set(i, b, 0.6 + 0.4 * q * (1 - d * 0.4)); t.h[i] = 0.09 - d * 0.03 + q * 0.01; t.s[i] = 0.12 }) }
const bush = (k: number, berries: number): Paint => (t) => { const p = ramp(['#143c22', '#22562f', '#357344', '#549b5c']); t.clear(p(0.5)); const rad = (0.2 + k * 0.095) * N, cy = N - rad * 0.92; for (let q = 0; q < 6; q++) t.stroke(N / 2, N, -Math.PI / 2 + (q - 2.5) * 0.32, rad * 1.3, 1.6 * S, [84, 62, 42], 0.005, { wrap: false }); for (let q = 0; q < 70 + k * 80; q++) { const a = t.R() * TAU, d = Math.sqrt(t.R()) * rad, x = N / 2 + Math.cos(a) * d * 1.08, y = Math.min(M - 2, cy + Math.sin(a) * d * 0.95); t.leaf(x, y, t.R() * TAU, 8 * S, 4.6 * S, p(0.1 + (1 - (y - cy + rad) / (2 * rad)) * 0.5 + t.R() * 0.3), 0.02 + q * 0.0004, { wrap: false, notch: true }) } for (let q = 0; q < berries; q++) { const a = q * 2.4 + 0.5, d = Math.sqrt((q + 0.6) / berries) * rad * 0.82; t.disc(N / 2 + Math.cos(a) * d, cy + Math.sin(a) * d * 0.85, 4.3 * S, (e, i, dx, dy) => { const u = Math.sqrt(1 - e * e); t.set(i, [196, 28, 52], 0.55 + 0.5 * u + (Math.hypot(dx + 0.35, dy + 0.4) < 0.28 ? 0.75 : 0)); t.h[i] = 0.12 + u * 0.03; t.a[i] = 1; t.s[i] = 0.72 }) } }
const vines = (cs: string[], n: number, o: { up?: boolean; big?: boolean; glow?: boolean } = {}): Paint => (t) => { const p = ramp(cs); t.clear(p(0.5)); for (let k = 0; k < n; k++) { const x0 = ((k + 0.5) / n) * N, ph = t.R() * 6; let px = x0; for (let y = 0; y <= N; y += 3 * S) { const x = x0 + Math.sin(ph + (y / N) * TAU) * 7 * S; t.stroke(x, y, Math.PI / 2, 5 * S, 1.2 * S, p(0.15), 0.01, { tip: 0, down: true }); px = x; if (Math.floor(y / S) % 9 < 3) for (const d of [-1, 1]) if (t.R() < 0.85) t.leaf(x + d * 7 * S, y, (d < 0 ? Math.PI : 0) + (o.up ? -0.6 : 0.6) * d, (o.big ? 13 : 8) * S, (o.big ? 3.4 : 4.8) * S, p(0.25 + t.R() * 0.6), 0.015 + t.R() * 0.01, { notch: !o.big }) } if (o.glow) for (let q = 0; q < 2; q++) t.disc(px + (q ? 5 : -4) * S, (0.3 + q * 0.4 + (k & 1) * 0.12) * N, 5.5 * S, (d, i) => { const u = Math.sqrt(1 - d * d); t.set(i, [255, 190 + 50 * u, 70 + 90 * u], 0.8 + 0.3 * u); t.h[i] = 0.06 + u * 0.03; t.a[i] = 1 }) } }
const fan = (cs: string[]): Paint => (t) => { const p = ramp(cs); t.clear(p(0.5)); const grow = (x: number, y: number, a: number, L: number, w: number, d: number) => { t.stroke(x, y, a, L, w, p(0.15 + d * 0.14), 0.02 + d * 0.004, { tip: 0.25, tipCol: p(0.35 + d * 0.15), wrap: false, shine: 0.3, bend: (t.R() - 0.5) * 0.5 }); if (d > 4) return; const X = x + Math.cos(a) * L, Y = y + Math.sin(a) * L; for (const s of d < 2 ? [-1, 0, 1] : [-1, 1]) grow(X, Y, a + s * (0.42 + t.R() * 0.2), L * (0.72 + t.R() * 0.14), w * 0.76, d + 1) }; for (const q of [-0.4, 0, 0.4]) grow(N / 2 + q * 12 * S, N, -Math.PI / 2 + q, 27 * S, 4.4 * S, 0) }
/** Spikes of rock, ice or crystal, wide at one end. */
const spikes = (cs: string[], list: number[][], o: { down?: boolean; gem?: boolean } = {}): Paint => (t) => { const p = ramp(cs), a = t.n(6, 14, 5), f = t.n(28, 28, 2); t.clear(p(0.5)); for (const [cx, len, w] of list) t.px((x, y, i) => { const v = (o.down ? y : M - y) / (len * S); if (v < 0 || v > 1) return; const half = w * S * (o.gem ? (v > 0.72 ? (1 - v) / 0.28 : 1) : Math.pow(1 - v, 0.75) * (0.88 + 0.12 * Math.sin(v * 26))) , u = (x - cx * S) / half; if (Math.abs(u) > 1 || half < 0.3) return; const q = o.gem ? (u < -0.25 ? 0.55 : u < 0.4 ? 1 : 0.35) : Math.sqrt(1 - u * u), h = 0.02 + q * 0.09 * (half / (w * S)); if (h < t.h[i]) return; t.h[i] = h; t.a[i] = 1; t.set(i, p(clamp((o.gem ? q * 0.7 + v * 0.3 : 0.15 + q * 0.4 + (a(x, y) - 0.5) * 0.6) + (f(x, y) - 0.5) * 0.12)), 0.7 + 0.35 * q); t.s[i] = o.gem ? 0.75 : 0.25 }) }
Object.assign(own, {
  cactus_top: (t) => { const p = ramp(['#1d4a22', '#377c39', '#5aa552', '#9ad68a']), a = t.n(5, 5, 4), f = t.n(30, 30, 2); t.px((x, y, i) => { const dx = x - M / 2, dy = y - M / 2, d = Math.hypot(dx, dy) / (N / 2), q = Math.pow(Math.abs(Math.cos(Math.atan2(dy, dx) * 4)), 0.7); t.set(i, p(clamp(0.2 + q * 0.4 + (1 - d) * 0.25 + (a(x, y) - 0.5) * 0.25 + (f(x, y) - 0.5) * 0.15))); t.h[i] = 0.02 + q * 0.05 * Math.min(1, d * 1.8) + (1 - d) * 0.02; t.s[i] = 0.3 }); for (let r = 0; r < 4; r++) for (let k = 0; k < 8; k++) { const an = (k / 8) * TAU, x = N / 2 + Math.cos(an) * (r * 17 + 9) * S, y = N / 2 + Math.sin(an) * (r * 17 + 9) * S; if (x < 4 || y < 4 || x > M - 4 || y > M - 4) continue; t.disc(x, y, 2 * S, (d, i) => { t.set(i, [222, 214, 178], 1 - d * 0.3); t.h[i] = 0.1 }); for (let q = 0; q < 6; q++) t.stroke(x, y, (q / 6) * TAU + r, 6 * S, 0.6 * S, [240, 232, 200], 0.11, { rise: 0.03, tip: 0.8, wrap: false }) } t.disc(N / 2, N / 2, 7 * S, (d, i) => { t.set(i, [232, 222, 180], 0.7 + 0.35 * (1 - d) * (0.6 + f(i & M, i >> 5))); t.h[i] = 0.09 - d * 0.03 }) },
  dead_bush: (t) => { const p = ramp(['#4a3218', '#7a5630', '#a98052']); t.clear(p(0.5)); const go = (x: number, y: number, a: number, L: number, w: number, d: number) => { t.stroke(x, y, a, L, w, p(0.2 + d * 0.15), 0.02 + d * 0.002, { tip: 0.3, wrap: false, bend: (t.R() - 0.5) * 0.7 }); if (d > 4) return; const X = x + Math.cos(a) * L, Y = y + Math.sin(a) * L; for (const s of [-1, 1]) if (d < 2 || t.R() < 0.85) go(X, Y, a + s * (0.3 + t.R() * 0.4), L * (0.66 + t.R() * 0.2), w * 0.68, d + 1) }; for (const a of [-0.5, 0, 0.45]) go(N / 2, N, -Math.PI / 2 + a, 30 * S, 2.6 * S, 0) },
  bone_end: (t) => { const p = ramp(['#a89d7c', '#d8cfb2', '#eae3cd', '#f7f2e4']), a = t.n(5, 5, 5), c = t.c(16); t.px((x, y, i) => { const d = Math.hypot(x - M / 2, y - M / 2) / (N / 2), v = a(x, y), rim = step(0.66, 0.72, d), j = c.at(x, y), h = !rim && c.d[j] < 0.32 * (0.4 + c.toneAt(j)); t.set(i, rim ? p(0.4 + v * 0.6) : p(0.15 + v * 0.45), h ? 0.6 : 1); t.h[i] = rim * 0.03 + v * 0.01 - (h ? 0.02 : 0); t.s[i] = 0.3 }) },
  torch: (t) => { barkOf(['#4e3218', '#7a5228', '#a57740'])(t); const f = t.n(8, 8, 4); t.px((x, y, i) => { const v = 1 - y / N; if (v < 0.4) return; const q = f(x, y); if (v < 0.52) { t.set(i, [46, 34, 28], 0.7 + q * 0.6); t.h[i] = 0.06 + q * 0.02 } else { t.set(i, mixc([255, 150, 40], [255, 240, 170], clamp((v - 0.52) * 2.4 + (q - 0.5) * 0.6))); t.h[i] = 0.05 } }) },
  palm_log: (t) => { const p = ramp(['#5c4a2f', '#8f7751', '#a48a60', '#c2a87c']), a = t.n(20, 3, 4), w = t.n(4, 4, 3); t.px((x, y, i) => { const u = (((y / N) * 5 + (w(x, y) - 0.5) * 0.35) % 1 + 1) % 1, v = a(x, y); t.set(i, p(0.1 + v * 0.55 + (u < 0.14 ? -0.2 : u * 0.2)), u < 0.12 ? 0.62 : 1); t.h[i] = u * 0.05 + v * 0.02; t.s[i] = 0.08 }) },
  crate: (t) => { boards(OAKS, { joint: false })(t); const o = new Sheet('brace'); boards(OAKS, { rows: 1, joint: false })(o); t.px((x, y, i) => { const d = 8 * S - Math.abs(x - y) * 0.75; if (d > 0) { t.set(i, [o.r[i], o.g[i], o.b[i]], 0.62 + 0.38 * clamp(d / (3 * S))); t.h[i] = 0.05 + 0.012 * clamp(d / (3 * S)) } }); bars(t, RIM.map((q) => q.map((v) => (v === 11 ? 15 : v === 117 ? 113 : v))), '#b98d54'); screws(t, [[7, 7], [121, 7], [7, 121], [121, 121], [7, 64], [121, 64]], '#5d5850') },
  shelf: (t) => { boards(OAKS, { joint: false })(t); const c = ['#8f322b', '#2f5f8e', '#3c7646', '#b98a2e', '#64447f', '#c9c0a8', '#263e4c', '#7a4a2a'].map(hex); for (const y0 of [8, 70]) { t.px((x, y, i) => { if (y / S >= y0 && y / S < y0 + 48 && x / S > 6 && x / S < 122) { t.set(i, [38, 25, 15]); t.h[i] = 0; t.s[i] = 0.05 } }); for (let x = 7; x < 116;) { const w = 6 + t.R() * 7, h = 32 + t.R() * 13; if (t.R() > 0.07) book(t, x, y0 + 48 - h, Math.min(w, 121 - x), h, c[Math.floor(t.R() * 8)]); x += w + 0.4 } } bars(t, [[0, 0, 128, 8], [0, 56, 128, 70], [0, 118, 128, 128], [0, 0, 7, 128], [121, 0, 128, 128]], '#a87d47') },
  chest_side: (t) => { boards(DARKS, { joint: false })(t); bars(t, [[0, 46, 128, 54], [0, 0, 128, 7], [0, 120, 128, 128]], '#4a2d15'); bars(t, [[6, 0, 17, 128], [111, 0, 122, 128]], '#5c6068', { metal: true }); screws(t, [[11.5, 12], [116.5, 12], [11.5, 62], [116.5, 62], [11.5, 114], [116.5, 114]]) },
  chest_top: (t) => { boards(DARKS, { joint: false })(t); bars(t, RIM, '#4a2d15'); bars(t, [[18, 0, 29, 128], [99, 0, 110, 128]], '#5c6068', { metal: true }); screws(t, [[23.5, 8], [104.5, 8], [23.5, 120], [104.5, 120], [23.5, 64], [104.5, 64]]) },
  barrel_side: (t) => { boards(['#4e341c', '#8a6239', '#a97e4d', '#c29a68'], { rows: 4, joint: false, upright: true, gap: 1.2 })(t); bars(t, [[0, 14, 128, 27], [0, 101, 128, 114]], '#6a6f77', { metal: true }); screws(t, [[16, 20.5], [80, 20.5], [48, 107.5], [112, 107.5]]) },
  barrel_top: (t) => { boards(['#4e341c', '#8a6239', '#a97e4d', '#c29a68'], { joint: false })(t); bars(t, RIM, '#6a6f77', { metal: true }); t.disc(N / 2, N / 2, 11 * S, (d, i) => { t.set(i, [28, 19, 12], 0.6 + 0.4 * d); t.h[i] = d > 0.8 ? 0.05 : 0; t.s[i] = 0.1 }) },
  craft_top: (t) => { boards(OAKS, { joint: false })(t); bars(t, RIM, '#6d4a27'); bars(t, [[18, 18, 110, 23], [18, 105, 110, 110], [18, 23, 23, 105], [105, 23, 110, 105], [47, 23, 51, 105], [77, 23, 81, 105], [23, 47, 105, 51], [23, 77, 105, 81]], '#5b3d20', { h: 0.008 }) },
  craft_side: (t) => { boards(OAKS, { joint: false })(t); bars(t, [[0, 0, 128, 14], [0, 0, 9, 128], [119, 0, 128, 128]], '#6d4a27'); bars(t, [[26, 34, 74, 46]], '#c3c9d0', { metal: true, h: 0.008 }); for (let k = 0; k < 11; k++) t.leaf((28 + k * 4.2) * S, 47 * S, Math.PI / 2, 4 * S, 2.2 * S, [176, 182, 190], 0.055, { wrap: false }); bars(t, [[14, 33, 28, 47]], '#5b3d20', { h: 0.02 }); bars(t, [[87, 46, 94, 100]], '#8a5f33', { h: 0.02 }); bars(t, [[74, 34, 107, 49]], '#9aa1aa', { metal: true, h: 0.03 }) },
  loom_side: (t) => { boards(OAKS, { joint: false })(t); bars(t, RIM.map((q) => q.map((v) => (v === 11 ? 14 : v === 117 ? 114 : v))), '#6d4a27') },
  loom_top: (t) => { own.loom_side(t); weave(t, 26, 26, 102, 102, () => [226, 219, 204]) }, loom_front: (t) => { own.loom_side(t); weave(t, 24, 60, 104, 110, (y) => (Math.floor(y / 9) % 3 === 0 ? [190, 52, 44] : Math.floor(y / 9) % 3 === 1 ? [232, 226, 212] : [58, 104, 176])); for (let k = 0; k < 14; k++) t.stroke((27 + k * 5.7) * S, 16 * S, Math.PI / 2, 44 * S, 0.9 * S, [228, 220, 204], 0.06, { tip: 0, wrap: false }); bars(t, [[16, 14, 112, 21], [16, 54, 112, 61], [16, 108, 112, 114]], '#7a5530', { h: 0.03 }) },
  furnace_side: firebox(0), furnace_top: (t) => { firebox(0)(t); bars(t, RIM, '#7d8087', { h: 0.03 }) }, furnace_front: firebox(1), furnace_fire: firebox(2),
  chiseled: (t) => { own.stone(t); t.h.forEach((v, i) => (t.h[i] = v * 0.35)); t.px((x, y, i) => { const e = Math.min(x, y, M - x, M - y) / S, g = (a: number, w: number) => { const q = Math.abs(e - a) / w; if (q < 1) { t.h[i] -= 0.03 * Math.cos((q * Math.PI) / 2); t.mul(i, 0.55 + 0.45 * q) } }; g(0, 3); g(14, 3); g(38, 3); if (e > 17 && e < 35) { t.h[i] += 0.012; const m = Math.abs((((x + y) / S) % 14) - 7); if (m < 1.6) { t.h[i] -= 0.02; t.mul(i, 0.72) } } if (e > 41) t.h[i] += 0.02 }) },
  melon_side: ribs(['#24491a', '#4f8a2c', '#7fb648', '#a9d26a'], 3, { mottle: true }), melon_top: crown(['#2f5f1e', '#4f8a2c', '#7fb648'], '#8a6a35'), pumpkin_side: ribs(['#8a3f08', '#c96a16', '#e58a28', '#f6ab4e'], 4), pumpkin_top: crown(['#8a3f08', '#c96a16', '#ee9636'], '#5f6a2c'),
  jack_face: (t) => { own.pumpkin_side(t); const cut = (f: (x: number, y: number) => number) => t.px((x, y, i) => { const d = f(x / S, y / S); if (d > 0) { const q = clamp(d / 5); t.set(i, mixc([150, 70, 10], [255, 226, 120], q), 1); t.h[i] = 0.02 - q * 0.02; t.s[i] = 0.05 } }); const tri = (cx: number, cy: number) => (x: number, y: number) => Math.min(y - cy + 20 - Math.abs(x - cx) * 1.5, cy + 10 - y); cut(tri(36, 46)); cut(tri(92, 46)); cut((x, y) => { const u = (x - 64) / 44, top = 74 + u * u * -10 + 6, bot = 106 - u * u * 26, tooth = (Math.abs(x - 48) < 6 && y < 90) || (Math.abs(x - 80) < 6 && y < 90) || (Math.abs(x - 64) < 6 && y > 94); return Math.abs(u) > 1 || tooth ? -1 : Math.min(y - top, bot - y) }) },
  tnt_side: (t) => { sticks(t, false); const p = ramp(['#c9bfa4', '#eee6d0']), a = t.n(6, 6, 4); t.px((x, y, i) => { const Y = y / S; if (Y < 38 || Y > 90) return; const e = Math.min(Y - 38, 90 - Y); t.set(i, p(a(x, y)), 0.72 + 0.28 * clamp(e / 4)); t.h[i] = 0.1 + a(x, y) * 0.006; t.s[i] = 0.06 }); const ink = (x0: number, y0: number, x1: number, y1: number) => t.px((x, y, i) => { const X = x / S, Y = y / S; if (X >= x0 && X < x1 && Y >= y0 && Y < y1) t.to(i, [34, 26, 24], 0.92) }); for (const x of [14, 90]) { ink(x, 48, x + 24, 55); ink(x + 8.5, 48, x + 15.5, 81) } ink(50, 48, 57, 81); ink(71, 48, 78, 81); t.px((x, y, i) => { const X = x / S, Y = y / S; if (Y >= 48 && Y < 81 && Math.abs(X - (50 + (Y - 48) * 0.64 + 3.5)) < 4.2) t.to(i, [34, 26, 24], 0.92) }) },
  tnt_bottom: (t) => sticks(t, true), tnt_top: (t) => { sticks(t, true); t.stroke(N / 2, N / 2 + 4 * S, -1.2, 26 * S, 2.2 * S, [206, 196, 170], 0.14, { bend: 1.4, tip: 0.1 }); t.disc(N * 0.62, N * 0.36, 4 * S, (d, i) => t.set(i, [90, 70, 56], 1 - d * 0.4)) },
  candle: (t) => { const a = t.n(12, 3, 4); t.px((x, y, i) => { const v = a(x, y); t.set(i, [238, 226, 196], 0.86 + v * 0.18); t.h[i] = v * 0.03; t.s[i] = 0.42 }) },
  tulip: (t) => { t.clear(hex('#f2a03c')); stalk(t, N * 0.5, N * 0.36, 0.05, 2, 2); for (const [x, a, c] of [[0.42, -1.75, 0.82], [0.58, -1.39, 0.86], [0.5, -1.57, 1]]) t.leaf(x * N, N * 0.24, a, 22 * S, 9.5 * S, [246 * c, 150 * c, 48 * c], 0.05 + c * 0.02, { wrap: false, rib: 0.3, round: 0.5 }) },
  rose: (t) => { t.clear(hex('#d42c55')); stalk(t, N * 0.49, N * 0.3, 0.1, 4, 1.8); for (const [x, y, a] of [[0.3, 0.56, -2.3], [0.7, 0.48, -0.8]]) t.stroke(N * 0.49, N * (y + 0.18), a, 32 * S, 1.3 * S, ramp(GREENS)(0.4), 0.012, { wrap: false }); for (const [x, y, r] of [[0.49, 0.25, 15], [0.28, 0.5, 11], [0.72, 0.42, 11]]) { for (let l = 0; l < 4; l++) for (let k = 0; k < 6; k++) { const a = k * 1.05 + l * 0.6, d = r * (1 - l * 0.26) * 0.55; t.leaf(x * N + Math.cos(a) * d * S, y * N + Math.sin(a) * d * S, a + Math.PI / 2, r * (0.72 - l * 0.13) * S, r * (0.5 - l * 0.08) * S, [(168 + l * 20) + t.R() * 14, 26 + l * 9, 56 + l * 11], 0.04 + l * 0.016 + k * 0.001, { wrap: false, round: 0.35, rib: 0.28 }) } } },
  orchid: (t) => { t.clear(hex('#4fc3e8')); stalk(t, N * 0.46, N * 0.24, 0.35, 2, 1.8); for (const [x, y] of [[0.54, 0.22], [0.42, 0.36], [0.62, 0.46]]) petals(t, x * N, y * N, 5, 15 * S, 6 * S, [88, 196, 236], [250, 236, 160], 3 * S) },
  lavender: (t) => { t.clear(hex('#8f6fd1')); const p = ramp(['#573a9c', '#8b69d6', '#c4a8f6']); for (let k = 0; k < 7; k++) { const x = (0.12 + k * 0.127) * N, h = (0.62 + t.R() * 0.28) * N, l = (t.R() - 0.5) * 0.35; t.stroke(x, N, -Math.PI / 2 + l * 0.3, h, 1.2 * S, [92, 128, 84], 0.01, { bend: l, wrap: false, tip: 0.3 }); for (let q = 0; q < 26; q++) { const u = q / 26; t.leaf(x + Math.sin(l) * h * (0.55 + u * 0.4) * 0.6 + (t.R() - 0.5) * 8 * S * (1 - u * 0.5), N - h * (0.5 + u * 0.52), -Math.PI / 2 + (t.R() - 0.5) * 2, 4 * S, 2.3 * S, p(0.2 + u * 0.4 + t.R() * 0.4), 0.03 + q * 0.001, { wrap: false }) } } },
  sunflower_0: (t) => { t.clear(hex('#4a8a38')); stalk(t, N * 0.47, -4 * S, 0, 0, 2.6); for (const [x, y, a] of [[0.66, 0.6, -0.5], [0.28, 0.42, 3.6], [0.66, 0.24, -0.6], [0.27, 0.78, 3.6]]) t.leaf(x * N, y * N, a, 21 * S, 11 * S, ramp(GREENS)(0.35 + t.R() * 0.3), 0.03, { wrap: false, round: 0.7 }) },
  sunflower_1: (t) => { t.clear(hex('#f4c02c')); stalk(t, N * 0.47, N * 0.5, 0, 0, 2.6); for (let l = 0; l < 2; l++) for (let k = 0; k < 19; k++) { const a = ((k + l * 0.5) / 19) * TAU, d = 37 * S; t.leaf(N / 2 + Math.cos(a) * d, N * 0.45 + Math.sin(a) * d, a, 19 * S, 6 * S, [246 - l * 14, 186 + l * 14, 36], 0.03 + l * 0.01, { wrap: false, rib: 0.26 }) } for (let k = 0; k < 230; k++) { const r = Math.sqrt(k / 230) * 25 * S, a = k * 2.39996; t.disc(N / 2 + Math.cos(a) * r, N * 0.45 + Math.sin(a) * r, 1.9 * S, (d, i) => { const u = Math.sqrt(1 - d * d); t.set(i, k < 80 ? [70, 46, 24] : [112, 70, 30], 0.6 + 0.6 * u); t.h[i] = 0.075 + u * 0.008; t.a[i] = 1 }) } },
  mushroom_red: (t) => toadstool(t, ['#8e1f1b', '#cf352c', '#ee6a58'], true), mushroom_brown: (t) => toadstool(t, ['#5f4530', '#96714f', '#bd9873'], false),
  berry_bush_0: bush(0.3, 0), berry_bush_1: bush(1.1, 0), berry_bush_2: bush(2.2, 5), berry_bush_3: bush(3, 13),
  reeds: (t) => { const p = ramp(['#4c7a34', '#83b35c', '#b3d98c']); t.clear(p(0.5)); [12, 40, 72, 104].forEach((x, k) => { t.px((X, y, i) => { const u = (X / S - x - 4) / 7.5; if (Math.abs(u) > 1) return; const q = Math.sqrt(1 - u * u), v = ((y / S + k * 13) % 34) / 34, j = v < 0.09; t.a[i] = 1; t.set(i, p(0.25 + q * 0.5 + (j ? 0.25 : 0) - (v > 0.9 ? 0.25 : 0)), 0.65 + 0.4 * q); t.h[i] = 0.02 + q * 0.05 + (j ? 0.012 : 0); t.s[i] = 0.35 }); t.leaf((x + 14) * S, (28 + k * 19) * S, -0.75, 18 * S, 3.4 * S, p(0.6), 0.09, { wrap: false }) }) },
  vine: vines(['#1f5220', '#2f6f28', '#54a344', '#7cc262'], 4), kelp: vines(['#2b5524', '#3f7a34', '#7fb050'], 2, { up: true, big: true }), glow_vine: vines(['#2a5a24', '#4b8f3a', '#7cc05c'], 3, { glow: true }),
  lily: (t) => { const p = ramp(['#1f5a26', '#3b8437', '#62b052']); t.clear(p(0.5)); const a = t.n(5, 5, 4); t.px((x, y, i) => { const dx = x - M / 2, dy = y - M / 2, d = Math.hypot(dx, dy) / (N * 0.47), an = Math.atan2(dy, dx); if (d > 1 || (Math.abs(an - 0.55) < 0.2 && d > 0.08)) return; const vein = Math.abs(((an / TAU) * 15 + 15) % 1 - 0.5) < 0.05 / Math.max(d, 0.15); t.a[i] = 1; t.set(i, p(0.3 + a(x, y) * 0.4 + (d > 0.93 ? 0.25 : 0) + (vein ? 0.2 : 0)), 0.85 + 0.2 * d); t.h[i] = 0.02 + d * d * 0.03 + (vein ? 0.006 : 0); t.s[i] = 0.5 }) },
  web: (t) => { t.clear(hex('#e8ecef')); const c = N / 2, A = Array.from({ length: 11 }, (_, k) => (k / 11) * TAU + (t.R() - 0.5) * 0.25), R = A.map(() => N * (0.6 + t.R() * 0.12)); A.forEach((a, k) => t.stroke(c, c, a, R[k], 0.75 * S, [240, 244, 248], 0.03, { tip: 0, wrap: false, shine: 0.6 })); for (let q = 1; q < 11; q++) A.forEach((a, k) => { const b = A[(k + 1) % 11] + (k === 10 ? TAU : 0), r = q * 6.2 * S * (0.95 + t.R() * 0.1), x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, X = c + Math.cos(b) * r, Y = c + Math.sin(b) * r; t.stroke(x, y, Math.atan2(Y - y, X - x) + 0.22, Math.hypot(X - x, Y - y) * 1.02, 0.55 * S, [226, 232, 238], 0.028, { tip: 0, bend: -0.44, wrap: false, shine: 0.6 }) }) },
  leaf_litter: (t) => { t.clear(hex('#8a5a2a')); const c = ['#7a3c16', '#a8652a', '#c98a36', '#6b4726', '#b5562a', '#8f7a35'].map(hex); for (let k = 0; k < 46; k++) t.leaf(t.R() * N, t.R() * N, t.R() * TAU, 9 * S * (0.7 + t.R() * 0.5), 5 * S, c[Math.floor(t.R() * 6)], 0.01 + k * 0.001, { notch: true, tilt: 0.01 }) },
  stalagmite: spikes(['#5d594f', '#928d83', '#aaa498', '#d5cfc2'], [[60, 116, 26], [28, 62, 15], [98, 78, 17]]), stalactite: spikes(['#5d594f', '#928d83', '#aaa498', '#d5cfc2'], [[60, 116, 26], [24, 60, 16], [102, 76, 16]], { down: true }),
  icicle: spikes(['#6fa8dc', '#a3cdf2', '#d5ebfc', '#ffffff'], [[58, 112, 17], [24, 66, 11], [92, 88, 13], [112, 46, 8]], { down: true }), crystal: spikes(['#4a2690', '#8f5fd8', '#b58af0', '#f6ecff'], [[62, 120, 15], [30, 78, 11], [96, 92, 12], [80, 52, 9]], { gem: true }),
  gel_block: (t) => { const a = t.n(3, 3, 4), c = t.c(7); t.px((x, y, i) => { const d = Math.min(x, y, M - x, M - y) / S, j = c.at(x, y), b = c.toneAt(j) > 0.6 && c.d[j] < 0.16; t.set(i, mixc([70, 176, 96], [150, 238, 160], a(x, y) * 0.7 + (d < 10 ? 0.3 : 0) + (b ? 0.35 : 0))); t.a[i] = d < 8 ? 0.92 : 0.72; t.h[i] = Math.min(d, 9) / 9 * 0.03 + (b ? 0.01 : 0); t.s[i] = 0.72 }); t.cavity = 0.3 },
} as Record<string, Paint>)
function sticks(t: Sheet, ends: boolean) { const p = ramp(['#7a1c14', '#c0392b', '#e0564a']), a = t.n(5, 5, 4); t.px((x, y, i) => { const u = ((x / N) * 4) % 1 * 2 - 1, v = ((y / N) * 4) % 1 * 2 - 1; if (ends) { const d = Math.hypot(u, v), q = Math.sqrt(Math.max(0, 1 - d * d)); t.set(i, d > 0.94 ? [44, 16, 12] : d > 0.72 ? p(0.6 + a(x, y) * 0.4) : [212, 186, 140], d > 0.94 ? 1 : 0.8 + 0.25 * q); t.h[i] = d > 0.94 ? 0 : d > 0.72 ? 0.05 : 0.04 } else { const q = Math.sqrt(1 - Math.min(1, u * u)); t.set(i, p(0.2 + q * 0.5 + (a(x, y) - 0.5) * 0.35), 0.55 + 0.5 * q); t.h[i] = q * 0.08 } t.s[i] = 0.22 }) }
function weave(t: Sheet, x0: number, y0: number, x1: number, y1: number, col: (y: number) => number[]) { t.px((x, y, i) => { const X = x / S, Y = y / S; if (X < x0 || X >= x1 || Y < y0 || Y >= y1) return; const u = ((X / 3.2) % 1) * 2 - 1, v = ((Y / 3.2) % 1) * 2 - 1, over = (Math.floor(X / 3.2) + Math.floor(Y / 3.2)) & 1, q = over ? 1 - u * u : 1 - v * v; t.set(i, col(Y) as RGB, 0.62 + 0.42 * q); t.h[i] = 0.05 + q * 0.012; t.s[i] = 0.05 }) }
function toadstool(t: Sheet, cs: string[], dots: boolean) { const p = ramp(cs), a = t.n(5, 5, 4); t.clear(p(0.5)); const cx = N / 2, base = N * 0.66, W = N * 0.4, H = N * (dots ? 0.46 : 0.32); t.px((x, y, i) => { const X = (x - cx) / (N * (0.07 + 0.05 * step(0.8, 1, y / N))); if (y > base - 4 * S && Math.abs(X) < 1) { const q = Math.sqrt(1 - X * X); t.a[i] = 1; t.set(i, [226, 214, 190], 0.6 + 0.4 * q + (a(x, y) - 0.5) * 0.15); t.h[i] = q * 0.05; t.s[i] = 0.15 } }); t.px((x, y, i) => { const u = (x - cx) / W, v = (base - y) / H; if (v < 0 ? u * u + (v * 6) ** 2 > 1 : u * u + v * v > 1) return; const q = Math.sqrt(Math.max(0, 1 - u * u - Math.max(0, v) ** 2 * 0.8)); t.a[i] = 1; if (v < 0) { t.set(i, [214, 198, 168], 0.5 + 0.25 * Math.abs(Math.sin(u * 40))); t.h[i] = 0.05; return } t.set(i, p(0.15 + v * 0.55 + (a(x, y) - 0.5) * 0.3), 0.66 + 0.4 * q); t.h[i] = 0.06 + q * 0.09; t.s[i] = 0.5 }); if (dots) for (const [x, y, r] of [[0.5, 0.34, 6], [0.32, 0.46, 5.4], [0.68, 0.44, 5.6], [0.42, 0.57, 4], [0.6, 0.58, 4.4], [0.2, 0.58, 3.4], [0.8, 0.58, 3.4]]) t.disc(x * N, y * N, r * S, (d, i) => { if (!t.a[i]) return; const u = Math.sqrt(1 - d * d); t.set(i, [246, 238, 222], 0.75 + 0.27 * u); t.h[i] += u * 0.02; t.s[i] = 0.12 }) }
/** Young shoots of field crops. */
const shoots = (kind: string, k: number): Paint => (t) => {
  const g = ['#1f5a1c', '#3f8a34', '#7cc05c']; const p = ramp(g); t.clear(p(0.5))
  if (kind === 'carrots') for (let c = 0; c < 4; c++) { const x = (0.14 + c * 0.24) * N; if (k === 3) t.disc(x, N + 2 * S, 8 * S, (d, i) => { t.set(i, [232, 122, 32], 1.05 - d * 0.4); t.h[i] = 0.05; t.a[i] = 1; t.s[i] = 0.3 }); for (let q = 0; q < 5 + k; q++) { const a = -Math.PI / 2 + (q / (4 + k) - 0.5) * 1.5, L = (0.16 + k * 0.17) * N * (0.75 + t.R() * 0.3); t.stroke(x, N - (k === 3 ? 6 : 0) * S, a, L, 1.1 * S, p(0.25), 0.02, { wrap: false, tip: 0.4 }); for (let e = 3; e < 9; e++) for (const d of [-1, 1]) t.leaf(x + Math.cos(a) * L * (e / 8.5) + d * 2.5 * S, N + Math.sin(a) * L * (e / 8.5), a + d * 0.9, 5 * S, 1.4 * S, p(0.35 + t.R() * 0.5), 0.022, { wrap: false }) } }
  else if (kind === 'potatoes') for (let c = 0; c < 4; c++) { const x = (0.14 + c * 0.24) * N; if (k === 3) t.disc(x + 7 * S, N - 2 * S, 7 * S, (d, i) => { t.set(i, [206, 168, 104], 1.05 - d * 0.4); t.h[i] = 0.05; t.a[i] = 1 }); const L = (0.12 + k * 0.17) * N; t.stroke(x, N, -Math.PI / 2, L, 1.8 * S, p(0.2), 0.01, { wrap: false }); for (let e = 0; e < 5 + k * 6; e++) { const u = (e + 1) / (6 + k * 6), d = e & 1 ? 1 : -1; t.leaf(x + d * 7 * S * (1.1 - u * 0.5), N - L * u, d < 0 ? Math.PI + 0.5 : -0.5, 8.5 * S, 4.6 * S, p(0.2 + u * 0.5 + t.R() * 0.2), 0.02 + u * 0.01, { wrap: false }) } }
  else { const dry = kind === 'pumpkin_stem' && k === 3, L = (0.22 + k * 0.19) * N, q = ramp(dry ? ['#8a6a24', '#b49a3a', '#d8c468'] : g); let x = N / 2, y = N; for (let e = 0; e < 5 + k * 3; e++) { const a = -Math.PI / 2 + Math.sin(e * 1.1) * 0.9; t.stroke(x, y, a, L / (4 + k * 3) + 2, 2.2 * S, q(0.3), 0.02, { tip: 0.1, wrap: false }); x += Math.cos(a) * (L / (5 + k * 3)); y += Math.sin(a) * (L / (5 + k * 3)); const d = e & 1 ? 1 : -1; t.leaf(x + d * 9 * S, y, d < 0 ? Math.PI + 0.3 : -0.3, 9 * S, 6.5 * S, q(0.35 + t.R() * 0.4), 0.03 + e * 0.002, { wrap: false, round: 0.45, notch: true }) } }
}

/** Names whose ordinary picture is worked out further, with what it is made of. */
const STUFF: [RegExp, (px: Uint8ClampedArray) => Paint][] = [
  [/^(door|trap|gate|hatch)_steel|^(rail|chain|cage|grate|vent)/, (p) => crisp(p, { stuff: 'metal' })], [/^(hatch|ladder)/, (p) => crisp(p, { stuff: 'wood', h: 0.06, flat: true })], [/^(door|trap|gate|lever|sign)/, (p) => crisp(p, { stuff: 'wood', h: 0.06 })],
  [/^(lantern|hand_lantern|lamp|torch|wick)/, (p) => crisp(p, { stuff: 'glow' })], [/^(terra|pot)/, (p) => refine(p, { stuff: 'stone', h: 0.04, soft: 0.5 })],
]

/** One tile of the realistic pack. */
export function hdTile(name: string, size: number): HdTile {
  N = size; M = size - 1; S = size / 128
  if (hdSize !== size) { bank.clear(); cellBank.clear(); hdSize = size }
  const t = new Sheet(name), r = recipes[name], a = r?.args ?? []
  const wo = /^wool_/.test(name), base = paintTiles()[tiles.indexOf(name)], avg = (): RGB => { let q = [0, 0, 0]; for (let i = 0; i < 1024; i += 4) { q[0] += base[i]; q[1] += base[i + 1]; q[2] += base[i + 2] } return q.map((v) => v / 256) as RGB }
  let p: Paint | undefined = own[name] ?? PARTS[name] ?? (/^(wing|balloon|cable)_/.test(name) ? dyed(name, avg()) : undefined)
  if (!p && wo) p = wool(avg().map((v) => Math.min(255, v * 1.16)) as RGB)
  if (!p && /^terra/.test(name)) { const c = avg(), h = (k: number) => '#' + c.map((v) => Math.round(Math.min(255, v * k)).toString(16).padStart(2, '0')).join(''); p = (s) => { stucco(s, [h(0.82), h(0.95), h(1.05), h(1.16)]); s.s.fill(0.14) } }
  if (!p) p = byKind(r?.kind, a, name)
  if (!p) p = STUFF.find(([q]) => q.test(name))?.[1](base) ?? refine(base, { stuff: 'plant', h: 0.05 })
  p(t); return t.finish()
}
let hdSize = 0
/** Everything after this is drawn at `size` pixels a block. */
export function sized(size: number) { N = size; M = size - 1; S = size / 128; if (hdSize !== size) { bank.clear(); cellBank.clear(); hdSize = size } }
/** Whether a tile has no recipe of its own here. */
export const refined = (n: string) => !own[n] && !PARTS[n] && !/^(wing|balloon|cable)_/.test(n) && !/^(wool_|terra)/.test(n) && !byKind(recipes[n]?.kind, recipes[n]?.args ?? [], n)
function byKind(kind: string | undefined, a: any[], name: string): Paint | undefined {
  const round = /birch|maple|cherry|gold/.test(name)
  if (/^wheat_\d/.test(name)) return wheatAt(+name.slice(-1))
  const cr = /^(carrots|potatoes|melon_stem|pumpkin_stem)_(\d)$/.exec(name); if (cr) return shoots(cr[1], +cr[2])
  if (kind === 'coral') return fan(a[0])
  if (kind === 'coralBlock') return (t) => { const p = ramp(a[0]), c = t.c(7, 5), v = t.n(6, 6, 5); t.px((x, y, i) => { const j = c.at(x, y), e = c.e[j], m = Math.abs(Math.sin(c.d[j] * 26 + v(x, y) * 5)); t.set(i, p(0.1 + m * 0.5 + v(x, y) * 0.35)); t.h[i] = 0.02 + Math.min(e, 0.3) * 0.12 + m * 0.02; t.s[i] = 0.3 }) }
  const fl = /^(fire|flame)_(\d)$/.exec(name); if (fl) return flames(+fl[2], fl[1] === 'flame')
  const tp = /^tall_(grass|fern)_(\d)$/.exec(name); if (tp) return (tp[1] === 'grass' ? tallGrass : tallFern)(tp[2] === '1')
  if (name === 'grave_front') return headstone
  if (name === 'grave_side') return rock(['#5b5f66', '#777b82', '#8f9399', '#a9adb2'])
  if (name === 'grave_top') return patches(rock(['#5b5f66', '#777b82', '#8f9399', '#a9adb2']), own.moss, ['#4a7434', '#5b8a3f', '#6d9c4a'], 0.3)
  if (name === 'tuft') return grassy(['#2f6a22', '#5fa446', '#9bdc74'], 24, 0.35, 0.8)
  if (name === 'pine_leaves_snowy') return foliage(['#163a25', '#27593a', '#417d54'], { needles: true, snow: true })
  if (name === 'copper_old') return metal('#5fae97', { old: true })
  if (name === 'cracked_brick') return masonry(['#5f646c', '#80848b', '#969a9f'], '#53575e', 16, 8, { crack: true })
  switch (kind) {
    case 'planks': return boards(a[0])
    case 'bark': return barkOf(a[0], a[1])
    case 'rings': return endGrain(a[0], a[1])
    case 'leaves': return foliage(a[0], { needles: /pine|redwood/.test(name), round, long: /palm|acacia/.test(name) })
    case 'bricks': return masonry(a[0], a[1], a[2] ?? 8, a[3] ?? 4, { clay: name === 'brick' || name === 'mud_brick' })
    case 'cobbles': return stones(a[0], a[1])
    case 'plate': return metal(a[0])
    case 'flat': return glaze(a[0])
    case 'glassTex': return pane(a[0], a[1], name === 'frosted')
    case 'lightTex': return glowing(a[0], a[1], a[2])
    case 'gemBlock': return facets(a[0], 6)
    case 'ore': return oreIn(name.startsWith('deep_') ? own.deepslate : own.stone, a[1], a[2] ?? 0)
    case 'speckle': return rock(a[0])
    case 'flower': return blossom(a[0], a[1], a[2])
    case 'blades': return a[4] ? grassy(a[0], a[1] + 9, 0.35, 0.95, { seeds: '#b9a865' }) : grassy(a[0], a[1] + 9, name === 'seagrass' ? 0.5 : 0.95, 1.05)
    case 'fronds': return ferny(a[0], name === 'fern' ? 7 : 5, name === 'tall_fern_1')
    case 'sapling': return treelet(a[0], a[1], /pine|redwood/.test(name))
    case 'overlay': {
      const b = a[0], under = byKind(b.kind, b.args, name === 'mossy_brick' ? 'stone_brick' : name) ?? own.stone
      if (name === 'ember') return stones(['#1d1716', '#2c2424', '#463733', '#5a4640'], '#ff8a2b', { glow: true })
      return patches(under, own.moss, a[1], a[2])
    }
  }
}
