import { ammoId } from '../../weapons/guns'
import { BLUE, camo, CAMO, DOWN, EAST, gunOf, mounted, NORTH, rack, RED, round, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'
import { dye } from './flyers'
import { oneByOne } from './strike'

// Helicopters. Both of them face −z.
const G = 'Weapons' as const
/** A rotor with four blades around a block on a hub. Each blade is two wide from `from` outwards, and has a tip of another color. */
function rotor(b: Bench, x: number, y: number, z: number, R: number, from: number, tip: string, blade = 'gray') {
  b.put(x, y - 1, z, 'hub', UP); b.put(x, y, z, 'brass'); for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let d = 1; d <= R; d++) { const c = dye(d === R ? tip : blade); b.put(x + i * d, y, z + j * d, 'wing', c); if (d >= from) b.put(x + i * d - j, y, z + j * d + i, 'wing', c) } b.glue([x - R, y, z - R, x + R, y, z + R])
}
/** The small upright one at the tail, on the right side. */
function tailRotor(b: Bench, x: number, y: number, z: number, hue: string) { b.put(x, y, z, 'hub', EAST); b.put(x + 1, y, z, 'brass'); for (const d of [-2, -1, 1, 2]) { b.put(x + 1, y + d, z, 'wing', 1 | dye(Math.abs(d) === 2 ? hue : 'white')); b.put(x + 1, y, z + d, 'wing', 1 | dye(Math.abs(d) === 2 ? hue : 'white')) } b.glue([x + 1, y - 2, z, x + 1, y + 2, z], [x + 1, y, z - 2, x + 1, y, z + 2]) }
/** A pane of glass lying flat, out of small blocks, with a frame at its long edges. */
const skylight = (b: Bench, x: number, y: number, z: number, frame: string) => b.small(x, y, z, ['glass', 2, 0, 0, 0, 16, 4, 16], ...((x ? [[frame, 2, x < 0 ? 0 : 12, 0, 0, x < 0 ? 4 : 16, 4, 16]] : []) as [string, number, number, number, number, number, number, number][]))
/** Main color, second color, and the cloth on the tips of the blades. */
const RESCUE: [string, string, string][] = [['orange', 'white', 'orange'], ['red', 'white', 'red'], ['yellow', 'navy', 'yellow'], ['white', 'blue', 'blue'], ['forest', 'tan', 'yellow']]

export const COPTERS: Preset[] = [
  {
    name: 'Transport helicopter', group: G, goes: true, up: 1, text: 'Jump climbs, sneak sinks, and it stays where it is when you let go. Room for eight and a stretcher. 1 lamps, 2 slides both doors open, 3 the light that looks down. Hold 4 to let the hook of the winch down and 5 to pull it up; whoever sits at the open door can do that as well. The hook takes hold of vehicles, and people can hold on to it.',
    draw(b) {
      const [e, t, w] = b.r.pick(RESCUE), E = `enamel_${e}`, T = `enamel_${t}`, D = 'aluminum', side = (s: number) => (s < 0 ? 3 : 1)
      // ---- the nose, with glass down to the feet
      b.box(-1, 0, -1, 1, 0, -1, E + '_slope', 4); b.box(-1, 1, -1, 1, 2, -1, 'glass_pane'); b.box(-2, 3, -1, 2, 3, -1, E + '_slope', 0); for (const s of [-1, 1]) { b.put(s * 2, 0, -1, E + '_slope', 4); b.box(s * 2, 1, -1, s * 2, 2, -1, T + '_fence'); b.put(s * 2, 1, 0, 'glass_pane', 1); b.put(s * 2, 2, 0, 'glass_pane', 1) }
      // ---- floor, walls with a stripe, windows, roof
      b.box(-2, 0, 0, 2, 0, 10, (x, _, z) => (Math.abs(x) === 2 ? E : z % 3 === 1 ? D : D + '_slab')); for (let z = 0; z <= 10; z++) for (const s of [-1, 1]) { b.put(s * 2, 3, z, E + '_slope', side(s)); if (!z || z === 5 || z === 6) continue; b.put(s * 2, 1, z, z === 4 || z === 10 ? T : T + '_pane', z === 4 || z === 10 ? 0 : 1); b.put(s * 2, 2, z, z === 4 || z === 10 ? E : z % 3 === 1 ? E + '_pane' : 'glass_pane', z === 4 || z === 10 ? 0 : 1) }
      b.box(-1, 3, 0, 1, 3, 10, (x, _, z) => (z === 5 ? (x ? E : 'steel') : [E + '_slab', 1])); b.box(-1, 1, 11, 1, 2, 11, E); b.box(-1, 0, 11, 1, 0, 11, E + '_slope', 6); b.box(-1, 3, 11, 1, 3, 11, E + '_slope', 2)
      // ---- the engine room on the roof: three engines around the mast
      b.box(-1, 4, 3, 1, 4, 3, E + '_slope', 0); for (const s of [-1, 1]) { b.box(s, 4, 4, s, 4, 8, (_, __, z) => (z === 8 ? [E + '_slope', 2] : z === 4 || z === 5 ? 'combustion_engine' : z === 6 ? 'riveted' : 'grate')) } b.put(0, 4, 4, 'combustion_engine', 2); b.tank(0, 4, 6); b.tank(0, 4, 7); b.put(0, 4, 8, E + '_slope', 2); rotor(b, 0, 5, 5, 7, 2, w)
      // ---- the tail
      b.box(0, 2, 12, 0, 2, 20, (_, __, z) => (z === 16 ? T : E)); b.put(0, 1, 12, E + '_slope', 6); b.put(0, 3, 12, E + '_slope', 2); for (const s of [-1, 1]) b.box(s, 2, 16, s * 3, 2, 17, 'wing', dye(w)); b.put(0, 3, 18, 'wing_slope', dye(w)); b.box(0, 3, 19, 0, 5, 20, E); b.put(0, 5, 19, E + '_slope', 0); tailRotor(b, 1, 5, 20, w)
      b.put(0, -1, 0, 'wheel', 1, { size: 1 }); for (const s of [-1, 1]) { b.put(s * 3, 0, 8, E + '_slope', side(s) + 4); b.put(s * 3, -1, 8, 'wheel', s < 0 ? 1 : 3, { size: 1.5 }) }
      // ---- up front
      b.put(-1, 1, 0, 'helm', 2, { name: 'Transport helicopter' }); const seat = b.put(-1, 1, 1, 'seat', 2 | dye(w), { role: 'driver' }); b.put(1, 1, 1, 'seat', 2 | dye(w), { role: 'passenger' }); const high = b.put(0, 1, 0, 'gauge', SOUTH, { look: 'number', label: 'Height' }), fast = b.put(1, 1, 0, 'gauge', SOUTH, { look: 'number', label: 'Speed' }); b.sign(-1, 2, 3, NORTH, '1 lamps\n2 doors\n3 light below\n4 5 winch'); b.put(-1, 1, 3, D); b.put(-1, 2, 4, D); b.put(-1, 1, 4, D)
      // ---- the cabin: seats along the walls, a stretcher, a shelf with what a rescuer needs
      const watch = b.put(1, 1, 4, 'seat', 1, { role: 'passenger' }); for (const z of [7, 8, 9]) { b.put(-1, 1, z, 'seat', 3 | dye(w), { role: 'passenger' }); } b.put(1, 1, 8, 'bed', 2); b.put(1, 1, 7, 'bed', 6); b.put(1, 1, 9, 'seat', 1 | dye(w), { role: 'passenger' }); b.chest(1, 1, 10, NORTH, [['golden_apple', 8], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['bread', 32], ['chain', 32], ['tool:wrench', 1]]); b.put(-1, 1, 10, 'barrel'); b.sign(0, 2, 10, NORTH, 'Stay seated until\nwe have landed'); b.put(0, 1, 10, D + '_slab')
      // ---- doors that slide back along the outside, and a rail above them
      const doors = [-1, 1].map((s) => { const l = b.put(s * 3, 1, 4, 'slider', SOUTH, { to: 2, speed: 3 }); for (const z of [5, 6]) { b.put(s * 3, 1, z, T + '_pane', 1); b.put(s * 3, 2, z, 'glass_pane', 1) } b.glue([s * 3, 1, 5, s * 3, 2, 6]); return l })
      // ---- the winch on its arm over the right door
      b.box(3, 3, 5, 4, 3, 5, 'steel_slab', 1); b.battery(1, 2, 3); b.put(1, 1, 3, D); const winch = b.put(5, 3, 5, 'winch', DOWN, { most: 40, speed: 4 })
      // ---- signals, on the wall behind the crew and under the roof
      const lit = b.logic(1, 2, 4, 'toggle', {}, UP, NORTH), open = b.logic(-1, 2, 5, 'toggle', {}, UP, NORTH), below = b.logic(-1, 2, 6, 'toggle', {}, UP, NORTH), rope = b.logic(1, 2, 10, 'sub', {}, UP, NORTH);
      const lamps = [b.put(-3, 2, 10, 'headlight', NORTH | RED), b.put(3, 2, 10, 'headlight', NORTH | BLUE), b.put(-1, 0, -2, 'headlight', NORTH), b.put(1, 0, -2, 'headlight', NORTH), b.put(0, 2, 21, 'headlight', SOUTH), b.put(0, 3, 2, 'lamp_off'), b.put(0, 3, 8, 'lamp_off')], down = b.put(0, -1, 3, 'headlight', DOWN), pace = b.put(-1, -1, 4, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, -1, 4, 'sensor', DOWN, { what: 'height', mode: 'value' }), blink = b.put(0, 6, 20, 'headlight', UP | RED)
      b.link(seat, lit, '1'); b.link(lit, lamps); b.link(lit, blink); b.link(seat, open, '2'); b.link(open, doors); b.link(seat, below, '3'); b.link(below, down); for (const q of [seat, watch]) { b.link(q, rope, '5'); b.link(q, rope, '4', 'b') } b.link(rope, winch); b.link(pace, fast); b.link(alt, high)
    },
  },
  {
    name: 'Attack helicopter', group: G, goes: true, up: 2, text: 'The pilot sits behind and flies; the gunner sits in front. The gun under the nose turns to where the gunner looks and fires on a click; a right click fires rockets from the racks, and 3 sends off a missile that flies to where the gunner is looking, all the way. The pilot has 1 for the lamps and 4 for flares.',
    draw(b) {
      const c = b.r.pick(CAMO), P = camo(b, c, 1.6), D = 'aluminum', sl = (x: number, y: number, z: number, v: number) => b.put(x, y, z, P(x, y, z) + '_slope', v), tip = b.r.pick(['red', 'yellow', 'white', 'orange'])
      // ---- the nose and the gunner's place
      b.box(-1, 0, 0, 1, 0, 10, (x, y, z) => (x || z < 4 ? P(x, y, z) : D)); for (const x of [-1, 0, 1]) { sl(x, 0, -1, 4); sl(x, 1, -1, 0) } b.box(-1, 1, 0, 1, 1, 0, (x, y, z) => P(x, y, z)); for (const s of [-1, 1]) for (let z = 1; z < 4; z++) b.put(s, 1, z, P(s, 1, z)); b.box(-1, 2, 0, 1, 2, 0, 'glass_pane'); for (const s of [-1, 1]) { b.put(s, 2, 3, P(s, 2, 3)); b.put(s, 2, 1, 'glass_pane', 1) } for (const x of [-1, 0, 1]) for (const z of [1, 2]) skylight(b, x, 3, z, 'enamel_charcoal')
      const view = b.put(0, 1, 1, 'screen', 0, { look: 'cam' }), eye = b.put(1, -1, 1, 'camera', DOWN, { label: 'Gun', zoom: 2, mode: 'aim' }), aimer = b.put(0, 1, 2, 'seat', 2, { role: 'gunner' }); b.link(eye, view); b.put(0, 1, 3, D)
      // ---- the pilot, one step higher
      b.box(-1, 1, 4, 1, 1, 6, D); b.box(-1, 2, 3, 1, 2, 3, (x, y, z) => P(x, y, z)); b.put(0, 2, 4, 'helm', 2, { name: 'Attack helicopter' }); const seat = b.put(0, 2, 5, 'seat', 2, { role: 'driver' }); const fast = b.put(-1, 2, 4, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), high = b.put(1, 2, 4, 'gauge', SOUTH, { look: 'number', label: 'Height' }); for (const s of [-1, 1]) { b.put(s, 2, 6, P(s, 2, 6)); b.put(s, 3, 4, 'glass_pane', 1); b.put(s, 3, 6, 'glass_pane', 1) } b.box(-1, 3, 3, 1, 3, 3, 'glass_pane'); for (const x of [-1, 0, 1]) for (const z of [4, 5, 6]) skylight(b, x, 4, z, 'enamel_charcoal'); b.box(-1, 2, 7, 1, 4, 7, (x, y, z) => P(x, y, z)); b.put(0, 2, 6, D); b.chest(-1, 1, 7, WEST, [[round(0, 'b', { drive: 'r' }), 16], [round(0, 'g'), 32], ['bread', 8]], 'barrel'); b.chest(1, 1, 7, EAST, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel'); b.put(0, 1, 7, D)
      // ---- engines left and right of the mast, stubs of wings below them
      for (let z = 8; z < 11; z++) { b.put(0, 1, z, D); b.put(0, 2, z, 'steel'); b.put(0, 3, z, z === 8 ? 'steel' : P(0, 3, z)); for (const s of [-1, 1]) { b.put(s, 1, z, P(s, 1, z)); if (z < 10) b.put(s, 2, z, 'combustion_engine', 2); else b.put(s, 2, z, 'grate'); b.put(s, 3, z, P(s, 3, z) + '_slope', s < 0 ? 3 : 1) } } b.tank(0, 2, 9); b.tank(0, 2, 10); b.put(0, 4, 8, D); b.put(-1, 4, 7, P(-1, 4, 7) + '_slab'); b.put(1, 4, 7, P(1, 4, 7) + '_slab'); rotor(b, 0, 6, 8, 7, 2, tip, 'black')
      for (const s of [-1, 1]) b.box(s * 2, 1, 8, s * 5, 1, 9, 'wing', dye('gray'))
      // ---- the tail
      for (const x of [-1, 0, 1]) { sl(x, 1, 11, 6); b.put(x, 2, 11, x ? P(x, 2, 11) + '_slope' : P(0, 2, 11), x ? 2 : 0); if (!x) sl(0, 3, 11, 2) } b.box(-1, 0, 10, 1, 0, 10, (x, y, z) => [P(x, y, z) + '_slope', 6]); b.box(0, 2, 12, 0, 2, 20, (x, y, z) => P(x, y, z)); b.box(-2, 2, 18, 2, 2, 18, (x) => (x ? ['wing', dye('gray')] : null)); sl(0, 3, 18, 0); b.box(0, 3, 19, 0, 4, 20, (x, y, z) => P(x, y, z)); b.put(0, 5, 20, P(0, 5, 20)); sl(0, 5, 19, 0); tailRotor(b, 1, 5, 20, tip)
      for (const s of [-1, 1]) { b.put(s * 2, 0, 5, 'riveted_slope', s < 0 ? 7 : 5); b.put(s * 2, 0, 4, 'steel'); b.put(s * 2, -1, 4, 'steel_fence'); b.put(s * 2, -2, 4, 'wheel', s < 0 ? 1 : 3, { soft: 1.5 }) } b.box(0, -1, 17, 0, 1, 17, 'steel_fence'); b.put(0, -2, 17, 'wheel', 1, { steer: 'no' })
      // ---- what it carries
      mounted(b, 0, -1, 0, gunOf('Machine Gun', { mag: 'l' }), [1, 't'], DOWN, { arc: '90' }); for (const s of [-1, 1]) for (const x of [3, 4]) rack(b, s * x, 0, 8, DOWN, Array.from({ length: 4 }, () => round(0, 'b', { drive: 'r' })))
      const led = [-1, 1].map((s) => rack(b, s * 6, 1, 8, s < 0 ? WEST : EAST, [round(1, 'b', { drive: 'r', guide: 'a' })])), pod = (fn: string): At => b.logic(0, 3, 9 + n++, fn, {}, UP, NORTH); let n = 0; b.put(0, 3, 9, 'air'); b.put(0, 3, 10, 'air'); oneByOne(b, aimer, '3', led, pod)
      const flares = [-1, 1].map((s) => rack(b, s, -1, 9, DOWN, Array.from({ length: 4 }, () => round(0, 'g')))), lit = pod('toggle'); b.link(seat, flares, '4'); b.link(seat, lit, '1')
      const lamps = [b.put(-5, 1, 7, 'headlight', NORTH | RED), b.put(5, 1, 7, 'headlight', NORTH | BLUE), b.put(-1, -1, 0, 'headlight', NORTH), b.put(0, 2, 21, 'headlight', SOUTH)], pace = b.put(-1, -1, 3, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(0, -1, 3, 'sensor', DOWN, { what: 'height', mode: 'value' }); b.link(lit, lamps); b.link(pace, fast); b.link(alt, high)
    },
  },
]
