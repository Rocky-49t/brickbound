import { B, boxesOf, connectMask, defOf, SOLID, CUBE, FLUID, fluidTop, variantOf } from '../content/blocks'
import { fineBoxes, isBits } from './fine'
import { WY, YARD, type World } from './world'

export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; w: number; h: number; ground: boolean }
export type AABB = [number, number, number, number, number, number]

/** Boxes that make up what stands in a cell, in sixteenths. */
export function shapeAt(w: World, x: number, y: number, z: number, s: number, solid: boolean): readonly number[][] {
  if (!isBits(s)) return boxesOf(s, connectMask(w.get, x, y, z, s))
  const f = w.fineAt(x, y, z)
  return f ? fineBoxes(w, f, x, y, z, solid) : []
}
/** World-space collision boxes touching a region. */
export function solidsIn(w: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB[] {
  const out: AABB[] = [], q = w.bounds
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
    // Land that has not arrived yet holds things up, so nobody falls through it.
    if (x < YARD && (y < 0 || x < q.x0 || z < q.z0 || x >= q.x1 || z >= q.z1 || (y < WY && !w.has(x, z)))) { out.push([x, y, z, x + 1, y + 1, z + 1]); continue }
    const s = w.get(x, y, z)
    if (!SOLID[s]) continue
    if (CUBE[s]) { out.push([x, y, z, x + 1, y + 1, z + 1]); continue }
    for (const b of shapeAt(w, x, y, z, s, true)) out.push([x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16])
  }
  return out
}
const E = 1e-4
/** A block-sized thing falling straight down. The host and everyone watching work it out alike. */
export function fallBody(w: World, q: { x: number; y: number; z: number; vy: number }, dt: number) {
  const S = w.scale
  for (let left = dt; left > 0; left -= 0.05) {
    const h = Math.min(left, 0.05)
    q.vy = Math.max(-30 * S, q.vy - 22 * S * h)
    const y = q.y + q.vy * h
    if (q.vy < 0 && (y < 1 || overlaps(w, q.x, y, q.z, 0.48, 0.9))) { q.y = Math.max(1, Math.floor(q.y + 0.001)); q.vy = 0; if (!overlaps(w, q.x, q.y - 0.02, q.z, 0.48, 0.9)) q.y -= 0.02 } else if (q.vy > 0 && overlaps(w, q.x, y, q.z, 0.48, 0.98)) q.vy = 0; else q.y = y
  }
}
export function overlaps(w: World, x: number, y: number, z: number, r: number, h: number) {
  return solidsIn(w, x - r, y, z - r, x + r, y + h, z + r).some((b) => b[0] < x + r - E && b[3] > x - r + E && b[1] < y + h - E && b[4] > y + E && b[2] < z + r - E && b[5] > z - r + E)
}
function sweep(b: Body, bs: AABB[], axis: 0 | 1 | 2, d: number): number {
  const r = b.w / 2, lo = [b.x - r, b.y, b.z - r], hi = [b.x + r, b.y + b.h, b.z + r], [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
  for (const q of bs) {
    if (q[u] >= hi[u] - E || q[u + 3] <= lo[u] + E || q[v] >= hi[v] - E || q[v + 3] <= lo[v] + E) continue
    if (d > 0 && q[axis] >= hi[axis] - E) d = Math.min(d, Math.max(0, q[axis] - hi[axis]))
    else if (d < 0 && q[axis + 3] <= lo[axis] + E) d = Math.max(d, Math.min(0, q[axis + 3] - lo[axis]))
  }
  return d
}
/** Moves a body with collision; climbs ledges up to `step` when grounded, and scrapes over an edge up to `lip` above the feet in mid-air. */
export function moveBody(w: World, b: Body, dt: number, step: number, sneak = false, lip = 0) {
  let dx = b.vx * dt, dz = b.vz * dt
  if (w.flow && b.ground) { const f = w.flow(b.x, b.y, b.z); if (f) { dx += f[0] * dt; dz += f[1] * dt } }
  const dy = b.vy * dt, r = b.w / 2
  const near = (up: number) => solidsIn(w, b.x - r - Math.abs(dx), b.y + Math.min(0, dy) - 0.1, b.z - r - Math.abs(dz), b.x + r + Math.abs(dx), b.y + b.h + Math.max(0, dy) + up, b.z + r + Math.abs(dz))
  if (sneak && b.ground) { // hold back from ledges
    const k = Math.max(0.05, step / 0.6), safe = (x: number, z: number) => overlaps(w, x, b.y - 1.02 * k, z, r, k)
    while (dx && !safe(b.x + dx, b.z)) dx = Math.abs(dx) < 0.03 ? 0 : dx * 0.6
    while (dz && !safe(b.x + dx, b.z + dz)) dz = Math.abs(dz) < 0.03 ? 0 : dz * 0.6
  }
  const bs = near(step), was = b.ground
  const my = sweep(b, bs, 1, dy)
  b.y += my
  b.ground = dy < 0 && my > dy + E
  if (Math.abs(my - dy) > E) b.vy = 0
  const start = { x: b.x, y: b.y, z: b.z }
  const flat = () => { const mx = sweep(b, bs, 0, dx); b.x += mx; const mz = sweep(b, bs, 2, dz); b.z += mz; return [mx, mz] }
  const [mx, mz] = flat()
  const blocked = Math.abs(mx - dx) > E || Math.abs(mz - dz) > E
  const up = was || b.ground ? step : lip
  if (blocked && up) {
    const end = { x: b.x, y: b.y, z: b.z }, got = mx * mx + mz * mz
    Object.assign(b, start)
    b.y += sweep(b, bs, 1, up)
    const [sx, sz] = flat()
    b.y += sweep(b, bs, 1, -(b.y - start.y))
    if (sx * sx + sz * sz > got + E) { b.ground = true; if (up !== step) b.vy = 0; if (Math.abs(sx - dx) > E) b.vx = 0; if (Math.abs(sz - dz) > E) b.vz = 0 }
    else { Object.assign(b, end); if (Math.abs(mx - dx) > E) b.vx = 0; if (Math.abs(mz - dz) > E) b.vz = 0 }
  } else if (blocked) { if (Math.abs(mx - dx) > E) b.vx = 0; if (Math.abs(mz - dz) > E) b.vz = 0 }
  // Stay glued to stairs and slopes going down.
  if (was && !b.ground && b.vy <= 0 && step) {
    const drop = step > 0.6 && step < 1.2 ? 0.62 : step + 0.02, m = sweep(b, near(step).concat(solidsIn(w, b.x - r, b.y - drop - 0.08, b.z - r, b.x + r, b.y, b.z + r)), 1, -drop)
    if (m > -drop + E) { b.y += m; b.ground = true; b.vy = 0 }
  }
  if (b.x > YARD - 512) return // aboard something that moves
  const q = w.bounds
  b.x = Math.max(q.x0 + r, Math.min(q.x1 - r, b.x)); b.z = Math.max(q.z0 + r, Math.min(q.z1 - r, b.z)); b.y = Math.max(0, Math.min(WY + 200, b.y))
}

export interface Hit { x: number; y: number; z: number; dir: number; state: number; dist: number; px: number; py: number; pz: number }
/** First block along a ray, tested against its real shape. `dir` is the face index 0–5. */
export function raycast(w: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, skip?: (s: number) => boolean): Hit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz)
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz)
  const tx = sx ? Math.abs(1 / dx) : Infinity, ty = sy ? Math.abs(1 / dy) : Infinity, tz = sz ? Math.abs(1 / dz) : Infinity
  let mx = sx ? (sx > 0 ? x + 1 - ox : ox - x) * tx : Infinity, my = sy ? (sy > 0 ? y + 1 - oy : oy - y) * ty : Infinity, mz = sz ? (sz > 0 ? z + 1 - oz : oz - z) * tz : Infinity
  let t = 0
  while (t <= max) {
    const s = w.get(x, y, z)
    if (s && !skip?.(s)) {
      let best = Infinity, dir = 0
      for (const b of shapeAt(w, x, y, z, s, false)) {
        const o = [ox - x, oy - y, oz - z], d = [dx, dy, dz]
        let n = -Infinity, f = Infinity, nd = 0
        for (let a = 0; a < 3; a++) {
          const lo = b[a] / 16, hi = b[a + 3] / 16
          if (!d[a]) { if (o[a] < lo || o[a] > hi) { n = Infinity } continue }
          let t0 = (lo - o[a]) / d[a], t1 = (hi - o[a]) / d[a], fd = a * 2 + 1
          if (t0 > t1) { [t0, t1] = [t1, t0]; fd = a * 2 }
          if (t0 > n) { n = t0; nd = fd }
          f = Math.min(f, t1)
        }
        if (n <= f && f >= 0 && n < best) { best = Math.max(n, 0); dir = nd }
      }
      if (best <= max) return { x, y, z, dir, state: s, dist: best, px: ox + dx * best, py: oy + dy * best, pz: oz + dz * best }
    }
    if (mx < my && mx < mz) { x += sx; t = mx; mx += tx } else if (my < mz) { y += sy; t = my; my += ty } else { z += sz; t = mz; mz += tz }
    if (y < 0 || (y > WY && sy >= 0)) return null
  }
  return null
}
export const isFluid = (s: number) => !!FLUID[s]

/** Which fluid a point is in: 0 none, 1 water, 2 lava. */
export function fluidAt(w: World, x: number, y: number, z: number): 0 | 1 | 2 {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = w.get(X, Y, Z), f = FLUID[s]
  if (!f) return 0
  const same = FLUID[w.get(X, Y + 1, Z)] === f
  return same || !(s >> 6 === B.water >> 6 || s >> 6 === B.lava >> 6) || y - Y < fluidTop(s) ? (f as 1 | 2) : 0
}
/** Direction a flowing fluid pushes, as [x, z] of length 0–1. */
export function flowAt(w: World, x: number, y: number, z: number): [number, number] {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = w.get(X, Y, Z), f = FLUID[s]
  if (!f || (s >> 6 !== B.water >> 6 && s >> 6 !== B.lava >> 6)) return [0, 0]
  const lvl = (q: number) => (variantOf(q) >= 8 ? 0 : variantOf(q)), me = lvl(s)
  let dx = 0, dz = 0
  for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const q = w.get(X + i, Y, Z + k)
    let d = 0
    if (FLUID[q] === f) d = lvl(q) - me
    else if (!SOLID[q]) { const u = w.get(X + i, Y - 1, Z + k); if (FLUID[u] === f) d = lvl(u) + 8 - me }
    dx += i * d; dz += k * d
  }
  const l = Math.hypot(dx, dz)
  return l ? [dx / l, dz / l] : [0, 0]
}
/** Ladders and vines a body is touching. */
export function climbing(w: World, b: Body) {
  const X = Math.floor(b.x), Z = Math.floor(b.z)
  for (let y = Math.floor(b.y); y <= Math.floor(b.y + b.h * 0.6); y++) if (defOf(w.get(X, y, Z)).shape === 'ladder') return true
  return false
}
