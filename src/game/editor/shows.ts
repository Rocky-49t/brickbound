import { Rng } from '../../engine/gen/noise'
import { B } from '../../content/blocks'
import { EXAMPLES as FLAGS } from '../../content/flags'
import type { Meta } from '../../net/codec'
import { EAST, NORTH, RED, SOUTH, UP, WEST } from './arming'
import { Model } from './assets'
import { Bench, type Preset } from './bench'

// Everything there is, side by side, to look at and to try. Four places, so that a small computer can cope with each of them.
const G = 'Exhibitions' as const
/** A drawing on a board of its own, with the space it takes. */
interface Item { p: Preset; m: Model; lo: [number, number, number]; hi: [number, number, number] }
const cell = (k: number) => [(k % 1024) - 512, Math.floor(k / 1048576) - 512, (Math.floor(k / 1024) % 1024) - 512] as const
function item(p: Preset, seed: number): Item {
  const m = new Model(), q = new Bench(m, new Rng(seed * 7919 + 13), seed); if (p.up) q.shifted(0, p.up, 0, p.draw); else p.draw(q); q.done()
  const lo: Item['lo'] = [1e9, 1e9, 1e9], hi: Item['hi'] = [-1e9, -1e9, -1e9]; for (const [k, s] of m.m) if (s) cell(k).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v) }); return { p, m, lo, hi }
}
/** Copies it to another place, with everything that is written about its blocks. A helm without a name gets that of what it steers. */
function copy(b: Bench, q: Item, x: number, z: number) {
  const D = z * 1024 + x, shift = (n: Meta): Meta => (n.links ? { ...n, links: n.links.map((l) => l + D) } : n)
  for (const [k, s] of q.m.m) b.m.m.set(k + D, s); for (const [k, n] of q.m.notes) b.m.notes.set(k + D, shift(n))
  for (const [k, s] of q.m.m) if (s >> 6 === B.helm >> 6 && !q.m.notes.get(k)?.cfg?.name) { const n = b.m.notes.get(k + D); b.m.notes.set(k + D, { ...n, cfg: { ...n?.cfg, name: q.p.name } }) }
}
const lines = (t: string) => { const out = ['']; for (const w of t.split(' ')) { if ((out.at(-1) + ' ' + w).trim().length > 16) out.push(w); else out[out.length - 1] = (out.at(-1) + ' ' + w).trim() } return out.join('\n') }
const wide = (q: Item) => q.hi[0] - q.lo[0] + 1, deep = (q: Item) => q.hi[2] - q.lo[2] + 1

export function shows(all: Preset[]): Preset[] {
  const of = (b: Bench, name: string, i: number) => { const p = all.find((q) => q.name === name); if (!p) throw new Error('Nothing is called ' + name); return item(p, (b.seed + i * 3) % 10) }
  /** Puts things next to each other, all with their fronts on one line, each on gravel and with its name beside it. Says where the row ends. */
  const row = (b: Bench, names: string[], x: number, z: number, gap: number, o: { ground?: string } = {}) => {
    let far = z; const l: { x: number; q: Item }[] = []
    names.forEach((name, i) => {
      const q = of(b, name, i), w = wide(q), d = deep(q); x += gap; if (q.lo[1] >= 0) b.box(x - 1, -1, z - 1, x + w, -1, z + d, o.ground ?? 'gravel'); copy(b, q, x - q.lo[0], z - q.lo[2])
      b.post(x - 2, 0, z - 2, NORTH, lines(name)); l.push({ x, q }); x += w; far = Math.max(far, z + d)
    }); return { x: x + gap, far, l }
  }
  const lights = (b: Bench, x0: number, x1: number, z: number, step = 16) => { for (let x = x0; x <= x1; x += step) { b.box(x, 0, z, x, 2, z, 'steel_fence'); b.put(x, 3, z, 'lantern') } }
  const banner = (b: Bench, x: number, z: number, text: string) => { for (const s of [-3, 3]) { b.box(x + s, 0, z, x + s, 4, z, 'riveted'); b.flag(x + s, 5, z, FLAGS[(b.seed + s + 9) % FLAGS.length], 0) } b.box(x - 2, 4, z, x + 2, 4, z, 'enamel_navy'); b.box(x - 2, 3, z, x + 2, 3, z, 'steel_fence'); b.sign(x, 4, z - 1, NORTH, text); b.sign(x, 4, z + 1, SOUTH, text) }
  return [
    {
      name: 'Exhibition: on land', group: G, goes: true, text: 'Seven vehicles in a row, two trains and the railway loop. In front of them lie five lanes to try things out on: slabs, a hill, steps for the off-roaders, a ramp to jump, and a wall. It wants flat ground, 115 blocks wide and 130 long.',
      draw(b) {
        const r = row(b, ['Roadster', 'Family car', 'Off-roader', 'Lorry with a tail lift', 'Truck and trailer', 'Farm cart', 'Bulldozer and tunnel borer'], 0, 0, 5), W = r.x
        // ---- the road, and the lanes that lead away from it
        b.box(0, -1, -12, W, -1, -4, 'asphalt'); for (let x = 2; x < W; x += 4) b.box(x, -1, -8, x + 1, -1, -8, 'enamel_white'); banner(b, W >> 1, -13, 'Exhibition\non land')
        const lane = (i: number, text: string, f: (x: number) => void) => { const x = 4 + i * 16; b.box(x, -1, -52, x + 8, -1, -13, 'asphalt'); for (const e of [x, x + 8]) b.box(e, -1, -52, e, -1, -13, (_, __, z) => (Math.floor(z / 2) & 1 ? 'enamel_white' : 'enamel_red')); b.post(x - 1, 0, -13, SOUTH, text); f(x + 1) }
        lane(0, 'Slabs: any car\nrolls over them', (x) => { for (const z of [-20, -24, -28]) b.box(x, 0, z - 1, x + 6, 0, z, 'smooth_stone_slab'); b.box(x, 0, -44, x + 6, 0, -36, 'smooth_stone_slab') })
        lane(1, 'A hill of slopes', (x) => { for (let i = 0; i < 5; i++) { b.box(x, 0, -18 - i, x + 6, i, -18 - i, (_, y) => (y === i ? ['smooth_stone_slope', 2] : 'smooth_stone')); b.box(x, 0, -36 + i, x + 6, i, -36 + i, (_, y) => (y === i ? ['smooth_stone_slope', 0] : 'smooth_stone')) } b.box(x, 0, -31, x + 6, 4, -23, 'smooth_stone') })
        lane(2, 'Steps of a block:\nfor off-roaders', (x) => { for (let i = 0; i < 4; i++) { b.box(x, 0, -21 - i * 4, x + 6, i, -18 - i * 4, 'grass'); b.box(x, 0, -48 + i * 4, x + 6, i, -45 + i * 4, 'grass') } for (const [a, z] of [[1, -40], [4, -24], [2, -31]]) b.put(x + a, z === -40 ? 2 : z === -24 ? 2 : 4, z, 'cobble') })
        lane(3, 'Fast over the ramp,\nand mind the gap', (x) => { for (let i = 0; i < 4; i++) b.box(x, 0, -24 - i, x + 6, i, -24 - i, (_, y) => (y === i ? ['steel_slope', 2] : 'steel')); for (let i = 0; i < 4; i++) b.box(x, 0, -46 + i, x + 6, i, -46 + i, (_, y) => (y === i ? ['steel_slope', 0] : 'steel')); b.box(x, 0, -42, x + 6, 3, -40, 'steel'); for (const z of [-30, -33, -36]) b.box(x + 1, 0, z, x + 5, 0, z, 'hay', 1) })
        lane(4, 'A wall. It does not\ngive way, bricks do', (x) => { b.box(x, 0, -50, x + 2, 3, -49, 'brick'); b.box(x + 3, 0, -50, x + 6, 3, -49, 'obsidian'); for (let i = 0; i < 6; i++) b.put(x + i, 0, -44, 'crate') })
        // ---- behind the row: a road, the loop, and the two trains beside each other on their own tracks
        const z1 = r.far + 6; b.box(0, -1, z1 - 4, W, -1, z1 - 2, 'path'); const loop = of(b, 'Railway loop', 2); copy(b, loop, 4 - loop.lo[0], z1 + 2 - loop.lo[2]); b.post(2, 0, z1, NORTH, 'Railway loop')
        let x = W + 3; for (const [i, name] of ['Steam train', 'Railcar'].entries()) { const q = of(b, name, 5 + i); copy(b, q, x - q.lo[0], -30 - q.lo[2]); b.post(x - 1, 0, -13, WEST, name); x += wide(q) + 5 }
        lights(b, 0, W, -13); lights(b, 8, W, z1 - 1)
      },
    },
    {
      name: 'Exhibition: in the air', group: G, goes: true, text: 'An airfield. Five planes stand in a row with nothing in front of them but the runway, which lights up at dusk. Behind them stand the helicopters, the moon rocket, the balloon and the airship, which need no runway. Somebody can watch the radar in the tower. It wants flat ground, 210 blocks wide and 130 long.',
      draw(b) {
        const a = row(b, ['Propeller plane', 'Fighter', 'Jet', 'Bomber', 'Cargo plane'], 0, 0, 5), c = row(b, ['Transport helicopter', 'Attack helicopter', 'Moon rocket', 'Balloon with a basket', 'Airship'], 0, a.far + 14, 8), W = a.x, z0 = -48, z1 = z0 + 16
        // ---- the runway across the front, and a way to each of its ends. Its lights lie flat in the ground, where no wing can touch them
        b.box(-4, -1, z0, W + 4, -1, z1, (x, _, z) => (z === z0 || z === z1 || (z === z0 + 8 && (x & 7) < 4) || ((x < 4 || x > W - 4) && z & 1 && x !== -4 && x !== W + 4) ? 'enamel_white' : 'asphalt')); b.box(0, -1, -11, W, -1, -4, 'asphalt'); for (const x of [0, W - 12]) b.box(x, -1, z1 + 1, x + 12, -1, -12, 'asphalt'); for (let x = 2; x < W; x += 3) b.put(x, -1, -8, 'enamel_yellow')
        const lamps: [number, number, number][] = []; for (let x = -4; x <= W + 4; x += 8) for (const z of [z0 - 1, z1 + 1]) lamps.push(b.put(x, -1, z, 'lamp_off'))
        // ---- the tower, with a radar on its roof and its picture inside
        const X = c.x + 14, Z = a.far + 14; b.box(X, -1, Z, X + 6, -1, Z + 6, 'concrete'); b.walls(X + 1, 0, Z + 1, X + 5, 10, Z + 5, 'concrete'); b.box(X, 11, Z, X + 6, 11, Z + 6, 'riveted'); b.walls(X, 12, Z, X + 6, 14, Z + 6, (x, y, z) => ((x === X || x === X + 6) && (z === Z || z === Z + 6) ? 'steel' : y === 12 ? 'enamel_white' : 'glass_smoke')); b.box(X, 15, Z, X + 6, 15, Z + 6, 'riveted'); b.air(X + 1, 12, Z + 1, X + 5, 14, Z + 5); b.box(X + 2, 0, Z + 2, X + 4, 10, Z + 4, 'air')
        b.box(X + 3, 0, Z + 4, X + 3, 11, Z + 4, 'ladder', 0); b.door(X + 3, 0, Z + 1, 'steel', 0); b.sign(X + 3, 2, Z, NORTH, 'Tower'); b.put(X + 3, 9, Z + 2, 'hand_lantern', 5)
        const dish = b.put(X + 3, 16, Z + 3, 'radar', UP); b.box(X + 1, 16, Z + 1, X + 2, 16, Z + 5, 'solar_panel'); b.battery(X + 3, 15, Z + 3); b.box(X + 2, 12, Z + 1, X + 4, 13, Z + 1, 'screen', 0); b.link(dish, [X + 2, 12, Z + 1]); b.put(X + 3, 12, Z + 3, 'seat', 0); b.put(X + 5, 12, Z + 1, 'gauge', SOUTH, { look: 'bar', label: 'Something near' }); b.link(dish, [X + 5, 12, Z + 1]); b.put(X + 1, 14, Z + 5, 'hand_lantern', 1)
        const glow = b.put(X + 5, 16, Z + 5, 'headlight', UP | RED), dusk = b.put(X + 5, 16, Z + 1, 'sensor', UP, { what: 'dark' }); b.link(dusk, [...lamps, glow])
        // ---- a flag that shows the wind, and names
        b.box(X + 12, 0, Z, X + 12, 5, Z, 'steel_fence'); b.flag(X + 12, 6, Z, FLAGS[(b.seed * 3 + 1) % FLAGS.length], 4); banner(b, W >> 1, a.far + 6, 'Exhibition\nin the air'); lights(b, 2, W, a.far + 8, 24)
      },
    },
    {
      name: 'Exhibition: in the harbor', group: G, goes: true, text: 'Eight ships and boats at their berths, from the rowboat to the warship, with water in front of them to leave by, a deep trench below the submarine, the crane on the quay, and a light that turns at night. Place it on flat ground, or on the sea with a way out. It is 215 blocks wide and 125 long.',
      draw(b) {
        const names = ['Rowboat', 'Motorboat', 'Seaplane', 'Torpedo boat', 'Sailing brig', 'Steamship', 'Submarine', 'Warship'], l = names.map((n, i) => of(b, n, i)), gap = 9, W = l.reduce((a, q) => a + wide(q) + gap, gap), N = -94, DEEP = -9
        // ---- the basin: sand at the bottom, a wall around it, and the quay with its bollards
        b.box(-1, DEEP, N - 1, W, -1, 1, (x, y, z) => (x === -1 || x === W || z === N - 1 || z === 1 ? 'stone_brick' : y === DEEP ? 'sand' : 'water')); b.box(-1, -1, 2, W, -1, 12, (_, __, z) => (z === 2 ? 'enamel_yellow' : 'smooth_stone'))
        let x = gap; l.forEach((q, i) => {
          const w = wide(q); if (names[i] === 'Submarine') { b.box(x - 4, DEEP - 6, -60, x + w + 3, DEEP, -1, (X, y, z) => (X === x - 4 || X === x + w + 3 || z === -60 || z === -1 || y === DEEP - 6 ? (y === DEEP ? 'sand' : 'gravel') : 'water')) }
          copy(b, q, x - q.lo[0], -1 - q.hi[2]); b.post(x + (w >> 1), 0, 4, SOUTH, lines(names[i]))
          // a jetty beside it, with posts to tie up to
          const L = Math.min(34, deep(q)), J = x + w + 3; b.box(J, -1, -L, J + 1, -1, 0, 'pine_planks'); for (let z = -L; z <= 0; z += 8) for (const s of [0, 1]) b.box(J + s, DEEP + 1, z, J + s, -2, z, 'pine_log'); for (const s of [0, 1]) b.put(J + s, 0, -L, 'pine_planks_fence'); b.put(J, 1, -L, 'lantern'); x += w + gap
        })
        // ---- the crane stands with its feet on the quay
        const crane = of(b, 'Harbor crane', 3); copy(b, crane, W + 2 - crane.lo[0], 2); b.post(W + 1, 0, 4, SOUTH, 'Harbor crane')
        // ---- a light that turns from dusk till dawn
        const X = 3, Z = 9; for (let y = 0; y < 9; y++) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const e = Math.hypot(a, c); if (e < 2.4 && (e > 1.2 || y === 8)) b.put(X + a, y, Z + c, y % 4 < 2 ? 'enamel_white' : 'enamel_red') } b.door(X, 0, Z + 2, 'oak', 2); b.air(X, 0, Z + 1, X, 1, Z + 1)
        const turn = b.put(X, 9, Z, 'hub', UP, { speed: 12 }), beam = b.put(X, 10, Z - 1, 'headlight', NORTH), back = b.put(X, 10, Z + 1, 'headlight', SOUTH); b.put(X, 10, Z, 'brass'); b.glue([X, 10, Z - 1, X, 10, Z + 1]); for (const [a, c] of [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]]) { b.put(X + a, 9, Z + c, 'enamel_white'); b.box(X + a, 10, Z + c, X + a, 11, Z + c, 'steel_fence') } b.box(X - 2, 12, Z - 2, X + 2, 12, Z + 2, (a, _, c) => (Math.hypot(a - X, c - Z) < 2.4 ? 'enamel_red' : null)); b.put(X, 13, Z, 'enamel_red_slab')
        b.battery(X, 8, Z); b.put(X + 1, 13, Z, 'solar_panel'); const dusk = b.put(X - 1, 13, Z, 'sensor', UP, { what: 'dark' }); b.link(dusk, [turn, beam, back]); banner(b, W >> 1, 11, 'Exhibition\nin the harbor'); lights(b, 12, W, 12)
      },
    },
    {
      name: 'Exhibition: works and weapons', group: G, goes: true, text: 'Everything that is armed and stands on land has a firing range in front of it, with targets at 20, 40 and 60 blocks and one that moves. Behind it come the doors, gates, mills and lifts, and then the farm, the ammunition works, the sawmill and the enrichment plant, all at work. It wants flat ground, 155 blocks wide and 160 long.',
      draw(b) {
        const a = row(b, ['Fort cannon and towed gun', 'Watchtower turret', 'Missile battery', 'Tank', 'Armed off-roader', 'Rocket truck'], 0, 0, 7), c = row(b, ['Automatic glass door', 'Secret bookshelf', 'Vault', 'Elevator', 'Drawbridge gate', 'Garage', 'Working windmill', 'Water mill and power station'], 0, a.far + 12, 5), d = row(b, ['Automatic farm', 'Ammunition works', 'Tree farm and sawmill', 'Enrichment plant'], 0, c.far + 12, 6), W = Math.max(a.x, c.x, d.x)
        for (const z of [a.far + 5, c.far + 5]) { b.box(0, -1, z - 2, W, -1, z + 2, 'path'); lights(b, 2, W, z + 3) } banner(b, W >> 1, a.far + 3, 'Exhibition: works\nand weapons')
        // ---- the range: three lines of targets, each of a harder stuff than the one before, and a bank of earth behind them
        const Z = (n: number) => -6 - n; for (const n of [20, 40, 60]) { b.box(0, -1, Z(n) + 2, W, -1, Z(n) + 2, 'enamel_white'); for (const x of [2, W - 3]) b.post(x, 0, Z(n) + 3, SOUTH, `${n} blocks`) }
        for (let i = 0, x = 6; x < W - 10; i++, x += 13) {
          b.box(x, 0, Z(20), x + 4, 3, Z(20), (X, y) => (Math.hypot(X - x - 2, y - 1.5) < 0.9 ? 'enamel_red' : Math.hypot(X - x - 2, y - 1.5) < 1.9 ? 'enamel_white' : 'hay'))
          if (i % 2) { b.walls(x, 0, Z(40) - 4, x + 5, 3, Z(40), 'brick'); b.box(x, 4, Z(40) - 4, x + 5, 4, Z(40), 'oak_planks'); b.air(x + 2, 0, Z(40), x + 3, 2, Z(40)) } else b.box(x, 0, Z(40) - 3, x + 5, 2, Z(40), (X, y, z) => (y < 2 || ((X + z) & 1) ? 'crate' : null))
          b.box(x, 0, Z(60) - 2, x + 5, 3, Z(60), (_, y) => (i % 3 === 0 ? 'concrete' : i % 3 === 1 ? 'riveted' : y < 3 ? 'stone_brick' : 'stone_brick_slab'))
        }
        for (let i = 0; i < 4; i++) b.box(0, i, Z(60) - 14 + i, W, i, Z(60) - 6 - i, 'dirt')
        // a board that runs to and fro: the end of each way starts the way back
        const x = W >> 1, go = b.put(x, 0, Z(28), 'slider', EAST, { to: 12, speed: 4 }), flip = b.logic(x - 2, 0, Z(28), 'toggle', {}, UP, NORTH), wait = b.logic(x - 4, 0, Z(28), 'timer', { t: 5 }, UP, NORTH), on = b.put(3, 0, -4, 'lever', UP); b.box(x + 1, 0, Z(28), x + 1, 3, Z(28), 'enamel_orange'); b.box(x + 2, 1, Z(28), x + 3, 3, Z(28), 'enamel_orange'); b.glue([x + 1, 0, Z(28), x + 3, 3, Z(28)]); b.battery(x, 0, Z(28) - 1); b.link(on, wait); b.link(wait, flip); b.link(flip, go); b.post(5, 0, -4, SOUTH, 'Lever: the target\nthat moves')
      },
    },
  ]
}
