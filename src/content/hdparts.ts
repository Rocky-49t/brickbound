import { boards, clamp, M, N, S, Sheet, type Paint } from './hd'
import type { RGB } from './textures'

/*
 * Machines, cables, wings and balloons for the realistic pack. Everything is laid out on a sheet of 128 by 128, like the
 * ordinary pictures of 16 by 16, and drawn as metal, paint, glass, rubber, wood and cloth with real edges and rivets.
 */
/** `b` is where a shape can be found, so that nothing else has to be looked at. */
type Shape = ((x: number, y: number) => number) & { b?: number[] }
const at = (f: Shape, ...b: number[]): Shape => { f.b = b; return f }
// Its own, because this file is read before the one that needs it is done.
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
type Col = RGB | ((x: number, y: number) => RGB)
/** How far a point is from the edge of a shape, below zero inside. */
const box = (x0: number, y0: number, x1: number, y1: number, r = 3): Shape => at((x, y) => { const a = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, b = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r }, x0, y0, x1, y1)
const disc = (cx: number, cy: number, r: number): Shape => at((x, y) => Math.hypot(x - cx, y - cy) - r, cx - r, cy - r, cx + r, cy + r)
const ring = (cx: number, cy: number, r: number, w: number): Shape => at((x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - w / 2, cx - r - w, cy - r - w, cx + r + w, cy + r + w)
const line = (ax: number, ay: number, bx: number, by: number, w: number): Shape => at((x, y) => { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(x - ax - dx * t, y - ay - dy * t) - w / 2 }, Math.min(ax, bx) - w, Math.min(ay, by) - w, Math.max(ax, bx) + w, Math.max(ay, by) + w)
const paler = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]

/** Lays a shape onto the sheet: how high it stands, how round its edge is, how it shines. */
function put(t: Sheet, f: Shape, c: Col, o: { h?: number; edge?: number; s?: number; round?: number; flat?: boolean } = {}) {
  const e = o.edge ?? 3, b = f.b ?? [0, 0, 128, 128], x0 = Math.max(0, Math.floor(b[0] * S) - 1), x1 = Math.min(M, Math.ceil(b[2] * S) + 1), y1 = Math.min(M, Math.ceil(b[3] * S) + 1)
  for (let y = Math.max(0, Math.floor(b[1] * S) - 1); y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * N + x, X = (x + 0.5) / S, Y = (y + 0.5) / S, d = f(X, Y), a = clamp(0.5 - d * S); if (a <= 0) continue
    const u = clamp(-d / e), q = typeof c === 'function' ? c(X, Y) : c, k = o.flat ? 1 : 0.76 + 0.24 * Math.sqrt(u)
    t.to(i, paler(q, k), a); t.h[i] += ((o.h ?? 0.03) + (o.round ?? 0.012) * Math.sqrt(u) - t.h[i]) * a; t.s[i] += ((o.s ?? 0.5) - t.s[i]) * a
  }
}
/** Bare metal with the traces of the brush in it. */
function metal(t: Sheet, c: RGB, o: { up?: boolean; s?: number } = {}) { const a = o.up ? t.n(60, 2, 3) : t.n(2, 60, 3), b = t.n(3, 3, 4); t.px((x, y, i) => { t.set(i, c, 0.84 + a(x, y) * 0.18 + b(x, y) * 0.12); t.h[i] = a(x, y) * 0.0015; t.s[i] = o.s ?? 0.86 }) }
/** Metal under a coat of paint, a little uneven. */
function paint(t: Sheet, c: RGB, s = 0.5) { const a = t.n(3, 3, 4), b = t.n(34, 34, 2); t.px((x, y, i) => { t.set(i, c, 0.92 + a(x, y) * 0.11 + b(x, y) * 0.05); t.h[i] = b(x, y) * 0.0012; t.s[i] = s + a(x, y) * 0.08 }) }
const rivet = (t: Sheet, x: number, y: number, c: RGB, r = 4) => { put(t, disc(x, y, r + 1.6), paler(c, 0.62), { h: 0.002, round: 0, s: 0.4 }); put(t, disc(x, y, r), c, { h: 0.012, round: 0.03, edge: r, s: 0.8 }) }
const rivets = (t: Sheet, at: number[][], c: RGB, r?: number) => { for (const [x, y] of at) rivet(t, x, y, c, r) }
const screw = (t: Sheet, x: number, y: number, r = 5, turn = 0.6) => { put(t, disc(x, y, r), hex('#aab1ba'), { h: 0.014, round: 0.02, edge: r, s: 0.85 }); const a = Math.cos(turn) * r * 0.7, b = Math.sin(turn) * r * 0.7; put(t, line(x - a, y - b, x + a, y + b, 1.7), hex('#3a3f47'), { h: 0.012, round: 0, s: 0.3 }) }
/** A groove between two sheets of metal. */
const seam = (t: Sheet, ax: number, ay: number, bx: number, by: number, w = 1.6) => { const f = line(ax, ay, bx, by, 0); t.px((x, y, i) => { const d = f((x + 0.5) / S, (y + 0.5) / S), a = clamp(1 - d / w); if (a > 0) { t.h[i] -= 0.02 * a; t.mul(i, 1 - 0.45 * a) } }) }
const DARK = hex('#434c58'), STEEL = hex('#98a4b0'), BRASS = hex('#d9a93f'), COPPER = hex('#c0733b'), CREAM = hex('#efe6cf'), NIGHT = hex('#14171c'), WOODS = ['#4e341c', '#8a6239', '#a97e4d', '#c29a68'], WALNUT = ['#2f1c0f', '#5b3a22', '#744c2e', '#8d6340']
/** The dark case most machines sit in. */
const casing = (t: Sheet, c = DARK) => { paint(t, c, 0.52); t.bevel(5 * S, 0.02, 0.3) }
const brushed = (t: Sheet, c: RGB): Col => { const a = t.n(2, 50, 3); return (x, y) => paler(c, 0.84 + a(Math.floor(x * S), Math.floor(y * S)) * 0.3) }
/** Something round of glass, with a reflector behind it. */
function lens(t: Sheet, x: number, y: number, r: number, c: RGB, lit: number) {
  t.disc(x * S, y * S, r * S, (d, i, dx, dy) => {
    const facet = 0.5 + 0.5 * Math.cos(Math.atan2(dy, dx) * 12), k = lit ? 1.16 - d * 0.28 + facet * 0.05 : 0.55 + 0.3 * (1 - d) + facet * 0.12 * d, e = clamp((1 - d) * r * S), w = lit ? clamp(1.05 - d * 1.35) : 0
    const q: RGB = [c[0] * k + (255 - c[0] * k) * w * 0.85, c[1] * k + (250 - c[1] * k) * w * 0.85, c[2] * k + (235 - c[2] * k) * w * 0.8], s = Math.exp(-(((dx + 0.36) ** 2 + (dy + 0.4) ** 2) * 26)) * (lit ? 0.3 : 0.75)
    t.to(i, [q[0] + (255 - q[0]) * s, q[1] + (255 - q[1]) * s, q[2] + (255 - q[2]) * s], e); t.h[i] = 0.03 + Math.sqrt(Math.max(0, 1 - d * d)) * 0.05; t.s[i] = 0.72
  })
}
const slot = (t: Sheet, x0: number, y0: number, x1: number, y1: number, c = NIGHT) => put(t, box(x0, y0, x1, y1, Math.min(x1 - x0, y1 - y0) / 2), c, { h: -0.04, round: 0, s: 0.12, flat: true })
/** A toothed wheel. */
const cog = (cx: number, cy: number, r: number, teeth: number): Shape => (x, y) => { const d = Math.hypot(x - cx, y - cy), a = Math.atan2(y - cy, x - cx), q = clamp(Math.cos(a * teeth) * 3 + 0.5); return d - r * (0.8 + 0.2 * q) }
const spokes = (cx: number, cy: number, r0: number, r1: number, n: number): Shape => (x, y) => { const d = Math.hypot(x - cx, y - cy), a = ((Math.atan2(y - cy, x - cx) / (Math.PI * 2)) * n + n) % 1, w = 0.17 * (r1 / Math.max(d, 1)) * 0.6, e = (Math.min(a, 1 - a) - w) * ((d * Math.PI * 2) / n); return Math.max(-e, d - r1, r0 - d) }
function wheel(t: Sheet, r: number) { const c = brushed(t, BRASS); put(t, cog(64, 64, r, 10), c, { h: 0.03, s: 0.86, edge: 4 }); put(t, spokes(64, 64, r * 0.3, r * 0.62, 5), hex('#4b3a17'), { h: 0.004, round: 0, s: 0.3, flat: true }); put(t, disc(64, 64, r * 0.24), c, { h: 0.05, s: 0.88, edge: 5 }); put(t, disc(64, 64, r * 0.1), NIGHT, { h: 0.01, round: 0, s: 0.4, flat: true }) }
const traces = (t: Sheet, c: RGB, lit: boolean) => {
  for (const l of [[[10, 24], [42, 24], [42, 48]], [[118, 24], [86, 24], [86, 48]], [[26, 100], [26, 68], [46, 68]], [[102, 100], [102, 68], [82, 68]], [[64, 112], [64, 82]], [[64, 10], [64, 46]]]) {
    for (let k = 1; k < l.length; k++) put(t, line(l[k - 1][0], l[k - 1][1], l[k][0], l[k][1], 5), c, { h: 0.008, round: 0.004, s: lit ? 0.4 : 0.86, edge: 2, flat: lit }); put(t, disc(l[0][0], l[0][1], 6), c, { h: 0.012, s: 0.8, edge: 2, flat: lit }); put(t, disc(l[0][0], l[0][1], 2.4), NIGHT, { h: -0.01, round: 0, flat: true })
  }
}
const board = (lit: boolean): Paint => (t) => {
  const a = t.n(4, 4, 4), g = hex('#1f6b45'); t.px((x, y, i) => { const w = Math.abs(((x / S) % 16) - 8) < 0.5 || Math.abs(((y / S) % 16) - 8) < 0.5 ? 0.9 : 1; t.set(i, g, (0.86 + a(x, y) * 0.2) * w); t.s[i] = 0.55 }); t.bevel(4 * S, 0.015, 0.25)
  traces(t, lit ? hex('#7dffb2') : hex('#c9973a'), lit); for (let k = 0; k < 5; k++) for (const s of [0, 1]) { put(t, box(45 + k * 8, s ? 82 : 40, 49 + k * 8, s ? 88 : 46, 1), hex('#c3c9d0'), { h: 0.012, s: 0.86 }); put(t, box(s ? 82 : 40, 45 + k * 8, s ? 88 : 46, 49 + k * 8, 1), hex('#c3c9d0'), { h: 0.012, s: 0.86 }) }
  put(t, box(44, 44, 84, 84, 3), hex('#23262c'), { h: 0.045, s: 0.35 }); put(t, disc(52, 52, 2.6), hex('#6d737c'), { h: 0.038, round: 0, s: 0.3 }); for (const [x, y] of [[58, 60], [66, 68], [74, 60]]) put(t, box(x - 3, y - 3, x + 3, y + 3, 1), lit ? hex('#b6ffd6') : hex('#7c838d'), { h: 0.045, round: 0, s: 0.4, flat: true })
}
const lamp = (c: string, lit: number): Paint => (t) => { casing(t); put(t, disc(64, 64, 47), brushed(t, hex('#c3cad2')), { h: 0.05, s: 0.9, edge: 5, round: 0.02 }); put(t, disc(64, 64, 39), hex('#20242a'), { h: 0.02, round: 0, s: 0.4, flat: true }); lens(t, 64, 64, 38, hex(c), lit) }
const eye = (c: string, lit: number): Paint => (t) => { casing(t); put(t, disc(64, 64, 46), brushed(t, BRASS), { h: 0.05, s: 0.9, edge: 5, round: 0.02 }); for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.39; put(t, disc(64 + Math.cos(a) * 41.5, 64 + Math.sin(a) * 41.5, 2.2), hex('#7a5a18'), { h: 0.05, round: 0, s: 0.5 }) } put(t, disc(64, 64, 36), hex('#15181d'), { h: 0.02, round: 0, flat: true }); lens(t, 64, 64, 35, hex(c), lit); for (const r of [12, 23]) put(t, ring(64, 64, r, 1.4), paler(hex(c), lit ? 0.85 : 0.45), { h: 0.06, round: 0, s: 0.7, flat: true }); if (!lit) put(t, disc(64, 64, 9), hex('#0b0e13'), { h: 0.075, round: 0, s: 0.8, flat: true }) }
const oven = (fire: boolean): Paint => (t) => {
  casing(t); put(t, box(22, 22, 106, 106, 6), brushed(t, hex('#737e8a')), { h: 0.04, s: 0.84 }); for (const [x, y] of [[29, 29], [99, 29], [29, 99], [99, 99]]) rivet(t, x, y, hex('#a5aeb8'), 3); const n = t.n(5, 5, 4)
  put(t, box(36, 36, 92, 92, 3), fire ? (x, y) => { const v = clamp(n(Math.floor(x * S), Math.floor(y * S)) * 0.9 + (y - 36) / 80 - 0.15); return v > 0.62 ? [255, 240, 160] : v > 0.36 ? [255, 172 + v * 90, 62] : [255, 96 + v * 130, 24] } : NIGHT, { h: fire ? 0.02 : -0.04, round: 0, s: 0.1, flat: true })
  for (const x of [44, 57, 71, 84]) put(t, box(x - 3, 34, x + 3, 94, 2), hex('#2b2f36'), { h: 0.02, s: 0.6 })
}
const hazard = (t: Sheet, y0: number, y1: number, n = 8) => put(t, box(0, y0, 128, y1, 0.1), (x, y) => ((((x + y) / 128) * n) % 1 < 0.5 ? [222, 172, 38] : [30, 31, 34]), { h: 0.004, round: 0, s: 0.45, flat: true })
/** Planks of wood under something else. */
const planks = (t: Sheet, cs = WOODS, rows = 4) => boards(cs, { rows, joint: false })(t)
const wood = (cs: string[], rows = 4) => { const o = new Sheet('wood'); planks(o, cs, rows); return (x: number, y: number): RGB => { const i = Math.min(M, Math.floor(y * S)) * N + Math.min(M, Math.floor(x * S)); return [o.r[i], o.g[i], o.b[i]] } }
/** What wings are made of: sheets in two rows with rivets along the seams. */
const skin = (t: Sheet, c: RGB) => { paint(t, c, 0.55); seam(t, 0, 64, 128, 64); seam(t, 0, 0, 128, 0, 2); seam(t, 0, 0, 0, 128, 2); const p = paler(c, 1.08); for (const y of [9, 55, 73, 119]) rivets(t, [16, 48, 80, 112].map((x) => [x, y]), p, 2.6) }
const cloth = (t: Sheet, c: RGB) => { const a = t.n(2, 3, 4), f = t.n(40, 40, 2); t.px((x, y, i) => { const X = x / S, Y = y / S, w = Math.sin(X * 2.4) * Math.sin(Y * 2.4) * 0.5 + 0.5, fold = a(x, y); t.set(i, c, 0.84 + w * 0.09 + fold * 0.16 + f(x, y) * 0.05); t.h[i] = w * 0.004 + fold * 0.03 + Math.sin((X / 128) * Math.PI) * 0.05; t.s[i] = 0.2 }); seam(t, 1, 0, 1, 128, 3); for (let y = 6; y < 128; y += 12) put(t, line(5, y, 5, y + 6, 1.8), paler(c, 1.25), { h: 0.012, round: 0.006, s: 0.2, edge: 1 }) }
const sleeve = (t: Sheet, c: RGB) => { const f = t.n(30, 30, 2); t.px((x, y, i) => { const u = (((x + y) / N) * 7) % 1, q = Math.sin(u * Math.PI); t.set(i, c, 0.74 + q * 0.28 + f(x, y) * 0.06); t.h[i] = q * 0.02; t.s[i] = 0.4 }) }

export const PARTS: Record<string, Paint> = {
  riveted: (t) => { metal(t, hex('#8a98a7'), { s: 0.82 }); seam(t, 0, 62, 128, 62, 2.2); t.bevel(4 * S, 0.02, 0.25); for (const y of [14, 50, 74, 113]) rivets(t, [16, 48, 80, 112].map((x) => [x, y]), hex('#b3bfcb'), 4) },
  brass_vent: (t) => { metal(t, BRASS); t.bevel(5 * S, 0.02, 0.25); rivets(t, [[12, 12], [116, 12], [12, 116], [116, 116]], hex('#f0cd74'), 4); for (const y of [36, 60, 84]) { put(t, box(20, y - 4, 108, y + 12, 6), BRASS, { h: 0.03, s: 0.86 }); slot(t, 25, y, 103, y + 8) } },
  rubber: (t) => { const f = t.n(30, 30, 3); t.px((x, y, i) => { const X = x / S, Y = y / S, u = ((X + Math.abs(((Y / 32) % 1) - 0.5) * 32) / 16) % 1, g = u < 0.24 ? 0 : 1, e = Math.min(1, Math.min(Math.abs(u - 0.24), 1 - u) * 8); t.set(i, [44, 45, 49], g ? 0.82 + e * 0.2 + f(x, y) * 0.16 : 0.5); t.h[i] = g * (0.025 + e * 0.01); t.s[i] = 0.24 }) },
  gear: (t) => { paint(t, hex('#2c3138'), 0.4); wheel(t, 62) },
  cable_bundle: (t) => { casing(t); const hues = ['#e9ecec', '#c5cace', '#7d848b', '#2c2f36', '#7a4c28', '#b83a30', '#e07b2a', '#e8bd38', '#83c43c', '#418a3f', '#22908c', '#64b8e2', '#3a5cc4', '#7c43b8', '#c24ab0', '#e88aac']; hues.forEach((c, i) => { const x = 25 + (i % 4) * 26, y = 25 + (i >> 2) * 26; put(t, disc(x, y, 11.5), hex(c), { h: 0.05, s: 0.4, edge: 6, round: 0.03 }); put(t, disc(x, y, 4.6), COPPER, { h: 0.06, round: 0, s: 0.86, flat: true }) }) },
  logic_side: (t) => { casing(t); seam(t, 8, 24, 120, 24); for (let k = 0; k < 8; k++) put(t, box(14 + k * 13, 100, 22 + k * 13, 116, 1.5), brushed(t, BRASS), { h: 0.02, s: 0.88 }); for (const x of [12, 116]) screw(t, x, 12, 4, x) },
  logic_top: board(false), logic_top_on: board(true),
  sensor_eye: eye('#3f7fb5', 0), sensor_eye_on: eye('#ff5a46', 1),
  gauge: (t) => {
    metal(t, BRASS); t.bevel(5 * S, 0.02, 0.25); put(t, disc(64, 64, 55), brushed(t, hex('#a87a22')), { h: 0.05, s: 0.9, edge: 5, round: 0.02 }); const f = t.n(5, 5, 4)
    put(t, disc(64, 64, 47), (x, y) => paler(CREAM, 0.92 + f(Math.floor(x * S), Math.floor(y * S)) * 0.1), { h: 0.01, round: 0, s: 0.3, flat: true })
    for (let k = -10; k <= 10; k++) { const a = (k / 10) * 2.1 - Math.PI / 2, big = k % 5 === 0, r = big ? 33 : 37; put(t, line(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42, big ? 3 : 1.6), hex('#2c2a26'), { h: 0.012, round: 0, s: 0.3, flat: true }) }
    put(t, (x, y) => { const a = Math.atan2(y - 64, x - 64) + Math.PI / 2, b = Math.atan2(Math.sin(a), Math.cos(a)); return Math.max(Math.abs(Math.hypot(x - 64, y - 64) - 42) - 3.4, (b + 1.3) * 40, (-2.1 - b) * 40) }, hex('#c2352b'), { h: 0.012, round: 0, s: 0.3, flat: true })
  },
  radio_top: (t) => { casing(t); for (const y of [20, 34, 48]) slot(t, 12, y, 66, y + 6); put(t, disc(94, 36, 17), brushed(t, BRASS), { h: 0.05, s: 0.88, edge: 5 }); for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; put(t, line(94 + Math.cos(a) * 13, 36 + Math.sin(a) * 13, 94 + Math.cos(a) * 17, 36 + Math.sin(a) * 17, 1.6), hex('#7a5a18'), { h: 0.045, round: 0, s: 0.5, flat: true }) } put(t, line(94, 36, 94, 24, 2.6), hex('#4b3a17'), { h: 0.06, round: 0, flat: true }); put(t, box(18, 84, 110, 106, 4), hex('#1d2026'), { h: 0.02, s: 0.4 }); put(t, box(22, 88, 106, 102, 2), (x) => [255, 176 + Math.sin(x * 0.1) * 18, 84], { h: 0.02, round: 0, s: 0.6, flat: true }); for (let x = 28; x < 104; x += 8) put(t, line(x, 89, x, x % 16 === 12 ? 97 : 93, 1.3), hex('#5b3310'), { h: 0.022, round: 0, flat: true }); put(t, line(54, 87, 54, 103, 2.6), hex('#c2261c'), { h: 0.03, round: 0, flat: true }) },
  horn: (t) => { metal(t, BRASS); t.bevel(4 * S, 0.02, 0.2); t.disc(64 * S, 64 * S, 58 * S, (d, i) => { const k = 0.28 + 0.92 * Math.pow(d, 0.8), e = clamp((1 - d) * 58 * S); t.to(i, d < 0.2 ? [22, 17, 10] : paler(hex('#e6bb58'), k), e); t.h[i] = 0.05 * d * d - 0.05 * (1 - d); t.s[i] = d < 0.2 ? 0.1 : 0.9 }); put(t, ring(64, 64, 57, 5), brushed(t, hex('#f0cd74')), { h: 0.05, s: 0.9 }) },
  piston_side: (t) => { planks(t); put(t, box(0, 0, 128, 24, 1), brushed(t, STEEL), { h: 0.04, s: 0.85 }); rivets(t, [[26, 12], [64, 12], [102, 12]], hex('#c3ccd6'), 4); put(t, box(0, 104, 128, 128, 1), DARK, { h: 0.04, s: 0.5 }); for (const x of [16, 112]) put(t, box(x - 7, 24, x + 7, 104, 1), brushed(t, hex('#6c7681')), { h: 0.03, s: 0.8 }) },
  piston_top: (t) => { metal(t, STEEL); t.bevel(5 * S, 0.02, 0.25); rivets(t, [[14, 14], [114, 14], [14, 114], [114, 114]], hex('#c8d0d9'), 5); put(t, box(30, 30, 98, 98, 6), brushed(t, hex('#77828e')), { h: 0.04, s: 0.86 }); put(t, box(38, 38, 90, 90, 4), hex('#4a525d'), { h: 0, round: 0, s: 0.6, flat: true }); put(t, disc(64, 64, 18), brushed(t, hex('#aeb8c3')), { h: 0.03, s: 0.9, edge: 5 }) },
  slider_side: (t) => { planks(t, WOODS, 4); put(t, box(50, 0, 78, 128, 1), hex('#2c3139'), { h: -0.02, round: 0, s: 0.5, flat: true }); for (const x of [53, 75]) put(t, box(x - 4, -4, x + 4, 132, 1), brushed(t, STEEL), { h: 0.03, s: 0.88 }); for (const x of [32, 96]) for (let y = 14; y < 128; y += 25) put(t, box(x - 9, y - 4, x + 9, y + 4, 2), brushed(t, STEEL), { h: 0.03, s: 0.86 }) },
  hub_side: (t) => { casing(t); put(t, box(0, 38, 128, 80, 1), brushed(t, BRASS), { h: 0.045, s: 0.88 }); for (let x = 16; x < 128; x += 19) rivet(t, x, 59, hex('#7a5a18'), 4); for (const y of [16, 104]) for (const x of [16, 112]) screw(t, x, y, 5, x + y) },
  rope: (t) => { const f = t.n(8, 50, 3); t.px((x, y, i) => { const v = ((y / N) * 5) % 1, b = Math.sin(v * Math.PI), u = ((x / N) * 8 + v * 1.1 + Math.floor((y / N) * 5) * 0.5) % 1, q = Math.sin(u * Math.PI); t.set(i, hex('#b39257'), 0.5 + b * 0.24 + q * 0.26 + (f(x, y) - 0.5) * 0.2); t.h[i] = Math.sqrt(b) * 0.06 + q * 0.03; t.s[i] = 0.1 }) },
  gearbox: (t) => { casing(t); put(t, box(12, 12, 116, 116, 6), brushed(t, hex('#6d7884')), { h: 0.04, s: 0.8 }); put(t, box(20, 20, 108, 108, 5), hex('#1d2127'), { h: -0.03, round: 0, s: 0.2, flat: true }); wheel(t, 42); for (const [x, y] of [[15, 15], [113, 15], [15, 113], [113, 113]]) screw(t, x, y, 5, x * y) },
  boiler: (t) => { metal(t, COPPER, { up: true }); const f = t.n(4, 6, 4); t.px((x, y, i) => { if (f(x, y) > 0.72) t.to(i, [96, 74, 60], (f(x, y) - 0.72) * 1.2) }); seam(t, 0, 64, 128, 64); for (const x of [28, 100]) { put(t, box(x - 8, -4, x + 8, 132, 1), brushed(t, BRASS), { h: 0.035, s: 0.88 }); for (let y = 10; y < 128; y += 27) rivet(t, x, y, hex('#f0cd74'), 3.4) } },
  engine_door: oven(false), engine_fire: oven(true),
  engine_side: (t) => { paint(t, hex('#b6453a'), 0.58); t.bevel(4 * S, 0.02, 0.2); for (let k = 0; k < 6; k++) { put(t, box(16 + k * 17, 28, 27 + k * 17, 84, 5), hex('#c65345'), { h: 0.035, s: 0.6 }); slot(t, 19 + k * 17, 32, 24 + k * 17, 80, hex('#2a1311')) } put(t, box(0, 104, 128, 128, 1), DARK, { h: 0.045, s: 0.5 }); rivets(t, [[14, 116], [47, 116], [81, 116], [114, 116]], hex('#8a95a1'), 4); for (const x of [14, 114]) screw(t, x, 14, 4.5, x) },
  engine_top: (t) => { paint(t, hex('#b6453a'), 0.58); t.bevel(4 * S, 0.02, 0.2); put(t, box(40, 16, 88, 112, 6), hex('#8d352c'), { h: 0.03, s: 0.55 }); slot(t, 48, 24, 80, 104, hex('#1b1d22')); for (let y = 32; y < 104; y += 12) put(t, box(50, y, 78, y + 4, 1), hex('#4b535e'), { h: 0.0, s: 0.7 }); for (const [x, y] of [[18, 18], [110, 18], [18, 110], [110, 110]]) screw(t, x, y, 6, x - y) },
  cylinder: (t) => { metal(t, hex('#a9b3be')); t.px((_x, y, i) => { const u = ((y / N) * 6) % 1, q = u < 0.36 ? 0 : 1, e = q ? Math.min(1, Math.min(u - 0.36, 1 - u) * 9) : 0; t.mul(i, q ? 0.72 + e * 0.22 : 0.46); t.h[i] += q * (0.02 + e * 0.006) }) },
  motor: (t) => { const f = t.n(3, 3, 4); t.px((x, y, i) => { const u = ((x / N) * 11) % 1, q = Math.sin(u * Math.PI); t.set(i, hex('#c8742f'), 0.6 + q * 0.42 + f(x, y) * 0.1); t.h[i] = q * 0.03; t.s[i] = 0.84 }); for (const [a, b] of [[-1, 28], [100, 129]]) { put(t, box(-4, a, 132, b, 1), hex('#33679c'), { h: 0.05, s: 0.55 }); rivets(t, [[16, (a + b) / 2], [48, (a + b) / 2], [80, (a + b) / 2], [112, (a + b) / 2]], hex('#8fb2d6'), 4) } },
  battery: (t) => { casing(t); put(t, box(16, 12, 112, 44, 4), brushed(t, COPPER), { h: 0.04, s: 0.88 }); for (let k = 0; k < 4; k++) { put(t, box(22, 53 + k * 16, 106, 63 + k * 16, 3), hex('#1c2026'), { h: 0, round: 0, s: 0.4, flat: true }); put(t, box(24, 55 + k * 16, 104, 61 + k * 16, 2.5), k === 3 ? hex('#2f7550') : hex('#5fe39a'), { h: 0.012, s: 0.6, flat: true }) } rivets(t, [[24, 28], [104, 28]], hex('#f0b48a'), 4) },
  battery_top: (t) => { casing(t); for (const [x, c] of [[37, '#c2352b'], [91, '#2b2f36']] as const) { put(t, disc(x, 64, 25), brushed(t, hex('#8a949f')), { h: 0.04, s: 0.86, edge: 5 }); put(t, disc(x, 64, 18), hex(c), { h: 0.05, s: 0.5 }); put(t, line(x - 9, 64, x + 9, 64, 5), hex('#f2f4f6'), { h: 0.066, round: 0, s: 0.4, flat: true }) } put(t, line(37, 55, 37, 73, 5), hex('#f2f4f6'), { h: 0.066, round: 0, s: 0.4, flat: true }) },
  solar: (t) => { metal(t, hex('#b9c2cb')); const c = t.c(9); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) put(t, box(5 + a * 42, 5 + b * 42, 39 + a * 42, 39 + b * 42, 3), (x, y) => { const j = c.at(Math.floor(x * S), Math.floor(y * S)), v = 0.72 + c.toneAt(j) * 0.5, l = Math.abs((((x - 5) % 42) % 8.5) - 4.2) < 0.45 || Math.abs((((y - 5) % 42) % 17) - 8.5) < 0.8; return l ? [150, 172, 204] : [24 * v, 52 * v, 128 * v] }, { h: 0.02, round: 0.004, s: 0.74, flat: true }) },
  power_cable: (t) => { const f = t.n(24, 24, 3); t.px((x, y, i) => { const u = (((x + y) / N) * 4) % 1, w = Math.abs(u - 0.4) < 0.2 ? 1 : 0; t.set(i, w ? [226, 174, 36] : [34, 35, 39], 0.86 + f(x, y) * 0.2); t.h[i] = w * 0.006 + f(x, y) * 0.004; t.s[i] = 0.38 }) },
  pipe: (t) => { metal(t, COPPER); const f = t.n(3, 5, 4); t.px((x, y, i) => { const v = Math.sin((y / N) * Math.PI); t.mul(i, 0.74 + v * 0.36); t.h[i] += v * 0.06; if (f(x, y) > 0.74) t.to(i, [88, 136, 116], (f(x, y) - 0.74) * 1.1) }) },
  tank: (t) => { metal(t, hex('#a5afba'), { up: true }); t.bevel(5 * S, 0.02, 0.25); rivets(t, [[12, 14], [116, 14], [12, 64], [116, 64], [12, 114], [116, 114]], hex('#c8d0d9'), 4); put(t, box(40, 8, 88, 120, 8), brushed(t, BRASS), { h: 0.05, s: 0.88 }); put(t, box(50, 17, 78, 111, 5), (x, y) => { const k = 0.6 + 0.5 * Math.exp(-(((x - 57) / 5) ** 2)); return [28 * k + y * 0.05, 48 * k + y * 0.08, 58 * k + y * 0.1] }, { h: 0.01, round: 0, s: 0.75, flat: true }); for (const y of [30, 47, 64, 81, 98]) put(t, line(69, y, 77, y, y === 64 ? 3.4 : 2), hex('#e8eef2'), { h: 0.014, round: 0, s: 0.4, flat: true }) },
  helm_top: (t) => { planks(t, WALNUT, 3); t.bevel(4 * S, 0.02, 0.2); for (const [x, a] of [[38, -0.7], [90, 0.5]] as const) { put(t, disc(x, 40, 23), brushed(t, BRASS), { h: 0.05, s: 0.9, edge: 4 }); put(t, disc(x, 40, 18), CREAM, { h: 0.02, round: 0, s: 0.4, flat: true }); for (let k = -4; k <= 4; k++) { const q = k * 0.5 - Math.PI / 2; put(t, line(x + Math.cos(q) * 13, 40 + Math.sin(q) * 13, x + Math.cos(q) * 16, 40 + Math.sin(q) * 16, 1.4), NIGHT, { h: 0.02, round: 0, flat: true }) } put(t, line(x, 40, x + Math.sin(a) * 13, 40 - Math.cos(a) * 13, 2.4), hex('#c2261c'), { h: 0.03, round: 0, flat: true }); put(t, disc(x, 40, 3), hex('#2c2a26'), { h: 0.04, s: 0.6 }) } for (const [x, c] of [[36, '#4fb36c'], [64, '#eaa938'], [92, '#d0413a']] as const) { put(t, disc(x, 94, 11), brushed(t, hex('#8a949f')), { h: 0.035, s: 0.86 }); put(t, disc(x, 94, 8), hex(c), { h: 0.045, s: 0.65, edge: 5, round: 0.03 }) } },
  headlight: lamp('#aeb8c0', 0), headlight_on: lamp('#ffe9b0', 1), headlight_amber: lamp('#b5700f', 0), headlight_on_amber: lamp('#ffae35', 1), headlight_red: lamp('#8a1a1a', 0), headlight_on_red: lamp('#ff4438', 1), headlight_blue: lamp('#27408c', 0), headlight_on_blue: lamp('#4a90ff', 1),
  flap: (t) => { skin(t, hex('#cfd8e2')); hazard(t, 110, 128) },
  machine_side: (t) => { paint(t, hex('#667280'), 0.52); t.bevel(5 * S, 0.02, 0.25); for (const x of [44, 64, 84]) { put(t, box(x - 7, 14, x + 7, 60, 6), hex('#728090'), { h: 0.03, s: 0.55 }); slot(t, x - 4, 18, x + 4, 56) } for (const [x, y] of [[16, 16], [112, 16], [16, 66], [112, 66]]) screw(t, x, y, 5, x + y); put(t, box(14, 84, 114, 104, 3), brushed(t, BRASS), { h: 0.025, s: 0.86 }) },
  blueprint_top: (t) => {
    const w = wood(WOODS, 4); t.px((x, y, i) => { t.set(i, w(x / S, y / S)); t.h[i] = 0.03; t.s[i] = 0.2 }); const f = t.n(6, 6, 4)
    put(t, box(10, 10, 118, 118, 2), (x, y) => { const g = Math.abs((x % 9) - 4.5) < 0.35 || Math.abs((y % 9) - 4.5) < 0.35 ? 1.22 : 1, k = 0.9 + f(Math.floor(x * S), Math.floor(y * S)) * 0.2; return [36 * k * g, 82 * k * g, 164 * k * g] }, { h: 0.04, round: 0.002, s: 0.16, flat: true })
    const c = hex('#eaf2fb'), l = [[28, 44, 76, 44], [76, 44, 100, 66], [100, 66, 100, 84], [100, 84, 28, 84], [28, 84, 28, 44], [52, 44, 52, 84], [58, 52, 76, 52], [76, 52, 90, 66], [28, 98, 100, 98], [28, 95, 28, 101], [100, 95, 100, 101]]; for (const [a, b, x, y] of l) put(t, line(a, b, x, y, 2.4), c, { h: 0.043, round: 0, s: 0.2, flat: true }); put(t, ring(40, 84, 8, 2.4), c, { h: 0.043, round: 0, flat: true }); put(t, ring(86, 84, 8, 2.4), c, { h: 0.043, round: 0, flat: true }); for (const [x, y] of [[15, 15], [113, 15], [15, 113], [113, 113]]) put(t, disc(x, y, 3.4), hex('#c2352b'), { h: 0.055, s: 0.6, edge: 3 })
  },
}
/** Things that come in every color. */
export function dyed(name: string, c: RGB): Paint | undefined { return name.startsWith('wing_') ? (t) => skin(t, c) : name.startsWith('balloon_') ? (t) => cloth(t, c) : name.startsWith('cable_') ? (t) => sleeve(t, c) : undefined }
