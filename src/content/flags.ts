import { deflateSync, inflateSync } from 'fflate'
import { CLOTH, ENAMEL, woolOf } from './blocks'

// Flags: a picture of 30 × 20 pixels in the 16 cloth colours and up to 48 mixed ones, in three sizes, wide or tall.
// The whole design is part of the item's name, so flags stack, drop, trade hands and are saved like anything else.
export const FW = 30, FH = 20, CELLS = FW * FH
export const COLORS = CLOTH.map(([k, name]) => ({ key: k, name, hex: k === 'white' ? '#f2efe8' : k === 'black' ? '#26282f' : ENAMEL.find((e) => e[0] === k)![2] }))
export const SIZES = [{ key: 's', name: 'Small', w: 1.5, wool: 1 }, { key: 'm', name: 'Medium', w: 3, wool: 3 }, { key: 'l', name: 'Large', w: 6, wool: 6 }] as const
/** A picture row by row, `tall` ones 20 wide and 30 high. Numbers from 16 on stand for the mixed colours in `own` (0xrrggbb). */
export interface Picture { tall: boolean; px: Uint8Array; own?: number[] }
export interface Flag extends Picture { size: 0 | 1 | 2 }
/** Mixed colours one flag can have. */
export const MIXED = 48
export const width = (f: { tall: boolean }) => (f.tall ? FH : FW), height = (f: { tall: boolean }) => (f.tall ? FW : FH)

const url = (d: Uint8Array) => btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
/** Only the picture, as designs are saved for other games. */
export function packDesign(p: Picture) {
  const f = tidy(p)
  if (f.own?.length) return (f.tall ? 'T' : 'W') + url(deflateSync(Uint8Array.from([f.own.length, ...f.own.flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255]), ...f.px]), { level: 9 }))
  const b = new Uint8Array(CELLS / 2)
  for (let i = 0; i < CELLS; i++) b[i >> 1] |= (f.px[i] & 15) << (i & 1 ? 4 : 0)
  return (f.tall ? 't' : 'w') + url(deflateSync(b, { level: 9 }))
}
export function readDesign(s: string): Picture | null {
  try {
    if (/^[TW][\w-]{2,1400}$/.test(s)) {
      const b = inflateSync(raw(s.slice(1)), { out: new Uint8Array(1 + MIXED * 3 + CELLS) }), n = b[0], at = 1 + n * 3
      if (!n || n > MIXED || b.length !== at + CELLS) return null
      const px = b.slice(at); if (px.some((v) => v >= 16 + n)) return null
      return { tall: s[0] === 'T', px, own: Array.from({ length: n }, (_, i) => (b[1 + i * 3] << 16) | (b[2 + i * 3] << 8) | b[3 + i * 3]) }
    }
    if (!/^[wt][\w-]{2,500}$/.test(s)) return null
    const b = inflateSync(raw(s.slice(1)), { out: new Uint8Array(CELLS / 2) })
    if (b.length !== CELLS / 2) return null
    return { tall: s[0] === 't', px: Uint8Array.from({ length: CELLS }, (_, i) => (b[i >> 1] >> (i & 1 ? 4 : 0)) & 15) }
  } catch { return null }
}
export const flagId = (f: Flag) => 'flag:' + SIZES[f.size].key + packDesign(f)
const known = new Map<string, Flag | null>()
export function readFlag(id: string): Flag | null {
  let f = known.get(id)
  if (f !== undefined) return f
  const size = 'sml'.indexOf(id[5]), d = id.startsWith('flag:') && size >= 0 ? readDesign(id.slice(6)) : null
  f = d ? { size: size as 0, ...d } : null
  if (known.size > 600) known.clear()
  known.set(id, f)
  return f
}
/** Wool for the cloth, a stick for the pole, and one dye for every colour in the picture. Undyed wool is white already, and mixed colours take the dye they look most like. */
export function flagCost(f: Flag): [string, number][] {
  const used = new Set([...new Set(f.px)].map((i) => (i < 16 ? i : dyeOf(f.own![i - 16])))); used.delete(0)
  return [['#wool', SIZES[f.size].wool], ['stick', f.size + 1], ...[...used].sort((a, b) => a - b).map((c) => ['dye_' + COLORS[c].key, f.size === 2 ? 2 : 1] as [string, number])]
}
export const flagWools = CLOTH.map((c) => woolOf(c[0]))

const rgb = COLORS.map((c) => [1, 3, 5].map((i) => parseInt(c.hex.slice(i, i + 2), 16)))
const split = (c: number) => [c >> 16, (c >> 8) & 255, c & 255]
const colorsOf = (f: Picture) => (f.own?.length ? [...rgb, ...f.own.map(split)] : rgb)
/** RGBA pixels, top row first: exactly the colours that were painted. */
export function flagPixels(f: Picture): Uint8ClampedArray<ArrayBuffer> {
  const d = new Uint8ClampedArray(CELLS * 4), all = colorsOf(f)
  for (let i = 0; i < CELLS; i++) { const c = all[f.px[i]] ?? rgb[0]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255 }
  return d
}
const near = new Map<number, number>()
/** The dye a mixed colour looks most like. */
function dyeOf(c: number): number {
  let b = near.get(c)
  if (b === undefined) { const q = split(c); let bd = Infinity; b = 0; rgb.forEach((r, i) => { const d = (r[0] - q[0]) ** 2 * 0.5 + (r[1] - q[1]) ** 2 + (r[2] - q[2]) ** 2 * 0.35; if (d < bd) { bd = d; b = i } }); if (near.size > 2000) near.clear(); near.set(c, b) }
  return b
}
/** A colour to paint with: the number of a cloth colour, or a mixed one as 0x1rrggbb. */
export type Ink = number
export const mixed = (hex: string): Ink => { const c = parseInt(hex.slice(1), 16), i = rgb.findIndex((r) => ((r[0] << 16) | (r[1] << 8) | r[2]) === c); return i >= 0 ? i : 0x1000000 | c }
export const inkHex = (k: Ink) => (k < 16 ? COLORS[k].hex : '#' + (k & 0xffffff).toString(16).padStart(6, '0'))
export const inkAt = (f: Picture, i: number): Ink => (f.px[i] < 16 ? f.px[i] : 0x1000000 | f.own![f.px[i] - 16])
/** Drops mixed colours that are no longer anywhere in the picture. */
function tidy<T extends Picture>(f: T): T {
  if (!f.own?.length) return f
  const used = [...new Set(f.px)].filter((v) => v > 15).sort((a, b) => a - b), to = new Map(used.map((v, i) => [v, 16 + i]))
  return { ...f, px: f.px.map((v) => to.get(v) ?? v), own: used.map((v) => f.own![v - 16]) }
}
/** A copy of a picture that can be painted on with a colour, and the number that colour has in it. Null when it has too many mixed colours already. */
export function dip<T extends Picture>(f: T, k: Ink): { f: T; n: number } | null {
  if (k < 16) return { f: { ...f, px: f.px.slice() }, n: k }
  const c = k & 0xffffff, at = f.own?.indexOf(c) ?? -1
  if (at >= 0) return { f: { ...f, px: f.px.slice() }, n: 16 + at }
  const g = (f.own?.length ?? 0) < MIXED ? { ...f, px: f.px.slice() } : tidy(f), own = g.own ?? []
  return own.length < MIXED ? { f: { ...g, own: [...own, c] }, n: 16 + own.length } : null
}
/** A flag on a stick, `n` × `n`, for hands, slots and piles on the ground. With 32 the whole picture fits, pixel by pixel. */
export function flagSprite(id: string, n: 16 | 32 = 16): Uint8Array {
  const d = new Uint8Array(n * n * 4), f = readFlag(id), k = n / 16, set = (x: number, y: number, c: number[], v = 1) => { const i = (y * n + x) * 4; d[i] = c[0] * v; d[i + 1] = c[1] * v; d[i + 2] = c[2] * v; d[i + 3] = 255 }
  for (let y = 0; y < n; y++) for (let x = 0; x < k; x++) set(2 - k + x, y, [145, 108, 62], ((y / k) | 0) & 1 ? 0.9 : 1.1)
  if (!f) return d
  const w = width(f), h = height(f), W = n === 32 ? w : f.tall ? 9 : 13, H = n === 32 ? h : f.tall ? 13 : 9, all = colorsOf(f)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(2 + x, 1 + y, all[f.px[Math.floor((y + 0.5) / H * h) * w + Math.floor((x + 0.5) / W * w)]] ?? rgb[0])
  return d
}

// ------------------------------------------------------------ patterns that can be laid over each other
/** `x` and `y` in pixels from the top left, `w` and `h` the size of the cloth. */
export interface Pattern { key: string; name: string; f: (x: number, y: number, w: number, h: number) => boolean }
const P = (key: string, name: string, f: Pattern['f']): Pattern => ({ key, name, f })
const c = (v: number, n: number) => v + 0.5 - n / 2
export const PATTERNS: Pattern[] = [
  P('all', 'Whole cloth', () => true),
  P('top', 'Top third', (_, y, _w, h) => y < h / 3), P('mid', 'Middle band', (_, y, _w, h) => y >= Math.floor(h / 3) && y < Math.ceil((h * 2) / 3)), P('low', 'Bottom third', (_, y, _w, h) => y >= (h * 2) / 3),
  P('left', 'Left third', (x, _, w) => x < w / 3), P('pillar', 'Upright band', (x, _, w) => x >= Math.floor(w / 3) && x < Math.ceil((w * 2) / 3)), P('right', 'Right third', (x, _, w) => x >= (w * 2) / 3),
  P('upper', 'Upper half', (_, y, _w, h) => y < h / 2), P('half', 'Left half', (x, _, w) => x < w / 2),
  P('slash', 'Lower corner half', (x, y, w, h) => (x + 0.5) / w + 1 - (y + 0.5) / h < 1), P('back', 'Upper corner half', (x, y, w, h) => (x + 0.5) / w + (y + 0.5) / h < 1),
  P('stripes', 'Stripes', (_, y) => (y >> 1) % 2 === 0), P('bars', 'Upright stripes', (x) => (x >> 1) % 2 === 0), P('candy', 'Slanted stripes', (x, y) => (((x + y) / 4) | 0) % 2 === 0),
  P('cross', 'Cross', (x, y, w, h) => Math.abs(c(x, w)) < 2 || Math.abs(c(y, h)) < 2), P('nordic', 'Long cross', (x, y, w, h) => (w > h ? Math.abs(x - 9.5) < 2 || Math.abs(c(y, h)) < 2 : Math.abs(y - 9.5) < 2 || Math.abs(c(x, w)) < 2)),
  P('saltire', 'Slanted cross', (x, y, w, h) => { const u = c(x, w) / w, v = c(y, h) / h; return Math.min(Math.abs(u - v), Math.abs(u + v)) < 0.085 }),
  P('band', 'Slanted band', (x, y, w, h) => Math.abs(c(x, w) / w + c(y, h) / h) < 0.14), P('sash', 'Slanted band, other way', (x, y, w, h) => Math.abs(c(x, w) / w - c(y, h) / h) < 0.14),
  P('border', 'Border', (x, y, w, h) => Math.min(x, y, w - 1 - x, h - 1 - y) < 2), P('inner', 'Inner line', (x, y, w, h) => Math.min(x, y, w - 1 - x, h - 1 - y) === 3),
  P('canton', 'Corner', (x, y, w, h) => x < w * 0.45 && y < h / 2), P('corners', 'Four corners', (x, y, w, h) => Math.min(x, w - 1 - x) < 5 && Math.min(y, h - 1 - y) < 5),
  P('wedge', 'Wedge', (x, y, w, h) => (w > h ? (x + 0.5) / w < 0.45 * (1 - Math.abs(c(y, h)) / (h / 2)) + 0.02 : (y + 0.5) / h < 0.45 * (1 - Math.abs(c(x, w)) / (w / 2)) + 0.02)),
  P('peak', 'Mountain', (x, y, w, h) => (h - y - 0.5) / h < 0.72 * (1 - Math.abs(c(x, w)) / (w / 2))), P('chevron', 'Arrowhead', (x, y, w, h) => { const q = w > h ? x - 5 + Math.abs(c(y, h)) : y - 5 + Math.abs(c(x, w)); return q > 3 && q < 9 }),
  P('diamond', 'Diamond', (x, y, w, h) => Math.abs(c(x, w)) / w + Math.abs(c(y, h)) / h < 0.42), P('disc', 'Disc', (x, y, w, h) => Math.hypot(c(x, w), c(y, h)) < 6.3), P('ring', 'Ring', (x, y, w, h) => { const d = Math.hypot(c(x, w), c(y, h)); return d < 8.6 && d > 6.2 }),
  P('rays', 'Sunrays', (x, y, w, h) => Math.floor((Math.atan2(c(y, h), c(x, w)) / Math.PI + 1) * 8 + 0.5) % 2 === 0), P('checks', 'Checks', (x, y) => ((((x / 5) | 0) + ((y / 5) | 0)) & 1) === 0), P('grid', 'Small checks', (x, y) => ((x >> 1) + (y >> 1)) % 2 === 0),
  P('dots', 'Dots', (x, y) => { const i = x % 6, j = y % 5; return i > 1 && i < 4 && j > 1 && j < 4 }), P('waves', 'Waves', (x, y, _w, h) => y > h * 0.62 + Math.sin(x * 0.75) * 1.7), P('bricks', 'Bricks', (x, y) => y % 4 === 3 || (x + (((y / 4) | 0) & 1) * 4) % 8 === 7),
  P('fade', 'Fade down', (x, y, _w, h) => (y + 0.5) / h > ([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] + 0.5) / 16), P('rise', 'Fade up', (x, y, _w, h) => 1 - (y + 0.5) / h > ([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] + 0.5) / 16),
]
const G = (name: string, rows: string) => ({ name, rows: rows.split('/') })
/** Small pictures to stamp on, one colour each. */
export const SYMBOLS = [
  G('Star', '.....#...../.....#...../....###..../....###..../###########/.#########./..#######../...#####.../..#######../..###.###../.##.....##.'),
  G('Heart', '.###...###./#####.#####/###########/###########/###########/.#########./..#######../...#####.../....###..../.....#.....'),
  G('Crown', '#....#....#/##..###..##/###.###.###/###########/###########/###########/.........../###########'),
  G('Skull', '..#######../.#########./###########/###########/#...###...#/#...###...#/##.##.##.##/.####.####./..#######../..#.#.#.#../..#.#.#.#..'),
  G('Sword', '.........##/........###/.......###./......###../.....###.../#...###..../##.###...../.####....../..###....../.#####...../##..##.....'),
  G('Tree', '.....#...../....###..../...#####.../..#######../...#####.../..#######../.#########./..#######../.#########./###########/.....#...../.....#.....'),
  G('Moon', '....####.../..####...../.####....../.###......./###......../###......../###......../.###......./.####....../..####....#/....#####..'),
  G('Anchor', '....###..../....#.#..../....###..../.....#...../..#######../.....#...../.....#...../#....#....#/##...#...##/.##..#..##./..#######../....###....'),
  G('Bolt', '.....#####./....#####../...#####.../..#####..../.########../....####.../...###...../..###....../..##......./.##......../.#.........'),
  G('Paw', '..##...##../..##...##../##.......##/##..###..##/...#####.../..#######../.#########./.#########./..###.###..'),
  G('Flower', '....###..../...#####.../.##.###.##./####...####/####...####/.##.###.##./...#####.../....###..../.....#..#../.....###.../.....#.....'),
  G('Flame', '.....#...../.....##..../....###..../...#####.../..####.##../..###..##../.####..###./.###....##./.###....##./..###..##../...#####...'),
  G('Eye', '...#####.../.##.....##./##..###..##/#..#####..#/#..#####..#/##..###..##/.##.....##./...#####...'),
  G('Pickaxe', '..#######../.#########./##...#...##/#....#....#/.....#...../.....#...../.....#...../.....#...../.....#...../.....#...../.....#.....'),
  G('Brick', '#####.#####/#####.#####/#####.#####/.........../##.#####.##/##.#####.##/##.#####.##/.........../#####.#####/#####.#####/#####.#####'),
  G('Smile', '...#####.../.#########./.##.###.##./###.###.###/###########/###########/#.#######.#/##.#####.##/.##.....##./.#########./...#####...'),
]
export const blankFlag = (tall = false, color = 0) => ({ tall, px: new Uint8Array(CELLS).fill(color) })
/** A few to pick straight from the creative catalog. */
export const example = (tall: boolean, size: 0 | 1 | 2, base: number, layers: [string, number][], mark?: [number, number]): Flag => {
  const f: Flag = { size, ...blankFlag(tall, base) }, w = width(f), h = height(f)
  for (const [k, col] of layers) { const p = PATTERNS.find((q) => q.key === k)!; for (let i = 0; i < CELLS; i++) if (p.f(i % w, (i / w) | 0, w, h)) f.px[i] = col }
  if (mark) { const r = SYMBOLS[mark[0]].rows, X = (w - r[0].length) >> 1, Y = (h - r.length) >> 1; r.forEach((l, y) => [...l].forEach((q, x) => { if (q === '#') f.px[(Y + y) * w + X + x] = mark[1] })) }
  return f
}
export const EXAMPLES: Flag[] = [
  example(false, 0, 0, []), example(false, 1, 0, []), example(false, 2, 0, []),
  example(false, 1, 5, [['border', 7]], [14, 7]), example(false, 1, 12, [['nordic', 0]]), example(false, 1, 9, [['wedge', 7], ['inner', 7]]), example(false, 2, 13, [['rays', 14], ['disc', 7]]),
  example(true, 1, 3, [['border', 5]], [3, 0]), example(true, 1, 12, [['fade', 10]], [6, 7]), example(true, 1, 4, [['pillar', 9], ['border', 7]], [5, 0]), example(true, 2, 5, [['peak', 6], ['inner', 7]], [2, 7]),
]
