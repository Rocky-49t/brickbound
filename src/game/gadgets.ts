import { gunLook, UNIT } from '../weapons/gunlook'
import { gunId, readGun } from '../weapons/guns'
import { BACK, LARGE, PIN, SHOTS, swung, SWIVEL, TILT } from '../weapons/pose'
import * as THREE from 'three'
import { MAT, type ABox } from '../content/avatar'
import { B, defOf, DIR6, variantOf } from '../content/blocks'
import { machineOf, ON } from '../content/machines'
import { keyPos } from '../engine/world'
import type { Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { about, add, clamp, cross, dot, len, mad, mul, norm, NOTURN, qmul, spin, sub, type Quat, type V3 } from '../motion/math'
import { moverAxis, moverDir } from '../motion/groups'
import type { Rig } from '../motion/rigs'
import type { Drive } from '../motion/drive'
import type { PNet } from '../works/power'
import { readNuke, type NukeKind } from '../weapons/nuke'
import { nukeLooks } from '../weapons/nukelook'
import type { Game } from './game'
import { HUES } from './workshop'
import { hungAt, noseAt, nukeSpot } from '../weapons/arms'
import { isMine, readShell } from '../weapons/design'
import { looksOf } from '../weapons/look'
import { BUSY } from '../works/works'

const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0]
// ---------------------------------------------------------------- shapes, in sixteenths of a block around their middle
type Shape = { pos: number[]; nor: number[]; col: number[]; cell: number[] }
const shape = (): Shape => ({ pos: [], nor: [], col: [], cell: [] })
let seed = 3
const colour = (c: string) => { const g = c[0] === '!', t = new THREE.Color(g ? c.slice(1) : c), k = g ? 2 : 0; return [t.r + k, t.g + k, t.b + k] }
function face(o: Shape, n: number[], ps: number[][], uv: number[][], w: number, h: number, c: number[], mat: number) {
  for (let i = 1; i + 1 < ps.length; i++) for (const j of [0, i, i + 1]) { o.pos.push(ps[j][0] / 16, ps[j][1] / 16, ps[j][2] / 16); o.nor.push(...n); o.col.push(...c); o.cell.push(uv[j][0], uv[j][1], w + 64 * mat, h + 64 * seed) }
  seed = (seed + 7) % 61
}
/** Boxes: two corners, a colour ('!' glows) and what they are made of. */
function boxes(o: Shape, l: ABox[]) {
  for (const b of l) {
    const c = colour(b[6]), m = b[7] ?? 0, [x0, y0, z0, x1, y1, z1] = b, s = [x1 - x0, y1 - y0, z1 - z0].map((v) => Math.max(1, Math.round(v)))
    const f = (n: number[], w: number, h: number, ...p: number[][]) => face(o, n, p, [[0, 0], [w, 0], [w, h], [0, h]], w, h, c, m)
    f([1, 0, 0], s[2], s[1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f([-1, 0, 0], s[2], s[1], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    f([0, 1, 0], s[0], s[2], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f([0, -1, 0], s[0], s[2], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
    f([0, 0, 1], s[0], s[1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([0, 0, -1], s[0], s[1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
  }
  return o
}
/** A drum lying along x, with `n` sides. */
function drum(o: Shape, r: number, x0: number, x1: number, c0: string, m: number, n = 16, cap = true) {
  const c = colour(c0), at = (i: number, k = r): [number, number] => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * k, Math.sin(a) * k] }, w = Math.max(1, Math.round(x1 - x0)), h = Math.max(1, Math.round((Math.PI * 2 * r) / n))
  for (let i = 0; i < n; i++) { const [a, b] = at(i), [e, f] = at(i + 1), q = at(i + 0.5, 1); face(o, [0, q[0], q[1]], [[x1, a, b], [x1, e, f], [x0, e, f], [x0, a, b]], [[0, 0], [0, h], [w, h], [w, 0]], w, h, c, m) }
  if (cap) for (const s of [1, -1]) { const ps: number[][] = [], uv: number[][] = [], d = Math.min(60, Math.round(r * 2)); for (let i = 0; i < n; i++) { const [a, b] = at(s > 0 ? i : n - i); ps.push([s > 0 ? x1 : x0, a, b]); uv.push([a + r, b + r]) } face(o, [s, 0, 0], ps, uv, d, d, c, m) }
  return o
}
const ring = (o: Shape, n: number, r0: number, r1: number, w: number, x0: number, x1: number, c: string, m: number, off = 0) => { // teeth or lugs around x
  for (let i = 0; i < n; i++) { const t = shape(); boxes(t, [[x0, r0, -w / 2, x1, r1, w / 2, c, m]]); const a = ((i + off) / n) * Math.PI * 2, k = Math.cos(a), s = Math.sin(a), rot = (l: number[]) => { for (let j = 0; j < l.length; j += 3) { const y = l[j + 1], z = l[j + 2]; l[j + 1] = y * k - z * s; l[j + 2] = y * s + z * k } }; rot(t.pos); rot(t.nor); o.pos.push(...t.pos); o.nor.push(...t.nor); o.col.push(...t.col); o.cell.push(...t.cell) }
  return o
}
/** A flat band around x, seen from both sides. */
const hoop = (o: Shape, r1: number, r0: number, x0: number, x1: number, c: string, m: number, n: number) => {
  const col = colour(c), at = (i: number, r: number): [number, number] => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] }
  for (let i = 0; i < n; i++) {
    const [a, b] = at(i, r1), [e, f] = at(i + 1, r1), [g, h] = at(i, r0), [j, k] = at(i + 1, r0), q = at(i + 0.5, 1), w = x1 - x0, l = 2
    face(o, [0, q[0], q[1]], [[x1, a, b], [x1, e, f], [x0, e, f], [x0, a, b]], [[0, 0], [0, l], [w, l], [w, 0]], w, l, col, m)
    face(o, [0, -q[0], -q[1]], [[x0, g, h], [x0, j, k], [x1, j, k], [x1, g, h]], [[0, 0], [0, l], [w, l], [w, 0]], w, l, col, m)
    face(o, [1, 0, 0], [[x1, g, h], [x1, j, k], [x1, e, f], [x1, a, b]], [[0, 0], [l, 0], [l, l], [0, l]], l, l, col, m)
    face(o, [-1, 0, 0], [[x0, a, b], [x0, e, f], [x0, j, k], [x0, g, h]], [[0, 0], [l, 0], [l, l], [0, l]], l, l, col, m)
  }
  return o
}
/** Something turned on a lathe, standing up: height, radius, and the color from there to the next ring. */
function turned(o: Shape, l: [number, number, string][], n = 14, up = 0) {
  const at = (i: number, r: number, y: number) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, y + up, Math.sin(a) * r] }
  for (let j = 0; j + 1 < l.length; j++) {
    const [y0, r0, c0] = l[j], [y1, r1] = l[j + 1], c = colour(c0), h = Math.max(1, Math.round(y1 - y0)), w = Math.max(1, Math.round((Math.PI * 2 * Math.max(r0, r1)) / n)), k = Math.hypot(y1 - y0, r0 - r1) || 1
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; face(o, [(Math.cos(a) * (y1 - y0)) / k, (r0 - r1) / k, (Math.sin(a) * (y1 - y0)) / k], [at(i, r0, y0), at(i, r1, y1), at(i + 1, r1, y1), at(i + 1, r0, y0)], [[0, 0], [0, h], [w, h], [w, 0]], w, h, c, M) }
  }
  for (const e of [0, 1]) { const [y, r, c] = l[e ? l.length - 1 : 0], ps: number[][] = [], uv: number[][] = [], d = Math.max(1, Math.round(r * 2)); for (let i = 0; i < n; i++) { const p = at(e ? n - i : i, r, y); ps.push(p); uv.push([p[0] + r, p[2] + r]) } face(o, [0, e ? 1 : -1, 0], ps, uv, d, d, colour(e ? l[l.length - 2][2] : c), M) }
  return o
}
/** A shell of any design, nose up, around its middle. What is dropped has fins. */
function shellShape(id: string, falls: boolean): Shape {
  const d = readShell(id), o = shape(); if (!d) return o
  const L = looksOf(d, falls), h = L.long / 2; turned(o, L.rings.map(([y, r, c]) => [y * L.long, r * L.r, c]), d.size ? 16 : 12, -h)
  boxes(o, L.fins.map((f) => [f[0], f[1] - h, f[2], f[3], f[4] - h, f[5], f[6], f[7]] as ABox))
  if (L.horns) for (const [x, y, z] of [[1, 0.35, 0], [-1, 0.35, 0], [0, 0.35, 1], [0, 0.35, -1], [0.7, 0.8, 0.7], [-0.7, 0.8, 0.7], [0.7, 0.8, -0.7], [-0.7, 0.8, -0.7]]) { const k = L.r / Math.hypot(x, y, z), w = Math.max(0.5, L.r * 0.13), c = [x * k, y * k, z * k]; boxes(o, [[c[0] - w, c[1] - w, c[2] - w, c[0] + w, c[1] + w, c[2] + w, L.horns, M]]) }
  return o
}
/** A nuclear bomb, nose up, around its middle. */
function nukeShape(kind: NukeKind): Shape {
  const L = nukeLooks(kind), o = shape(), h = L.long / 2; turned(o, L.rings.map(([y, r, c]) => [y * L.long, r * L.r, c]), 18, -h)
  return boxes(o, L.fins.map((f) => [f[0], f[1] - h, f[2], f[3], f[4] - h, f[5], f[6], f[7]] as ABox))
}
const RED = '#a8322a', RUB = '#2c2d31', LUG = '#212226', STEEL = '#9aa4ae', DARK = '#434a54', BRASS = '#c9a04a', WOOD = '#8a6842', PAINT = '#dc9a2c', M = MAT.metal, L = MAT.leather
const SHAPES: Record<string, () => Shape> = {
  // What holds things below a hardpoint: a beam with four feet for a nuclear bomb, a bar for two medium shells, a rail for light ones.
  rack: () => boxes(shape(), [[-1.5, -3.4, -6, 1.5, -1.2, 6, DARK, M], ...[-3.4, 2].flatMap((z) => [[-4.6, -3.4, z, 4.6, -2.2, z + 1.4, STEEL, M], [-4.6, -2.4, z, -3.4, -0.3, z + 1.4, LUG, 0], [3.4, -2.4, z, 4.6, -0.3, z + 1.4, LUG, 0]] as ABox[])]),
  rack1: () => boxes(shape(), [[-5.8, -3.4, -2.6, 5.8, -1.5, 2.6, DARK, M], [-6.2, -3, -1.2, 6.2, -1.8, 1.2, STEEL, M]]),
  rack0: () => boxes(shape(), [[-1.2, -3.4, -4.6, 1.2, 4.4, 4.6, DARK, M], [-1.5, -2.6, -5, 1.5, -1.6, 5, STEEL, M], [-1.5, 2, -5, 1.5, 3, 5, STEEL, M]]),
  // One block across, five sixteenths wide.
  tire: () => { const o = shape(); drum(o, 7.5, -3, 3, RUB, 0, 18); ring(o, 18, 7.2, 8.1, 1.5, -3.2, -0.3, LUG, 0); ring(o, 18, 7.2, 8.1, 1.5, 0.3, 3.2, LUG, 0, 0.5); drum(o, 5, -3.25, 3.25, STEEL, M, 14); drum(o, 3.8, -3.4, 3.4, DARK, M, 12); drum(o, 1.6, -4, 4, BRASS, M, 8); return ring(o, 5, 2.2, 3.2, 1, -3.7, 3.7, STEEL, M) },
  // Iron with a weight across from the pin its rod hangs on, as on old engines, and a cart wheel.
  spoke: () => { const o = shape(); hoop(o, 7.9, 6.7, -1.4, 1.6, STEEL, M, 24); hoop(o, 8.4, 7.9, 0.8, 1.6, STEEL, M, 24); hoop(o, 6.8, 5.9, -1, 1.2, RED, M, 24); ring(o, 12, 1.6, 6.1, 0.7, -0.6, 0.7, RED, M); drum(o, 1.9, -1.6, 1.8, RED, M, 12); drum(o, 0.9, -1.9, 2.4, STEEL, M, 8); boxes(o, [[-1, -6.2, -3, 1.3, -4.2, 3, RED, M], [-0.8, 0, -0.9, 1.4, 4.6, 0.9, RED, M]]); return o },
  cart: () => { const o = shape(); hoop(o, 8, 7.4, -1.6, 1.6, DARK, M, 20); hoop(o, 7.5, 6, -1.4, 1.4, WOOD, 0, 20); ring(o, 10, 1.6, 6.2, 1, -0.8, 0.8, '#a27d50', 0); drum(o, 2, -2.4, 2.4, '#6e5133', 0, 12); return drum(o, 0.9, -2.9, 2.9, DARK, M, 8) },
  roller: () => { const o = shape(); drum(o, 6.4, -3, 3, DARK, M, 16); drum(o, 4.2, -3.3, 3.3, STEEL, M, 12); drum(o, 1.6, -3.8, 3.8, BRASS, M, 8); return ring(o, 6, 2, 3.8, 1, -3.5, 3.5, DARK, M) },
  rib: () => boxes(shape(), [0, 1, 2].flatMap((i) => [[-1.9 * i - 1.9, 0, -i * 0.9 - 0.6, -1.9 * i, 0.35, -i * 0.9 + 0.6, '#8d939d'], [1.9 * i, 0, -i * 0.9 - 0.6, 1.9 * i + 1.9, 0.35, -i * 0.9 + 0.6, '#8d939d']] as ABox[])),
  turret: () => { const o = shape(); drum(o, 4.6, 0, 2.2, DARK, M, 12); return boxes(o, [[-3.6, 1.6, -2.6, -2.4, 6, 2.6, PAINT, M], [2.4, 1.6, -2.6, 3.6, 6, 2.6, PAINT, M]]) },
  sleeve: () => boxes(shape(), [[-2.2, 0.6, -2.2, 2.2, 13, 2.2, PAINT, M], [-2.5, 12, -2.5, 2.5, 13.6, 2.5, DARK, M], [-2.5, 1, -2.5, 2.5, 2.2, 2.5, DARK, M]]),
  knuckle: () => { const o = shape(); drum(o, 2.7, -3, 3, '#7c8793', M, 12); return drum(o, 1.4, -3.5, 3.5, BRASS, M, 8) },
  grip: () => boxes(shape(), [[-1.6, 0, -1.6, 1.6, 2.4, 1.6, DARK, M], [-1.9, 2, -0.9, -1.1, 5, 0.9, STEEL, M], [1.1, 2, -0.9, 1.9, 5, 0.9, STEEL, M]]),
  fingers: () => boxes(shape(), [[-1.8, 0, -1.8, 1.8, 2, 1.8, DARK, M], [-3, 1.4, -0.7, -1, 2.4, 0.7, STEEL, M], [1, 1.4, -0.7, 3, 2.4, 0.7, STEEL, M], [-3.2, 2, -0.7, -2.2, 6.2, 0.7, STEEL, M], [2.2, 2, -0.7, 3.2, 6.2, 0.7, STEEL, M], [-2.4, 5.4, -0.6, -1.4, 6.4, 0.6, STEEL, M], [1.4, 5.4, -0.6, 2.4, 6.4, 0.6, STEEL, M], [-0.7, 1.4, -3, 0.7, 2.4, -1, STEEL, M], [-0.7, 2, -3.2, 0.7, 5.6, -2.2, STEEL, M]]),
  link: () => boxes(shape(), [[-3.6, 0, -1.8, 3.6, 0.9, 1.8, '#3a3f47', M], [-3.6, 0.9, -0.5, 3.6, 1.7, 0.5, '#565e69', M]]),
  rail: () => { const o = shape(); drum(o, 5, -1, 1, STEEL, M, 16); drum(o, 5.8, 0.6, 1.2, STEEL, M, 16); drum(o, 1.4, -1.5, 1.6, DARK, M, 8); return ring(o, 4, 1.4, 4.6, 0.9, -1.2, 1.3, DARK, M) },
  dish: () => boxes(shape(), [[-7, -3, -0.5, 7, 5, 0.6, '#c2cbd3'], ...[-5, -1, 3].flatMap((x) => [[x, -2, 0.55, x + 2.6, 0, 0.75, '#59616c'], [x, 1, 0.55, x + 2.6, 3.6, 0.75, '#59616c']] as [number, number, number, number, number, number, string][]), [-8, -2.4, 0.4, -6.6, 4.4, 1.6, '#aab4be'], [6.6, -2.4, 0.4, 8, 4.4, 1.6, '#aab4be'], [-1, -4, -2, 1, 1, -0.5, '#3a4149'], [-1.2, -0.4, 0.8, 1.2, 1.6, 3.8, '#e0564f']]),
  collar: () => { const o = shape(); drum(o, 3.1, -5.5, -3.5, BRASS, M, 8); drum(o, 3.1, 3.5, 5.5, BRASS, M, 8); return ring(o, 4, 2.8, 3.8, 1, -5, 5, STEEL, M) },
  cog: () => { const o = shape(); drum(o, 4.2, -0.6, 0.6, BRASS, M, 14); ring(o, 10, 4, 5.3, 1.3, -0.6, 0.6, BRASS, M); drum(o, 1.5, -1, 1, DARK, M, 8); return ring(o, 5, 2, 3.4, 0.9, -0.8, 0.8, '#8d6f34', M) },
  rotor: () => { const o = shape(); turned(o, [[-4.6, 2.6, DARK], [-4, 3.6, STEEL], [3.2, 3.6, '#c2cbd3'], [4, 2.4, BRASS], [4.8, 0.8, BRASS]], 12); return boxes(o, [[-3.75, -3, -0.7, -3.45, 2.6, 0.7, DARK, M], [3.45, -3, -0.7, 3.75, 2.6, 0.7, DARK, M]]) },
  handle: () => boxes(shape(), [[-1, 1, -7, 1, 3, 1, WOOD], [-1, 3, -7, 1, 8, -5, WOOD]]),
  roll: () => { const o = shape(); drum(o, 1.9, -5, 5, '#b9914a', M, 8); return ring(o, 6, 1.6, 2.6, 0.9, -5, 5, '#8d6f34', M) },
  blade: () => { const o = shape(); drum(o, 5.6, -0.4, 0.4, '#c3cbd2', M, 18); ring(o, 18, 5.2, 6.4, 1.1, -0.35, 0.35, '#e2e8ec', M); return drum(o, 1.4, -1, 1, DARK, M, 8) },
  ram: () => boxes(shape(), [[-2, 1, -2, 2, 5, 2, STEEL, M], [-4, -1, -4, 4, 1, 4, STEEL, M]]),
  drill: () => { const o = shape(); boxes(o, [[-5, -3, -5, 5, 0.5, 5, '#8e98a3', M], [-3, 0.5, -3, 3, 4.5, 3, '#a9b3bd', M], [-1, 4.5, -1, 1, 8, 1, '#c6ced6', M]]); return boxes(o, [[-6, -2, -1, 6, -0.5, 1, BRASS, M], [-1, 1, -4, 1, 2.4, 4, BRASS, M]]) },
  conrod: () => boxes(shape(), [[-1.3, 0, -1.3, 1.3, 16, 1.3, '#c4ccd4', M]]), pin: () => drum(shape(), 1.7, -1.6, 1.6, BRASS, M, 10),
  valve: () => boxes(shape(), [[-1.7, 0, -6.2, 1.7, 1.3, 6.2, DARK, M], [-0.8, 1.3, -4.6, 0.8, 2, -2.6, BRASS, M], [-0.8, 1.3, -1, 0.8, 2, 1, BRASS, M], [-0.8, 1.3, 2.6, 0.8, 2, 4.6, BRASS, M]]),
  rod: () => boxes(shape(), [[-2, 0, -2, 2, 16, 2, STEEL, M]]),
  thin: () => boxes(shape(), [[-1, 0, -1, 1, 16, 1, STEEL, M]]),
  plate: () => boxes(shape(), [[-8, -3, -8, 8, 0, 8, WOOD, MAT.cloth]]),
  dark: () => boxes(shape(), [[-6, 0, -4, 6, 0.4, 4, '#10151c']]),
  fill: () => boxes(shape(), [[-10, 0, -2.6, 0, 0.3, 2.6, '!#5fe08a']]), fillr: () => boxes(shape(), [[-10, 0, -2.6, 0, 0.3, 2.6, '!#f07a52']]), filly: () => boxes(shape(), [[-10, 0, -2.6, 0, 0.3, 2.6, '!#e9b44a']]),
  yoke: () => boxes(shape(), [[-5, -2.5, -2, -3, 2.5, 2, DARK, M], [3, -2.5, -2, 5, 2.5, 2, DARK, M], [-5, -3.5, -2, 5, -2.5, 2, DARK, M], [-5.6, -1, -1, 5.6, 1, 1, STEEL, M]]),
  burst: () => boxes(shape(), [[-0.9, 0, -0.9, 0.9, 5.5, 0.9, '!#fff3c4'], [-0.45, 0, -0.45, 0.45, 9, 0.45, '!#ffd36b'], [-2.6, 1, -0.35, 2.6, 2.4, 0.35, '!#ffb547'], [-0.35, 1, -2.6, 0.35, 2.4, 2.6, '!#ffb547'], [-1.5, 0.4, -1.5, 1.5, 3.4, 1.5, '!#ffd98a']]),
  hole: () => boxes(shape(), [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, '#15161a']]),
  spark: () => boxes(shape(), [[-1.2, -1.2, -1.2, 1.2, 1.2, 1.2, '!#fff3cf']]),
  screw: () => { const o = shape(); turned(o, [[-0.8, 0.9, BRASS], [0.8, 0.9, BRASS], [1.6, 0.3, BRASS]]); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = o.pos.length; boxes(o, [[0.4, -0.3, -0.9, 4.2, 0.3, 0.9, BRASS, M]]); for (let j = n; j < o.pos.length; j += 3) { const x = o.pos[j], z = o.pos[j + 2]; o.pos[j] = x * c - z * s; o.pos[j + 2] = x * s + z * c; const u = o.nor[j], w = o.nor[j + 2]; o.nor[j] = u * c - w * s; o.nor[j + 2] = u * s + w * c } } return o },
  segh: () => boxes(shape(), [[-0.85, 0, -0.28, 0.85, 0.3, 0.28, '!#ffb84d']]), segv: () => boxes(shape(), [[-0.28, 0, -1.02, 0.28, 0.3, 1.02, '!#ffb84d']]),
  needle: () => boxes(shape(), [[-0.5, 0, -0.6, 0.5, 0.5, 5.6, '#cf3a33'], [-1.2, 0, -1.2, 1.2, 0.8, 1.2, DARK, M]]),
  flap: () => boxes(shape(), [[-8, -1, -13, 8, 1, 0, '#d5dce3', M]]),
  hook: () => boxes(shape(), [[-1.5, 3, -1.5, 1.5, 7, 1.5, STEEL, M], [-1, 0, -1, 1, 3, 1, DARK, M], [-1, -1.6, -1, 4, 0, 1, DARK, M], [2.6, 0, -1, 4, 3, 1, DARK, M]]),
  claw: () => boxes(shape(), [[-0.8, 0, -0.8, 0.8, 5, 0.8, STEEL, M], [-3, 0, -0.6, 3, 1, 0.6, DARK, M], [-0.6, 0, -3, 0.6, 1, 3, DARK, M], [-3.4, -2.4, -0.6, -2.6, 1, 0.6, DARK, M], [2.6, -2.4, -0.6, 3.4, 1, 0.6, DARK, M], [-0.6, -2.4, -3.4, 0.6, 1, -2.6, DARK, M], [-0.6, -2.4, 2.6, 0.6, 1, 3.4, DARK, M]]),
  /** A round parachute: strips of cloth from the crown down, and lines to the shoulders. */
  canopy: () => {
    const o = shape(), N = 16, rows: [number, number][] = [[0, 58], [12, 56.5], [22, 51.5], [29, 43], [32, 34]], at = (i: number, r: number, y: number): number[] => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r] }
    for (let i = 0; i < N; i++) {
      const c = colour(i % 2 ? '#efe7d6' : '#d0562f'), m = (i + 0.5) / N * Math.PI * 2
      for (let j = 0; j < rows.length - 1; j++) { const [r0, y0] = rows[j], [r1, y1] = rows[j + 1], up = (r1 - r0), out = (y0 - y1), l = Math.hypot(up, out) || 1; face(o, [(Math.cos(m) * out) / l, up / l, (Math.sin(m) * out) / l], [at(i, r1, y1), at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1)], [[0, 0], [0, 8], [6, 8], [6, 0]], 6, 8, c, MAT.cloth) }
      if (i % 2) continue
      const p = at(i, 32, 34), s = [Math.cos(m) * 4.5, 0, Math.sin(m) * 4.5], w = 0.12, k = colour('#c9bda2'); face(o, [Math.cos(m), 0, Math.sin(m)], [[s[0] - Math.sin(m) * w, 0, s[2] + Math.cos(m) * w], [s[0] + Math.sin(m) * w, 0, s[2] - Math.cos(m) * w], [p[0] + Math.sin(m) * w * 3, 34, p[2] - Math.cos(m) * w * 3], [p[0] - Math.sin(m) * w * 3, 34, p[2] + Math.cos(m) * w * 3]], [[0, 0], [1, 0], [1, 34], [0, 34]], 1, 34, k, MAT.cloth)
    }
    return o
  },
  pool: () => { const o = shape(); face(o, [0, 1, 0], [[-8, 0, 8], [8, 0, 8], [8, 0, -8], [-8, 0, -8]], [[0, 0], [16, 0], [16, 16], [0, 16]], 16, 16, colour('#2f7fc4'), 0); return o },
  bar: () => boxes(shape(), [[-1.3, 0, -1.3, 1.3, 16, 1.3, DARK, M]]),
  rope: () => boxes(shape(), [[-0.8, 0, -0.8, 0.8, 16, 0.8, '#b69a66', MAT.cloth]]),
  reel: () => { const o = shape(); drum(o, 5, -4, 4, '#b69a66', MAT.cloth, 12); drum(o, 6, -4.3, -3.6, DARK, M, 12); return drum(o, 6, 3.6, 4.3, DARK, M, 12) },
  flame: () => boxes(shape(), [[-2.6, 0, -2.6, 2.6, 5, 2.6, '!#ff9a2e'], [-1.6, 5, -1.6, 1.6, 9, 1.6, '!#ffc95a'], [-0.7, 9, -0.7, 0.7, 12, 0.7, '!#fff0b0']]),
}
const geometry = (o: Shape) => { const g = new THREE.BufferGeometry(); for (const [n, l, k] of [['position', o.pos, 3], ['normal', o.nor, 3], ['color', o.col, 3], ['cell', o.cell, 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(l, k)); return g }

/** Many copies of one shape, drawn together. */
export class Many {
  mesh: THREE.InstancedMesh; n = 0
  private lit: THREE.InstancedBufferAttribute; private room = 32
  constructor(private g: THREE.BufferGeometry, private mat: THREE.Material, private into: THREE.Object3D, private plain = false) { this.mesh = this.make(); this.lit = this.g.getAttribute('lit2') as THREE.InstancedBufferAttribute }
  private make() {
    this.g.setAttribute('lit2', new THREE.InstancedBufferAttribute(new Float32Array(this.room * 2), 2).setUsage(THREE.DynamicDrawUsage)); this.lit = this.g.getAttribute('lit2') as THREE.InstancedBufferAttribute
    const m = new THREE.InstancedMesh(this.g, this.mat, this.room); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (this.plain) { m.userData.noShadow = true; m.renderOrder = 12 } this.into.add(m); return m
  }
  put(p: V3, q: Quat, sx: number, sy: number, sz: number, a: number, b: number) {
    if (this.n >= this.room) { const old = this.mesh.instanceMatrix.array as Float32Array, l = this.lit.array as Float32Array; this.into.remove(this.mesh); this.mesh.dispose(); this.room *= 2; this.mesh = this.make(); (this.mesh.instanceMatrix.array as Float32Array).set(old); (this.lit.array as Float32Array).set(l) }
    const m = this.mesh.instanceMatrix.array as Float32Array, i = this.n++ * 16, [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2
    m[i] = (1 - yy - zz) * sx; m[i + 1] = (xy + wz) * sx; m[i + 2] = (xz - wy) * sx; m[i + 3] = 0; m[i + 4] = (xy - wz) * sy; m[i + 5] = (1 - xx - zz) * sy; m[i + 6] = (yz + wx) * sy; m[i + 7] = 0
    m[i + 8] = (xz + wy) * sz; m[i + 9] = (yz - wx) * sz; m[i + 10] = (1 - xx - yy) * sz; m[i + 11] = 0; m[i + 12] = p[0]; m[i + 13] = p[1]; m[i + 14] = p[2]; m[i + 15] = 1
    const l = this.lit.array as Float32Array; l[(i >> 4) * 2] = a; l[(i >> 4) * 2 + 1] = b
  }
  done() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.lit.needsUpdate = true } this.n = 0 }
  dispose() { this.into.remove(this.mesh); this.mesh.dispose(); this.g.dispose() }
}

/** The turn that takes a model standing on the floor to one mounted in a direction, as blocks are turned. */
const MOUNT: Quat[] = DIR6.map((d, i) => { const z: V3 = i < 2 ? Y : i < 4 ? [0, 0, 1] : Y, y = d as V3, x = cross(y, z), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z))); return [q.x, q.y, q.z, q.w] })
const ROT: Quat[] = [0, 1, 2, 3].map((r) => about(Y, (-Math.PI / 2) * r))
/** A turn that brings +y to a direction. */
export const upTo = (d: V3): Quat => { const c = cross(Y, d), l = len(c); if (l < 1e-6) return d[1] > 0 ? [...NOTURN] : about(X, Math.PI); return about(mul(c, 1 / l), Math.atan2(l, d[1])) }

/** Which strokes of a figure are lit: top, upper right, lower right, bottom, lower left, upper left, middle. */
const SEVEN: Record<string, number[]> = { 0: [0, 1, 2, 3, 4, 5], 1: [1, 2], 2: [0, 1, 6, 4, 3], 3: [0, 1, 6, 2, 3], 4: [5, 6, 1, 2], 5: [0, 5, 6, 2, 3], 6: [0, 5, 4, 3, 2, 6], 7: [0, 1, 2], 8: [0, 1, 2, 3, 4, 5, 6], 9: [6, 5, 0, 1, 2, 3], '-': [6] }
const TREAD = (c: { track?: unknown; look?: unknown } | undefined) => (c?.track ? 'roller' : c?.look === 'spoke' ? 'spoke' : c?.look === 'wood' ? 'cart' : 'tire')
const SEEN = 52, ROUND = new Set(['radar', 'gun_mount', 'breech', 'hardpoint', 'shell', 'shaft', 'gearbox', 'crank', 'crusher', 'saw', 'mixer', 'press', 'drill_head', 'steam_engine', 'combustion_engine', 'motor', 'generator', 'winch', 'gauge', 'piston', 'slider', 'burner', 'headlight', 'rail_truck', 'hinge', 'nuke', 'centrifuge'])
interface Spot { k: number; key: string; s: number; r: Rig | null; p: V3; a: number; at: number; lit: [number, number]; d: number }

/** A gun as large as it is on a mount. */
const gunShape = (id: string) => { const d = readGun(id); return boxes(shape(), d ? gunLook(d).boxes.map((b) => [...b.slice(0, 6).map((v) => (v as number) * UNIT * 16 * LARGE), ...b.slice(6)] as ABox) : []) }

/** Everything on machines and vehicles that moves by itself: tires, tracks, shafts, rods, needles, flaps and beams of light. */
export class Gadgets {
  group = new THREE.Group(); private glow = new THREE.Group()
  private many = new Map<string, Many>()
  private mat: THREE.RawShaderMaterial; private beamMat: THREE.RawShaderMaterial; private poolMat: THREE.RawShaderMaterial
  /** Machines close by, nearest first. */
  spots: Spot[] = []; private t = 0; private clock = 0
  private phase = new WeakMap<PNet, number>()
  /** How guns on mounts are turned: around, up, shots so far, and how hard they were just kicked back. */
  private swings = new Map<number, [number, number, number, number]>()
  private origin: V3 = [0, 0, 0]
  /** Lights at the front of vehicles, for the few lamps that the shaders know. */
  private beams: { p: V3; d: V3; n: number; far: number }[] = []
  constructor(private g: Game, private r: Renderer) {
    this.mat = r.raw(S.MODEL_VS, S.MODEL_FS, { defines: { MANY: 1 }, side: THREE.DoubleSide }, { uFlash: { value: 0 }, uGrain: { value: 0 } })
    this.poolMat = r.raw(S.MODEL_VS, S.MODEL_FS, { defines: { MANY: 1, WATERY: 1 }, side: THREE.DoubleSide, transparent: true, depthWrite: false }, { uFlash: { value: 0 }, uGrain: { value: 0 } })
    this.beamMat = r.raw(S.BEAM_VS, S.BEAM_FS, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    r.models.add(this.group); r.models.add(this.glow)
  }
  private of(name: string): Many { let m = this.many.get(name); if (!m) { if (name === 'beam') { const c = new THREE.CylinderGeometry(1, 0.03, 1, 20, 6, true); c.translate(0, 0.5, 0); m = new Many(c, this.beamMat, this.glow, true) } else if (name === 'pool') m = new Many(geometry(SHAPES.pool()), this.poolMat, this.glow, true); else m = name.startsWith('glow') ? new Many(geometry(boxes(shape(), [[-8, -8, -8, 8, 8, 8, '!' + HUES[+name.slice(4)]]])), this.mat, this.glow, true) : new Many(geometry(name.startsWith('shell:') ? shellShape(name, false) : name.startsWith('bomb:') ? shellShape(name.slice(5), true) : name.startsWith('nuke:') ? nukeShape(name[5] as NukeKind) : name.startsWith('gun:') ? gunShape(name) : name.startsWith('streak:') ? boxes(shape(), [[-8, -8, -8, 8, 8, 8, '!#' + name.slice(7)]]) : name.startsWith('rock:') ? boxes(shape(), [[-5, -5, -5, 5, 5, 5, '#' + name.slice(5)]]) : SHAPES[name]()), this.mat, this.group); this.many.set(name, m) } return m }
  private put(name: string, p: V3, q: Quat, lit: [number, number], sx = 1, sy = sx, sz = sx) { const o = this.origin; this.of(name).put([p[0] - o[0], p[1] - o[1], p[2] - o[2]], q, sx, sy, sz, lit[0], lit[1]) }

  /** Draws a shape for somebody else, before the frame is done. */
  show(name: string, p: V3, q: Quat, lit: [number, number], sx = 1, sy = sx, sz = sx) { this.put(name, p, q, lit, sx, sy, sz) }

  /** Looks for machines close by, now and then. */
  private look() {
    const g = this.g, F = g.session.works.finds, e = this.eye, near = SEEN, old = new Map(this.spots.map((s) => [s.k, s])), l: Spot[] = [], R = g.session.rigs, w = g.session.world
    for (const key of ROUND) for (const k of F.of(key)) {
      const p = keyPos(k), r = R.at(p[0], p[2]) ?? null, c: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], q = r ? r.real(...c) : c, d = Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]); if (d > near * (key === 'headlight' ? 4 : key === 'hardpoint' || key === 'gun_mount' || key === 'nuke' ? 3 : 1)) continue
      const had = old.get(k), s = w.get(...p); l.push({ k, key, s, r, p: c, a: had?.a ?? 0, at: had?.at ?? 0, lit: r ? had?.lit ?? [1, 0] : g.lightAt(c[0], c[1], c[2]), d })
    }
    l.sort((a, b) => a.d - b.d); this.spots = l.slice(0, 500)
  }
  private eye: V3 = [0, 0, 0]
  /** The time a net has been turning for: everything in it turns together. */
  private turn(k: number, dt: number): number {
    const P = this.g.session.works.power, n = P.net(k, 0); if (!n) return 0
    let a = this.phase.get(n); if (a === undefined) this.phase.set(n, (a = 0)); void dt
    return a * (n.cells.get(k) ?? 1)
  }
  update(dt: number) {
    const g = this.g, W = g.session.works, R = g.session.rigs, cam = g.r.camera.position; this.clock += dt; this.eye = [cam.x, cam.y, cam.z]
    const o = this.origin; if (Math.hypot(cam.x - o[0], cam.z - o[2]) > 64) { o[0] = Math.round(cam.x); o[1] = 0; o[2] = Math.round(cam.z); this.group.position.set(...o); this.glow.position.set(...o) }
    if ((this.t -= dt) <= 0) { this.t = 0.4; this.look() }
    this.beams = []
    // Nets turn on.
    const seen = new Set<PNet>(); for (const s of this.spots) { const n = W.power.net(s.k, 0); if (n && !seen.has(n)) { seen.add(n); this.phase.set(n, ((this.phase.get(n) ?? 0) + n.speed * dt * Math.PI * 2) % (Math.PI * 2000)) } }
    const kids = new Map<number, Rig>(); for (const r of R) if (r.at) kids.set(r.at, r)
    for (const s of this.spots) if (!s.r || g.r.bodies.views.get(s.r.id)?.group.visible) this.machine(s, dt, kids)
    for (const [id, d] of W.drives) { const r = R.get(id), v = r && g.r.bodies.views.get(id); if (!r || !v?.group.visible) continue; this.craft(d, r, [v.light.x, v.light.y], dt) }
    g.r.spots = this.beams.sort((a, b) => a.far - b.far).slice(0, 4).map((b) => [...b.p, Math.min(2.6, 1.7 + b.n * 0.2), ...b.d, 60])
    // Wheels lying about as blocks have their tires as well.
    for (const k of W.finds.of('wheel')) { const p = keyPos(k); if (R.at(p[0], p[2]) || Math.hypot(p[0] - cam.x, p[1] - cam.y, p[2] - cam.z) > 90) continue; const s = g.session.world.get(...p), c = g.session.meta.get(k)?.cfg, size = clamp(Number(c?.size ?? 1), 1, 3), at: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]; this.put(TREAD(c), at, qmul(ROT[variantOf(s) & 3], about(Y, Math.PI / 2)), g.lightAt(...at), 0.75 + size * 0.25, size, size) }
    // Couplings that hold on to each other, and ropes with something on the hook.
    for (const t of g.session.ties.list) {
      const a = t.ra ? t.ra.real(...t.pa) : t.pa, b = t.rb ? t.rb.real(...t.pb) : t.pb; if (Math.hypot(a[0] - cam.x, a[1] - cam.y, a[2] - cam.z) > 160) continue
      const v = t.ra && g.r.bodies.views.get(t.ra.id), lit: [number, number] = v ? [v.light.x, v.light.y] : g.lightAt(...a)
      if (t.kind === 'rope') { const l = len(sub(b, a)); this.line(a, b, Math.min(3, Math.sqrt(Math.max(0, t.len * t.len - l * l)) * 0.4), lit); this.put('hook', [b[0], b[1] - 0.05, b[2]], NOTURN, lit) } else { const d = norm(sub(b, a)); this.line(mad(a, d, -0.28), mad(b, d, 0.28), 0, lit, 'bar') }
    }
    // The cable that stops a plane, from both sides of the deck to its tail.
    for (const [id, d] of W.drives) { const h = d.hook, r = h && R.get(id); if (!h || !r) continue; const b = r.box, f = d.fwd, tail = r.real((b[0] + b[3]) / 2 - (f[0] * (b[3] - b[0])) / 4, b[1] + 0.35, (b[2] + b[5]) / 2 - (f[2] * (b[5] - b[2])) / 4); for (const e of h.ends) this.line(h.on ? h.on.real(...e) : e, tail, 0, g.lightAt(...tail), 'rope', 0.8) }
    // Water that got into a hull.
    for (const q of g.bilge.pools()) { const v = g.r.bodies.views.get(q.d.r.id), l = Math.hypot(q.yaw[0], q.yaw[2]) || 1, a = Math.atan2(-q.yaw[2] / l, q.yaw[0] / l); this.put('pool', q.p, about(Y, a), v ? [v.light.x, v.light.y] : g.lightAt(...q.p)) }
    // Grappling hooks of everyone close by.
    for (const l of g.grapple.lines()) { this.line(l.a, l.b, l.sag, g.lightAt(...l.b), 'rope', 0.45); this.put('claw', l.b, upTo(norm(sub(l.a, l.b))), g.lightAt(...l.b)) }
    for (const c of g.grapple.chutes(dt)) { const o = c.open, w = Math.sin(this.clock * 1.7) * 0.06, q = qmul(about(Y, c.yaw), about(X, w)); this.put('canopy', c.p, q, g.lightAt(...c.p), c.size * (0.25 + 0.75 * o), c.size * (0.55 + 0.45 * o), c.size * (0.25 + 0.75 * o)) }
    // Cables glow with their signal.
    if (this.g.workshop) for (const q of this.g.workshop.glowing) this.put('glow' + q.hue, q.r ? q.r.real(...q.at) : q.at, q.r ? q.r.O : NOTURN, [1, 0], q.size[0] + 0.012, q.size[1] + 0.012, q.size[2] + 0.012)
    g.arms.draw(this); g.nuke.draw(this)
    for (const m of this.many.values()) m.done()
  }

  private machine(s: Spot, dt: number, kids: Map<number, Rig>) {
    const W = this.g.session.works, r = s.r, v = variantOf(s.s), m = machineOf.get(s.key)!, rq: Quat = r ? r.O : NOTURN, lit = r ? ([this.g.r.bodies.view(r.id).light.x, this.g.r.bodies.view(r.id).light.y] as [number, number]) : s.lit
    const on = !!(v & ON[m.turns]), q0 = m.turns === 'dir' ? MOUNT[Math.min(5, v & 7)] : m.turns === 'rot' ? ROT[v & 3] : m.turns === 'axis' ? MOUNT[[0, 2, 4][v & 3] ?? 2] : NOTURN, q = qmul(rq, q0), mid = r ? r.real(...s.p) : s.p
    const at = (x: number, y: number, z: number): V3 => add(mid, spin(q, [(x - 8) / 16, (y - 8) / 16, (z - 8) / 16]))
    const rate = W.power.turn(s.k), going = Math.abs(rate) > 0.005, a = going || s.a ? (s.a = this.turn(s.k, dt)) : 0, along = (ax: V3, ang: number) => qmul(q, about(ax, ang)), Z90 = about([0, 0, 1], Math.PI / 2), Y90 = about(Y, Math.PI / 2)
    switch (s.key) {
      case 'shaft': if (s.a) this.put('collar', mid, qmul(along(Y, a), Z90), lit); break
      case 'gearbox': for (const [ax, t] of [[X, NOTURN], [Y, Z90], [[0, 0, 1] as V3, Y90]] as [V3, Quat][]) this.put('collar', mid, qmul(qmul(q, about(ax, a)), t), lit, 1.42, 1.05, 1.05); break
      case 'crank': this.put('handle', at(8, 8, 8), along(Y, a), lit); break
      case 'radar': { if (W.scopes.live(s.k)) s.at += dt * 2.4; this.put('dish', at(8, 11.5, 8), along(Y, s.at), lit); break }
      case 'crusher': this.put('roll', at(8, 11.5, 5.5), along(X, a), lit); this.put('roll', at(8, 11.5, 10.5), along(X, -a + 0.4), lit); break
      case 'centrifuge': if (on) s.at += dt * 26; this.put('rotor', at(8, 10, 8), along(Y, s.at), lit); break
      case 'nuke': { // on a cradle, lying the way it was put down
        const m1 = this.g.session.meta.get(s.k), n = readNuke(m1?.shell); if (!n) break; const L = nukeLooks(n.kind); this.put('nuke:' + n.kind, at(8, 2.4 + L.r, 8), along(X, Math.PI / 2), lit); if (m1?.cfg?.armed && Math.sin(this.clock * (m1.cfg.left ? 18 : 6)) > 0) this.put('spark', at(8, 3 + L.r * 2.1, 8), q, [1, 1], 0.8); break }
      case 'saw': this.put('blade', at(8, 9.4, 8), along(X, a * 2.2), lit); break
      case 'mixer': this.put('cog', at(8, 14, 8), qmul(along(Y, a), Z90), lit); break
      case 'press': { const b = W.val(s.k + 0.625) ?? 0; if (b > 0) s.at += dt * 1.2; const c = b > 0 ? Math.max(0, Math.sin(s.at * 5)) ** 3 : 0; this.put('ram', at(8, 8 - c * 3, 8), q, lit); break }
      case 'drill_head': this.put('drill', at(8, 8, 8), along(Y, a * 1.5), lit); break
      case 'steam_engine': {
        // The rod out of the boiler goes to and fro with a pin on the wheel.
        this.put('cog', at(15.4, 8.5, 8), along(X, a), lit, 1.2); const pin: V3 = [16.6, 8.5 + Math.cos(a) * 3, 8 + Math.sin(a) * 3], p = at(...pin), z = at(16.6, 11.6 + Math.sin(a * 2) * 0.1, 1.5), d = sub(p, z); this.put('conrod', z, upTo(norm(d)), lit, 0.55, len(d), 0.55); break
      }
      case 'combustion_engine': {
        // The caps on its two rows of cylinders hammer in turn, faster under load.
        this.put('cog', at(8, 6, 15.6), qmul(along([0, 0, 1], a), Y90), lit, 0.85); const t = this.clock * (17 + Math.min(12, Math.abs(rate) * 2)) + s.k % 5
        for (const [x, o] of [[4.5, 0], [11.5, Math.PI]]) this.put('valve', at(x, 14.05 + (going ? Math.max(0, Math.sin(t + o)) * 0.75 : 0), 8), going ? along([0, 0, 1], Math.sin(t * 1.3 + o) * 0.05) : q, lit); break
      }
      case 'breech': { // a lamp that fills while it is loaded
        const x = W.val(s.k + BUSY); if (x === undefined) break; const f = x < 0 ? 1 : x / 100; this.put('dark', at(8, -0.15, 3.4), q, lit, 0.72, 1, 0.42); if (f > 0) this.put(x < 0 ? 'fillr' : x >= 100 ? 'fill' : 'filly', at(12.2, -0.3, 3.4), q, [1, 1], f * 0.84, 1, 0.5); break }
      case 'gun_mount': { // the fork turns with the gun, and the gun kicks back in it
        const S = this.g.session, d = readGun(S.meta.get(s.k)?.items?.[0]?.[0]), u = spin(rq, DIR6[Math.min(5, s.s & 7)] as V3), n = spin(rq, noseAt(S, W, s.k)), yaw = W.val(s.k + SWIVEL) ?? 0, tilt = W.val(s.k + TILT) ?? 0, shots = W.val(s.k + SHOTS) ?? 0; let e = this.swings.get(s.k); if (!e) this.swings.set(s.k, (e = [yaw, tilt, shots, 0]))
        let a = yaw - e[0]; a = ((((a + 180) % 360) + 360) % 360) - 180; const m = Math.min(1, dt * 14); e[0] += a * m; e[1] += (tilt - e[1]) * m; if (shots !== e[2]) { e[2] = shots; e[3] = 1 } e[3] *= Math.exp(-dt * 14)
        const flat = swung(n, u, e[0], 0), f = swung(n, u, e[0], e[1]), side = cross(flat, u), top = cross(side, f), pin = add(mid, mul(u, PIN)); this.put('yoke', pin, basis(side, u, flat), lit); if (d) this.put(gunId({ ...d, name: undefined }), add(add(pin, mul(f, (-BACK * UNIT - e[3] * 0.05) * LARGE)), mul(top, -1.3 * UNIT * LARGE)), basis(side, top, f), lit); break }
      case 'hardpoint': case 'shell': {
        const S = this.g.session, m1 = S.meta.get(s.k)
        if (s.key === 'shell') { const d = readShell(m1?.shell); if (d) { const L = looksOf(d), h = isMine(d) ? L.long * 0.36 : L.long / 2; this.put(m1!.shell!, at(8, 1 + h, 8), q, lit) } break }
        const own = DIR6[Math.min(5, s.s & 7)] as V3, nose = spin(rq, noseAt(S, W, s.k)), out = spin(rq, own), side = cross(nose, out), hang = basis(side, out, nose), at0 = r ? r.real(...s.p) : s.p, racks = new Set<string>()
        m1?.items?.forEach((e, i) => {
          const N = readNuke(e?.[0])
          if (N) { // its eyes in the beam above it
            const L = nukeLooks(N.kind), p = mad(at0, out, nukeSpot(L.r)); this.put('nuke:' + N.kind, p, basis(mul(out, -1), nose, cross(out, nose)), lit); this.put('rack', at0, hang, lit, 1, 1, L.long / 30)
            if (m1.cfg?.armed && Math.sin(this.clock * 6) > 0) this.put('spark', mad(p, out, L.r / 16 + 0.04), rq, [1, 1], 0.7); return
          }
          const d = readShell(e?.[0]); if (!d) return; const c = hungAt(S, W, s.k, i, d), p = r ? r.real(...c) : c, q1 = qmul(basis(side, nose, mul(out, -1)), about(Y, Math.PI / 4)) // fins crosswise, so that none of them is in the way
          if (d.size < 2) racks.add('rack' + d.size); this.put(d.drive === 'n' ? 'bomb:' + e![0] : e![0], p, q1, lit); if (d.drive === 'p') this.put('screw', mad(p, nose, -looksOf(d).long / 32 - 0.03), q1, lit, 0.6 + d.size * 0.45)
        }); for (const n of racks) this.put(n, at0, hang, lit); break }
      case 'motor': case 'generator': this.put('cog', at(8, 9, 15.3), qmul(along([0, 0, 1], a), Y90), lit, 0.7); break
      case 'rail_truck': { const d = r && this.g.session.works.drives.get(this.g.session.rigs.root(r).id); const w = d?.wheels.find((e) => e.k === s.k), roll = w?.roll ?? 0, sw = w && d ? qmul(r!.O, qmul(frame(d.side, d.fwd), about(Y, w.angle))) : q; for (const x of [-0.41, 0.41]) for (const z of [-0.25, 0.25]) this.put('rail', add(mid, spin(sw, [x, -3 / 16, z])), qmul(sw, about(X, -roll)), lit); break }
      case 'gauge': {
        const c = this.g.session.meta.get(s.k)?.cfg, look = c?.look
        if (look) {
          const x = W.val(s.k) ?? 0, X0 = clamp(Math.abs(x), 0, 100) / 100; this.put('dark', at(8, 3.02, 8), q, lit)
          if (look === 'bar') { s.a += (X0 - s.a) * Math.min(1, dt * 8); if (s.a > 0.01) this.put(x < 0 ? 'fillr' : 'fill', at(13, 3.45, 8), q, [1, 0], s.a, 1, 1) }
          else { const t = String(Math.min(999, Math.round(Math.abs(x)))).slice(-3), n = t.length + (x < -0.5 ? 1 : 0), w = 3.4; for (let i = 0; i < n; i++) { const ch = x < -0.5 ? (i ? t[i - 1] : '-') : t[i]; for (const j of SEVEN[ch]) this.put(j === 0 || j === 3 || j === 6 ? 'segh' : 'segv', at(8 - (i - (n - 1) / 2) * w - [0, 1.2, 1.2, 0, -1.2, -1.2, 0][j], 3.45, 8 + [2.6, 1.3, -1.3, -2.6, -1.3, 1.3, 0][j]), q, [1, 0]) } }
          break
        }
        const x = clamp(W.val(s.k) ?? 0, -100, 100) / 100; s.a += (x - s.a) * Math.min(1, dt * 6); this.put('needle', at(8, 3, 8), along(Y, -s.a * 2.1), lit); break }
      case 'burner': if (on) { const f = 0.9 + Math.sin(this.clock * 17 + s.k % 7) * 0.12 + Math.sin(this.clock * 31) * 0.08; this.put('flame', at(8, 9, 8), q, lit, 1, f * 1.1, 1) } break
      case 'winch': { const t = this.g.session.ties.rope(s.k); this.put('reel', at(8, 8, 8), along(X, t * 3), lit)
        const T = this.g.session.ties; if (this.g.session.meta.get(s.k)?.tie !== undefined || t < 0.45) break
        const a = T.at(s.k), h = T.hang(s.k).p; this.line(a, h, 0, lit); this.put('hook', [h[0], h[1] - 0.42, h[2]], NOTURN, lit); break }
      case 'headlight': {
        if (!on || s.s & 48) break // only white ones light the way
        const d = spin(q, Y), p = at(8, 13, 8), dark = clamp(0.1 + this.r.u.uNight.value + (1 - lit[0]) * 0.8, 0.1, 1); this.put('beam', p, q, [dark * 0.13, 0], 3.4, 15, 3.4)
        if (s.d < 140) this.beam(p, d, s.d); break
      }
      case 'piston': case 'slider': {
        const kid = kids.get(s.k), t = kid ? kid.t : Number(this.g.session.meta.get(s.k)?.cfg?.t ?? 0); if (t < 0.01 && !kid) break
        if (s.key === 'piston') { this.put('rod', at(8, 12, 8), q, lit, 1, t + 0.1, 1); this.put('plate', at(8, 16 + t * 16, 8), q, lit) } else for (const x of [3.5, 12.5]) this.put('thin', at(x, 14, 8), q, lit, 1.2, t + 0.14, 1.2)
      }
    }
  }

  /** Headlights that look the same way from nearly the same place count as one, so that a few cones light everything. */
  private beam(p: V3, d: V3, far: number) {
    for (const b of this.beams) if (dot(b.d, d) > 0.96 && len(sub(b.p, p)) < 8) { b.n++; b.p = b.p.map((v, i) => v + (p[i] - v) / b.n) as V3; return }
    this.beams.push({ p: [...p], d, n: 1, far })
  }
  /** Tires, tracks and flaps of one vehicle. */
  private craft(d: Drive, root: Rig, lit: [number, number], dt: number) {
    void dt
    const rows = new Map<string, typeof d.wheels>()
    const pins = new Map<string, { w: (typeof d.wheels)[number]; f: number; p: V3 }[]>()
    for (const w of [...d.wheels, ...d.idle]) {
      if (w.kid || w.rail) continue
      const up = spin(w.r.O, Y), side = spin(root.O, d.side), at = mad(w.r.real(...w.p), up, -w.drop), thick = 0.75 + w.R * 0.5
      if (w.track) { const k = Math.round(dot(sub(w.r === root ? w.p : root.local(...w.r.real(...w.p)), root.pv), d.side) * 2) + ''; let l = rows.get(k); if (!l) rows.set(k, (l = [])); l.push(w) }
      // The axle points to the vehicle's side; the tire turns around it after it was steered.
      const base = qmul(root.O, frame(d.side, d.fwd)); void side
      this.put(TREAD(w.cfg), at, qmul(qmul(base, about(Y, -w.angle)), about(X, -w.roll)), lit, thick * (w.left > 0 ? -1 : 1), w.R * 2, w.R * 2)
      if (w.cfg.look === 'spoke' && w.R >= 0.75) { const l = w.r === root ? w.p : root.local(...at), k = `${w.left},${w.R},${Math.round(l[1])}`, o = pins.get(k); const e = { w, f: dot(sub(l, root.pv), d.fwd), p: at }; if (o) o.push(e); else pins.set(k, [e]) }
    }
    // Rods from wheel to wheel, which go around with them without ever turning.
    for (const l of pins.values()) {
      if (l.length < 2) continue; l.sort((a, b) => a.f - b.f)
      const a = l[0], z = l[l.length - 1], w = a.w, r = w.R * 0.56, out = mul(spin(root.O, d.side), (w.left > 0 ? -1 : 1) * (0.17 + w.R * 0.1)), off = add(out, spin(root.O, add(mul([0, 1, 0], Math.cos(w.roll) * r), mul(d.fwd, Math.sin(w.roll) * r)))), p = add(a.p, off), e = add(z.p, off), way = spin(root.O, d.fwd)
      this.put('conrod', mad(p, way, -0.12), qmul(root.O, upTo(d.fwd)), lit, 1, len(sub(e, p)) + 0.24, 1); for (const q of l) this.put('pin', add(q.p, off), qmul(root.O, frame(d.side, d.fwd)), lit)
    }
    for (const l of rows.values()) this.belt(d, root, l, lit)
    for (const f of d.flaps) {
      const i = f.r === root ? 0 : 1, c = this.g.session.world.get(...keyPos(f.k)), v = variantOf(c), up = v & 4, rot = v & 3; void i
      if (defOf(c).key !== 'flap') continue
      const flip = up && rot > 1 ? -1 : 1, q = qmul(qmul(f.r.O, ROT[rot]), up ? qmul(about(Y, f.d * 0.48 * flip), about([0, 0, 1], Math.PI / 2)) : about(X, -f.d * 0.48)), hinge = spin(ROT[rot], [0, 0, 5 / 16])
      this.put('flap', f.r.real(f.p[0] + hinge[0], f.p[1] + hinge[1], f.p[2] + hinge[2]), q, lit)
    }
  }
  /** The chain of links around the rollers on one side. */
  private belt(d: Drive, root: Rig, l: Drive['wheels'], lit: [number, number]) {
    const at = l.map((w) => { const p = w.r === root ? w.p : root.local(...w.r.real(...w.p)); return { f: dot(sub(p, root.pv), d.fwd), y: p[1] - root.pv[1] - w.drop, s: dot(sub(p, root.pv), d.side), R: w.R * 0.82 } }).sort((a, b) => b.f - a.f), n = at.length, a = at[0], z = at[n - 1]
    // Around the front, along the ground, up at the back and home over the top.
    const pts: [number, number][] = [], arc = (c: typeof a, from: number, to: number) => { for (let i = 0; i <= 6; i++) { const t = from + ((to - from) * i) / 6; pts.push([c.f + Math.sin(t) * c.R, c.y + Math.cos(t) * c.R]) } }
    arc(a, 0, Math.PI); for (const c of at.slice(1, -1)) pts.push([c.f, c.y - c.R]); arc(z, Math.PI, Math.PI * 2); pts.push([pts[0][0], pts[0][1]])
    let all = 0; const len1: number[] = []; for (let i = 1; i < pts.length; i++) { const q = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); len1.push(q); all += q }
    const count = Math.max(6, Math.round(all / 0.26)), step = all / count, run = l[0].roll * l[0].R, off = (((run % step) + step) % step), base = qmul(root.O, frame(d.side, d.fwd)); let i = 0, gone = 0
    for (let j = 0; j < count; j++) {
      const t = j * step + off; while (i < len1.length - 1 && t > gone + len1[i]) gone += len1[i++]
      const u = len1[i] ? (t - gone) / len1[i] : 0, p = pts[i], e = pts[i + 1], f = p[0] + (e[0] - p[0]) * u, y = p[1] + (e[1] - p[1]) * u, ang = Math.atan2(e[1] - p[1], e[0] - p[0])
      const c = add(root.pv, add(mul(d.fwd, f), add(mul(d.side, a.s), [0, y, 0]))); this.put('link', root.real(...c), qmul(base, about(X, ang + Math.PI)), lit, 0.75 + l[0].R * 0.5, 1, 1.12)
    }
  }
  /** A line between two real places: a rope, a tow bar. */
  line(a: V3, b: V3, sag: number, lit: [number, number], name = 'rope', w = 1) {
    const d = sub(b, a), l = len(d), n = Math.min(24, Math.max(1, Math.round(sag > 0.02 ? l * 0.8 : 1))); let p = a
    for (let i = 1; i <= n; i++) { const t = i / n, q = mad(a, d, t); q[1] -= sag * 4 * t * (1 - t); const e = sub(q, p); this.put(name, p, upTo(norm(e)), lit, w, len(e), w); p = q }
  }
  clear() { this.spots = []; this.g.r.spots = []; for (const m of this.many.values()) { m.n = 0; m.done() } }
  dispose() { for (const m of this.many.values()) m.dispose(); this.many.clear(); this.mat.dispose(); this.beamMat.dispose(); this.poolMat.dispose(); this.r.models.remove(this.group); this.r.models.remove(this.glow) }
}
/** A turn that lays x along the side of a vehicle and −z towards its front. */
export const basis = (side: V3, up: V3, fwd: V3): Quat => { const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...side), new THREE.Vector3(...up), new THREE.Vector3(-fwd[0], -fwd[1], -fwd[2]))); return [q.x, q.y, q.z, q.w] }
export function frame(side: V3, fwd: V3): Quat { const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...side), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-fwd[0], -fwd[1], -fwd[2]))); return [q.x, q.y, q.z, q.w] }
export { B, moverAxis, moverDir, L }
