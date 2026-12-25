import { bedOf, CLOTH, pinState } from '../../content/blocks'
import { COLORS, example } from '../../content/flags'
import type { At, Bench, Preset } from './bench'

// Things that fly. All of them face −z.
const EAST = 0, UP = 2, DOWN = 3, SOUTH = 4, NORTH = 5, RED = 32, BLUE = 48
/** Main color, second color, and the color of the cloth on the wing tips. */
const SPORT: [string, string, string][] = [['white', 'red', 'red'], ['yellow', 'navy', 'blue'], ['cream', 'forest', 'green'], ['sky', 'white', 'sky'], ['red', 'cream', 'red'], ['silver', 'orange', 'orange']]
const FREIGHT: [string, string, string][] = [['white', 'blue', 'blue'], ['forest', 'black', 'green'], ['silver', 'red', 'red'], ['tan', 'brown', 'brown'], ['sky', 'navy', 'blue']]
const SKY: [string, string, string, string][] = [['red', 'silver', 'cherry', 'maroon'], ['blue', 'white', 'walnut', 'navy'], ['orange', 'yellow', 'walnut', 'rust'], ['purple', 'white', 'birch', 'purple'], ['teal', 'white', 'cherry', 'teal'], ['green', 'yellow', 'walnut', 'forest']]
const BUSH: [string, string, string][] = [['yellow', 'black', 'black'], ['orange', 'white', 'orange'], ['white', 'teal', 'teal'], ['red', 'silver', 'red'], ['navy', 'yellow', 'yellow']]
/** What to add to the variant of a wing, a seat or a balloon to dye it. */
export const dye = (hue: string) => Math.max(0, CLOTH.findIndex((c) => c[0] === hue)) << 2

/** Which of the flag colors one of the cloth colors is. */
const hue = (k: string) => Math.max(0, COLORS.findIndex((c) => c.key === k))

/** A cross of blades in front of a hub. */
export function propeller(b: Bench, x: number, y: number, z: number, long = 2, hub = 'enamel_yellow') { for (let i = 1; i <= long; i++) for (const s of [-1, 1]) { b.put(x + s * i, y, z, 'wing', 2); b.put(x, y + s * i, z, 'wing', 2) } b.put(x, y, z, hub); b.glue([x - long, y, z, x + long, y, z], [x, y - long, z, x, y + long, z]) }

export const FLYING: Preset[] = [
  {
    name: 'Propeller plane', group: 'Working vehicles', text: 'Four seats, dials, and parachutes in the chest. Look where you want to fly. 1 lamps, 2 folds the wheels in: they come out again by themselves close to the ground. 3 landing flaps.', up: 2,
    draw(b) {
      const [e, t, w] = b.r.pick(SPORT), E = `enamel_${e}`, T = `enamel_${t}`, D = 'walnut_planks', C = dye(w)
      // the nose: two engines under a cowling
      propeller(b, 0, 1, -2, 2, T); b.put(0, 1, -1, 'hub', NORTH); for (const x of [-1, 0, 1]) { b.put(x, 0, 0, T + '_slope', 4); b.put(x, 1, 0, x ? 'grate' : 'aluminum') } for (const z of [1, 2]) { b.box(-2, 0, z, 2, 0, z, E); for (const s of [-1, 1]) b.put(s * 2, 1, z, z === 1 ? T : E) }
      for (const s of [-1, 1]) b.put(s, 1, 1, 'combustion_engine', 2); b.tank(0, 1, 1); b.box(-1, 1, 2, 1, 1, 2, D); b.box(-2, 2, 1, 2, 2, 1, E + '_slab')
      // the cabin
      b.box(-2, 0, 3, 2, 0, 8, (x) => (Math.abs(x) === 2 ? E : 'aluminum')); for (const s of [-1, 1]) { b.door(s * 2, 1, 4, 'steel', s < 0 ? 1 : 3); for (const z of [3, 5, 6, 7]) { b.put(s * 2, 1, z, z === 5 ? T : E); b.put(s * 2, 2, z, 'glass_pane', 1) } b.box(s * 2, 1, 8, s * 2, 2, 8, E) } b.box(-1, 1, 8, 1, 2, 8, D); b.box(-2, 2, 2, 2, 2, 2, 'glass_pane'); b.box(-2, 3, 7, 2, 3, 8, E + '_slab', 0)
      b.put(-1, 1, 3, 'helm', 2, { name: 'Propeller plane' }); const seat = b.put(-1, 1, 4, 'seat', 2, { role: 'driver' }); for (const [x, z] of [[1, 4], [-1, 6], [1, 6]] as const) b.put(x, 1, z, 'seat', 2, { role: 'passenger' }); b.chest(-1, 1, 7, NORTH, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['bread', 8]]); b.put(1, 1, 7, 'barrel')
      const fast = b.put(0, 1, 3, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), high = b.put(1, 1, 3, 'gauge', SOUTH, { look: 'number', label: 'Height' }); b.sign(1, 2, 3, SOUTH, '1 lamps\n2 wheels\n3 flaps')
      // the tail
      for (const s of [-1, 1]) b.box(s, 1, 9, s, 2, 9, E); b.box(-1, 3, 9, 1, 3, 9, E + '_slope', 2); b.box(-1, 1, 10, 1, 1, 10, E + '_slope', 6); b.box(-1, 2, 10, 1, 2, 10, E); b.put(0, 2, 11, E); b.box(0, 2, 12, 0, 2, 14, T); b.put(0, 3, 12, 'wing_slope', 0); b.box(0, 3, 13, 0, 4, 13, 'wing', 1 | C); b.box(0, 3, 14, 0, 4, 14, 'flap', 4); for (const s of [-1, 1]) { b.box(s, 2, 13, s * 3, 2, 13, 'wing'); b.box(s, 2, 14, s * 3, 2, 14, 'flap') }
      // the wing on top: ailerons at its ends, landing flaps that only listen to the key
      b.box(-9, 3, 3, 9, 3, 6, (x) => ['wing', Math.abs(x) > 6 ? C : 0]); for (const s of [-1, 1]) b.put(s * 3, 2, 5, E + '_slope', s < 0 ? 7 : 5); b.put(0, 3, 5, 'lamp'); const down: At[] = []; for (const s of [-1, 1]) { b.box(s * 6, 3, 7, s * 9, 3, 7, 'flap'); for (const x of [3, 4, 5]) down.push(b.put(s * x, 3, 7, 'flap', 0, { role: 'none' })) }
      // three wheels that fold away
      const legs = [b.put(0, -1, 1, 'hinge', pinState(DOWN, 0), { to: -90, speed: 70 })]; b.put(0, -2, 1, 'wheel', 1); for (const s of [-1, 1]) { legs.push(b.put(s * 2, -1, 6, 'hinge', pinState(DOWN, 2), { to: s < 0 ? 90 : -90, speed: 70 })); b.put(s * 2, -2, 6, 'wheel', s < 0 ? 1 : 3) }
      const lamps = [b.put(-10, 3, 4, 'headlight', NORTH | RED), b.put(10, 3, 4, 'headlight', NORTH | BLUE), b.put(0, 0, -1, 'headlight', NORTH), b.put(0, 2, 15, 'headlight', SOUTH)], blink = b.put(0, 5, 13, 'headlight', SOUTH | RED)
      // what the keys do, behind the back wall
      const lit = b.logic(-1, 2, 7, 'toggle', {}, NORTH, UP), flash = b.logic(0, 2, 7, 'timer', { t: 0.7 }, NORTH, UP), flaps = b.logic(1, 2, 7, 'toggle', {}, NORTH, UP), up = b.logic(0, 1, 7, 'and', {}, NORTH, UP), fold = b.logic(0, 1, 6, 'toggle', {}, DOWN, NORTH), free = b.put(0, -1, 4, 'sensor', DOWN, { what: 'ahead', cmp: '>', n: 7, range: 24 }), pace = b.put(-1, -1, 4, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, -1, 4, 'sensor', DOWN, { what: 'height', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, [...lamps, flash]); b.link(flash, blink); b.link(seat, fold, '2'); b.link(fold, up); b.link(free, up); b.link(up, legs); b.link(seat, flaps, '3'); b.link(flaps, down); b.link(pace, fast); b.link(alt, high)
    },
  },
  {
    name: 'Seaplane', group: 'Working vehicles', text: 'Two engines and two floats: it starts from the water and lands on it. A bunk, a stove and a fishing rod aboard. 1 lamps, 2 landing flaps, 3 lets the anchor down, 4 weighs it. The rudders on the floats steer in the water.',
    draw(b) {
      const [e, t, w] = b.r.pick(BUSH), E = `enamel_${e}`, T = `enamel_${t}`, D = 'birch_planks', C = dye(w)
      // the floats, with a rudder behind each, and the struts that carry the plane
      for (const s of [-1, 1]) { b.box(s * 3, -1, 1, s * 5, -1, 13, 'balloon', C); b.box(s * 4, -1, 1, s * 4, -1, 13, 'aluminum'); b.box(s * 3, 0, 0, s * 5, 0, 14, 'balloon', C); b.put(s * 4, -1, 0, 'aluminum_slope', 4); b.box(s * 4, 0, 1, s * 4, 0, 12, 'aluminum_slab', 1); b.put(s * 4, -1, 14, 'flap', 4, { role: 'yaw' }); for (const z of [2, 9]) { b.put(s * 3, 1, z, 'aluminum_fence'); b.put(s * 3, 2, z, 'aluminum_fence') } b.put(s * 4, 1, 5, 'aluminum_stairs', s < 0 ? 3 : 1); b.put(s * 3, 2, 5, 'aluminum_stairs', s < 0 ? 3 : 1); b.put(s * 3, 1, 5, 'aluminum_fence') }
      for (const z of [2, 9]) b.box(-2, 0, z, 2, 0, z, 'aluminum_slab', 1)
      // the hull: floor, walls with a stripe, windows, roof
      b.box(-1, 2, 0, 1, 2, 0, T + '_slope', 4); b.box(-2, 2, 1, 2, 2, 12, (x) => (Math.abs(x) === 2 ? [T + '_slab', 1] : [D + '_slab', 1])); b.box(-1, 3, 0, 1, 3, 0, E); b.box(-1, 4, 0, 1, 4, 0, E + '_slope', 0)
      for (const s of [-1, 1]) { b.put(s * 2, 3, 1, E); b.box(s * 2, 3, 2, s * 2, 3, 12, (_, __, z) => (z === 5 ? null : [E + '_pane', 1])); b.box(s * 2, 4, 2, s * 2, 4, 11, (_, __, z) => (z === 5 ? null : [z === 4 || z === 8 ? E + '_pane' : 'glass_pane', 1])); b.put(s * 2, 4, 1, 'glass_pane', 1); b.put(s * 2, 4, 12, E); b.door(s * 2, 3, 5, 'birch', s < 0 ? 1 : 3) }
      b.box(-1, 4, 1, 1, 4, 1, 'glass_pane'); b.box(-2, 5, 1, 2, 5, 4, E + '_slab'); b.box(-2, 5, 10, 2, 5, 12, E + '_slab')
      b.put(-1, 3, 1, 'helm', 2, { name: 'Seaplane' }); const seat = b.put(-1, 3, 2, 'seat', 2 | C, { role: 'driver' }); b.put(1, 3, 2, 'seat', 2 | C, { role: 'passenger' }); const fast = b.put(0, 3, 1, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), high = b.put(1, 3, 1, 'gauge', SOUTH, { look: 'number', label: 'Height' }); b.sign(1, 4, 2, SOUTH, '1 lamps\n2 flaps\n3 4 anchor')
      // behind the seats: a bunk, a bench, a stove and everything for a day of fishing
      b.put(-1, 3, 9, 'bed', 2); b.put(-1, 3, 8, 'bed', 6); b.put(1, 3, 7, 'seat', 1 | C, { role: 'passenger' }); b.put(1, 3, 8, 'seat', 1 | C, { role: 'passenger' }); b.chest(1, 3, 11, NORTH, [['fishing_rod', 1], ['parachute', 1], ['parachute', 1], ['bread', 12], ['grappling_hook', 1]]); b.put(-1, 3, 11, 'barrel'); b.put(1, 3, 10, 'furnace', 3); b.sign(0, 4, 11, NORTH, 'Gone\nfishing'); b.put(0, 3, 12, D); b.put(-1, 3, 12, D); b.put(1, 3, 12, D); b.box(-1, 4, 12, 1, 4, 12, D)
      // the tail
      b.box(-1, 3, 13, 1, 4, 13, E); b.box(-1, 5, 13, 1, 5, 13, E + '_slope', 2); b.box(-1, 3, 14, 1, 3, 14, E + '_slope', 6); b.box(-1, 4, 14, 1, 4, 14, E); b.box(0, 4, 15, 0, 4, 18, T); b.put(0, 5, 15, 'wing_slope', C); b.box(0, 5, 16, 0, 5, 17, 'wing', 1 | C); b.box(0, 6, 16, 0, 6, 17, 'wing', 1 | C); b.box(0, 7, 17, 0, 7, 17, 'wing', 1 | C); b.box(0, 5, 18, 0, 7, 18, 'flap', 4); for (const s of [-1, 1]) { b.box(s, 4, 16, s * 4, 4, 17, (x) => ['wing', Math.abs(x) > 2 ? C : 0]); b.box(s, 4, 18, s * 4, 4, 18, 'flap') }
      // the wing, with an engine and a tank on each side
      b.box(-12, 5, 5, 12, 5, 9, (x) => ['wing', Math.abs(x) > 9 ? C : 0]); b.put(0, 5, 7, 'lamp'); const down: At[] = []
      for (const s of [-1, 1]) {
        b.put(s * 6, 5, 3, 'hub', NORTH); propeller(b, s * 6, 5, 2, 2, T); b.put(s * 6, 5, 4, 'combustion_engine', 2); b.put(s * 6, 6, 4, 'combustion_engine', 2); b.tank(s * 6, 5, 5); b.tank(s * 6, 6, 5); for (const d of [-1, 1]) { b.put(s * 6 + d, 5, 4, T + '_slab', 0); b.put(s * 6 + d, 6, 5, E + '_slope', d < 0 ? 3 : 1) } b.put(s * 6, 6, 6, E + '_slope', 2); b.put(s * 6, 6, 3, E + '_slope', 0)
        b.box(s * 9, 5, 10, s * 12, 5, 10, 'flap'); for (const x of [4, 5, 6, 7]) down.push(b.put(s * x, 5, 10, 'flap', 0, { role: 'none' }))
      }
      const lamps = [b.put(-13, 5, 6, 'headlight', NORTH | RED), b.put(13, 5, 6, 'headlight', NORTH | BLUE), b.put(-3, 5, 4, 'headlight', NORTH), b.put(3, 5, 4, 'headlight', NORTH), b.put(0, 4, 19, 'headlight', SOUTH)], blink = b.put(0, 8, 17, 'headlight', SOUTH | RED), anchor = b.put(0, -1, 2, 'winch', DOWN, { most: 32, speed: 4, free: 'no' })
      const lit = b.logic(-1, 4, 11, 'toggle', {}, NORTH, UP), flash = b.logic(1, 4, 11, 'timer', { t: 0.7 }, NORTH, UP), flaps = b.logic(-1, 4, 10, 'toggle', {}, UP, NORTH), wind = b.logic(1, 5, 11, 'sub', {}, UP, NORTH), pace = b.put(-1, 1, 6, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, 1, 6, 'sensor', DOWN, { what: 'height', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, [...lamps, flash]); b.link(flash, blink); b.link(seat, flaps, '2'); b.link(flaps, down); b.link(seat, wind, '3'); b.link(seat, wind, '4', 'b'); b.link(wind, anchor); b.link(seat, anchor, '3', 'grab'); b.link(seat, anchor, '4', 'drop'); b.link(pace, fast); b.link(alt, high)
    },
  },
  {
    name: 'Cargo plane', group: 'Working vehicles', text: 'Four engines and a hold that a car drives into over the ramp at the tail. 1 lamps, 2 opens and closes the ramp, 3 landing flaps. In the hold, the light turns from red to blue once it is high enough to jump.', up: 1,
    draw(b) {
      const [e, t, w] = b.r.pick(FREIGHT), E = `enamel_${e}`, T = `enamel_${t}`, C = dye(w), out = (s: number) => (s < 0 ? 3 : 5)
      // the nose and the cockpit
      b.box(-2, 0, -1, 2, 0, -1, T + '_slope', 4); b.box(-2, 1, -1, 2, 1, -1, T + '_slope', 0); b.box(-3, 0, 0, 3, 0, 0, E + '_slab', 1); b.box(-3, 1, 0, 3, 1, 0, E + '_slope', 0); b.box(-2, 1, 0, 2, 1, 0, E)
      b.box(-3, 0, 1, 3, 0, 6, (x) => [Math.abs(x) === 3 ? E + '_slab' : 'aluminum_slab', 0]); b.box(-3, 1, 1, 3, 1, 1, E); b.box(-3, 2, 1, 3, 3, 1, 'glass_pane'); b.box(0, 2, 1, 0, 3, 1, E); b.box(-3, 4, 1, 3, 4, 1, E + '_slope', 0); b.box(-3, 5, 2, 3, 5, 2, E + '_slope', 0)
      for (const s of [-1, 1]) { const o = out(s); b.put(s * 4, 1, 1, E + '_slope', s < 0 ? 3 : 1); b.box(s * 4, 1, 2, s * 4, 4, 6, (_, y, z) => (y > 1 && y < 4 && z < 4 ? ['glass_pane', 1] : [y === 1 ? T + '_slab' : E + '_slab', o])); b.put(s * 4, 5, 2, E + '_slab', 0); b.put(s * 4, 4, 1, E + '_slab', 0); b.box(s * 4, 5, 3, s * 4, 5, 22, E + '_slope', s < 0 ? 3 : 1) }
      b.box(-3, 5, 3, 3, 5, 22, (x, _, z) => (x === 0 && [4, 9, 13, 17, 21].includes(z) ? 'lamp' : ['wing', Math.abs(x) < 2 ? C : 0]))
      b.put(-1, 1, 2, 'helm', 2, { name: 'Cargo plane' }); const seat = b.put(-1, 1, 3, 'seat', 2 | C, { role: 'driver' }); b.put(1, 1, 3, 'seat', 2 | C, { role: 'passenger' }); const dial = ([['Speed', 0], ['Height', 1], ['Heading', 2]] as const).map(([label, x]) => b.put(x, 1, 2, 'gauge', SOUTH, x < 2 ? { look: 'number', label } : { label })); b.put(-2, 1, 2, 'walnut_planks'); b.sign(0, 3, 2, SOUTH, '1 lamps\n2 ramp\n3 flaps')
      b.door(-4, 1, 5, 'steel', 1); b.put(3, 1, 5, 'bed_blue', 2); b.put(3, 1, 4, 'bed_blue', 6); b.chest(-2, 1, 5, NORTH, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['bread', 16], ['tool:wrench', 1]]); b.box(-3, 1, 6, 3, 4, 6, 'aluminum_pane'); b.door(0, 1, 6, 'steel', 2)
      // the hold: a low floor, ribs, benches along the walls
      b.box(-3, 0, 7, 3, 0, 23, (x, _, z) => [Math.abs(x) === 3 ? E + '_slab' : z % 4 === 3 ? 'steel_slab' : 'aluminum_slab', 0])
      for (const s of [-1, 1]) {
        const o = out(s); b.box(s * 4, 0, 1, s * 4, 0, 22, E + '_slab', 1); b.box(s * 4, 1, 7, s * 4, 4, 22, (_, y, z) => (z % 5 === 2 ? [E + '_slab', o] : y === 3 && z % 5 === 4 ? ['glass_pane', 1] : [(y === 2 ? T : E) + '_pane', 1])); b.box(s * 3, 1, 22, s * 3, 4, 22, E + '_slab', s < 0 ? 3 : 5)
        for (const z of [8, 10, 12, 14, 16]) b.put(s * 3, 1, z, 'seat', (s < 0 ? 3 : 1) | C, { role: 'passenger' })
        b.box(s * 5, 1, 12, s * 5, 1, 18, (_, __, z) => (z === 12 ? [T + '_slope', 0] : z === 18 ? [T + '_slope', 2] : [T + '_slab', 0])); for (const z of [13, 16]) b.put(s * 5, 0, z, 'wheel', s < 0 ? 1 : 3, { size: 1.5, soft: 1.2 }); b.put(s * 4, 0, 3, 'wheel', s < 0 ? 1 : 3, { size: 1.5, soft: 1.2 })
        b.box(s * 4, 2, 23, s * 4, 5, 23, (_, y) => (y === 2 ? [E + '_slope', 6] : [E + '_slab', o])); b.put(s * 4, 4, 24, E + '_slope', 6); b.put(s * 4, 5, 24, E + '_slab', o); b.put(s * 4, 5, 25, E + '_slope', 6)
      }
      b.sign(-2, 2, 7, SOUTH, 'Red: wait\nBlue: jump!'); b.chest(2, 1, 7, SOUTH, [['parachute', 1], ['parachute', 1], ['chain', 16]])
      const ramp = b.put(3, 0, 23, 'hinge', pinState(UP, 0), { to: 99, speed: 40 }); b.box(-2, 1, 23, 2, 6, 23, 'grate_pane', 0); b.put(3, 1, 23, 'steel_pane', 0); b.glue([-2, 1, 23, 3, 6, 23]);
      // the tail, held up by a boom so that the ramp has room
      b.box(-1, 6, 18, 1, 6, 22, (_, __, z) => (z === 18 ? [E + '_slope', 0] : E + '_slab')); b.box(-1, 7, 21, 1, 7, 31, (x, _, z) => (z === 21 ? [E + '_slope', 0] : x ? [E + '_slab', 0] : E)); b.box(-1, 6, 21, 1, 6, 22, E); for (const s of [-1, 1]) { b.box(s * 2, 6, 21, s * 3, 6, 22, (_, __, z) => [E + (z === 21 ? '_slope' : '_slab'), z === 21 ? 0 : 1]); b.box(s * 2, 7, 22, s * 3, 7, 25, E + '_slab', 0); b.box(s * 2, 7, 28, s * 10, 7, 30, (x) => ['wing', Math.abs(x) > 7 ? C : 0]); b.box(s * 2, 7, 31, s * 10, 7, 31, 'flap'); b.put(s * 4, 6, 22, E + '_slab', out(s)); b.put(s * 4, 6, 23, E + '_slab', out(s)); b.put(s * 4, 6, 24, E + '_slab', out(s)); b.put(s * 4, 6, 25, E + '_slope', 6); b.box(s * 4, 7, 22, s * 4, 7, 25, E + '_slab', 0) }
      b.put(0, 8, 25, 'wing_slope', C); for (let y = 8; y <= 13; y++) { b.box(0, y, Math.min(30, 26 + (y - 8) / 2 | 0), 0, y, 30, 'wing', 1 | (y > 9 ? C : 0)); if (y < 13) b.put(0, y, 31, 'flap', 4) }
      // the wing and its four engines
      b.box(-24, 5, 9, 24, 5, 14, (x) => (Math.abs(x) < 4 ? null : ['wing', Math.abs(x) > 20 ? C : 0])); const down: At[] = []
      for (const s of [-1, 1]) {
        for (const q of [9, 16]) { const x = s * q; b.put(x, 5, 7, 'hub', NORTH); propeller(b, x, 5, 6, 3, T); b.put(x, 5, 8, 'combustion_engine', 2); b.put(x, 6, 8, 'combustion_engine', 2); b.tank(x, 5, 9); b.tank(x, 6, 9); b.put(x, 6, 7, E + '_slope', 0); b.box(x, 6, 10, x, 6, 11, (_, __, z) => (z === 10 ? E : [E + '_slope', 2])); b.put(x, 4, 8, E + '_slope', 4); b.put(x, 4, 9, E); b.put(x, 4, 10, E + '_slope', 6); for (const d of [-1, 1]) { b.put(x + d, 5, 8, T + '_slab', 0); b.box(x + d, 6, 8, x + d, 6, 10, E + '_slope', d < 0 ? 3 : 1) } }
        b.box(s * 17, 5, 15, s * 24, 5, 15, 'flap'); for (let x = 5; x <= 15; x++) down.push(b.put(s * x, 5, 15, 'flap', 0, { role: 'none' }))
      }
      // lamps, and what the keys do: on the wall behind the crew
      const lamps = [b.put(-25, 5, 11, 'headlight', NORTH | RED), b.put(25, 5, 11, 'headlight', NORTH | BLUE), b.put(-3, 0, -1, 'headlight', NORTH), b.put(3, 0, -1, 'headlight', NORTH), b.put(0, 7, 32, 'headlight', SOUTH)], blink = b.put(0, 14, 30, 'headlight', SOUTH | RED), wait = b.put(-1, 4, 7, 'headlight', SOUTH | RED), jump = b.put(1, 4, 7, 'headlight', SOUTH | BLUE), beep = b.put(2, 4, 7, 'sounder', SOUTH, { sound: 'beep' })
      const lit = b.logic(-3, 4, 5, 'toggle', {}, NORTH, UP), flash = b.logic(-2, 4, 5, 'timer', { t: 0.7 }, NORTH, UP), flaps = b.logic(-1, 4, 5, 'toggle', {}, NORTH, UP), open = b.logic(0, 4, 5, 'toggle', {}, NORTH, UP), low = b.logic(1, 4, 5, 'not', {}, NORTH, UP), red = b.logic(2, 4, 5, 'and', {}, NORTH, UP), blue = b.logic(3, 4, 5, 'and', {}, NORTH, UP)
      const pace = b.put(-1, 6, 4, 'sensor', UP, { what: 'speed', mode: 'value' }), alt = b.put(1, 6, 4, 'sensor', UP, { what: 'height', mode: 'value' }), way = b.put(-1, 6, 6, 'sensor', UP, { what: 'heading', mode: 'value' }), high = b.put(1, 6, 6, 'sensor', UP, { what: 'height', cmp: '>', n: 24 })
      b.link(seat, lit, '1'); b.link(lit, [...lamps, flash]); b.link(flash, blink); b.link(seat, open, '2'); b.link(open, ramp); b.link(ramp, beep, 'moving'); b.link(seat, flaps, '3'); b.link(flaps, down); b.link(high, [low, blue]); b.link(open, [red, blue]); b.link(low, red); b.link(red, wait); b.link(blue, jump); b.link(pace, dial[0]); b.link(alt, dial[1]); b.link(way, dial[2])
    },
  },
  {
    name: 'Airship', group: 'Working vehicles', text: 'Eight burners keep it up and two propellers drive it. Jump and sneak take it up and down. A kitchen, four bunks and a balcony. 1 lamps, 2 searchlight, 3 lets the mooring rope down, 4 winds it in: once the hook has caught the ground, that pulls the airship down to it. 5 lets go. The left mouse button blows the whistle.',
    draw(b) {
      const [c1, c2, wood, t] = b.r.pick(SKY), P = wood + '_planks', T = `enamel_${t}`, A = dye(c1), C = dye(c2), Y = 14, Z = 7, inside = (x: number, y: number, z: number) => (x / 5.7) ** 2 + ((y - Y) / 4.8) ** 2 + ((z - Z) / 14.4) ** 2 <= 1
      // the balloon: an empty skin in stripes, with fins and a rudder at the back
      b.box(-6, Y - 5, Z - 15, 6, Y + 5, Z + 15, (x, y, z) => { if (!inside(x, y, z)) return null; if ([-1, 1].every((i) => [-1, 1].every((j) => inside(x + i, y + j, z) && inside(x + i, y, z + j) && inside(x, y + i, z + j)))) return null; return ['balloon', Math.abs(z - Z) > 12 ? A : Math.floor((Math.atan2(y - Y + 0.01, x) / Math.PI + 1) * 6 + 0.5) % 2 ? A : C] })
      for (let z = 15; z <= 21; z++) for (let q = 1; q <= 7; q++) { if (q > (z - 11) * 0.9 + 1.5) continue; for (const [x, y] of [[0, Y + q], [0, Y - q], [q, Y], [-q, Y]]) if (!inside(x, y, z)) b.put(x, y, z, 'balloon', q > 5 ? C : A) }
      b.box(0, Y + 1, 22, 0, Y + 6, 22, 'flap', 4); b.box(0, Y - 6, 22, 0, Y - 1, 22, 'flap', 4)
      // the gondola: skids, a floor, walls with windows all round, a flat roof
      for (const s of [-1, 1]) { b.box(s * 2, 0, 1, s * 2, 0, 12, P + '_slab', 1); b.put(s * 2, 0, 0, P + '_slope', 4) }
      b.box(-3, 1, 0, 3, 1, 14, (x, _, z) => ((z === 0 || z === 14) && Math.abs(x) === 3 ? null : z === 0 || Math.abs(x) === 3 ? [T + '_slab', 1] : [P + '_slab', 1])); b.box(-2, 0, 3, 2, 0, 3, P + '_slab', 1); b.box(-2, 0, 10, 2, 0, 10, P + '_slab', 1)
      b.box(-2, 2, 0, 2, 2, 0, P + '_slab', 4); b.box(-2, 3, 0, 2, 3, 0, 'glass_pane'); b.box(-2, 4, 0, 2, 4, 0, P + '_slab', 1)
      for (const s of [-1, 1]) { const o = s < 0 ? 3 : 5; b.box(s * 3, 2, 1, s * 3, 4, 12, (_, y, z) => (z === 5 && y < 4 ? null : y === 3 && z % 5 !== 1 && z !== 12 ? ['glass_pane', 1] : [y === 4 ? T + '_slab' : P + '_slab', o])); b.door(s * 3, 2, 5, wood, s < 0 ? 1 : 3) }
      b.box(-2, 2, 12, 2, 4, 12, (x, y) => (x === 0 && y < 4 ? null : y === 3 ? 'glass_pane' : [P + '_slab', 2])); b.door(0, 2, 12, wood, 0); b.box(-3, 5, 0, 3, 5, 12, (x, _, z) => (x === 0 && [3, 7, 11].includes(z) ? 'lamp' : [Math.abs(x) === 3 || z === 0 || z === 12 ? 'brass_slab' : T + '_slab', 0]))
      // the balcony at the back
      b.box(-2, 2, 14, 2, 2, 14, P + '_fence'); for (const s of [-1, 1]) { b.put(s * 3, 2, 13, P + '_fence'); b.put(s * 3, 1, 13, T + '_slab', 1) } b.flag(2, 3, 14, example(false, 1, hue(c1), [['rays', hue(c2)], ['disc', hue(c1)]]), 0); b.put(-2, 2, 13, 'seat', 0 | A, { role: 'passenger' })
      // the bridge
      b.put(0, 2, 1, 'helm', 2, { name: 'Airship' }); const seat = b.put(0, 2, 2, 'seat', 2 | A, { role: 'driver' }), high = b.put(-1, 2, 1, 'gauge', SOUTH, { look: 'number', label: 'Height' }), fast = b.put(1, 2, 1, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), way = b.put(2, 2, 1, 'gauge', SOUTH, { label: 'Heading' }); b.put(-2, 2, 1, 'pot', 1); b.sign(1, 4, 1, SOUTH, '1 lamps\n2 searchlight\nClick whistle'); b.sign(-1, 4, 1, SOUTH, '3 4 5 mooring\nJump: up\nSneak: down')
      // the saloon, the kitchen, the bunks
      b.put(-2, 2, 4, 'seat', 0 | A, { role: 'passenger' }); b.put(-2, 2, 7, 'seat', 2 | A, { role: 'passenger' }); b.put(2, 2, 7, 'craft'); b.put(2, 2, 8, 'furnace', 1); b.put(2, 2, 9, 'barrel'); b.chest(-2, 2, 9, EAST, [['bread', 16], ['apple', 12], ['steak', 8], ['parachute', 1], ['parachute', 1], ['grappling_hook', 1]]); b.put(-2, 2, 8, 'shelf', 3); b.put(2, 4, 8, 'hand_lantern', 1); b.put(-2, 4, 4, 'hand_lantern', 1); b.box(0, 2, 4, 0, 2, 9, 'rug_' + c1)
      for (const s of [-1, 1]) for (const y of [2, 3]) { b.put(s * 2, y, 10, bedOf(c1), 2 | 4); b.put(s * 2, y, 11, bedOf(c1), 2) }
      b.battery(1, 0, 1); b.put(-1, 0, 1, P + '_slab', 1)
      // the burners on the roof, and what the balloon hangs on
      for (const x of [-1, 1]) for (const z of [2, 5, 8, 11]) b.put(x, 6, z, 'burner'); for (const s of [-1, 1]) for (const z of [0, 4, 8, 12]) for (let y = 6; y < Y && !inside(s * 3, y, z); y++) b.put(s * 3, y, z, 'chain')
      // an engine on each side, on an arm
      for (const s of [-1, 1]) { b.box(s * 4, 3, 8, s * 5, 3, 8, 'steel_slab', 1); b.put(s * 4, 2, 8, T + '_slope', s < 0 ? 7 : 5); b.put(s * 6, 3, 7, 'hub', NORTH); propeller(b, s * 6, 3, 6, 2, T); b.put(s * 6, 3, 8, 'combustion_engine', 2); b.tank(s * 6, 3, 9); b.put(s * 6, 4, 8, T + '_slab', 0); b.put(s * 6, 4, 9, T + '_slope', 2); b.put(s * 6, 2, 8, T + '_slab', 1); b.put(s * 6, 2, 9, T + '_slope', 6) }
      const lamps = [b.put(-6, 3, 10, 'headlight', SOUTH | RED), b.put(6, 3, 10, 'headlight', SOUTH | BLUE), b.put(0, 1, 15, 'headlight', SOUTH)], eye = b.put(0, 0, 6, 'headlight', DOWN), bow = b.put(0, 1, -1, 'headlight', NORTH), rope = b.put(0, 0, 1, 'winch', DOWN, { most: 48, speed: 5, free: 'no' }), horn = b.put(0, 4, -1, 'sounder', NORTH, { sound: 'whistle', note: 12 })
      const lit = b.logic(-1, 4, 11, 'toggle', {}, NORTH, UP), beam = b.logic(1, 4, 11, 'toggle', {}, NORTH, UP), wind = b.logic(2, 4, 11, 'sub', {}, NORTH, UP), pace = b.put(-1, 0, 7, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, 0, 7, 'sensor', DOWN, { what: 'height', mode: 'value' }), north = b.put(0, 0, 8, 'sensor', DOWN, { what: 'heading', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, lamps); b.link(seat, beam, '2'); b.link(beam, [eye, bow]); b.link(seat, wind, '3'); b.link(seat, wind, '4', 'b'); b.link(wind, rope); b.link(seat, rope, '3', 'grab'); b.link(seat, rope, '5', 'drop'); b.link(seat, horn, 'fire'); b.link(alt, high); b.link(pace, fast); b.link(north, way)
    },
  },
]
