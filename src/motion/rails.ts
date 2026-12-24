import { B, DIR6, ROT_DIR, SOLID, stateOf, variantOf } from '../content/blocks'
import type { World } from '../engine/world'
import type { V3 } from './math'

// Rails as lines that a rail truck follows, and how rails join when they are laid.

/** Goes up whenever a rail changes, so that everyone looks at the line again. */
export const rails = { rev: 0, /** Whether anything rides on one. */ used: false }
const RAIL = B.rail >> 6, SWITCH = B.rail_switch >> 6
export const isRail = (s: number) => s >> 6 === RAIL || s >> 6 === SWITCH
/** A bend starts out from the south side to the east side; each step turns it by a quarter. */
const TURN = [4, 1, 5, 0]
const bendOf = (r: number): [number, number] => [TURN[r & 3], TURN[(r + 3) & 3]]
/** Where a rail leads: the two sides it is open to, and how high it lies there, 0 or 1. */
export type End = [side: number, high: 0 | 1]
export function ends(s: number, from = -1): [End, End] | null {
  const v = variantOf(s)
  if (s >> 6 === RAIL) return v < 2 ? (v ? [[0, 0], [1, 0]] : [[4, 0], [5, 0]]) : v < 6 ? [[bendOf(v - 2)[0], 0], [bendOf(v - 2)[1], 0]] : [[ROT_DIR[(v - 6) & 3] ^ 1, 0], [ROT_DIR[(v - 6) & 3], 1]]
  if (s >> 6 !== SWITCH) return null
  const stem = ROT_DIR[v & 3], on = !!(v & 4), side = branch(v)
  if (from === side) return [[stem, 0], [side, 0]]
  if (from === (stem ^ 1)) return [[stem, 0], [stem ^ 1, 0]]
  return [[stem, 0], [on ? side : stem ^ 1, 0]]
}
/** The side a switch leads off to. */
const branch = (v: number) => { const r = v & 3, right = TURN[(r + 3) & 3]; return v & 8 ? right ^ 1 : right }
/** All sides of a rail, for laying the next one. */
const open = (s: number): End[] => { if (s >> 6 === SWITCH) { const v = variantOf(s), stem = ROT_DIR[v & 3]; return [[stem, 0], [stem ^ 1, 0], [branch(v), 0]] } return ends(s) ?? [] }

interface Piece { x: number; y: number; z: number; a: End; b: End }
/** The rail that carries on from one, on a side at a height. */
function after(w: World, p: Piece, e: End): Piece | null {
  const d = DIR6[e[0]], X = p.x + d[0], Z = p.z + d[2], Y = p.y + e[1], back = e[0] ^ 1; if (!w.has(X, Z)) return null
  for (const y of [Y, Y - 1]) { const s = w.get(X, y, Z), q = isRail(s) ? ends(s, back) : null; if (!q) continue; const i = q.findIndex((c) => c[0] === back && y + c[1] === Y); if (i >= 0) return { x: X, y, z: Z, a: q[i], b: q[1 - i] } }
  return null
}
const PER = 4, REACH = 20, SOFT = 4
/** A stretch of line around one truck: points along the middle of the rails, bends rounded off. */
export interface Line { rev: number; pieces: Piece[]; mid: number; pts: Float64Array; n: number; /** Whether the line ends there, before the first and after the last point. */ stop: [boolean, boolean]; at: number }

function build(w: World, p: Piece): Line {
  const back: Piece[] = [], ahead: Piece[] = [p]; let q: Piece | null = p, stop: [boolean, boolean] = [false, false]
  const flip = (e: Piece): Piece => ({ ...e, a: e.b, b: e.a })
  for (let i = 0; i < REACH; i++) { const l = ahead[ahead.length - 1], d = DIR6[l.b[0]]; q = after(w, l, l.b); if (!q) { stop[1] = w.has(l.x + d[0], l.z + d[2]); break } ahead.push(q) }
  for (let i = 0; i < REACH; i++) { const l = back[back.length - 1] ?? flip(p), d = DIR6[l.b[0]]; q = after(w, l, l.b); if (!q) { stop[0] = w.has(l.x + d[0], l.z + d[2]); break } back.push(q) }
  const pieces = [...back.reverse().map(flip), ...ahead], n = pieces.length * PER + 1, raw = new Float64Array(n * 3), pts = new Float64Array(n * 3)
  const put = (i: number, c: Piece, t: number) => {
    const A = DIR6[c.a[0]], B_ = DIR6[c.b[0]], y = c.y + 1 / 16 + c.a[1] + (c.b[1] - c.a[1]) * t, X = c.x + 0.5, Z = c.z + 0.5
    if (c.a[0] >> 1 === c.b[0] >> 1) { raw[i * 3] = X + A[0] * (0.5 - t); raw[i * 3 + 2] = Z + A[2] * (0.5 - t) }
    else { const u = Math.cos((t * Math.PI) / 2) * 0.5, v = Math.sin((t * Math.PI) / 2) * 0.5; raw[i * 3] = X + (A[0] + B_[0]) * 0.5 - B_[0] * u - A[0] * v; raw[i * 3 + 2] = Z + (A[2] + B_[2]) * 0.5 - B_[2] * u - A[2] * v }
    raw[i * 3 + 1] = y
  }
  pieces.forEach((c, i) => { for (let k = 0; k < PER; k++) put(i * PER + k, c, k / PER) }); put(n - 1, pieces[pieces.length - 1], 1)
  // Twice the average of what is around each point turns corners into bends.
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < n; i++) { const h = Math.min(SOFT, i, n - 1 - i); let x = 0, y = 0, z = 0; for (let k = i - h; k <= i + h; k++) { x += raw[k * 3]; y += raw[k * 3 + 1]; z += raw[k * 3 + 2] } const m = 2 * h + 1; pts[i * 3] = x / m; pts[i * 3 + 1] = y / m; pts[i * 3 + 2] = z / m }
    if (!r) raw.set(pts)
  }
  return { rev: rails.rev, pieces, mid: back.length, pts, n, stop, at: (back.length + 0.5) * PER }
}

/** Where a truck is on its line, which way that runs, how it bends there, and how fast it may be taken. */
export interface Spot { p: V3; t: V3; bend: V3; line: Line }
const P = (l: Line, i: number): V3 => [l.pts[i * 3], l.pts[i * 3 + 1], l.pts[i * 3 + 2]]
/** Finds the line under a place, or follows the one it had. */
export function follow(w: World, at: V3, had: Line | null): Spot | null {
  let l = had
  if (!l) {
    let best: Piece | null = null, d = 0.62
    for (let y = Math.floor(at[1] - 0.4); y >= Math.floor(at[1] - 1.7); y--) {
      const x = Math.floor(at[0]), z = Math.floor(at[2]), s = w.get(x, y, z), e = isRail(s) ? ends(s) : null; if (!e) continue
      best = { x, y, z, a: e[0], b: e[1] }; break
    }
    if (!best) return null
    l = build(w, best); const s = near(l, at); if (Math.hypot(at[0] - s.p[0], at[2] - s.p[2]) > d) return null
  }
  let s = near(l, at); const i = Math.min(l.pieces.length - 1, Math.floor(l.at / PER))
  if (l.rev !== rails.rev || Math.abs(i - l.mid) > 3) {
    const c = l.pieces[i], now = w.get(c.x, c.y, c.z); if (!isRail(now)) return null
    // What was already being crossed is crossed to the end, even if a switch turns meanwhile.
    const q = open(now); if (!q.some((e) => e[0] === c.a[0] && e[1] === c.a[1]) || !q.some((e) => e[0] === c.b[0] && e[1] === c.b[1])) return null
    l = build(w, c); s = near(l, at)
  }
  return s
}
function near(l: Line, at: V3): Spot {
  let b = 0, d = 1e18; const from = Math.max(0, Math.floor(l.at) - 14), to = Math.min(l.n - 1, Math.ceil(l.at) + 14)
  for (let i = from; i <= to; i++) { const q = (l.pts[i * 3] - at[0]) ** 2 + (l.pts[i * 3 + 1] + 0.5 - at[1]) ** 2 * 0.3 + (l.pts[i * 3 + 2] - at[2]) ** 2; if (q < d) { d = q; b = i } }
  const i0 = Math.max(0, b - 1), i1 = Math.min(l.n - 1, b + 1), A = P(l, i0), C = P(l, i1), M = P(l, b), dir: V3 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = Math.hypot(...dir) || 1, t: V3 = [dir[0] / n, dir[1] / n, dir[2] / n]
  const k = Math.max(-0.5, Math.min(0.5, ((at[0] - M[0]) * t[0] + (at[2] - M[2]) * t[2]) / Math.max(0.1, t[0] * t[0] + t[2] * t[2]) / (n / (i1 - i0 || 1)))), q = b + k; l.at = q
  const g = Math.max(0, Math.min(l.n - 1.001, q)), f = Math.floor(g), u = g - f, X = P(l, f), Y = P(l, Math.min(l.n - 1, f + 1)), h2 = (n / 2) ** 2
  const bend: V3 = i1 - i0 === 2 ? [(A[0] + C[0] - 2 * M[0]) / h2, (A[1] + C[1] - 2 * M[1]) / h2, (A[2] + C[2] - 2 * M[2]) / h2] : [0, 0, 0]
  return { p: [X[0] + (Y[0] - X[0]) * u, X[1] + (Y[1] - X[1]) * u, X[2] + (Y[2] - X[2]) * u], t, bend, line: l }
}
/** How fast something may go from here on: bends have to be taken slowly, and at the end of the line it stops. */
export function pace(l: Line, way: 1 | -1, slow = 7, hold = 16): number {
  let top = 60, d = 0
  for (let i = Math.round(l.at); i > 0 && i < l.n - 1; i += way) {
    const a = P(l, i - 1), b = P(l, i), c = P(l, i + 1), s = Math.hypot(b[0] - c[0], b[2] - c[2]) || 0.25, k = Math.hypot(a[0] + c[0] - 2 * b[0], a[2] + c[2] - 2 * b[2]) / (s * s); d += s
    if (k > 0.03) top = Math.min(top, Math.sqrt(hold / k + 2 * slow * d))
  }
  if (l.stop[way > 0 ? 1 : 0]) top = Math.min(top, Math.sqrt(2 * slow * Math.max(0, d - 0.8)))
  return top
}

// ------------------------------------------------------------ laying
const FLAT = [0, 1, 4, 5]
const straight = (d: number) => stateOf(RAIL, d < 2 ? 1 : 0), ramp = (d: number) => stateOf(RAIL, 6 + TURN.indexOf(d)), bend = (a: number, b: number) => { for (let r = 0; r < 4; r++) { const q = bendOf(r); if (q.includes(a) && q.includes(b)) return stateOf(RAIL, 2 + r) } return straight(a) }
/** The rail for a cell that should lead to some sides: [side, 0 level, 1 up]. */
function shape(l: End[], fallback: number): number { const up = l.find((e) => e[1]); if (up) return ramp(up[0]); if (!l.length) return fallback; if (l.length === 1) return straight(l[0][0]); return l[0][0] >> 1 === l[1][0] >> 1 ? straight(l[0][0]) : bend(l[0][0], l[1][0]) }
/** Which neighbours a rail really is joined to. */
function joined(w: World, x: number, y: number, z: number, s: number): End[] { return open(s).filter((e) => { const d = DIR6[e[0]], X = x + d[0], Z = z + d[2]; return [y + e[1], y + e[1] - 1].some((Y) => { const q = w.get(X, Y, Z); return isRail(q) && open(q).some((c) => c[0] === (e[0] ^ 1) && Y + c[1] === y + e[1]) }) }) }
/**
 * Lays a rail: it joins what is around it, and rails with an end to spare turn towards it.
 * `look` is the way the player looks, which decides between equals.
 */
export function lay(w: World, x: number, y: number, z: number, look: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], found: { e: End; X: number; Y: number; Z: number; s: number; has: End[]; ready: boolean }[] = []
  for (const d of FLAT) for (const h of [0, 1, -1]) {
    const D = DIR6[d], X = x + D[0], Y = y + h, Z = z + D[2], s = w.get(X, Y, Z); if (!isRail(s)) continue
    const ready = open(s).some((c) => c[0] === (d ^ 1) && Y + c[1] === y + (h > 0 ? 1 : 0)), has = joined(w, X, Y, Z, s)
    if (!ready && (s >> 6 === SWITCH || has.length > 1)) continue
    if (h === 1 && !SOLID[w.get(X, y, Z)]) continue
    found.push({ e: [d, h > 0 ? 1 : 0], X, Y, Z, s, has, ready }); break
  }
  // Straight on is best, then whatever already points here, then the way the player looks.
  const rank = (a: (typeof found)[0]) => (a.ready ? 4 : 0) + (a.e[0] >> 1 === look >> 1 ? 2 : 0) + (a.e[0] === look ? 1 : 0); found.sort((a, b) => rank(b) - rank(a))
  let use = found.slice(0, 2); const line = found.find((a) => a.e[0] === (found[0]?.e[0] ^ 1)); if (line) use = [found[0], line]
  if (use.some((a) => a.e[1]) && use.length === 2 && use[0].e[0] >> 1 !== use[1].e[0] >> 1) use = [use.find((a) => a.e[1])!]
  if (use.length === 2 && use[0].e[1] && use[1].e[1]) use = [use[0]]
  out.push([x, y, z, shape(use.map((a) => a.e), straight(look))])
  for (const a of use) if (!a.ready) {
    const high = a.Y < y, to: End = [a.e[0] ^ 1, high ? 1 : 0], keep = a.has.filter((e) => !(high && (e[1] || e[0] >> 1 !== to[0] >> 1))); out.push([a.X, a.Y, a.Z, shape([...keep.slice(0, 1), to], a.s)])
  }
  return out
}
