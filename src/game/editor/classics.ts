import { pinState } from '../../content/blocks'
import { COLORS, example } from '../../content/flags'
import type { At, Bench, Preset } from './bench'
import type { Cfg } from '../../net/codec'
import { dye } from './flyers'

// The vehicles that used to be there only to look at, now built so that they go. All of them face −z.
const UP = 2, DOWN = 3, EAST = 0, WEST = 1, SOUTH = 4, NORTH = 5, AMBER = 16, RED = 32
const WOODS: [string, string][] = [['oak_planks', 'walnut_planks'], ['pine_planks', 'walnut_planks'], ['birch_planks', 'walnut_planks'], ['maple_planks', 'walnut_planks']]
const FAMILY: [string, string][] = [['blue', 'silver'], ['forest', 'cream'], ['maroon', 'silver'], ['silver', 'charcoal'], ['tan', 'umber'], ['sky', 'white'], ['yellow', 'black']]
const FREIGHT: [string, string][] = [['red', 'cream'], ['navy', 'white'], ['forest', 'cream'], ['orange', 'white'], ['teal', 'white']]
const LINES: [string, string, string][] = [['maroon', 'cream', 'black'], ['forest', 'cream', 'black'], ['navy', 'silver', 'charcoal'], ['rust', 'cream', 'umber']]
const STRIPES: [string, string][] = [['red', 'white'], ['blue', 'yellow'], ['orange', 'white'], ['lime', 'white'], ['purple', 'yellow'], ['cyan', 'white']]
const hue = (k: string) => Math.max(0, COLORS.findIndex((c) => c.key === k))
const cloth = (k: string) => (k === 'white' ? 'carpet' : `wool_${k}`)
const wheel = (b: Bench, x: number, y: number, z: number, side: number, cfg: Cfg = {}) => b.put(x, y, z, 'wheel', side < 0 ? 1 : 3, Object.keys(cfg).length ? cfg : undefined)
/** A logic block underneath something, where nobody sees it. */
const below = (b: Bench, x: number, y: number, z: number, fn: string, more: Cfg = {}) => b.logic(x, y, z, fn, more, DOWN, NORTH)

export const CLASSICS: Preset[] = [
  {
    name: 'Rowboat', group: 'Working vehicles', text: 'For one or two. Take a seat and hold the key for ahead: you turn the cranks beside you, and the oars dip in. With somebody in the other seat it goes faster. 1 lights the lantern, 2 lets the anchor down, 3 weighs it.',
    draw(b) {
      const [W, D] = b.r.pick(WOODS), E = `enamel_${b.r.pick(['white', 'red', 'teal', 'yellow', 'navy'])}`
      // the hull: a flat floor, slanting sides, a pointed bow
      b.box(-1, -1, 1, 1, -1, 7, W); for (const x of [-1, 0, 1]) b.put(x, -1, 0, W + '_slope', 4); for (const s of [-1, 1]) { b.box(s * 2, -1, 1, s * 2, -1, 7, W + '_slope', (s < 0 ? 3 : 1) | 4); b.box(s * 2, 0, 1, s * 2, 0, 7, E); b.put(s, 0, 0, E); b.put(s, 0, 8, E) } b.put(0, 0, -1, E + '_slope', 4); b.put(0, 0, 0, D); b.put(0, 0, 8, D); b.box(-1, -1, 8, 1, -1, 8, W + '_slope', 6)
      // two rowers, each between two cranks, and an oar on a hub on either side
      const seats = [5, 2].map((z, i) => b.put(0, 0, z, 'seat', 2, { role: i ? 'passenger' : 'driver' }))
      for (const s of [-1, 1]) for (const z of [5, 2]) {
        b.put(s, 0, z, 'crank', s < 0 ? EAST : WEST); b.put(s * 2, 0, z, 'hub', s < 0 ? WEST : EAST)
        const X = (a: number, c: number) => (s < 0 ? [16 - c, 16 - a] : [a, c]) as [number, number], pole = (x: number, y: number, ...l: [number, number, number, number][]) => b.small(s * x, y, z, ...l.map(([x0, y0, x1, y1]) => { const [p, q] = X(x0, x1); return [D, 2, p, y0, 6, q, y1, 10] as [string, number, number, number, number, number, number, number] }))
        pole(3, 0, [0, 6, 10, 10], [6, 0, 10, 6]); pole(3, -1, [6, 6, 10, 16], [10, 6, 16, 10]); pole(4, -1, [0, 6, 16, 10]); b.put(s * 5, -1, z, E + '_slab', 2)
        b.glue([s * 3, -1, z, s * 5, 0, z])
      }
      b.put(0, 0, 7, 'helm', 2, { name: 'Rowboat' }); b.chest(1, 0, 7, WEST, [['bread', 4], ['apple', 4], ['torch', 8]]); b.put(-1, 0, 7, 'barrel'); for (const z of [3, 4, 6]) b.put(0, 0, z, 'rug_' + (E.endsWith('white') ? 'red' : 'white'))
      const lamp = b.put(0, 1, 8, 'headlight', UP), anchor = b.put(0, 1, 0, 'winch', NORTH, { most: 24, speed: 3, free: 'no' }), lit = b.logic(1, 0, 6, 'toggle', {}, UP, NORTH), wind = b.logic(-1, 0, 6, 'sub', {}, UP, NORTH), at = seats[0]
      b.link(at, lit, '1'); b.link(lit, lamp); b.link(at, wind, '2'); b.link(at, wind, '3', 'b'); b.link(wind, anchor); b.link(at, anchor, '2', 'grab'); b.link(at, anchor, '3', 'drop')
    },
  },
  {
    name: 'Sailing brig', group: 'Working vehicles', text: 'No engine at all: upright slabs of wool are sails. Hold the key for ahead to set them and let go to take the wind out of them. It blows the way the clouds go; from the side or from behind it pulls best. 1 rings the bell, 2 lights the lamps, 3 drops the anchor, 4 weighs it.',
    draw(b) {
      const [W, D] = b.r.pick(WOODS), c = b.r.pick(['white', 'white', 'red', 'brown', 'blue', 'black']), S1 = cloth(c) + '_slab', S2 = cloth(c === 'white' ? b.r.pick(['white', 'red', 'blue']) : 'white') + '_slab', band = `enamel_${b.r.pick(['yellow', 'red', 'white', 'seafoam'])}`, name = b.r.pick(['Swift', 'Sea Otter', 'Second Wind', 'Golden Gull', 'Patience', 'Kestrel']), END = 31
      // ---- the hull: a round bow, a flat stern
      const wide = (z: number, y: number) => { const a = z - (1 - y) * 0.7, e = END - z - (y < 0 ? -y * 0.5 : 0); return a < 0 || e < 0 ? -1 : Math.min(Math.floor(Math.sqrt(a * 2.7)), 3 + Math.floor(e * 0.34), y === -4 ? 2 : y === -3 ? 3 : 4) }, has = (x: number, y: number, z: number) => y >= -4 && Math.abs(x) <= wide(z, y), rim = (x: number, y: number, z: number) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => !has(x + i, y, z + j)))
      b.box(-4, -4, 0, 4, 1, END, (x, y, z) => { if (!has(x, y, z)) return null; const shell = y === -4 || rim(x, y, z) || !has(x, y - 1, z); return y === 1 ? (rim(x, y, z) || x === 0 ? (rim(x, y, z) ? D : W) : [W + '_slab', 1]) : shell ? (y === 0 ? band : y < 0 ? D : W) : y === -3 ? [D + '_slab', 0] : 'air' })
      b.box(0, -4, 1, 0, -1, END, (_, y, z) => (z === END && !has(0, y, z) ? D : null)); b.box(0, -4, END + 1, 0, 0, END + 1, 'flap', 4)
      // rails all round, a bowsprit with a figurehead
      b.box(-4, 2, 0, 4, 2, END, (x, _, z) => (has(x, 1, z) && rim(x, 1, z) && z < 23 ? (z < 4 ? D : D + '_fence') : null)); b.box(0, 2, -4, 0, 2, 0, 'walnut_log', 2); b.put(0, 2, -5, 'walnut_planks_fence'); b.put(0, 1, -1, 'gold'); b.put(0, 0, -1, 'gold_slope', 4)
      // ---- masts, yards and sails. The cloth bellies out: its top and bottom rows stand further back
      const mast = (z: number, l: [number, number, number][], top: number) => {
        b.box(0, -3, z, 0, top, z, 'pine_log'); for (const [y0, y1, w] of l) { b.box(-w - 1, y1 + 1, z - 1, w + 1, y1 + 1, z - 1, 'pine_log', 1); b.box(-w, y0, z - 1, w, y1, z - 1, (x, y) => [(Math.abs(x) + (y1 - y)) % 5 === 2 && S1 !== S2 && w > 3 && Math.abs(x) < 3 ? S2 : S1, y === y0 || y === y1 ? 4 : 2]) }
        for (let y = 2; y <= top - 3; y++) b.put(0, y, z + 1, 'ladder', 0)
      }
      mast(9, [[6, 10, 4], [12, 16, 3]], 18); mast(19, [[7, 11, 4], [13, 17, 3], [19, 21, 2]], 24)
      // a nest to look out from, fore and aft sails, flags
      b.box(-1, 18, 19, 1, 18, 21, (x, _, z) => (x === 0 && z < 21 ? null : [D + '_slab', 1])); b.box(-1, 19, 20, 1, 19, 21, (x, _, z) => (x || z === 21 ? D + '_fence' : null)); b.box(0, 8, 20, 0, 8, 28, (_, __, z) => (z === 20 ? null : ['pine_log', 2])); b.box(0, 9, 21, 0, 15, 28, (_, y, z) => (z - 21 <= 7 - (y - 9) * 0.7 ? [S1, 3] : null)); b.put(0, 8, 20, 'air'); b.put(0, 8, 20, 'pine_log', 2)
      for (let z = -4; z <= 7; z++) for (let y = 3; y <= 3 + (z + 4) * 0.95 && y < 14; y++) if (y >= 3 + (z + 4) * 0.2) b.put(0, y, z, S1, 3)
      b.flag(0, 25, 19, example(false, 2, hue(c === 'white' ? 'red' : c), [['wedge', 0], ['disc', hue(c === 'white' ? 'blue' : 'white')]]), 4); b.flag(0, 19, 9, example(false, 1, hue('white'), [['mid', hue('red')]]), 4)
      // ---- the captain's cabin under the quarterdeck
      b.box(-4, 2, 23, 4, 3, END, (x, y, z) => (!has(x, 1, z) ? null : z === 23 || rim(x, 1, z) ? (y === 3 && z === END && Math.abs(x) < 3 ? 'glass_pane' : y === 3 && z % 3 === 1 && Math.abs(x) === wide(z, 1) && z < END ? ['glass_pane', 1] : y === 2 ? D : W) : 'air')); b.box(-4, 4, 22, 4, 4, END, (x, _, z) => (has(x, 1, Math.max(23, z)) ? (z === 22 ? [D + '_slab', 1] : rim(x, 1, z) ? band : W) : null)); b.door(0, 2, 23, 'walnut', 0)
      b.box(-4, 5, 23, 4, 5, END, (x, _, z) => (has(x, 1, z) && rim(x, 1, z) && (z > 23 || Math.abs(x) === 1 || x === 0) ? D + '_fence' : null)); for (const s of [-1, 1]) { b.put(s * 3, 2, 21, W + '_stairs', 0); b.put(s * 3, 2, 22, W); b.put(s * 3, 3, 22, W + '_stairs', 0); b.put(s * 3, 4, 22, 'air') }
      b.put(-2, 2, 29, 'bed_blue', 2 | 4); b.put(-2, 2, 30, 'bed_blue', 2); b.put(2, 2, 30, 'craft'); b.put(2, 2, 29, 'shelf', 1); b.chest(2, 2, 28, WEST, [['gold_ingot', 6], ['book', 3], ['parachute', 1]]); b.put(-1, 2, 26, D + '_fence'); b.put(-1, 3, 26, D + '_slab'); b.put(-2, 2, 26, 'seat', 1, { role: 'passenger' }); b.put(1, 2, 26, 'pot', 2); for (const z of [24, 25, 26, 27, 28]) b.put(0, 2, z, 'rug_red'); b.put(0, 2, 25, 'rug_red')
      // ---- the hold: hammocks, barrels, a stove, and stairs down to it
      b.box(-1, 1, 13, 1, 1, 14, 'air'); b.box(0, -2, 14, 0, 1, 14, 'ladder', 0); b.put(0, 1, 13, 'air'); for (let y = -2; y <= 1; y++) b.put(0, y, 15, y === 1 ? W : 'pine_log'); b.box(-1, 2, 12, 1, 2, 15, (x, _, z) => (z === 12 || Math.abs(x) === 1 ? D + '_fence' : null))
      for (const s of [-1, 1]) for (const z of [6, 10]) { b.put(s * 3, -2, z, 'bed_' + (s < 0 ? 'blue' : 'green'), 0); b.put(s * 3, -2, z + 1, 'bed_' + (s < 0 ? 'blue' : 'green'), 4) } for (const [x, y, z, k] of [[-3, -2, 17, 'barrel'], [-3, -2, 18, 'barrel'], [-3, -1, 17, 'barrel'], [3, -2, 17, 'crate'], [3, -2, 18, 'crate'], [2, -2, 18, 'crate'], [3, -1, 18, 'crate'], [-3, -2, 22, 'hay'], [-3, -2, 23, 'hay'], [3, -2, 22, 'crate'], [3, -2, 13, 'barrel']] as const) b.put(x, y, z, k)
      b.put(-3, -2, 13, 'furnace', 1); b.put(-3, -2, 14, 'craft'); b.chest(3, -2, 14, WEST, [['bread', 24], ['apple', 24], ['steak', 12]]); b.chest(2, -2, 23, NORTH, [['oak_log', 48], ['wheat', 48], ['iron_ingot', 24]]); b.sign(1, -1, 15, NORTH, 'Crew ahead\nCargo behind'); for (const z of [5, 11, 17, 21]) b.put(0, 1, z, 'lamp'); b.put(0, 4, 26, 'lamp')
      // ---- the helm on the quarterdeck, and what the keys do: behind the seat, on the aft rail
      b.put(0, 5, 25, 'helm', 2, { name }); const seat = b.put(0, 5, 26, 'seat', 2, { role: 'driver' }), fast = b.put(-1, 5, 25, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), way = b.put(1, 5, 25, 'gauge', SOUTH, { label: 'Heading' }), pace = b.put(-2, 5, 25, 'sensor', UP, { what: 'speed', mode: 'value' }), north = b.put(2, 5, 25, 'sensor', UP, { what: 'heading', mode: 'value' }); b.sign(0, 3, END + 1, SOUTH, name)
      const bell = b.put(0, 5, 23, 'sounder', NORTH, { sound: 'bell', far: 96 }), stern = [-2, 2].map((x) => b.put(x, 6, END, 'headlight', SOUTH)), bow = b.put(0, 3, 0, 'headlight', NORTH), dusk = b.put(3, 5, 28, 'sensor', WEST, { what: 'dark' }), anchor = b.put(1, 2, 1, 'winch', NORTH, { most: 40, speed: 4, free: 'no' }), lit = b.logic(-1, 5, 29, 'toggle', {}, UP, NORTH), both = b.logic(0, 5, 29, 'xor', {}, UP, NORTH), wind = b.logic(1, 5, 29, 'sub', {}, UP, NORTH)
      b.link(seat, bell, '1'); b.link(seat, lit, '2'); b.link(lit, both); b.link(dusk, both); b.link(both, [...stern, bow]); b.link(seat, wind, '3'); b.link(seat, wind, '4', 'b'); b.link(wind, anchor); b.link(seat, anchor, '3', 'grab'); b.link(seat, anchor, '4', 'drop'); b.link(pace, fast); b.link(north, way)
    },
  },
  {
    name: 'Family car', group: 'Working vehicles', text: 'Five seats, four doors that open for whoever comes up to them, and a hatch at the back (3). The lights come on by themselves at night, 2 switches them round. The hook at the back takes a trailer, and 4 lets go of it.',
    draw(b) {
      const [e, t] = b.r.pick(FAMILY), E = `enamel_${e}`, T = `enamel_${t}`, L = b.r.pick(['tan', 'black', 'red', 'gray'])
      // underneath: a floor of aluminum, sills, wheels
      b.box(-1, 0, 0, 1, 0, 11, (x, _, z) => (z === 0 ? 'grate' : z === 11 ? T : x === 0 && z > 2 && z < 11 ? 'aluminum' : ['aluminum_slab', 1])); for (const s of [-1, 1]) { for (const z of [2, 9]) wheel(b, s * 2, 0, z, s, { size: 1.5, soft: 1.4 }); b.put(s * 2, 0, 0, T + '_slab', 1); b.put(s * 2, 0, 11, T + '_slab', 1); b.box(s * 2, 0, 4, s * 2, 0, 7, T + '_slab', 1) }
      // the bonnet with the engine under it, fenders over the wheels
      b.box(-1, 1, 0, 1, 1, 2, E); b.put(0, 1, 1, 'combustion_engine', 2); b.put(0, 1, 2, 'combustion_engine', 2); b.box(-1, 2, 1, 1, 2, 2, E + '_slab', 0); for (const s of [-1, 1]) { b.put(s * 2, 1, 1, E); b.put(s * 2, 1, 2, E + '_slab', 1); b.put(s * 2, 1, 3, E); b.box(s * 2, 2, 1, s * 2, 2, 2, E + '_slab', 0) }
      const eyes = [-2, 2].map((x) => b.put(x, 1, 0, 'headlight', NORTH))
      // the cabin
      b.box(-1, 1, 3, 1, 1, 3, E); b.box(-1, 2, 3, 1, 2, 3, 'glass_pane'); for (const s of [-1, 1]) { b.put(s * 2, 2, 3, E); b.put(s * 2, 1, 6, 'aluminum'); b.box(s * 2, 1, 8, s * 2, 1, 10, (_, __, z) => (z === 9 ? [E + '_slab', 1] : E)); b.box(s * 2, 2, 8, s * 2, 2, 10, (_, __, z) => (z === 9 ? ['glass_pane', 1] : E)); b.put(s * 2, 1, 11, E); b.put(s * 2, 2, 11, E) }
      b.box(-2, 3, 3, 2, 3, 11, (x, _, z) => (z === 3 ? [E + '_slope', 0] : x === 0 && z === 6 ? 'lamp_off' : [E + '_slab', 0])); for (const s of [-1, 1]) for (let z = 5; z <= 9; z++) b.small(s, 4, z, ['steel', 2, 7, 3, 0, 9, 5, 16], ...(z % 4 === 1 ? [['steel', 2, 7, 0, 7, 9, 3, 9] as [string, number, number, number, number, number, number, number]] : []))
      // four doors: each hangs on a hinge in the post ahead of it
      const doors: At[] = []; for (const s of [-1, 1]) for (const z of [3, 6]) { const v = s < 0 ? 3 : 5, z0 = z + 1, z1 = z === 3 ? 5 : 7; doors.push(b.put(s * 2, 1, z, 'hinge', pinState(SOUTH, 1), { to: s * 65, speed: 120 })); b.box(s * 2, 1, z0, s * 2, 1, z1, E + '_slab', v); b.box(s * 2, 2, z0, s * 2, 2, z1, 'glass_pane', 1); b.glue([s * 2, 1, z0, s * 2, 2, z1]) } for (const s of [-1, 1]) b.put(s * 2, 2, 6, E)
      // the hatch hangs from the roof
      const hatch = b.put(0, 3, 11, 'hinge', pinState(DOWN, 0), { to: -95, speed: 80 }); b.box(-1, 1, 11, 1, 1, 11, E + '_slab', 2); b.box(-1, 2, 11, 1, 2, 11, 'glass_pane'); b.glue([-1, 1, 11, 1, 2, 11])
      // seats, dashboard, luggage
      b.put(-1, 1, 4, 'helm', 2, { name: 'Family car' }); const seat = b.put(-1, 1, 5, 'seat', 2, { role: 'driver' }); b.put(1, 1, 5, 'seat', 2, { role: 'passenger' }); for (const x of [-1, 0, 1]) b.put(x, 1, 8, 'seat', 2, { role: 'passenger' }); const dial = b.put(0, 1, 4, 'gauge', SOUTH, { look: 'number', label: 'Speed' }); b.sign(1, 1, 4, SOUTH, '2 lights  3 hatch\n4 let go of trailer\nClick horn'); for (const x of [-1, 0, 1]) b.put(x, 1, 7, 'rug_' + (L === 'tan' ? 'brown' : L)); b.put(0, 1, 5, 'rug_' + (L === 'tan' ? 'brown' : L)); b.put(0, 1, 6, 'rug_' + (L === 'tan' ? 'brown' : L))
      b.chest(-1, 1, 10, SOUTH, [['tool:wrench', 1], ['bread', 6], ['apple', 8], ['bed', 1], ['torch', 16]]); b.tank(1, 1, 10); b.tank(0, 1, 9); b.put(1, 1, 9, 'crate')
      // lamps, a number plate, the hook for a trailer
      const stop = [-2, 2].map((x) => b.put(x, 1, 12, 'headlight', SOUTH | RED)), left = b.put(-2, 0, 12, 'headlight', SOUTH | AMBER), right = b.put(2, 0, 12, 'headlight', SOUTH | AMBER), hitch = b.put(0, 0, 12, 'coupling', SOUTH), horn = b.put(1, 1, 1, 'sounder', NORTH, { note: 13 }); b.box(-1, 1, 0, 1, 1, 0, (x) => (x ? E : T))
      // what listens to the keys, under the floor
      const flip = below(b, 1, 0, 4, 'toggle'), both = below(b, 1, 0, 5, 'xor'), brake = below(b, 1, 0, 6, 'or'), l = below(b, -1, 0, 4, 'timer', { t: 0.35 }), r = below(b, 1, 0, 7, 'timer', { t: 0.35 }), open = below(b, -1, 0, 6, 'and'), empty = below(b, -1, 0, 7, 'not'), boot = below(b, -1, 0, 5, 'toggle'), near = b.put(0, 0, 6, 'sensor', DOWN, { what: 'player', range: 3.8 }), dusk = b.put(-1, 0, 8, 'sensor', DOWN, { what: 'dark' }), pace = b.put(1, 0, 8, 'sensor', DOWN, { what: 'speed', mode: 'value' })
      b.link(seat, flip, '2'); b.link(flip, both); b.link(dusk, both); b.link(both, eyes); b.link(both, brake); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(brake, stop); b.link(seat, l, 'a'); b.link(seat, r, 'd'); b.link(l, left); b.link(r, right); b.link(seat, horn, 'fire'); b.link(seat, hitch, '4'); b.link(seat, boot, '3'); b.link(boot, hatch); b.link(pace, dial)
      b.link(near, open); b.link(seat, empty, 'taken'); b.link(empty, open); b.link(open, doors); b.link(open, [0, 3, 6])
    },
  },
  {
    name: 'Lorry with a tail lift', group: 'Working vehicles', text: 'A box for cargo on six wheels. 3 opens the back; once the door is up, the platform sinks to the ground. Press it again, and both go back in the right order. 2 is for the lamps, 4 lets go of a trailer, and it beeps when it backs up.',
    draw(b) {
      const [e, t] = b.r.pick(FREIGHT), E = `enamel_${e}`, T = `enamel_${t}`, X = 17
      // the frame: engines under the cab, a tank on each side of them, a shaft that leads back to both rear axles
      b.box(-1, 0, 0, 1, 0, X - 1, (x, _, z) => (z === 0 || z === X - 1 ? 'steel' : x === 0 ? (z > 4 && z < 14 ? ['shaft', 2] : 'aluminum') : z === 11 || z === 14 ? ['shaft', 0] : 'aluminum')); b.box(0, 0, 2, 0, 0, 4, 'combustion_engine', 2); for (const z of [11, 14]) b.put(0, 0, z, 'gearbox'); for (const s of [-1, 1]) { for (const z of [2, 11, 14]) wheel(b, s * 2, 0, z, s, z === 2 ? { size: 1.5, soft: 1.2, drive: 'no' } : { size: 1.5, soft: 1.2 }); b.put(s * 2, 0, 0, T); for (const z of [2, 3, 4]) b.tank(s, 0, z); b.put(s * 2, 0, 4, 'steel_slab', 1); b.box(s * 2, 0, 6, s * 2, 0, 9, 'steel_slab', 1) }
      // the cab, with a slope on its roof that leads the wind over the box
      b.box(-2, 1, 0, 2, 1, 4, (x, _, z) => (z === 0 ? (Math.abs(x) === 2 ? null : 'grate') : Math.abs(x) === 2 ? (z === 2 ? [E + '_slab', 1] : E) : 'aluminum')); const eyes = [-2, 2].map((x) => b.put(x, 1, 0, 'headlight', NORTH))
      b.walls(-2, 2, 0, 2, 3, 4, (x, y, z) => (z === 0 ? (y === 2 || Math.abs(x) === 2 ? E : 'glass_pane') : z === 4 ? (y === 3 && x === 0 ? 'glass_pane' : E) : y === 3 && z !== 2 ? ['glass_pane', 1] : E)); for (const s of [-1, 1]) b.door(s * 2, 2, 2, 'steel', s < 0 ? 1 : 3)
      b.box(-2, 4, 0, 2, 4, 4, (_, __, z) => (z === 0 ? [E + '_slope', 0] : E)); b.box(-2, 5, 1, 2, 5, 4, (_, __, z) => (z === 1 ? [T + '_slope', 0] : T)); b.box(-2, 6, 3, 2, 6, 4, (_, __, z) => (z === 3 ? [T + '_slope', 0] : T))
      b.put(-1, 2, 1, 'helm', 2, { name: 'Lorry' }); const seat = b.put(-1, 2, 2, 'seat', 2, { role: 'driver' }); b.put(1, 2, 2, 'seat', 2, { role: 'passenger' }); const dial = b.put(0, 2, 1, 'gauge', SOUTH, { look: 'number', label: 'Speed' }); b.sign(1, 2, 1, SOUTH, '2 lamps  3 tail lift\n4 let go of trailer\nClick horn'); b.put(0, 3, 2, 'hand_lantern', 1); b.put(0, 2, 2, 'rug_gray'); b.put(0, 2, 3, 'rug_gray'); b.chest(1, 2, 3, WEST, [['tool:wrench', 1], ['bread', 6], ['torch', 16]]); b.put(-1, 2, 3, 'barrel')
      // the box, with a band in the color of the cab, and lamps inside that come on with the door
      b.box(-2, 1, 6, 2, 1, X, (x, _, z) => (Math.abs(x) === 2 ? (z === 11 || z === 14 ? [T + '_slab', 1] : T) : 'walnut_planks')); b.box(-1, 1, 5, 1, 1, 5, 'steel_slab', 0); b.walls(-2, 2, 6, 2, 5, X, (x, y, z) => (z === X && Math.abs(x) < 2 ? null : y === 3 ? E : T)); const inside = [9, 14].map((z) => [0, 6, z] as At); b.box(-2, 6, 6, 2, 6, X, (x, _, z) => (x === 0 && (z === 9 || z === 14) ? 'lamp_off' : [T + '_slab', 0])); for (const s of [-1, 1]) b.sign(s * 3, 4, 11, s < 0 ? WEST : EAST, 'BRICK & CO.\nWe carry it all')
      for (const [x, y, z, k] of [[-1, 2, 7, 'crate'], [0, 2, 7, 'crate'], [1, 2, 7, 'barrel'], [-1, 3, 7, 'crate'], [-1, 2, 8, 'crate'], [1, 2, 8, 'barrel'], [1, 3, 7, 'crate'], [1, 2, 9, 'hay'], [0, 3, 7, 'barrel']] as const) b.put(x, y, z, k); b.chest(-1, 2, 9, EAST, [['oak_log', 64], ['cobble', 64], ['iron_ingot', 32], ['wheat', 48]])
      // the back: a door that folds up, and a platform that hangs on a slider
      const door = b.put(0, 6, X, 'hinge', pinState(DOWN, 0), { to: -100, speed: 60 }); b.box(-1, 2, X, 1, 5, X, (_, y) => [y === 3 ? E + '_slab' : T + '_slab', 2]); b.glue([-1, 2, X, 1, 5, X])
      const lift = b.put(-2, 2, X + 1, 'slider', DOWN, { to: 1, speed: 1 }); b.box(-2, 1, X + 1, 2, 1, X + 2, (x) => [Math.abs(x) === 2 ? T + '_slab' : 'grate_slab', 0]); b.glue([-2, 1, X + 1, 2, 1, X + 2]); b.put(2, 2, X + 1, 'steel_slab', 2)
      const stop = [-1, 1].map((x) => b.put(x, 0, X, 'headlight', SOUTH | RED)), hitch = b.put(0, 0, X, 'coupling', SOUTH), marks = [-1, 1].map((x) => b.put(x, 5, 0, 'headlight', NORTH | AMBER)), horn = b.put(0, 5, 0, 'sounder', NORTH, { note: 5, far: 96 }), beep = b.put(0, 1, 5, 'sounder', SOUTH, { sound: 'beep', far: 24 })
      // what the keys do: between the cab and the box
      const pod = (x: number, y: number, fn: string, more: Cfg = {}) => b.logic(x, y, 5, fn, more, SOUTH, UP)
      const lit = pod(-1, 2, 'toggle'), brake = pod(-1, 3, 'or'), back = pod(-1, 4, 'timer', { t: 0.6 }), go = pod(0, 2, 'toggle'), low = pod(0, 3, 'and'), hold = pod(0, 4, 'not'), high = pod(1, 3, 'or'), pace = b.put(1, 2, 5, 'sensor', SOUTH, { what: 'speed', mode: 'value' })
      b.link(seat, lit, '2'); b.link(lit, [...eyes, ...marks]); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(lit, brake); b.link(brake, stop); b.link(seat, hitch, '4'); b.link(seat, horn, 'fire'); b.link(seat, back, 's'); b.link(back, beep); b.link(pace, dial)
      // The platform waits for the door, and the door for the platform.
      b.link(seat, go, '3'); b.link(go, high); b.link(lift, hold, 'start'); b.link(hold, high); b.link(high, door); b.link(go, low); b.link(door, low, 'end'); b.link(low, lift); b.link(high, inside)
    },
  },
  {
    name: 'Farm cart', group: 'Working vehicles', text: 'Two people at the cranks make it go, and one is enough. The pole in front has a coupling: back the Family car or the Lorry up to it, and it follows them. 1 lights the lantern, 4 lets go.',
    draw(b) {
      const [W, D] = b.r.pick(WOODS), T = `enamel_${b.r.pick(['red', 'forest', 'blue', 'yellow'])}`
      for (const z of [1, 5]) { for (const s of [-1, 1]) wheel(b, s * 2, 0, z, s, { size: 2, look: 'wood' }); b.box(-1, 0, z, 1, 0, z, 'walnut_log', 1) } b.box(0, 0, 2, 0, 0, 4, 'walnut_log', 2); b.box(0, 0, -1, 0, 0, 0, 'walnut_log', 2); const hitch = b.put(0, 0, -2, 'coupling', NORTH)
      b.box(-1, 1, 0, 1, 1, 6, W); for (const z of [0, 3]) b.box(-1, 2, z, 1, 2, z, (x) => (z ? null : x ? T : null)); for (const s of [-1, 1]) { b.box(s * 2, 1, 3, s * 2, 1, 6, (_, __, z) => (z === 5 ? null : [T + '_slab', 1])); b.box(s * 2, 2, 3, s * 2, 2, 6, D + '_fence'); b.put(s, 2, 7, 'air') } b.box(-1, 2, 6, 1, 2, 6, (x) => (x ? D + '_fence' : null))
      // two seats, and a crank on either side of each
      b.put(0, 2, 0, 'helm', 2, { name: 'Farm cart' }); const seat = b.put(0, 2, 1, 'seat', 2, { role: 'driver' }); b.put(0, 2, 3, 'seat', 0, { role: 'passenger' }); for (const z of [1, 3]) for (const s of [-1, 1]) b.put(s, 2, z, 'crank', UP)
      // hay, milk and vegetables
      b.put(-1, 2, 5, 'hay'); b.put(-1, 3, 5, 'hay'); b.put(-1, 2, 4, 'hay'); b.put(1, 2, 5, 'barrel'); b.chest(1, 2, 4, WEST, [['wheat', 48], ['carrot', 16], ['apple', 24], ['bread', 6]]); b.box(-1, 2, 7, 1, 2, 7, 'air')
      const lamp = b.put(1, 3, 5, 'headlight', UP), lit = b.logic(-1, 0, 3, 'toggle', {}, DOWN, NORTH), back = b.put(0, 1, 7, 'headlight', SOUTH | RED); b.link(seat, lit, '1'); b.link(lit, [lamp, back]); b.link(seat, hitch, '4')
    },
  },
  {
    name: 'Railcar', group: 'Working vehicles', text: 'A train of its own, with seats for eight. 3 slides the doors open, but only while it stands. It couples to the wagons of the Steam train at both ends (4 lets go). 1 rings the bell, 2 is for the lamps.',
    draw(b) {
      const [lo, hi, k] = b.r.pick(LINES), L = `enamel_${lo}`, H = `enamel_${hi}`, K = `enamel_${k}`, END = 15, seats = b.r.pick(['blue', 'green', 'red'])
      for (let z = -24; z <= 34; z++) { b.put(0, 0, z, 'rail', 0); b.box(-1, -1, z, 1, -1, z, 'gravel') }
      // ---- in the floor: engines and tanks, and a shaft to either truck. Nothing but the trucks touches the rails
      for (const z of [2, 13]) b.put(0, 1, z, 'rail_truck'); for (const s of [-1, 1]) { b.box(s, 1, 5, s, 1, 8, K); b.put(s * 2, 1, 6, K + '_slab', 1); b.put(s * 2, 1, 7, K + '_slab', 1); b.put(s * 2, 1, 9, K + '_slab', 1); b.put(s * 2, 1, 10, K + '_slab', 1) } for (const x of [-1, 1]) { b.put(x, 1, 0, 'steel_slope', 4); b.put(x, 1, END, 'steel_slope', 6) }
      b.box(-2, 2, 0, 2, 2, END, (x, _, z) => (Math.abs(x) === 2 || z === 0 || z === END ? K : x === 0 && z > 1 && z < 14 ? (z === 2 || z === 13 ? 'gearbox' : z > 4 && z < 8 ? ['combustion_engine', 2] : ['shaft', 2]) : 'maple_planks')); for (const s of [-1, 1]) for (const z of [5, 6, 7]) b.tank(s, 2, z)
      // ---- the body: windows all round, slanting ends, a roof with a clerestory
      const gap = (z: number) => z === 8 || z === 9; b.walls(-2, 3, 0, 2, 5, END, (x, y, z) => (z === 0 || z === END ? (y === 3 ? L : y === 5 ? H : Math.abs(x) === 2 ? H : 'glass_pane') : gap(z) ? 'air' : y === 3 ? L : y === 5 ? H : z % 3 === 1 || z === 7 || z === 10 ? H : ['glass_pane', 1]))
      b.box(-2, 6, 0, 2, 6, END, (x, _, z) => (z === 0 ? [K + '_slope', 0] : z === END ? [K + '_slope', 2] : Math.abs(x) === 2 ? [K + '_slope', x < 0 ? 3 : 1] : x === 0 && z % 4 === 2 ? 'lamp_off' : K)); b.box(0, 7, 3, 0, 7, END - 3, (_, __, z) => (z === 3 || z === END - 3 ? [H + '_slab', 0] : H))
      // ---- doors that slide along the outside. They stay shut as long as it moves
      const runs: At[] = []; for (const s of [-1, 1]) { b.box(s * 3, 3, 8, s * 3, 5, 9, (_, y) => (y === 4 ? ['glass_pane', 1] : [(y === 3 ? L : H) + '_slab', s < 0 ? 5 : 3])); b.glue([s * 3, 3, 8, s * 3, 5, 9]); runs.push(b.put(s * 3, 5, 7, 'slider', SOUTH, { to: 2, speed: 3 })); b.box(s * 3, 2, 8, s * 3, 2, 9, 'steel_slab', 1) }
      // ---- the cab, and a bench for eight behind it
      b.box(-1, 3, 3, 1, 5, 3, (x, y) => (x === 0 ? null : y === 3 ? 'walnut_planks' : y === 4 ? 'glass_pane' : 'walnut_planks')); b.put(-1, 3, 1, 'helm', 2, { name: 'Railcar' }); const seat = b.put(-1, 3, 2, 'seat', 2, { role: 'driver' }), dial = b.put(0, 3, 1, 'gauge', SOUTH, { look: 'number', label: 'Speed' }); b.sign(1, 3, 1, SOUTH, '1 bell  2 lamps\n3 doors  4 let go\nClick horn'); b.chest(1, 3, 2, WEST, [['tool:wrench', 1], ['rail', 64], ['bread', 6]])
      for (const [z, r] of [[5, 0], [7, 2], [10, 0], [12, 2]] as const) for (const x of [-1, 1]) b.put(x, 3, z, 'seat', r | dye(seats), { role: 'passenger' }); for (const x of [-1, 1]) { b.put(x, 3, 14, x < 0 ? 'shelf' : 'barrel') } for (let z = 2; z <= 14; z++) b.put(0, 3, z, 'rug_' + seats); for (const x of [-1, 1]) b.put(x, 3, 6, 'rug_' + seats); for (const s of [-1, 1]) b.sign(s * 3, 5, 12, s < 0 ? WEST : EAST, 'Brickbound Railway')
      const front = b.put(0, 2, -1, 'coupling', NORTH), rear = b.put(0, 2, END + 1, 'coupling', SOUTH), eyes = [-1, 1].map((x) => b.put(x, 3, -1, 'headlight', NORTH)), tail = [-1, 1].map((x) => b.put(x, 3, END + 1, 'headlight', SOUTH | RED)), horn = b.put(-1, 7, 1, 'sounder', NORTH, { note: 6, far: 128 }), bell = b.put(1, 7, 1, 'sounder', NORTH, { sound: 'bell', far: 64 }), chime = b.put(0, 5, 14, 'sounder', NORTH, { sound: 'beep', far: 12 }); b.box(-1, 6, 1, 1, 6, 1, K)
      // ---- what the keys do: under the floor, beside the rear truck
      const pod = (x: number, z: number, fn: string, more: Cfg = {}) => b.logic(x, 1, z, fn, more, DOWN, NORTH), lit = pod(-1, 10, 'toggle'), both = pod(1, 10, 'xor'), want = pod(-1, 9, 'toggle'), slow = pod(1, 9, 'compare', { cmp: '<', n: 1 }), open = pod(-1, 11, 'and'), pace = b.put(1, 1, 11, 'sensor', DOWN, { what: 'speed', mode: 'value' }), dusk = b.put(0, 8, 8, 'sensor', UP, { what: 'dark' })
      b.link(seat, bell, '1'); b.link(seat, horn, 'fire'); b.link(seat, lit, '2'); b.link(lit, both); b.link(dusk, both); b.link(both, [...eyes, ...tail, [0, 6, 2], [0, 6, 6], [0, 6, 10], [0, 6, 14]]); b.link(pace, slow); b.link(pace, dial); b.link(seat, want, '3'); b.link(want, open); b.link(slow, open); b.link(open, runs); b.link(runs[0], chime, 'moving'); b.link(seat, [front, rear], '4')
    },
  },
  {
    name: 'Balloon with a basket', group: 'Working vehicles', text: 'Two burners under a striped balloon. Jump takes it up, sneak lets it down. Whoever sits in the basket turns the two little propellers by hand. 1 makes the balloon glow, 3 lets the mooring rope down, 4 winds it in once the hook has caught the ground, 5 lets go.',
    draw(b) {
      const [c1, c2] = b.r.pick(STRIPES), A = dye(c1), C = dye(c2), Y = 15, R = 6.6, D = b.r.pick(['walnut', 'oak', 'cherry']) + '_planks'
      // the balloon: round above, narrow below, open where the flames go in
      const rad = (y: number) => { const t = y - Y; return t >= 0 ? (t > R ? -1 : Math.sqrt(R * R - t * t)) : t < -8 ? -1 : 1.7 + (R - 1.7) * Math.cos((t / 8) * (Math.PI / 2)) ** 0.8 }, inside = (x: number, y: number, z: number) => Math.hypot(x, z) <= rad(y) + 0.2
      b.box(-7, Y - 8, -7, 7, Y + 7, 7, (x, y, z) => { if (!inside(x, y, z)) return null; const open = y === Y - 8, skin = !inside(x + 1, y, z) || !inside(x - 1, y, z) || !inside(x, y, z + 1) || !inside(x, y, z - 1) || !inside(x, y + 1, z) || [-1, 1].some((i) => [-1, 1].some((j) => !inside(x + i, y, z + j) || !inside(x + i, y + 1, z) || !inside(x, y + 1, z + j))) || (!open && !inside(x, y - 1, z)); if (!skin || (open && Math.max(Math.abs(x), Math.abs(z)) < 1)) return null; const s = Math.floor((Math.atan2(z + 0.01, x) / Math.PI + 1) * 6 + 0.5) % 2; return ['balloon', y === Y || y === Y + 1 ? C : s ? A : C] })
      // the basket
      b.box(-2, 0, -2, 2, 0, 2, (x, _, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? null : [D + '_slab', 1])); b.walls(-2, 1, -2, 2, 1, 2, (x, _, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? D + '_fence' : ['thatch_slab', z === -2 ? 4 : z === 2 ? 2 : x < 0 ? 5 : 3]))
      for (const x of [-2, 2]) for (const z of [-2, 2]) { b.box(x, 2, z, x, 4, z, D + '_fence'); b.put(x, 0, z, D + '_slab', 1) } b.ring(-2, 5, -2, 2, 2, (x, _, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? D : D + '_slab'), 0); b.box(-1, 5, 0, 1, 5, 0, 'steel_slab', 0); for (const x of [-2, 2]) for (const z of [-2, 2]) b.box(x, 6, z, x, 8, z, 'chain')
      const fire = [-1, 1].map((x) => b.put(x, 6, 0, 'burner')), glow = b.put(0, 6, 0, 'headlight', UP)
      // two seats, two cranks, two propellers on arms
      b.put(-1, 1, -1, 'helm', 2, { name: 'Balloon' }); const seat = b.put(-1, 1, 0, 'seat', 2 | A, { role: 'driver' }); b.put(1, 1, 0, 'seat', 2 | C, { role: 'passenger' }); for (const z of [0, 1]) { b.put(0, 1, z, 'crank', UP); b.put(0, 0, z, 'gearbox') } b.chest(1, 1, 1, NORTH, [['bread', 8], ['apple', 8], ['parachute', 1], ['parachute', 1], ['coal', 32]]); b.put(-1, 1, 1, 'barrel'); const high = b.put(0, 1, -1, 'gauge', SOUTH, { look: 'number', label: 'Height' }); b.sign(1, 1, -1, SOUTH, 'Jump: up\nSneak: down\n3 4 5 mooring')
      for (const s of [-1, 1]) { b.box(s, 0, 1, s * 3, 0, 1, 'shaft', 0); b.put(s * 4, 0, 1, 'gearbox'); b.put(s * 4, 0, 0, 'hub', NORTH, { speed: 240 }); b.put(s * 4, 0, -1, 'brass'); for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) b.put(s * 4 + x, y, -1, 'wing', 2); b.glue([s * 4 - 1, 0, -1, s * 4 + 1, 0, -1], [s * 4, -1, -1, s * 4, 1, -1]) }
      const lit = b.logic(0, -1, 2, 'toggle', {}, DOWN, NORTH), wind = b.logic(0, -1, -2, 'sub', {}, DOWN, NORTH), rope = b.put(0, -1, 0, 'winch', DOWN, { most: 48, speed: 4, free: 'no' }), alt = b.put(0, -1, 1, 'sensor', DOWN, { what: 'height', mode: 'value' }); b.battery(0, -1, -1)
      b.link(seat, lit, '1'); b.link(lit, glow); b.link(seat, wind, '3'); b.link(seat, wind, '4', 'b'); b.link(wind, rope); b.link(seat, rope, '3', 'grab'); b.link(seat, rope, '5', 'drop'); b.link(alt, high); void fire
    }, up: 1,
  },
  {
    name: 'Moon rocket', group: 'Working vehicles', text: 'Eight jets and room for three. Jump lifts it off, sneak sets it down, and W leans it over. 1 lamps, 2 counts down and climbs by itself, 3 the lamps under it for landing. The screen shows the ground below.',
    draw(b) {
      const [c, t] = b.r.pick([['red', 'white'], ['blue', 'white'], ['orange', 'cream'], ['teal', 'white'], ['yellow', 'black']] as [string, string][]), E = `enamel_${c}`, W = `enamel_${t}`, R = 2.5
      // ---- the hull: round, thin, with a pointed nose
      const rad = (y: number) => (y < 2.5 ? 2.1 + (y - 2) * 0.8 : y < 13.5 ? R : R * Math.sqrt(Math.max(0, 1 - ((y - 13.5) / 6) ** 1.7))), skin = (x: number, y: number, z: number) => { const d = Math.hypot(x, z), r = rad(y); return d <= r && (d > r - 0.25 || d > rad(y + 0.26)) }
      const pane = (x: number, y: number, z: number) => (y > 12.9 && y < 14 && Math.abs(x) < 1.3 && z < 0) || (y > 8.9 && y < 9.8 && Math.abs(z) < 0.45)
      b.sculpt([-2, 2, -2, 2, 19, 2], (x, y, z) => { if (!skin(x, y, z) || (Math.abs(x) < 0.5 && z < -1.4 && y > 4 && y < 6)) return null; if (pane(x, y, z)) return 'glass'; return y < 3 ? 'steel' : y > 16 || (y > 3.2 && y < 3.8) || (y > 11.2 && y < 11.8) || (y > 7 && y < 8.4 && Math.floor((Math.atan2(z, x) / Math.PI) * 6 + 6) % 2) ? E : W })
      // ---- four fins to stand on
      const fin = (a: number, y: number) => a > 2.2 && a < 4.5 && y < 6.6 - (a - 2.2) * 1.25 && y > (a - 4.5) * -1.5 - 2.2
      b.sculpt([-4, 0, 0, 4, 6, 0], (x, y, z) => (Math.abs(z) < 0.25 && Math.abs(x) > 2.4 && fin(Math.abs(x), y) ? (y < 0.25 ? 'rubber' : Math.abs(x) > 4 ? W : E) : null)); b.sculpt([0, 0, -4, 0, 6, -3], (x, y, z) => (Math.abs(x) < 0.25 && fin(-z, y) ? (y < 0.25 ? 'rubber' : -z > 4 ? W : E) : null)); b.sculpt([0, 0, 3, 0, 6, 4], (x, y, z) => (Math.abs(x) < 0.25 && fin(z, y) ? (y < 0.25 ? 'rubber' : z > 4 ? W : E) : null))
      // ---- engines and fuel
      b.box(-1, 2, -1, 1, 2, 1, (x, _, z) => (x || z ? ['jet_engine', UP] : null)); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.tank(x, 3, z); for (const [x, z] of [[1, 0], [-1, 0]]) b.put(x, 3, z, 'grate')
      // ---- the hold, the cabin and the cockpit, with a ladder through all of them
      for (const y of [7, 11]) b.box(-1, y, -1, 1, y, 1, 'aluminum_slab', 1); b.box(0, 4, 1, 0, 12, 1, 'ladder', 2); b.door(0, 4, -2, 'steel', 2); b.put(0, 3, -1, 'aluminum'); b.box(0, 3, 0, 0, 3, 1, 'aluminum')
      b.chest(1, 4, 1, NORTH, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['grappling_hook', 1], ['torch', 16]]); b.put(-1, 4, 1, 'barrel'); b.put(-1, 6, 0, 'lamp'); b.sign(1, 5, 1, NORTH, 'Mind the\njets')
      b.put(-1, 8, 0, 'bed', 0); b.put(-1, 8, 1, 'bed', 4); b.put(1, 8, 1, 'furnace', 2); b.chest(1, 8, 0, WEST, [['bread', 12], ['apple', 12], ['cookie', 12], ['water_bucket', 1]]); b.put(1, 8, -1, 'craft'); b.put(-1, 10, 1, 'lamp'); b.put(1, 9, 1, 'pot', 10)
      b.put(0, 12, -1, 'helm', 2, { name: 'Moon rocket' }); const seat = b.put(0, 12, 0, 'seat', 2 | dye(c), { role: 'driver' }); for (const x of [-1, 1]) b.put(x, 12, 0, 'seat', 2 | dye(c), { role: 'passenger' })
      // ---- a camera between the jets, and the screens that show the ground and the instruments
      const eye = b.put(0, 2, 0, 'camera', DOWN, { label: 'Below' }), see = b.put(-1, 12, -1, 'screen', 0, { look: 'cam' }); b.put(1, 12, -1, 'screen', 0, { look: 'gauge', tint: 'green' }); b.link(eye, see); b.sign(1, 13, 1, NORTH, '1 lamps\n2 countdown\n3 landing')
      // ---- what the keys do, in the hold
      const lit = b.logic(-1, 6, 1, 'toggle', {}, UP, NORTH), low = b.logic(1, 6, 1, 'toggle', {}, UP, NORTH), start = b.logic(-1, 6, -1, 'toggle', {}, UP, NORTH), tick = b.logic(1, 6, -1, 'timer', { t: 0.5 }, UP, NORTH), wait = b.logic(1, 6, 0, 'delay', { t: 3 }, UP, NORTH), still = b.logic(-1, 10, -1, 'not', {}, UP, NORTH), ring = b.logic(0, 10, -1, 'and', {}, UP, NORTH), rise = b.logic(1, 10, -1, 'and', {}, UP, NORTH)
      const high = b.put(1, 10, 1, 'sensor', UP, { what: 'height', mode: 'value' }), below = b.logic(1, 10, 0, 'compare', { cmp: '<', n: 100 }, UP, NORTH), beep = b.put(-1, 13, 1, 'sounder', SOUTH, { sound: 'beep' })
      const eyes = [b.put(-1, 7, -3, 'headlight', NORTH), b.put(1, 7, -3, 'headlight', NORTH)], tip = b.put(0, 20, 0, 'headlight', UP | RED), down = [b.put(-2, 1, -2, 'headlight', DOWN), b.put(2, 1, 2, 'headlight', DOWN)]
      b.link(seat, lit, '1'); b.link(lit, [...eyes, tip, [-1, 6, 0], [-1, 10, 1]]); b.link(seat, low, '3'); b.link(low, down); b.link(seat, start, '2'); b.link(start, [wait, tick]); b.link(wait, [rise, still]); b.link(still, ring); b.link(tick, ring); b.link(ring, beep); b.link(high, below); b.link(below, rise); b.link(rise, [0, 12, -1], '', 'lift')
    },
  },
]
