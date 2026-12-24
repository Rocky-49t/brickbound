import type { ABox } from '../content/avatar'
import { looksOf } from './look'
import { readShell } from './design'
import { calOf, type Gun, type Mat } from './guns'

// How guns look: boxes, in thirty-seconds of a block. The barrel points along −z, and the hand holds the grip at 0, 0, 0.
/** One of these units in blocks. */
export const UNIT = 1 / 32
const DARK = '#2c3037', IRON = '#59616c', BLACK = '#1d2025', BRASS = '#d2a73f', RED = '#cf3a33', GLASS = '!#8fd0ff'
const M: Record<Mat, { body: string; hi: string; grip: string; kind: number; gk: number }> = {
  w: { body: '#5d646e', hi: '#7d8691', grip: '#7f5430', kind: 4, gk: 5 }, b: { body: '#c0923a', hi: '#e2ba5c', grip: '#5b3822', kind: 4, gk: 5 },
  s: { body: '#434a54', hi: '#69727e', grip: '#24272d', kind: 4, gk: 2 }, a: { body: '#bcc6cf', hi: '#e6ecf0', grip: '#39404a', kind: 4, gk: 2 },
}
export interface GunLook { boxes: ABox[]; /** Where the barrel ends. */ muzzle: [number, number]; /** Height of the line one looks along, and how close the eye may come. */ sight: number; eye: number; back: number; /** Where the other hand holds it. */ hold: [number, number] }
const kept = new Map<string, GunLook>()
export function gunLook(g: Gun): GunLook {
  const id = [g.act, g.tube, g.stock, g.mag, g.sight, g.extra, g.mat, g.in ?? ''].join(); let l = kept.get(id); if (l) return l
  const m = M[g.mat], cal = calOf(g), b: ABox[] = [], put = (x: number, y0: number, z0: number, y1: number, z1: number, c = m.body, k = m.kind) => b.push([-x, y0, z0, x, y1, z1, c, k]), at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string, k = 4) => b.push([x0, y0, z0, x1, y1, z1, c, k])
  let muzzle: [number, number], sight: number, eye = 5, back: number, hold: [number, number]
  // The grip slants a little.
  put(0.85, -4.4, 0.7, -2, 2.9, m.grip, m.gk); put(0.85, -2.2, 0.1, 0.6, 2.4, m.grip, m.gk); at(-0.35, -1.5, -1.9, 0.35, -1.1, 0.2, DARK); at(-0.35, -1.5, -2.2, 0.35, 0.2, -1.8, DARK); at(-0.25, -1.1, -1.1, 0.25, 0.1, -0.7, BLACK)
  if (g.act === 't') {
    const r = g.tube === 'w' ? 2.6 : 1.9, n = { s: 12, m: 16, l: 21, w: 16 }[g.tube], f = -n * 0.62, e = n * 0.5, y = 0.4 + r
    put(r, 0.4, f, 0.4 + r * 2, e); put(r + 0.35, 0.1, f - 0.1, 0.7 + r * 2, f + 1.3, m.hi); put(r + 0.7, -0.2, e - 0.3, 1.1 + r * 2, e + 1.8, IRON); put(r + 0.18, 0.22, -3.4, 0.58 + r * 2, -2.6, m.hi); at(-r + 0.4, 0.8, f - 0.16, r - 0.4, y + r - 0.4, f - 0.09, BLACK)
    if (g.stock !== 'g') put(r * 0.9, -1.3, e * 0.35, 0.6, e * 0.75, m.grip, m.gk); put(0.75, -3.6, f * 0.45, 0.5, f * 0.45 + 1.6, m.grip, m.gk)
    const d = readShell(g.in && 'shell:' + g.in); if (d) for (const [y1, r1, c] of looksOf(d, false).rings) { const top = looksOf(d, false).long / 2; if (y1 > top * 0.35) { const q = Math.min(r - 0.35, r1 * 32), z = f - (y1 - top * 0.35) * 26; at(-q, y - q, z - 1, q, y + q, z + 0.6, c.replace('!', '')) } }
    muzzle = [y, f - 0.4]; sight = 0.4 + r * 2 + 1.5; back = e + 1.8; hold = [-2, f * 0.45 + 0.8]
    if (g.sight === 'p') { at(-0.2, r * 2, f + 0.4, 0.2, sight, f + 0.9, DARK); at(-0.9, r * 2, 0.6, -0.4, sight + 0.1, 1.1, DARK); at(0.4, r * 2, 0.6, 0.9, sight + 0.1, 1.1, DARK) }
  } else {
    const big = cal === 2 ? 0.25 : 0, w = 0.95 + big, top = 2.5 + big, small = cal === 0 && g.stock === 'g', len = small ? 6.4 : cal === 0 ? 7.4 : 9.4, f = 2.9 - len, bar = { s: small ? 0.7 : 3.4, m: 8.6, l: g.act === 'a' ? 12.6 : 14.4, w: 9.6 }[g.tube], r = cal === 3 ? 0.78 : cal === 2 ? 0.62 : 0.46, y = 1.6 + big, end = f - bar
    // Receiver, with a lighter strip along its top and a port on the right.
    put(w, 0.2, f, top - 0.4, 2.9); put(w - 0.2, top - 0.4, f, top, 2.9, m.hi); at(w - 0.02, 1.1, -2.6, w + 0.06, 1.9, -0.6, BLACK); at(-w - 0.04, 0.5, 0.6, -w + 0.02, 0.9, 1.6, m.hi)
    at(-r, y - r, end, r, y + r, f, IRON); at(-r - 0.12, y - r - 0.12, end, r + 0.12, y + r + 0.12, end + 0.7, DARK)
    hold = [0, f - 1]
    // What is around the barrel: a guard for the hand, which is the pump of a wide one worked by hand.
    if (!small) { const long = g.tube === 's' ? 2.6 : g.tube === 'w' ? 4.6 : 5.4, pump = g.act === 'h' && cal === 3, z = f - (pump ? 3 : 0); if (g.act === 'a' && g.mat !== 'w') { put(w - 0.05, y - 1.15, f - long, y + 0.95, f, m.grip, m.gk); for (let i = 0; i < 3; i++) at(-w - 0.01, y - 0.2, f - long + 0.7 + i * 1.5, w + 0.01, y + 0.4, f - long + 1.4 + i * 1.5, BLACK) } else put(w - 0.1, y - 1.35, z - long + (pump ? 1.6 : 0), y + (pump ? -0.1 : 0.15), z, m.grip, m.gk); hold = [y - 1.4, z - long * 0.5] }
    // What feeds it.
    if (g.mag === 'i') { if (cal === 3) { at(-0.6, y - 1.7, end + 1.4, 0.6, y - 0.6, f, IRON); at(-0.7, y - 1.8, end + 1, 0.7, y - 0.5, end + 1.6, DARK) } else if (g.act !== 's') at(-0.7, -0.5, f + 1.2, 0.7, 0.3, f + 3.6, DARK) }
    else if (small) { if (g.mag === 'b') at(-0.6, -4.9, 0.9, 0.6, -4.3, 2.8, DARK); else at(-1.7, -7.4, 0.2, 1.7, -4.2, 3.4, DARK) }
    else if (g.mag === 'b') { const q = f + 1.2; at(-0.62, -3, q, 0.62, 0.3, q + 2, DARK); at(-0.62, cal === 1 ? -4.6 : -4, q - 0.4, 0.62, -2.8, q + 1.6, DARK); at(-0.66, -4.7, q - 0.45, 0.66, -4.3, q + 1.65, IRON) }
    else if (g.mag === 'd') { const q = f + 2.2; at(-1.3, -3.9, q - 1.9, 1.3, -0.5, q + 1.9, DARK); at(-1.3, -3.3, q - 2.5, 1.3, -1.1, q + 2.5, DARK); at(-1.4, -2.7, q - 0.6, 1.4, -1.6, q + 0.6, IRON); at(-0.6, -0.8, q - 1, 0.6, 0.3, q + 1, DARK) }
    else { const q = f + 1; at(-3.6, -2.6, q, -1.1, 0.5, q + 3, '#4d5a3a', 2); at(-3.7, 0.3, q - 0.1, -1, 0.7, q + 3.1, '#3b462d', 2); for (let i = 0; i < 4; i++) at(-2.8 + i * 0.62, 0.8 + i * 0.28, q + 0.5, -2.35 + i * 0.62, 1.2 + i * 0.28, q + 2.4, BRASS) }
    // How it is worked.
    if (g.act === 'h' && cal !== 3) { at(w, 1.5, 0.6, w + 1.5, 1.9, 1, m.hi); at(w + 1.2, 1, 0.45, w + 1.9, 1.7, 1.15, DARK) } else if (g.act === 'a') at(-w - 0.7, 1.7, -1.6, -w, 2.1, -1, m.hi); else if (g.act === 's') { at(-0.4, top, 1.6, 0.4, top + 0.7, 2.6, DARK); at(w - 0.05, 0.6, f + 0.4, w + 0.15, 1.6, f + 1.4, m.hi) } else if (small) for (let i = 0; i < 3; i++) at(-w - 0.03, 1, 1 + i * 0.55, w + 0.03, 2.1, 1.25 + i * 0.55, DARK)
    // The stock.
    back = 2.9
    if (g.stock === 'u') { put(0.75, 0.4, 2.9, 2, 5.2, m.grip, m.gk); put(0.75, -0.6, 5.2, 2, 8.2, m.grip, m.gk); put(0.75, -1.5, 8.2, 2, 11, m.grip, m.gk); put(0.8, -1.6, 11, 2.1, 11.6, BLACK, 5); back = 11.6 }
    else if (g.stock === 'f') { at(-0.45, 1.5, 2.9, 0.45, 2, 9.4, IRON); at(-0.45, -0.6, 8.8, 0.45, 1.6, 9.4, IRON); at(-0.55, -1.2, 8.7, 0.55, 2.2, 9.7, BLACK, 5); at(-0.3, 0.2, 3.2, 0.3, 0.6, 8.8, IRON); back = 9.7 }
    // What is at the end of the barrel or below it.
    let tip = end
    if (g.extra === 's') { const q = r + 0.62; at(-q, y - q, end - 4.4, q, y + q, end + 0.5, BLACK); at(-q + 0.2, y - q - 0.14, end - 4.2, q - 0.2, y + q + 0.14, end + 0.2, BLACK); tip = end - 4.4 }
    else if (g.extra === 'b') { const q = r + 0.4; at(-q, y - q * 0.8, end - 1.9, q, y + q * 0.8, end, DARK); for (const z of [0.4, 1.1]) at(-q - 0.05, y - 0.25, end - z - 0.35, q + 0.05, y + 0.25, end - z, BLACK); tip = end - 1.9 }
    else if (g.extra === 'g') { const z = small ? f - 0.2 : f - (g.tube === 's' ? 1.6 : 3.4); at(-0.6, y - 4.4, z - 0.6, 0.6, y - 1.1, z + 0.6, BLACK, 5); hold = [y - 3, z] }
    else if (g.extra === 'l') { const z = Math.max(end + 1, f - 6.5); at(-0.9, y - 1.4, z - 0.4, 0.9, y - r, z + 0.4, DARK); for (const s of [-1, 1]) { at(s * 1 - 0.22, y - 5.2, z - 0.22, s * 1 + 0.22, y - 1.2, z + 0.22, IRON); at(s * 1.25 - 0.4, y - 5.6, z - 0.4, s * 1.25 + 0.4, y - 5.1, z + 0.4, BLACK) } }
    muzzle = [y, tip - 0.1]; sight = top + 0.9
    if (g.sight === 'p') { at(-0.2, y + r, end + 0.2, 0.2, sight, end + 0.7, DARK); at(-0.75, top, 1.7, -0.3, sight + 0.05, 2.2, DARK); at(0.3, top, 1.7, 0.75, sight + 0.05, 2.2, DARK) }
  }
  const T = sight - 0.9
  if (g.sight === 'd') { const s = (sight = T + 1.75); at(-0.7, T, -1.8, 0.7, T + 0.5, 1, DARK); at(-0.95, T + 0.5, -1.5, -0.72, s + 1, -1, DARK); at(0.72, T + 0.5, -1.5, 0.95, s + 1, -1, DARK); at(-0.95, s + 0.95, -1.5, 0.95, s + 1.15, -1, DARK); at(-0.09, s - 0.09, -1.35, 0.09, s + 0.09, -1.3, '!#ff3b30') }
  else if (g.sight !== 'p') { const far = g.sight === '8', q = far ? 0.85 : 0.7, a = far ? -4.4 : -2.8, z = far ? 3.4 : 2.6, y = (sight = T + 0.7 + q + 0.2); at(-0.45, T, a + 1.2, 0.45, y - q + 0.1, a + 2, IRON); at(-0.45, T, z - 2, 0.45, y - q + 0.1, z - 1.2, IRON); at(-q + 0.15, y - q + 0.15, a, q - 0.15, y + q - 0.15, z, DARK); at(-q - 0.1, y - q - 0.1, a - 0.6, q + 0.1, y + q + 0.1, a + 1, BLACK); at(-q, y - q, z - 0.9, q, y + q, z + 0.3, BLACK); at(-q + 0.2, y - q + 0.2, a - 0.68, q - 0.2, y + q - 0.2, a - 0.6, GLASS); at(-0.3, y + q - 0.2, -0.6, 0.3, y + q + 0.5, 0.2, IRON); at(q - 0.2, y - 0.3, -0.6, q + 0.5, y + 0.3, 0.2, RED); eye = 6 }
  l = { boxes: b, muzzle, sight, eye, back, hold }; if (kept.size > 200) kept.clear(); kept.set(id, l); return l
}

const rgb = (c: string) => { const n = parseInt(c.replace(/[!#]/g, ''), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
/** A picture seen from the side, muzzle to the upper right, as items are drawn. */
export function gunSprite(g: Gun): Uint8Array {
  const l = gunLook(g), px = new Uint8Array(1024), N = 16
  // Seen from the right, pointing right: along the picture goes −z.
  let a0 = 1e9, a1 = -1e9, y0 = 1e9, y1 = -1e9; for (const b of l.boxes) { a0 = Math.min(a0, -b[5]); a1 = Math.max(a1, -b[2]); y0 = Math.min(y0, b[1]); y1 = Math.max(y1, b[4]) }
  const t = 0.62, c = Math.cos(t), s = Math.sin(t), turn = (a: number, y: number) => [a * c - y * s, a * s + y * c]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9
  for (const b of l.boxes) for (const a of [-b[5], -b[2]]) for (const y of [b[1], b[4]]) { const [u, v] = turn(a, y); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v) }
  const k = Math.max((u1 - u0) / 15, (v1 - v0) / 15), um = (u0 + u1) / 2, vm = (v0 + v1) / 2, Q = 5
  const sorted = [...l.boxes].sort((p, q) => p[3] - q[3])
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    // Each pixel takes the color that fills most of it.
    const seen = new Map<string, number>(); let n = 0
    for (let e = 0; e < Q * Q; e++) { const u = um + (i + ((e % Q) + 0.5) / Q - 8) * k, v = vm - (j + (Math.floor(e / Q) + 0.5) / Q - 8) * k, a = u * c + v * s, y = -u * s + v * c; let hit = ''; for (const b of sorted) if (a >= -b[5] && a <= -b[2] && y >= b[1] - 0.12 && y <= b[4] + 0.12) hit = b[6] + (y > b[4] - 0.5 ? '+' : ''); if (hit) { seen.set(hit, (seen.get(hit) ?? 0) + 1); n++ } }
    if (n < Q * Q * 0.3) continue
    let best = '', m = 0; for (const [q, w] of seen) if (w > m) { m = w; best = q }
    const q = rgb(best.replace('+', '')), f = best.endsWith('+') ? 1.22 : 1, o = (j * N + i) * 4; px[o] = Math.min(255, q[0] * f + 6); px[o + 1] = Math.min(255, q[1] * f + 6); px[o + 2] = Math.min(255, q[2] * f + 6); px[o + 3] = 255
  }
  // A dark line around it keeps it apart from what lies behind.
  const was = px.slice(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!was[(j * N + i) * 4 + 3] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => i + x >= 0 && i + x < N && j + y >= 0 && j + y < N && was[((j + y) * N + i + x) * 4 + 3])) { const o = (j * N + i) * 4; px[o] = 20; px[o + 1] = 22; px[o + 2] = 27; px[o + 3] = 255 }
  return px
}
const TIPS = { s: '#cf7f4e', p: '#3b434e', f: '#e2492c', t: '#63d968' } as const
/** A few rounds side by side. */
export function ammoSprite(cal: number, load: keyof typeof TIPS): Uint8Array {
  const o = new Uint8Array(1024), put = (x: number, y: number, c: string, k = 1) => { if (x < 0 || y < 0 || x > 15 || y > 15) return; const q = rgb(c), i = (y * 16 + x) * 4; for (let j = 0; j < 3; j++) o[i + j] = Math.min(255, q[j] * k); o[i + 3] = 255 }
  const [w, tall, tip, xs] = ([[3, 7, 3, [1, 6, 11]], [3, 11, 4, [1, 6, 11]], [4, 14, 5, [2, 9]], [4, 10, 0, [1, 6, 11]]] as [number, number, number, number[]][])[cal]
  for (const [n, x0] of xs.entries()) { const y1 = cal === 2 ? 14 : 14 - (n === 1 ? 1 : 0); for (let j = 0; j < tall; j++) for (let i = 0; i < w; i++) {
    const y = y1 - j, up = tall - 1 - j, k = i === 0 ? 1.08 : i === w - 1 ? 0.62 : i === 1 ? 1.2 : 0.9
    if (cal === 3) { put(x0 + i, y, j < 3 ? BRASS : load === 's' ? '#b8322c' : TIPS[load], (j === 0 || j === 2 ? 0.8 : 1) * k); continue }
    if (up < tip) { const thin = up === 0 ? 1 : 0; if (i >= thin && i < w - thin) put(x0 + i, y, TIPS[load], k) } else put(x0 + i, y, BRASS, (j === 1 ? 0.62 : 1) * k)
  } }
  const was = o.slice(); for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (!was[(j * 16 + i) * 4 + 3] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => i + x >= 0 && i + x < 16 && j + y >= 0 && j + y < 16 && was[((j + y) * 16 + i + x) * 4 + 3])) put(i, j, '#1b1d22')
  return o
}
