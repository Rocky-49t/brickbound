/** Small seeded random number generator. */
export class Rng {
  private s: number
  constructor(seed: number) { this.s = seed >>> 0 }
  next = () => { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  int(n: number) { return Math.floor(this.next() * n) }
  /** Whole number from a to b, both included. */
  range(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)) }
  chance(p: number) { return this.next() < p }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)] }
}
export const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0 }
export const hash01 = (a: number, b: number, c = 0) => hash(a, b, c) / 4294967296

/** Gradient noise, roughly −1 to 1. */
export class Noise {
  private p = new Uint8Array(512)
  constructor(seed: number) {
    const r = new Rng(seed), a = Array.from({ length: 256 }, (_, i) => i)
    for (let i = 255; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]] }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255]
  }
  n2(x: number, y: number) {
    const p = this.p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    const A = p[X] + Y, B = p[X + 1] + Y
    const a = g2(p[A], fx, fy), b = g2(p[B], fx - 1, fy), c = g2(p[A + 1], fx, fy - 1), d = g2(p[B + 1], fx - 1, fy - 1)
    const q = a + u * (b - a)
    return (q + v * (c + u * (d - c) - q)) * 1.45
  }
  n3(x: number, y: number, z: number) {
    const p = this.p, xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi, X = xi & 255, Y = yi & 255, Z = zi & 255
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z
    const a = g3(p[AA], fx, fy, fz), b = g3(p[BA], fx - 1, fy, fz), c = g3(p[AB], fx, fy - 1, fz), d = g3(p[BB], fx - 1, fy - 1, fz)
    const e = g3(p[AA + 1], fx, fy, fz - 1), f = g3(p[BA + 1], fx - 1, fy, fz - 1), g = g3(p[AB + 1], fx, fy - 1, fz - 1), h = g3(p[BB + 1], fx - 1, fy - 1, fz - 1)
    const q = a + u * (b - a), r = c + u * (d - c), s = e + u * (f - e), t = g + u * (h - g), i = q + v * (r - q), j = s + v * (t - s)
    return (i + w * (j - i)) * 1.1
  }
  fbm(x: number, y: number, oct: number) {
    let s = 0, a = 1, n = 0
    for (let i = 0; i < oct; i++) { s += this.n2(x, y) * a; n += a; a *= 0.5; x = x * 2 + 17.3; y = y * 2 - 9.1 }
    return s / n * (1 + oct * 0.07)
  }
}
const D = Math.SQRT1_2
function g2(h: number, x: number, y: number) { switch (h & 7) { case 0: return x; case 1: return -x; case 2: return y; case 3: return -y; case 4: return (x + y) * D; case 5: return (x - y) * D; case 6: return (y - x) * D; default: return (-x - y) * D } }
function g3(h: number, x: number, y: number, z: number) { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v) }

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Piecewise linear curve through [x, y] points. */
export const curve = (ps: [number, number][]) => (v: number) => {
  if (v <= ps[0][0]) return ps[0][1]
  for (let i = 1; i < ps.length; i++) if (v <= ps[i][0]) { const [a, b] = ps[i - 1], [c, d] = ps[i]; const t = (v - a) / (c - a); return b + (d - b) * t * t * (3 - 2 * t) }
  return ps[ps.length - 1][1]
}
