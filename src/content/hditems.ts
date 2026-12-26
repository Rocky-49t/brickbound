import { clamp, hex, M, N, S, Sheet, sized, step, type HdTile } from './hd'
import { RAMP } from './sprites'
import type { RGB } from './textures'

/*
 * Items for the realistic pack. The little pictures are drawn as text, 16 by 16; here each of their colours becomes a
 * clean shape with smooth outlines, gets the roundness of the thing it stands for, and then the surface of what it is
 * made of: grain along a handle, brushed metal, cut stones, stitched leather, marbled meat.
 */
type Stuff = 'metal' | 'gem' | 'stone' | 'ore' | 'wood' | 'hide' | 'cloth' | 'paper' | 'dust' | 'fruit' | 'crust' | 'meat' | 'fish' | 'fibre' | 'seed' | 'smooth' | 'plate' | 'armor'
const KIND: [RegExp, Stuff][] = [
  [/^leather_|^(leather|saddle|book)$/, 'hide'], [/_(helmet|chest|legs|boots)$/, 'armor'], [/^(wood_|stick|bow$|bowl|fishing_rod|arrow|shield)|raft$/, 'wood'], [/^stone_|^(flint|coal|charcoal|brick_item|clay_ball)$/, 'stone'],
  [/^raw_|^(bauxite|rubber_item)$/, 'ore'], [/^diamond|^azurite|shard/, 'gem'], [/^(iron|gold|copper|emberite|brass|aluminum)_(?!dust)|^(shears|flint_steel|spyglass|mosscoin|plate|gear|circuit|grappling_hook|reactor_uranium|weapon_uranium|plutonium|bomb_core|bomb_casing|detonator|geiger_counter)$|bucket/, 'metal'], [/^(wool|glider|string|parachute)$|^flag/, 'cloth'], [/^(paper|old_map)$/, 'paper'],
  [/^dye_|^(sugar|bone_meal|blast_powder|ember_dust|bog_gel|sulfur|yellowcake)$|_dust$/, 'dust'], [/bread|cookie|pie|baked/, 'crust'], [/beef|steak|pork|mutton|chicken|rabbit|flesh/, 'meat'], [/trout|salmon/, 'fish'], [/feather|wheat$/, 'fibre'], [/seeds$|trail_mix/, 'seed'],
  [/apple|berries|melon|carrot|potato|stew/, 'fruit'],
]
/** Colours of handles, whatever the head is made of. */
const HANDLE = new Set(['#442b15', '#754e29', '#a87741'].map((c) => hex(c).join()))
/** How far the relief rises, how round it is (0 flat with a soft edge, 1 a full belly), how much colours run into each other, and the shine. */
const FORM: Record<Stuff, [number, number, number, number]> = {
  metal: [0.055, 0, 0.2, 0.92], armor: [0.07, 0.35, 0.3, 0.88], plate: [0.05, 0, 0.3, 0.8], gem: [0.075, 0.25, 0.08, 0.72], stone: [0.06, 0.2, 0.35, 0.2], ore: [0.09, 0.7, 0.4, 0.35], wood: [0.055, 0.3, 0.55, 0.22], hide: [0.045, 0.2, 0.6, 0.32], cloth: [0.05, 0.4, 0.5, 0.05], paper: [0.02, 0, 0.5, 0.08],
  dust: [0.08, 0.8, 0.6, 0.12], fruit: [0.12, 1, 0.75, 0.55], crust: [0.1, 0.9, 0.7, 0.18], meat: [0.09, 0.75, 0.6, 0.5], fish: [0.09, 0.8, 0.6, 0.62], fibre: [0.05, 0.4, 0.55, 0.16], seed: [0.07, 0.8, 0.5, 0.3], smooth: [0.11, 1, 0.75, 0.42],
}
function blur(f: Float32Array, r: number): Float32Array {
  let a = f
  for (let pass = 0; pass < 2; pass++) for (const [d, l] of [[1, N], [N, 1]]) {
    const o = new Float32Array(N * N)
    for (let j = 0; j < N; j++) { const at = (k: number) => a[j * l + clamp(k, 0, M) * d]; let s = 0; for (let k = -r; k <= r; k++) s += at(k); for (let k = 0; k < N; k++) { o[j * l + k * d] = s / (r * 2 + 1); s += at(k + r + 1) - at(k - r) } }
    a = o
  }
  return a
}
/** Doubles a picture made of few colours, cutting the corners of its steps. */
function twice(a: Uint8Array, n: number): Uint8Array {
  const o = new Uint8Array(n * n * 4), at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? 0 : a[y * n + x])
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const e = at(x, y), b = at(x, y - 1), d = at(x - 1, y), f = at(x + 1, y), h = at(x, y + 1), i = (y * 2 * n + x) * 2, w = n * 2, on = b !== h && d !== f
    o[i] = on && d === b ? d : e; o[i + 1] = on && b === f ? f : e; o[i + w] = on && d === h ? d : e; o[i + w + 1] = on && h === f ? f : e
  }
  return o
}

// ------------------------------------------------------------ things drawn from their outlines
/** One piece of a thing: how far inside it a point lies (in pixels of the small picture) and how high its surface is there, 0–1. `u` runs along the thing from the lower left, `v` across it. */
interface Piece { of: Stuff | 'wrap'; at(u: number, v: number): [number, number] }
const rod = (a: number, b: number, w: number, of: Piece['of'] = 'wood'): Piece => ({ of, at: (u, v) => [Math.min(u - a, b - u, w - Math.abs(v)), Math.sqrt(Math.max(0, 1 - (v / w) ** 2)) * 0.8] })
const bevel = (d: number, w: number) => Math.min(1, d / w)
const TOOL: Record<string, (of: Stuff) => Piece[]> = {
  sword: (of) => [
    { of, at: (u, v) => { const w = u < 17.4 ? 1.62 - (u - 6) * 0.018 : (1.42 * (21.9 - u)) / 4.5, a = Math.abs(v), d = Math.min(w - a, u - 5.4); return [d, 0.18 + bevel(d, 0.8) * 0.5 - (u < 16.5 && a < 0.46 ? 0.3 * (1 - (a / 0.46) ** 2) : 0)] } },
    rod(2, 5, 0.86, 'wrap'), { of, at: (u, v) => { const a = Math.abs(v), d = Math.min(3.5 - a, 0.78 + a * 0.07 - Math.abs(u - 5.3 - a * a * 0.03)); return [d, 0.55 + bevel(d, 0.5) * 0.45] } }, { of, at: (u, v) => { const d = 1.1 - Math.hypot(u - 1.75, v); return [d, 0.5 + bevel(d, 0.9) * 0.45] } }],
  pick: (of) => [rod(0.9, 18.6, 0.88), { of, at: (u, v) => { const a = Math.abs(v), k = a / 7.3, w = 1.5 * (1 - k ** 2.4) + 0.12, d = Math.min(w - Math.abs(u - 17.3 + v * v * 0.082), 7.3 - a); return [d, 0.3 + bevel(d, 0.75) * 0.7] } }, { of, at: (u, v) => { const d = Math.min(1.25 - Math.abs(v), 1.75 - Math.abs(u - 17.2)); return [d, 0.75 + bevel(d, 0.4) * 0.25] } }],
  axe: (of) => [rod(0.9, 18.6, 0.88), { of, at: (u, v) => { const o = -v, w = o < 0.6 ? 1.4 : 1.4 + ((o - 0.6) / 5.2) ** 1.5 * 2.4, far = 5.9 - (u - 15.7) ** 2 * 0.07, d = Math.min(w - Math.abs(u - 15.7 + Math.max(0, o - 1) * 0.1), far - o, o + 2.5); return [d, o > far - 1.7 ? 0.2 + (far - o) * 0.3 : 0.72 + bevel(d, 0.5) * 0.2] } }],
  shovel: (of) => [rod(0.9, 14.6, 0.88), { of, at: (u, v) => { const t = (u - 13) / 8; if (t > 1) return [-1, 0]; const w = t < 0 ? 0 : t < 0.5 ? 2.75 : 2.75 * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2.4)), a = Math.abs(v), d = Math.min(w - a, u - 13 + Math.max(0, 0.6 - a * 0.25)); return [d, 0.42 + (a / 2.75) ** 2 * 0.4 + bevel(d, 0.4) * 0.2 - (d < 0.4 ? 0.1 : 0) + (a < 0.5 && u < 17 ? 0.3 * (1 - a / 0.5) : 0)] } }],
  hoe: (of) => [rod(0.9, 18.9, 0.88), { of, at: (u, v) => { const o = -v, b = 17 - Math.max(0, o - 1) ** 1.6 * 0.13, w = 0.95 + Math.max(0, o - 2.6) * 0.16, d = Math.min(w - Math.abs(u - b), o + 1.5, 6.2 - o); return [d, o > 4.6 ? 0.25 + (6.2 - o) * 0.28 : 0.7 + bevel(d, 0.4) * 0.25] } }],
}
/** Flat faces with corners in the small picture's pixels, and how much light each one catches. */
const FACES: Record<string, [number[], number][]> = {
  ingot: [[[1.6, 6.6, 10.6, 3.2, 14.6, 5.8, 5.8, 9.4], 1.18], [[1.6, 6.6, 5.8, 9.4, 5.6, 13.4, 0.6, 10.2], 0.74], [[5.8, 9.4, 14.6, 5.8, 15.6, 9.2, 5.6, 13.4], 0.92]],
  gem: [[[4.2, 2.4, 0.5, 6.7, 5.2, 6.7], 0.92], [[4.2, 2.4, 5.2, 6.7, 8, 2.4], 1.22], [[8, 2.4, 5.2, 6.7, 10.8, 6.7], 1.42], [[8, 2.4, 10.8, 6.7, 11.8, 2.4], 1.08], [[11.8, 2.4, 10.8, 6.7, 15.5, 6.7], 0.8], [[0.5, 6.7, 5.2, 6.7, 8, 15.3], 0.8], [[5.2, 6.7, 10.8, 6.7, 8, 15.3], 1.06], [[10.8, 6.7, 15.5, 6.7, 8, 15.3], 0.62]],
  brick: [[[1, 6.2, 9.6, 3.4, 15, 5.4, 6.4, 8.6], 1.14], [[1, 6.2, 6.4, 8.6, 6.4, 12.8, 1, 10.2], 0.76], [[6.4, 8.6, 15, 5.4, 15, 9.4, 6.4, 12.8], 0.94]],
}
/** Distance to the nearest side of a face with corners running clockwise, positive inside. */
function within(p: number[], x: number, y: number) {
  let m = 9; const n = p.length; let turn = 0; for (let i = 0; i < n; i += 2) turn += p[i] * p[(i + 3) % n] - p[(i + 2) % n] * p[i + 1]
  for (let i = 0; i < n; i += 2) { const ax = p[i], ay = p[i + 1], bx = p[(i + 2) % n] - ax, by = p[(i + 3) % n] - ay, l = Math.hypot(bx, by); m = Math.min(m, ((bx * (y - ay) - by * (x - ax)) / l) * Math.sign(turn)) }
  return m
}
const HOLDS: Record<string, string> = { diamond: 'gem', azurite: 'gem', brick_item: 'brick', copper_ingot: 'ingot', iron_ingot: 'ingot', gold_ingot: 'ingot', emberite_ingot: 'ingot', brass_ingot: 'ingot', aluminum_ingot: 'ingot' }
function drawn(id: string): HdTile | null {
  const m = /^(wood|stone|copper|iron|gold|diamond|emberite)_(sword|pick|axe|shovel|hoe)$/.exec(id), faces = FACES[HOLDS[id]]
  if (!m && !faces && id !== 'stick') return null
  const what = m?.[1] ?? id.replace(/_.*/, ''), of: Stuff = what === 'wood' || what === 'stick' ? 'wood' : what === 'stone' || what === 'brick' ? 'stone' : what === 'diamond' || what === 'azurite' ? 'gem' : 'metal', ramp = (RAMP[what === 'stick' ? 'wood' : what] ?? RAMP.iron).map(hex), dark = what === 'emberite'
  const pieces = m ? TOOL[m[2]](of) : [rod(2.4, 19.6, 1.02)], t = new Sheet('item ' + id), fine = N < 64 ? 0.45 : 1
  const long = t.n(56, 3, 3, 0.6), mid = t.n(18, 3, 3), grit = t.n(40, 40, 3, 0.65), cloud = t.n(6, 6, 4), chips = t.c(20, 1), k = N / 16, wood = ['#5a3a1c', '#8a5e32', '#ab7a45'].map(hex), wrap = ['#3a2317', '#6a4229', '#8d5c3a'].map(hex)
  const mix = (c: RGB[], v: number): RGB => { v = clamp(v) * (c.length - 1); const i = Math.min(c.length - 2, Math.floor(v)), f = v - i; return [0, 1, 2].map((q) => c[i][q] + (c[i + 1][q] - c[i][q]) * f) as RGB }
  const body = dark ? [ramp[1], ramp[2]] : [mix([ramp[1], ramp[2]], 0.3), mix([ramp[2], ramp[3]], 0.45)], edge = dark ? mix([ramp[3], ramp[4]], 0.2) : ramp[4]
  t.px((x, y, i) => {
    const X = (x + 0.5) / k, Y = (y + 0.5) / k, u = (X + 16 - Y) / Math.SQRT2, v = (X + Y - 16) / Math.SQRT2, U = (x - y) >> 1, V = (x + y) >> 1, chip = of === 'stone' ? (cloud(x, y) - 0.5) * 0.7 + (grit(x, y) - 0.5) * 0.25 : 0
    t.a[i] = 0; t.h[i] = 0; t.set(i, body[1])
    if (faces) {
      let best = -9, f = 1; for (const [p, l] of faces) { const d = within(p, X, Y); if (d > best) { best = d; f = l } }
      const a = clamp((best + (faces.length > 3 ? 0.06 : 0.12)) * k + 0.5); if (a < 0.04) return
      const line = step(0.34, 0.04, best), b = long(U, V), g = grit(x, y)
      t.a[i] = a; t.set(i, mix(dark ? [ramp[1], ramp[2], ramp[3]] : [ramp[1], ramp[2], ramp[3], ramp[4]], (f - 0.4) * 0.72 + (of === 'gem' ? (cloud(x, y) - 0.5) * 0.3 : 0)), of === 'stone' ? 0.84 + g * 0.26 + line * 0.14 : of === 'gem' ? 1 + line * 0.34 : 0.92 + b * 0.16 * fine + line * 0.3)
      t.h[i] = 0.03 + Math.min(best, 0.6) * 0.02 + (of === 'stone' ? g * 0.004 : 0); t.s[i] = of === 'gem' ? 0.72 : of === 'stone' ? 0.12 : 0.9; return
    }
    for (const p of pieces) {
      const rough = p.of === 'stone' ? chip : 0, [d0, h] = p.at(u, v), d = d0 + rough * 0.6, a = clamp(d * k + 0.5); if (a < 0.04) continue
      let c: RGB, f = 1, z = 0.2, rise = h * 0.075
      if (p.of === 'wrap') { const w = Math.abs(((u * 1.35 + v * 0.7) % 1) - 0.5); c = mix(wrap, 0.35 + w * 0.9); f = 0.86 + grit(x, y) * 0.2; rise += w * 0.02; z = 0.28 }
      else if (p.of === 'wood') { const g = long(V, U), w = mid(V, U); c = mix(wood, 0.15 + g * 0.55 + w * 0.3); f = g < 0.2 ? 0.8 : 1; rise += g * 0.007 * fine; if (of === 'wood' && p !== pieces[0]) f *= 1.08 }
      else {
        const rim = step(0.75, 0.08, d); c = mix([...body], p.of === 'stone' ? cloud(x, y) * 0.8 : 0.35 + h * 0.5); c = mix([c, edge], rim * (dark ? 0.85 : 0.5))
        if (p.of === 'metal') { const b = long(V, U), g = grit(x, y); f = 0.93 + b * 0.15 * fine + (g > 0.86 ? 0.06 : 0); z = 0.88 - (1 - b) * 0.08 }
        else if (p.of === 'gem') { const w = mid(U, V); f = 0.92 + (cloud(x, y) - 0.5) * 0.3 + (w > 0.72 ? 0.2 : 0); z = 0.72 }
        else { const j = chips.at(x, y); f = 0.8 + grit(x, y) * 0.26 + cloud(x, y) * 0.1; rise += (cloud(x, y) - 0.5) * 0.03 + grit(x, y) * 0.004 - step(0.06, 0, chips.e[j]) * (cloud(x, y) > 0.5 ? 0.012 : 0); z = 0.15 }
      }
      const under = t.a[i]; t.a[i] = Math.max(under, a); if (under > 0.5 && a < 0.95) t.to(i, [c[0] * f, c[1] * f, c[2] * f], a); else t.set(i, c, f)
      t.h[i] = Math.max(t.h[i], rise); t.s[i] = z
    }
  })
  t.relief = 0.85; t.cavity = 0.85
  return t.finish()
}
/** The picture of an item, `size` pixels a side. */
export function hdSprite(px: Uint8Array | Uint8ClampedArray, size: number, id: string): HdTile {
  sized(size)
  const own = drawn(id); if (own) return own
  const t = new Sheet('item ' + id), main = /^(shell:|nuke:|gun:|ammo_)/.test(id) ? 'metal' : KIND.find(([r]) => r.test(id))?.[1] ?? 'smooth'
  // Each colour gets a number; nought is nothing at all.
  const pal: RGB[] = [[0, 0, 0]], num = new Map<string, number>(); let lab = new Uint8Array(256)
  for (let i = 0; i < 256; i++) if (px[i * 4 + 3] > 60) { const c: RGB = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]], k = c.join(); let n = num.get(k); if (n === undefined && pal.length < 250) { n = pal.length; num.set(k, n); pal.push(c) } lab[i] = n ?? 1 }
  const many = pal.length > 26, lum = pal.map((c) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15), wooden = pal.map((c) => HANDLE.has(c.join()))
  const stuffs = pal.map((_, i): Stuff => (wooden[i] && !/book|leather|saddle/.test(id) ? 'wood' : id === 'arrow' || id === 'shield' ? (sat(pal[i]) < 0.16 ? (lum[i] > 150 ? 'fibre' : 'metal') : 'wood') : id === 'bow' || id === 'fishing_rod' ? (sat(pal[i]) < 0.2 ? 'smooth' : 'wood') : main))
  const whole = new Map<Stuff, [number, number]>(); for (let i = 0; i < 256; i++) if (lab[i]) { const w = whole.get(stuffs[lab[i]]) ?? [0, 0]; w[0] += lum[lab[i]]; w[1]++; whole.set(stuffs[lab[i]], w) }
  // Dark outlines belong to pixel art: here the edge is dark because it turns away from the light.
  const rimmed = pal.map((_, k) => { let n = 0, out = 0; for (let i = 0; i < 256; i++) if (lab[i] === k) { n++; if (i % 16 === 0 || i % 16 === 15 || i < 16 || i > 239 || !lab[i - 1] || !lab[i + 1] || !lab[i - 16] || !lab[i + 16]) out++ } return out > n * 0.45 })
  const cols = pal.map((c, i): RGB => { const w = whole.get(stuffs[i]); if (!i || !w) return c; const mean = w[0] / w[1], low = FORM[stuffs[i]][1] > 0.6 ? 0.8 : 0.64, k = rimmed[i] && lum[i] < mean * low && mean > 46 ? Math.min(2.3, (mean * low) / Math.max(12, lum[i])) : 1; return [c[0] * k, c[1] * k, c[2] * k] })
  let mask = lab.map((v) => (v ? 1 : 0)), n = 16; while (n < N) { lab = twice(lab, n) as Uint8Array<ArrayBuffer>; mask = twice(mask, n) as Uint8Array<ArrayBuffer>; n *= 2 }
  // Whose place is it? Every colour is softened by itself and the strongest one wins, which rounds the outlines but keeps them sharp.
  const r = Math.max(1, Math.round(1.7 * S)), solid = blur(Float32Array.from(mask), r), best = new Float32Array(N * N).fill(-1), next = new Float32Array(N * N).fill(-1), who = new Uint8Array(N * N), then = new Uint8Array(N * N)
  if (many) who.set(lab)
  else for (let k = 1; k < pal.length; k++) { const f = blur(Float32Array.from(lab, (v) => (v === k ? 1 : 0)), r); for (let i = 0; i < f.length; i++) if (f[i] > best[i]) { next[i] = best[i]; then[i] = who[i]; best[i] = f[i]; who[i] = k } else if (f[i] > next[i]) { next[i] = f[i]; then[i] = k } }
  const wide = Math.max(1, Math.round(5 * S)), near = stuffs.some((s, i) => i && s !== stuffs[1]) || !many
  const run = (ch: number) => { const a = blur(Float32Array.from(lab, (v) => (v ? cols[v][ch] : 0)), wide), b = blur(Float32Array.from(lab, (v) => (v ? 1 : 0)), wide); return a.map((v, i) => v / Math.max(0.02, b[i])) }, soft = [run(0), run(1), run(2)]
  // How deep inside the thing every point lies, in pixels of the small picture.
  const deep = new Float32Array(N * N); for (let i = 0; i < deep.length; i++) deep[i] = solid[i] > 0.5 ? 99 : 0
  const D = N / 16, q2 = Math.SQRT2
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (!deep[i]) continue; deep[i] = Math.min(deep[i], x && y ? Math.min(deep[i - 1] + 1, deep[i - N] + 1, deep[i - N - 1] + q2) : 1, y && x < M ? deep[i - N + 1] + q2 : 1) }
  for (let y = M; y >= 0; y--) for (let x = M; x >= 0; x--) { const i = y * N + x; if (!deep[i]) continue; deep[i] = Math.min(deep[i], x < M && y < M ? Math.min(deep[i + 1] + 1, deep[i + N] + 1, deep[i + N + 1] + q2) : 1, y < M && x ? deep[i + N - 1] + q2 : 1) }
  let most = 0; for (const v of deep) most = Math.max(most, v)
  const belly = Math.max(1, most / D), fine = N < 64 ? 0.45 : 1
  const long = t.n(56, 3, 3, 0.6), mid = t.n(18, 3, 3), grit = t.n(40, 40, 3, 0.65), cloud = t.n(6, 6, 4), blot = t.n(12, 12, 4), stones = t.c(9), chips = t.c(22, 1), weave = N / 32
  const slant = /_(sword|pick|axe|shovel|hoe)$|^(stick|bow|arrow|fishing_rod|feather|bone|carrot|spyglass)$/.test(id)
  t.px((x, y, i) => {
    const a = clamp((solid[i] - 0.5) * 9 * Math.max(0.5, S) + 0.5); t.a[i] = a < 0.04 ? 0 : a
    if (!t.a[i]) { t.h[i] = 0; t.set(i, [soft[0][i], soft[1][i], soft[2][i]]); return }
    const k = who[i] || lab[i] || 1, s = stuffs[k], [tall, round, run, shine] = FORM[s], c = cols[k], c2 = cols[then[i]] ?? c, blend = many ? 0 : clamp(0.5 - (best[i] - next[i]) * 5) * (then[i] ? 1 : 0), seam = many ? 0 : clamp(1 - (best[i] - next[i]) * 3.2) * (then[i] ? 1 : 0)
    const m = near && then[i] && stuffs[then[i]] !== s ? run * 0.3 : run
    const col: RGB = [0, 1, 2].map((q) => { const v = c[q] + (c2[q] - c[q]) * blend; return v + (soft[q][i] - v) * m }) as RGB
    const d = deep[i] / D, rim = Math.sqrt(1 - (1 - Math.min(1, d / 1.15)) ** 2), full = Math.sqrt(1 - (1 - Math.min(1, d / belly)) ** 2)
    // u runs along the thing, v across it.
    const u = slant ? (x - y) >> 1 : x, v = slant ? (x + y) >> 1 : y, l = (soft[0][i] * 0.3 + soft[1][i] * 0.55 + soft[2][i] * 0.15) / 255
    let h = tall * (rim * (1 - round) * 0.62 + full * round) + l * 0.022, f = 1, z = shine
    switch (s) {
      case 'metal': case 'plate': { const b = long(v, u), w = grit(x, y); f = 1 + ((b - 0.5) * 0.26 + (w - 0.5) * 0.06) * fine; h -= seam * 0.006; h += b * 0.0012; z -= (1 - b) * 0.1; if (b > 0.83) f *= 1.1; break }
      case 'armor': { const b = long(y, x), e = Math.abs(d - 1.35), dot = Math.abs(((Math.atan2(y - N / 2, x - N / 2) * 14) / 6.2832 + 14) % 1 - 0.5); f = 0.94 + (b - 0.5) * 0.18 * fine + (blot(x, y) - 0.5) * 0.12; h -= seam * 0.008; if (e < 0.34 && dot < 0.15) { h += 0.012 * (1 - e * 2.6); f *= 1.14 } else if (Math.abs(d - 0.75) < 0.12) { h -= 0.004; f *= 0.84 } z -= blot(x, y) * 0.12; break }
      case 'gem': { const w = mid(v, u), e = step(0.5, 1, seam); f = 0.9 + cloud(x, y) * 0.24 + (w > 0.74 ? 0.16 : 0) + e * 0.26; h += e * 0.006 + (l - 0.5) * 0.03; if (Math.abs(d - 0.8) < 0.16) f *= 1.14; break }
      case 'stone': { const j = chips.at(x, y); f = 0.76 + grit(x, y) * 0.3 + cloud(x, y) * 0.24; h += (blot(x, y) - 0.5) * 0.03 + grit(x, y) * 0.008 - step(0.07, 0, chips.e[j]) * (cloud(x, y) > 0.55 ? 0.012 : 0); if (id === 'coal' || id === 'charcoal' || id === 'flint') { const g = stones.at(x, y); f *= 0.86 + stones.toneAt(stones.id[g]) * 0.55; h += (stones.x[g] + stones.y[g] * 0.5) * 0.035; z = 0.55 } break }
      case 'ore': { const j = stones.at(x, y), b = stones.toneAt(stones.id[j]); f = 0.72 + b * 0.34 + grit(x, y) * 0.24; h += Math.min(stones.e[j], 0.3) * 0.13 + grit(x, y) * 0.01; z = 0.25 + (l > 0.42 ? 0.45 : 0.1) * b; break }
      case 'wood': { const g = long(v, u), w = mid(v, u); f = 0.72 + g * 0.36 + w * 0.2 - (g < 0.2 ? 0.14 : 0); h += g * 0.007 * fine; if (/raft|bowl|shield/.test(id) && !slant) { const e = Math.abs(((y / N) * 8) % 1 - 0.5); if (e > 0.45) { f *= 0.66; h -= 0.012 } } break }
      case 'hide': { const g = grit(x, y), j = chips.at(x, y); f = 0.86 + g * 0.16 + cloud(x, y) * 0.16 - step(0.09, 0, chips.e[j]) * 0.1; h += Math.min(0.2, chips.e[j]) * 0.028 * fine; const along = Math.abs((((x + y) / N) * 20) % 1 - 0.5); if (Math.abs(d - 0.95) < 0.13) { if (along < 0.27) { f *= 1.5; h += 0.008 } else { f *= 0.74; h -= 0.006 } } break }
      case 'cloth': { const p = Math.floor(x / weave * 2), q = Math.floor(y / weave * 2), over = (p + q) & 1; f = 0.88 + over * 0.1 * fine + (cloud(x, y) - 0.5) * 0.2; h += over * 0.004 * fine + cloud(x, y) * 0.02; if (id === 'wool') { const g = grit(x, y); f = 0.8 + g * 0.3; h += blot(x, y) * 0.05 + g * 0.02 } break }
      case 'paper': f = 0.93 + grit(x, y) * 0.07 + cloud(x, y) * 0.07 - (Math.abs(x / N - 0.5) < 0.012 || Math.abs(y / N - 0.52) < 0.012 ? 0.08 : 0); h += cloud(x, y) * 0.012; break
      case 'dust': { const j = chips.at(x, y); f = 0.74 + chips.toneAt(chips.id[j]) * 0.36 + grit(x, y) * 0.16; h += (0.35 - chips.d[j]) * 0.05 + grit(x, y) * 0.02; break }
      case 'fruit': { const g = grit(x, y); f = 0.92 + cloud(x, y) * 0.16 + step(0.68, 0.9, g) * 0.16 - step(0.3, 0.1, blot(x, y)) * 0.1; h += g * 0.0016; if (/carrot/.test(id) && mid(u, v) > 0.72) { f *= 0.8; h -= 0.006 } if (/melon/.test(id)) h += blot(x, y) * 0.012; break }
      case 'crust': { const g = grit(x, y); const y1 = id === 'pumpkin_pie' ? 0.4 : 1; f = 1 + (blot(x, y) * 0.3 + g * 0.12 - 0.2) * y1; h += (blot(x, y) * 0.02 + g * 0.009) * y1; if (id === 'bread' && Math.abs((((x + y * 0.5) / N) * 5) % 1 - 0.5) < 0.07 && d > 1.2) { h -= 0.016; f *= 1.2 } { const q = step(0.22, 0.08, g); f *= 1 - q * 0.2 * y1; h -= q * 0.006 * y1 } break }
      case 'meat': { const g = mid(x, y + (cloud(x, y) * N) / 6), vein = Math.abs(cloud((x + (y >> 1)) & M, (y * 2) & M) - 0.5); f = 0.84 + g * 0.26 + grit(x, y) * 0.08; h += g * 0.012; if (/cooked|steak/.test(id)) { f *= 0.86 + blot(x, y) * 0.24; if (Math.abs((((x - y) / N) * 6 + 12) % 1 - 0.5) < 0.09 && d > 1) { f *= 0.58; h -= 0.008 } } else { const q = step(0.085, 0.01, vein) * step(0.6, 1.4, d) * 0.42; col[0] += (244 - col[0]) * q; col[1] += (206 - col[1]) * q; col[2] += (196 - col[2]) * q; h += q * 0.006 } break }
      case 'fish': { const w = N / 11, X = (x + (Math.floor(y / (w * 0.62)) & 1) * w * 0.5) % w - w / 2, Y = y % (w * 0.62), e = Math.hypot(X, Y - w * 0.1) / (w * 0.6); f = 0.86 + clamp(1 - e) * 0.26 - step(0.85, 1, e) * 0.16; h += clamp(1 - e) * 0.014 * fine; break }
      case 'fibre': { const b = long(v, u), w = /feather/.test(id) ? Math.abs((((u + Math.abs(v - N / 2) * 0.9) / N) * 30 + 60) % 1 - 0.5) : b; f = 0.84 + b * 0.18 + w * 0.2 * fine; h += w * 0.012 * fine; if (id === 'feather' && Math.abs(x + y - M) < 1.6 * S * 1.5) { f *= 0.8; h += 0.02 } break }
      case 'seed': f = 0.84 + long(x, y) * 0.24 + grit(x, y) * 0.1; h -= seam * 0.02; break
      default: { const g = grit(x, y); f = 0.95 + cloud(x, y) * 0.08 - step(0.74, 0.95, g) * 0.16; if (id === 'snowball') { f = 0.94 + g * 0.1; h += blot(x, y) * 0.03; z = 0.3 } }
    }
    t.set(i, col, f); t.h[i] = h; t.s[i] = clamp(z)
  })
  t.relief = 0.85; t.cavity = 0.8
  return t.finish()
}
const sat = (c: RGB) => { const a = Math.max(...c), b = Math.min(...c); return a ? (a - b) / a : 0 }
