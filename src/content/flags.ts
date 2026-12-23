import { deflateSync, inflateSync } from 'fflate'
import { CLOTH, ENAMEL, woolOf } from './blocks'

// Flags: a picture of 30 × 20 pixels in the 16 cloth colours, in three sizes, wide or tall.
// The whole design is part of the item's name, so flags stack, drop, trade hands and are saved like anything else.
export const FW = 30, FH = 20, CELLS = FW * FH
export const COLORS = CLOTH.map(([k, name]) => ({ key: k, name, hex: k === 'white' ? '#f2efe8' : k === 'black' ? '#26282f' : ENAMEL.find((e) => e[0] === k)![2] }))
export const SIZES = [{ key: 's', name: 'Small', w: 1.5, wool: 1 }, { key: 'm', name: 'Medium', w: 3, wool: 3 }, { key: 'l', name: 'Large', w: 6, wool: 6 }] as const
/** Row by row, `tall` ones 20 wide and 30 high. */
export interface Flag { size: 0 | 1 | 2; tall: boolean; px: Uint8Array }
export const width = (f: { tall: boolean }) => (f.tall ? FH : FW), height = (f: { tall: boolean }) => (f.tall ? FW : FH)

const url = (d: Uint8Array) => btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
/** Only the picture, as designs are saved for other games. */
export function packDesign(f: { tall: boolean; px: Uint8Array }) {
  const b = new Uint8Array(CELLS / 2)
  for (let i = 0; i < CELLS; i++) b[i >> 1] |= (f.px[i] & 15) << (i & 1 ? 4 : 0)
  return (f.tall ? 't' : 'w') + url(deflateSync(b, { level: 9 }))
}
export function readDesign(s: string): { tall: boolean; px: Uint8Array } | null {
  try {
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
/** Wool for the cloth, a stick for the pole, and one dye for every colour in the picture. Undyed wool is white already. */
export function flagCost(f: Flag): [string, number][] {
  const used = new Set(f.px); used.delete(0)
  return [['#wool', SIZES[f.size].wool], ['stick', f.size + 1], ...[...used].sort((a, b) => a - b).map((c) => ['dye_' + COLORS[c].key, f.size === 2 ? 2 : 1] as [string, number])]
}
export const flagWools = CLOTH.map((c) => woolOf(c[0]))

const rgb = COLORS.map((c) => [1, 3, 5].map((i) => parseInt(c.hex.slice(i, i + 2), 16)))
/** RGBA pixels, top row first, with a hint of weave. */
export function flagPixels(f: { tall: boolean; px: Uint8Array }): Uint8ClampedArray<ArrayBuffer> {
  const w = width(f), d = new Uint8ClampedArray(CELLS * 4)
  for (let i = 0; i < CELLS; i++) { const x = i % w, y = (i / w) | 0, k = 0.965 + ((x + y) & 1) * 0.035, c = rgb[f.px[i]]; d[i * 4] = c[0] * k; d[i * 4 + 1] = c[1] * k; d[i * 4 + 2] = c[2] * k; d[i * 4 + 3] = 255 }
  return d
}
/** A small flag on a stick, 16 × 16, for hands and piles on the ground. */
export function flagSprite(id: string): Uint8Array {
  const d = new Uint8Array(1024), f = readFlag(id), set = (x: number, y: number, c: number[], k = 1) => { const i = (y * 16 + x) * 4; d[i] = c[0] * k; d[i + 1] = c[1] * k; d[i + 2] = c[2] * k; d[i + 3] = 255 }
  for (let y = 0; y < 16; y++) set(1, y, [145, 108, 62], y & 1 ? 0.9 : 1.1)
  if (!f) return d
  const W = f.tall ? 9 : 13, H = f.tall ? 13 : 9, w = width(f), h = height(f)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(2 + x, 1 + y, rgb[f.px[Math.floor((y + 0.5) / H * h) * w + Math.floor((x + 0.5) / W * w)]])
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
const example = (tall: boolean, size: 0 | 1 | 2, base: number, layers: [string, number][], mark?: [number, number]): Flag => {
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
