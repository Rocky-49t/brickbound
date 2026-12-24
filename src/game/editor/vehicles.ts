import { pinState } from '../../content/blocks'
import type { At, Bench, Preset } from './bench'
import type { Cfg } from '../../net/codec'

// Things that drive, on roads, off them and on rails. All of them face −z.
const UP = 2, DOWN = 3, EAST = 0, WEST = 1, SOUTH = 4, NORTH = 5, AMBER = 16, RED = 32
/** Paint and trim that go together. */
const SPORT: [string, string][] = [['red', 'cream'], ['forest', 'tan'], ['navy', 'silver'], ['yellow', 'charcoal'], ['sky', 'white'], ['orange', 'cream'], ['black', 'red'], ['white', 'navy']]
const TOUGH: [string, string][] = [['tan', 'umber'], ['forest', 'cream'], ['orange', 'charcoal'], ['silver', 'navy'], ['seafoam', 'white']]
const HAUL: [string, string][] = [['blue', 'white'], ['red', 'silver'], ['teal', 'cream'], ['maroon', 'tan'], ['green', 'yellow']]
const RAIL: [string, string][] = [['forest', 'red'], ['navy', 'red'], ['black', 'red'], ['maroon', 'black']]

const wheel = (b: Bench, x: number, y: number, z: number, side: number, cfg: Cfg = {}) => b.put(x, y, z, 'wheel', side < 0 ? 1 : 3, Object.keys(cfg).length ? cfg : undefined)
/** A logic block underneath something, where nobody sees it. */
const below = (b: Bench, x: number, y: number, z: number, fn: string, more: Cfg = {}) => b.logic(x, y, z, fn, more, DOWN, NORTH)

/** Four wide and ten long: small enough for the Garage and for the trailer of the truck. */
export function roadster(b: Bench) {
  const [e, t] = b.r.pick(SPORT), E = `enamel_${e}`, T = `enamel_${t}`
  // the bottom: sills, axles, floor
  for (const x of [0, 3]) { for (const z of [2, 3, 4, 5, 6, 7]) b.put(x, 0, z, E + (z > 2 && z < 7 ? '_slab' : ''), z > 2 && z < 7 ? 1 : 0); for (const z of [1, 8]) wheel(b, x, 0, z, x ? 1 : -1, { soft: 1.4 }); b.put(x, 0, 0, E + '_slab', 1) }
  for (const x of [1, 2]) { b.put(x, 0, 0, 'grate_slab', 1); b.put(x, 0, 2, 'combustion_engine', 2); b.put(x, 0, 5, 'aluminum_slab', 1) }
  // bonnet, dash, sides and tail
  b.box(1, 1, 0, 2, 1, 0, E + '_slope', 0); b.box(0, 1, 2, 3, 1, 4, (x, _, z) => (z < 4 && (x === 1 || x === 2) ? T : E)); for (const x of [0, 3]) b.put(x, 1, 1, E)
  b.box(0, 1, 7, 3, 1, 7, E); for (const x of [0, 3]) b.put(x, 1, 8, E); b.box(1, 1, 9, 2, 1, 9, T); b.box(0, 2, 4, 3, 2, 4, 'glass_pane')
  for (const x of [0, 3]) b.put(x, 2, 7, T + '_slab')
  // lamps: pop-up lights in the bonnet, indicators, red lights
  const amber: At[][] = [[], []]; for (const x of [0, 3]) { amber[x ? 1 : 0].push(b.put(x, 1, 0, 'headlight', NORTH | AMBER), b.put(x, 0, 9, 'headlight', SOUTH | AMBER)) }
  const stop = [0, 3].map((x) => b.put(x, 1, 9, 'headlight', SOUTH | RED)), pop = b.put(1, 0, 1, 'piston', UP, { to: 1, speed: 4 }), eyes = [1, 2].map((x) => b.put(x, 1, 1, 'headlight', NORTH)); b.glue([1, 1, 1, 2, 1, 1])
  // a bumper, a number plate and two pipes
  for (const x of [1, 2]) b.small(x, 0, 9, ['steel', 2, 0, 5, 2, 16, 9, 6], ['enamel_charcoal', 2, 0, 0, 0, 16, 16, 2], [T, 2, x === 1 ? 8 : 0, 4, 6, x === 1 ? 16 : 8, 10, 7], ['steel', 2, x === 1 ? 2 : 10, 1, 2, x === 1 ? 6 : 14, 4, 9])
  // doors that swing out and a lid over the trunk
  const doors = [[0, 3, -68], [3, 5, 68]].map(([x, v, to]) => { b.put(x, 1, 5, E + '_slab', v); b.put(x, 1, 6, E + '_slab', v); b.glue([x, 1, 5, x, 1, 6]); return b.put(x, 1, 4, 'hinge', pinState(SOUTH, 1), { to, speed: 110 }) })
  b.chest(1, 1, 8, NORTH, [['tool:wrench', 1], ['apple', 4], ['torch', 16]]); b.tank(2, 1, 8)
  const lid = b.put(1, 2, 7, 'hinge', pinState(SOUTH, 0), { to: -70, speed: 90 }); b.box(0, 2, 8, 3, 2, 8, E + '_slab'); b.box(0, 2, 9, 3, 2, 9, T + '_slope', 0); b.glue([0, 2, 8, 3, 2, 9])
  // inside
  b.put(1, 1, 5, 'helm', 2, { name: 'Roadster' }); const seat = b.put(1, 1, 6, 'seat', 2, { role: 'driver' }); b.put(2, 1, 6, 'seat', 2, { role: 'passenger' }); b.sign(2, 1, 5, SOUTH, '1 garage 2 lights\n3 trunk  Click horn\nSpace brakes')
  // what listens to the keys
  const horn = b.put(2, 0, 1, 'sounder', NORTH, { note: 16 }), radio = b.put(2, 2, 7, 'radio', UP, { ch: 'garage' }); b.link(seat, radio, '1'); b.link(seat, horn, 'fire')
  const lit = below(b, 2, 0, 3, 'toggle'), brake = below(b, 1, 0, 4, 'or'), left = below(b, 2, 0, 4, 'timer', { t: 0.35 }), right = below(b, 1, 0, 6, 'timer', { t: 0.35 }), open = below(b, 2, 0, 6, 'and'), empty = below(b, 1, 0, 7, 'not'), boot = below(b, 1, 0, 8, 'toggle')
  const near = b.put(2, 0, 7, 'sensor', DOWN, { what: 'player', range: 3.6 }); b.put(2, 0, 8, 'riveted')
  b.link(seat, lit, '2'); b.link(lit, [pop, ...eyes]); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(lit, brake); b.link(brake, stop); b.link(seat, left, 'a'); b.link(seat, right, 'd'); b.link(left, amber[0]); b.link(right, amber[1])
  // The doors open for whoever comes up to it, and close once somebody is at the wheel.
  b.link(near, open); b.link(seat, empty, 'taken'); b.link(empty, open); b.link(open, doors); b.link(seat, boot, '3'); b.link(boot, lid)
}

export const DRIVING: Preset[] = [
  {
    name: 'Roadster', group: 'Working vehicles', text: 'Its doors open for you. 1 opens the Garage, 2 raises the lights, 3 lifts the trunk lid, the left mouse button sounds the horn.', draw: roadster,
  },
  {
    name: 'Off-roader', group: 'Working vehicles', text: 'Big wheels on soft springs, and a winch in the bumper that pulls it out of anything: 3 lets out rope, 4 winds it in, 5 lets go.',
    draw(b) {
      const [e, t] = b.r.pick(TOUGH), E = `enamel_${e}`, T = `enamel_${t}`
      // a frame between the wheels
      b.box(-1, 1, 0, 1, 1, 9, (_, __, z) => (z === 0 || z === 9 ? 'steel' : 'aluminum')); for (const s of [-1, 1]) for (const z of [1, 7]) wheel(b, s * 2, 0, z, s, { size: 2, soft: 1.75 })
      for (const s of [-1, 1]) { b.put(s, 0, 1, 'steel_slab', 1); b.put(s, 0, 7, 'steel_slab', 1) } b.put(0, 1, 2, 'combustion_engine', 2); b.put(0, 1, 3, 'combustion_engine', 2); b.tank(0, 1, 8)
      // bonnet with a stripe, fenders, a grille
      b.box(-2, 2, 0, 2, 2, 2, (x) => (x === 0 ? T : E)); b.box(-1, 2, 0, 1, 2, 0, 'grate'); for (const s of [-1, 1]) { b.put(s * 2, 2, 0, 'headlight', NORTH); b.put(s * 2, 1, 3, 'steel_slab', 1); b.put(s * 2, 1, 4, 'steel_slab'); b.put(s * 2, 1, 5, 'steel_slab') }
      // the cabin
      for (const s of [-1, 1]) { b.box(s * 2, 2, 3, s * 2, 2, 7, E); b.door(s * 2, 2, 4, 'steel', s < 0 ? 1 : 3); b.put(s * 2, 3, 3, E); b.put(s * 2, 3, 5, E); b.box(s * 2, 3, 6, s * 2, 3, 7, 'glass_pane', 1) } b.box(-1, 2, 3, 1, 2, 3, E); b.box(-1, 3, 3, 1, 3, 3, 'glass_pane'); b.box(-2, 2, 8, 2, 3, 8, (x, y) => (x === 0 ? null : y === 3 && Math.abs(x) === 1 ? 'glass_pane' : E)); b.door(0, 2, 8, 'steel', 2)
      b.box(-2, 4, 3, 2, 4, 8, (x, _, z) => (z === 3 ? [T + '_slope', 0] : [T + '_slab', 0])); b.box(-1, 1, 4, 1, 1, 7, 'grate'); b.put(0, 1, 8, 'tank'); b.note([0, 1, 8], { tank: ['fuel', 16] })
      b.put(-1, 2, 4, 'helm', 2); const seat = b.put(-1, 2, 5, 'seat', 2, { role: 'driver' }); b.put(1, 2, 5, 'seat', 2, { role: 'passenger' }); for (const x of [-1, 1]) b.put(x, 2, 7, 'seat', 2, { role: 'passenger' }); b.sign(1, 2, 4, SOUTH, '2 lamps  Click horn\n3 rope out  4 in\n5 let go'); b.put(0, 2, 4, 'gauge', SOUTH, { label: 'Tilt' }); b.put(0, 3, 7, 'hand_lantern', 1)
      // a rack on the roof with what one needs out there
      b.ring(-2, 5, 4, 2, 7, 'steel_fence'); b.air(-1, 5, 5, 1, 5, 6); b.chest(-1, 5, 5, SOUTH, [['bread', 12], ['apple', 6], ['bed', 1], ['torch', 32]]); b.put(1, 5, 5, 'barrel'); b.put(0, 5, 6, 'crate'); b.put(1, 5, 6, 'wool_red'); b.put(-1, 5, 6, 'wool_red'); const roof = [-2, -1, 1, 2].map((x) => b.put(x, 5, 3, 'headlight', NORTH)); b.put(0, 5, 3, 'steel_slab'); b.box(-2, 2, 9, -2, 5, 9, 'ladder', 0)
      // the back: spare wheel, red lamps, can
      b.small(1, 2, 9, ['rubber', 2, 3, 1, 0, 13, 15, 5], ['rubber', 2, 1, 3, 0, 15, 13, 5], ['steel', 2, 5, 5, 5, 11, 11, 6]); const stop = [-1, 1].map((x) => b.put(x, 1, 10, 'headlight', SOUTH | RED)); b.put(2, 2, 9, 'tank'); b.note([2, 2, 9], { tank: ['fuel', 16] })
      // a winch between the horns of the bumper, a snorkel
      b.box(-2, 1, 0, 2, 1, 0, 'steel'); const hook = b.put(0, 1, -1, 'winch', NORTH, { most: 32, speed: 4 }); for (const s of [-1, 1]) b.put(s, 1, -1, 'steel_fence'); b.put(2, 3, 2, 'steel_fence'); b.put(2, 4, 2, 'steel_fence')
      const lit = b.logic(-1, 0, 4, 'toggle', {}, DOWN, NORTH), lamps = b.logic(1, 0, 4, 'and', {}, DOWN, NORTH), brake = b.logic(-1, 0, 5, 'or', {}, DOWN, NORTH), wind = b.logic(1, 0, 5, 'scale', { n: -100 }, DOWN, NORTH), horn = b.put(0, 0, 3, 'sounder', DOWN, { note: 9 }), tilt = b.put(0, 0, 5, 'sensor', DOWN, { what: 'tilt', mode: 'value' })
      b.link(seat, lit, '2'); b.link(lit, [[-2, 2, 0], [2, 2, 0], lamps]); b.link(lit, lamps); b.link(lamps, roof); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(brake, stop); b.link(seat, hook, '3'); b.link(seat, wind, '4'); b.link(wind, hook); b.link(seat, hook, '5', 'drop'); b.link(seat, horn, 'fire'); b.link(tilt, [0, 2, 4])
    },
  },
  {
    name: 'Truck and trailer', group: 'Working vehicles', text: 'A low trailer with a folding ramp (3) that carries the Roadster. 2 is for the lamps, 4 lets go of the trailer. Back up to it slowly and it joins again.',
    draw(b) {
      const [e, t] = b.r.pick(HAUL), E = `enamel_${e}`, T = `enamel_${t}`, big = { size: 1.5, soft: 1.2 }
      // the frame with its wheels, engines and tanks
      b.box(-1, 0, 0, 1, 0, 9, (x, _, z) => (x === 0 && z > 3 && z < 9 ? null : z < 1 || z > 8 ? 'steel' : 'aluminum')); for (const s of [-1, 1]) { wheel(b, s * 2, 0, 1, s, big); wheel(b, s * 2, 0, 6, s, big); wheel(b, s * 2, 0, 8, s, big); b.put(s * 2, 0, 0, E); b.tank(s * 2, 0, 3); b.tank(s * 2, 0, 4) }
      b.box(-1, 1, 4, 1, 1, 4, 'combustion_engine', 2); b.put(0, 1, 5, 'combustion_engine', 2); for (const s of [-1, 1]) { b.put(s, 1, 5, 'steel_slab'); for (const z of [6, 8]) b.put(s * 2, 1, z, 'steel_slab', 1); b.put(s * 2, 1, 7, 'steel_slab', 1); b.box(s, 1, 6, s, 1, 8, 'steel_slab') } b.box(0, 1, 6, 0, 1, 7, 'steel_slab')
      const hitch = b.put(0, 1, 8, 'coupling', UP); b.box(-1, 0, 8, 1, 0, 8, 'steel')
      // the cab, with a bunk behind the seats
      b.box(-2, 1, 0, 2, 1, 3, (x, _, z) => (Math.abs(x) === 2 && z === 1 ? [E + '_slab', 1] : z === 0 ? (Math.abs(x) < 2 ? 'grate' : T) : Math.abs(x) === 2 ? T : 'aluminum')); b.walls(-2, 2, 0, 2, 4, 3, (x, y, z) => (z === 0 ? (y === 2 ? (x === 0 ? T : E) : Math.abs(x) === 2 ? E : 'glass_pane') : z === 3 ? E : y > 2 && z === 1 ? ['glass_pane', 1] : E)); b.box(-2, 5, 0, 2, 5, 3, (_, __, z) => (z === 0 ? [E + '_slope', 0] : E + '_slab')); b.box(-1, 6, 2, 1, 6, 2, T + '_slope', 0); b.box(-1, 6, 3, 1, 6, 3, T); b.put(-2, 5, 3, E); b.put(2, 5, 3, E); b.box(-1, 5, 2, 1, 5, 3, E)
      for (const s of [-1, 1]) { b.door(s * 2, 2, 2, 'steel', s < 0 ? 1 : 3); b.put(s * 2, 4, 2, 'glass_pane', 1) }
      b.put(-1, 2, 1, 'helm', 2, { name: 'Truck' }); const seat = b.put(-1, 2, 2, 'seat', 2, { role: 'driver' }); b.put(1, 2, 2, 'seat', 2, { role: 'passenger' }); b.sign(1, 2, 1, SOUTH, '2 lamps  3 ramp\n4 let go of trailer\nClick horn'); const dial = b.put(0, 2, 1, 'gauge', SOUTH, { look: 'number', label: 'Speed' }); b.put(0, 4, 2, 'hand_lantern', 1)
      // what stands behind the cab: pipes, a ladder, the box with everything electric
      for (const s of [-1, 1]) { b.box(s * 2, 1, 5, s * 2, 5, 5, 'steel_fence'); b.put(s * 2, 1, 4, 'steel') } b.box(-1, 2, 4, 1, 3, 4, 'riveted'); b.put(1, 2, 5, 'chest', 0); b.note([1, 2, 5], { items: [['tool:wrench', 1], ['rubber', 8], ['bread', 4], ...new Array(24).fill(null)] })
      const beam = [-2, 2].map((x) => b.put(x, 1, -1, 'headlight', NORTH)), marks = [-2, -1, 0, 1, 2].map((x) => b.put(x, 6, 1, 'headlight', NORTH | AMBER)), stop = [-1, 1].map((x) => b.put(x, 0, 10, 'headlight', SOUTH | RED)), side = [-2, 2].map((x) => b.put(x, 1, 9, 'headlight', SOUTH | AMBER)); b.put(0, 6, 0, 'steel_slab'); const horn = b.put(0, 7, 3, 'sounder', UP, { note: 4, far: 96 })
      const pod = (y: number, x: number, fn: string, more: Cfg = {}) => b.logic(x, y, 5, fn, more, SOUTH, UP)
      const lit = pod(2, -1, 'toggle'), brake = pod(3, -1, 'or'), back = pod(2, 0, 'timer', { t: 0.6 }), beep = b.put(0, 3, 5, 'sounder', SOUTH, { sound: 'beep', far: 24 }), speed = b.put(1, 3, 5, 'sensor', SOUTH, { what: 'speed', mode: 'value' }), radio = b.put(-1, 7, 3, 'radio', UP, { ch: 'trailer ramp' }), lamps = b.put(1, 7, 3, 'radio', UP, { ch: 'trailer lamps' })
      b.link(seat, lit, '2'); b.link(lit, [...beam, ...marks, ...side]); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(lit, brake); b.link(brake, stop); b.link(brake, lamps); b.link(seat, radio, '3'); b.link(seat, hitch, '4'); b.link(seat, horn, 'fire'); b.link(seat, back, 's'); b.link(back, beep); b.link(speed, dial)
      // ---- the trailer: a goose neck over the frame of the truck, a low deck, a ramp that folds up
      b.box(-1, 3, 7, 1, 3, 12, (x, _, z) => (z === 7 ? [T + '_slope', 0] : x ? T : 'aluminum')); b.put(0, 2, 8, 'coupling', DOWN); b.put(0, 3, 8, 'steel')
      b.box(-2, 0, 13, 2, 3, 15, (x, y, z) => (z === 14 && Math.abs(x) < 2 && (y === 1 || y === 2) ? null : y === 0 ? 'aluminum' : y === 3 ? (z === 13 ? T : [T + '_slab', 0]) : z === 15 ? (y === 1 ? T : 'grate') : T)); b.put(0, 1, 14, 'helm', 2, { name: 'Trailer' }); b.chest(-1, 1, 14, NORTH, [['chain', 16], ['tool:wrench', 1]]); b.put(1, 1, 14, 'barrel'); b.put(0, 0, 14, 'steel')
      b.box(-2, 0, 16, 2, 0, 26, (x) => (Math.abs(x) === 2 ? ['steel_slab', 0] : ['walnut_planks_slab', 0])); for (const s of [-1, 1]) { for (const z of [20, 22]) wheel(b, s * 3, 0, z, s, { size: 1.5 }); b.box(s * 3, 1, 19, s * 3, 1, 23, T + '_slab', 1); b.put(s * 3, 0, 19, 'steel_slab', 1); b.put(s * 3, 0, 23, 'steel_slab', 1); b.put(s * 3, 0, 21, 'steel_slab', 1) }
      const ramp = b.put(3, 0, 26, 'hinge', pinState(UP, 0), { to: 103, speed: 45 }); b.put(-3, 0, 26, 'steel_slab'); b.box(-2, 1, 26, 2, 6, 26, 'grate_pane', 0); b.put(3, 1, 26, 'steel_pane', 0); b.glue([-2, 1, 26, 3, 6, 26])
      const ear = b.put(-1, 2, 14, 'radio', UP, { mode: 'receive', ch: 'trailer ramp' }), hear = b.put(1, 2, 14, 'radio', UP, { mode: 'receive', ch: 'trailer lamps' }), flip = b.logic(0, 2, 14, 'toggle', {}, UP, NORTH), hand = b.put(-3, 1, 15, 'button', WEST); b.link(ear, flip); b.link(hand, flip); b.link(flip, ramp); const tail = [-3, 3].map((x) => b.put(x, 1, 24, 'headlight', SOUTH | RED)); b.link(hear, tail); b.sign(-3, 2, 15, WEST, 'Ramp')
      b.shifted(-1, 1, 16, (c) => roadster(c)); b.part([-1, 1, 16, 2, 3, 25])
    },
  },
  {
    name: 'Steam train', group: 'Working vehicles', text: 'A locomotive with its tender, a passenger coach and a goods wagon on a straight piece of track. The left mouse button blows the whistle. Lay more rails, and it goes wherever they go.',
    draw(b) {
      const [e, t] = b.r.pick(RAIL), E = `enamel_${e}`, T = `enamel_${t}`, K = 'enamel_black', C = b.r.pick(['maroon', 'forest', 'navy', 'cream'])
      for (let z = -24; z <= 58; z++) { b.put(0, 0, z, 'rail', 0); b.box(-1, -1, z, 1, -1, z, 'gravel') }
      // ---- locomotive: a boiler over a frame, big wheels with rods, a cab
      b.put(0, 1, 1, 'rail_truck'); b.put(0, 1, 12, 'rail_truck'); b.box(-1, 2, 0, 1, 2, 13, (x, _, z) => (z === 0 || z === 13 ? T : x ? K : 'aluminum')); for (const s of [-1, 1]) { b.put(s * 2, 2, 0, T); b.put(s * 2, 2, 13, T); for (const z of [3, 6, 9]) wheel(b, s * 2, 2, z, s, { size: 3, look: 'spoke' }); b.box(s * 2, 4, 1, s * 2, 4, 9, 'steel_slab', 0); b.put(s * 2, 3, 1, 'steel_stairs', 0) }
      for (let z = 1; z <= 9; z++) { const ring = z === 3 || z === 8, S = ring ? 'brass' : z === 1 ? K : E; for (const s of [-1, 1]) { b.put(s, 5, z, S + '_slope', s < 0 ? 3 : 1); b.put(s, 3, z, S + '_slope', (s < 0 ? 3 : 1) | 4); b.put(s, 4, z, S) } b.put(0, 5, z, S); b.put(0, 3, z, S); b.put(0, 4, z, z === 1 ? K : 'aluminum') }
      b.put(0, 4, 4, 'steam_engine', 2); b.chest(0, 4, 5, NORTH, [['coal', 64], ['coal', 64], ['coal', 64]]); b.put(0, 4, 6, 'steam_engine', 2); b.put(0, 4, 7, 'steam_engine', 2); b.chest(0, 4, 8, NORTH, [['coal', 64], ['coal', 64]]); b.put(0, 4, 0, 'headlight', NORTH); b.put(0, 5, 0, 'brass_slab'); b.small(0, 3, 0, ['enamel_' + t, 2, 0, 3, 13, 16, 13, 16], ['brass', 2, 2, 5, 12, 14, 11, 13])
      b.put(0, 6, 2, K); b.put(0, 7, 2, K); b.put(0, 8, 2, 'brass_slab'); b.put(0, 6, 5, 'brass'); b.put(0, 7, 5, 'brass_slab'); const whistle = b.put(0, 6, 8, 'sounder', UP, { sound: 'whistle', far: 128 }), bell = b.put(0, 6, 4, 'sounder', UP, { sound: 'bell', far: 64 }); b.put(0, 6, 7, E + '_slab')
      for (const s of [-1, 1]) { b.put(s, 2, -1, 'steel_slope', 0); b.put(s * 2, 3, 0, 'headlight', NORTH | AMBER); b.box(s * 2, 5, 2, s * 2, 5, 8, 'chain', 2) } b.put(0, 2, -1, 'coupling', NORTH)
      // the cab: fire hole in the middle, gauges around it, a seat on the left
      b.box(-2, 3, 10, 2, 3, 13, (x) => (Math.abs(x) === 2 ? E : 'walnut_planks')); b.box(-2, 4, 10, 2, 6, 10, (x, y) => (y === 6 ? (x === 0 ? E : 'glass_pane') : Math.abs(x) === 2 ? (y === 5 ? 'glass_pane' : E) : y === 4 && x === 0 ? ['furnace_lit', 0] : K)); for (const s of [-1, 1]) { b.box(s * 2, 4, 11, s * 2, 4, 12, E); b.put(s * 2, 5, 12, T + '_slab', 0); b.box(s * 2, 4, 13, s * 2, 6, 13, E) }
      b.box(-2, 7, 9, 2, 7, 14, (x) => (Math.abs(x) === 2 ? [K + '_slope', x < 0 ? 3 : 1] : K)); b.put(-1, 4, 11, 'helm', 2, { name: 'Locomotive' }); const seat = b.put(-1, 4, 12, 'seat', 2, { role: 'driver' }); b.put(1, 4, 12, 'seat', 2, { role: 'passenger' }); const dial = b.put(0, 5, 11, 'gauge', SOUTH, { label: 'Speed' }), steam = b.put(-1, 5, 11, 'gauge', SOUTH, { look: 'bar', label: 'Steam' }); b.sign(1, 5, 11, SOUTH, 'Click whistle\n1 bell  2 lamps\nS brakes'); b.put(0, 6, 12, 'hand_lantern', 1); b.put(1, 4, 11, 'gauge', SOUTH, { look: 'number', label: 'Speed' })
      const hitch = b.put(0, 2, 14, 'coupling', SOUTH), speed = b.put(-1, 1, 11, 'sensor', DOWN, { what: 'speed', mode: 'value' }), coal = b.put(1, 1, 11, 'sensor', DOWN, { what: 'speed', mode: 'value' }), lit = b.logic(-1, 1, 10, 'toggle', {}, DOWN, NORTH), more = b.logic(1, 1, 10, 'scale', { n: 250 }, DOWN, NORTH), wake = b.logic(1, 1, 9, 'add', {}, DOWN, NORTH), base = b.logic(-1, 1, 9, 'not', {}, DOWN, NORTH), half = b.logic(-1, 1, 8, 'scale', { n: 60 }, DOWN, NORTH)
      b.link(speed, more); b.link(more, dial); b.link(speed, [1, 4, 11]); b.link(base, half); b.link(half, wake); b.link(coal, wake, '', 'b'); b.link(wake, steam); b.link(seat, whistle, 'fire'); b.link(seat, bell, '1'); b.link(seat, lit, '2'); b.link(lit, [[0, 4, 0], [-2, 3, 0], [2, 3, 0]]); b.link(seat, hitch, '4')
      // ---- tender: a tub of coal over a water tank
      b.shifted(0, 0, 16, (c) => {
        c.put(0, 1, 1, 'rail_truck', 0, { drive: 'no' }); c.put(0, 1, 6, 'rail_truck', 0, { drive: 'no' }); c.box(-1, 2, 0, 1, 2, 7, K); for (const s of [-1, 1]) { c.put(s * 2, 2, 0, T); c.put(s * 2, 2, 7, T) }
        c.box(-2, 3, 0, 2, 5, 7, (x, y, z) => { const edge = Math.abs(x) === 2 || z === 0 || z === 7; return y === 3 ? (edge ? E : x || z === 3 ? 'tank' : 'riveted') : edge ? (y === 5 ? (Math.abs(x) === 2 && z > 0 && z < 7 ? [T + '_slab', 0] : z === 7 ? E : null) : z === 0 && Math.abs(x) < 2 ? ['coal_block'] : E) : y === 4 ? 'coal_block' : Math.abs(x) + Math.abs(z - 4) < 3 ? ['coal_block'] : null })
        for (const x of [-1, 0, 1]) for (const z of [1, 2, 3, 4, 5, 6]) if (c.state(x, 3, z) && (x || z === 3)) c.tank(x, 3, z, 'water'); c.put(0, 3, 5, 'helm', 2, { name: 'Tender' }); c.put(0, 2, -1, 'coupling', NORTH); c.put(0, 2, 8, 'coupling', SOUTH); c.box(1, 3, 8, 1, 5, 8, 'ladder', 0); c.put(-1, 5, 8, 'headlight', SOUTH | RED)
      })
      // ---- coach: benches face to face along an aisle, lamps, curtains, a table
      b.shifted(0, 0, 26, (c) => {
        const W = `enamel_${C}`, H = C === 'cream' ? 'enamel_maroon' : 'enamel_cream'; for (const z of [2, 11]) c.put(0, 1, z, 'rail_truck', 0, { drive: 'no' }); c.box(-2, 2, 0, 2, 2, 13, (x, _, z) => (Math.abs(x) === 2 || z === 0 || z === 13 ? K : 'walnut_planks'))
        c.walls(-2, 3, 0, 2, 5, 13, (x, y, z) => { const post = z % 3 === 0 && Math.abs(x) === 2, end = z === 0 || z === 13; return y === 3 ? W : y === 5 ? H : end ? (Math.abs(x) === 2 ? W : 'glass_pane') : post || z === 13 ? H : ['glass_pane', 1] }); for (const [z, r] of [[0, 0], [13, 2]]) c.door(0, 3, z, 'maple', r)
        c.box(-2, 6, 0, 2, 6, 13, (x, _, z) => (Math.abs(x) === 2 ? [K + '_slope', x < 0 ? 3 : 1] : x === 0 && z % 4 === 2 ? 'glow' : K)); c.box(0, 7, 1, 0, 7, 12, K + '_slab')
        for (const [z, r] of [[2, 0], [4, 2], [6, 0], [8, 2]]) for (const x of [-1, 1]) c.put(x, 3, z, 'seat', r, { role: 'passenger' }); for (const z of [3, 7]) for (const x of [-1, 1]) { c.put(x, 3, z, 'rug_red'); c.put(x, 5, z, 'hand_lantern', 1) } for (let z = 1; z <= 12; z++) c.put(0, 3, z, 'rug_red')
        c.put(-1, 3, 11, 'helm', 2, { name: 'Coach' }); c.put(-1, 3, 10, 'shelf'); c.put(1, 3, 10, 'barrel'); c.chest(1, 3, 11, WEST, [['bread', 8], ['apple', 12], ['book', 2]]); c.put(1, 3, 12, 'pot', 2); c.sign(-1, 4, 12, NORTH, 'Mind the gap'); c.put(0, 2, -1, 'coupling', NORTH); c.put(0, 2, 14, 'coupling', SOUTH); for (const s of [-1, 1]) c.put(s, 2, 14, 'steel_slab', 1)
      })
      // ---- goods wagon: planks, and a door on each side that slides along the wall
      b.shifted(0, 0, 42, (c) => {
        for (const z of [1, 9]) c.put(0, 1, z, 'rail_truck', 0, { drive: 'no' }); c.box(-2, 2, 0, 2, 2, 10, (x, _, z) => (Math.abs(x) === 2 || z === 0 || z === 10 ? 'steel' : 'oak_planks')); c.walls(-2, 3, 0, 2, 5, 10, (x, y, z) => (Math.abs(x) === 2 && z > 3 && z < 7 ? 'air' : (Math.abs(x) === 2 && z % 10 === 0) ? K : (y + z) & 1 ? 'walnut_planks' : 'oak_planks')); c.box(-2, 6, 0, 2, 6, 10, (x) => (Math.abs(x) === 2 ? [K + '_slope', x < 0 ? 3 : 1] : K))
        for (const s of [-1, 1]) { c.box(s * 3, 3, 4, s * 3, 5, 6, (_, y) => [y === 4 ? 'walnut_planks_slab' : 'oak_planks_slab', s < 0 ? 5 : 3]); c.glue([s * 3, 3, 4, s * 3, 5, 6]); const run = c.put(s * 3, 5, 3, 'slider', SOUTH, { to: 3, speed: 2 }), pull = c.put(s * 3, 4, 3, 'lever', s < 0 ? WEST : EAST); c.link(pull, run) }
        c.put(-1, 3, 1, 'helm', 2, { name: 'Goods wagon' }); for (const [x, y, z, k] of [[1, 3, 1, 'crate'], [0, 3, 1, 'crate'], [1, 4, 1, 'crate'], [1, 3, 2, 'barrel'], [-1, 3, 9, 'hay'], [0, 3, 9, 'hay'], [-1, 4, 9, 'hay'], [1, 3, 9, 'barrel'], [1, 3, 8, 'barrel'], [1, 4, 9, 'barrel'], [-1, 3, 2, 'crate']] as const) c.put(x, y, z, k); c.chest(-1, 3, 8, NORTH, [['iron_ingot', 32], ['oak_log', 32], ['wheat', 48]]); c.put(0, 5, 5, 'hand_lantern', 1)
        c.put(0, 2, -1, 'coupling', NORTH); c.put(0, 2, 11, 'coupling', SOUTH); for (const s of [-1, 1]) { c.put(s, 3, 11, 'headlight', SOUTH | RED); c.put(s, 2, 11, 'steel_slab', 1) }
      })
    },
  },
  {
    name: 'Bulldozer and tunnel borer', group: 'Working vehicles', text: 'The bulldozer levels ground with its blade (3). The borer eats its way through rock with a turning face full of drill heads (3) and keeps what it finds.',
    draw(b) {
      const Y = 'enamel_yellow', K = 'enamel_charcoal'
      // ---- bulldozer: two tracks, a hull between them
      for (const s of [-1, 1]) { for (const z of [2, 4, 6, 8]) wheel(b, s * 3, 0, z, s, { size: 1.5, track: true, soft: 0.6 }); b.box(s * 3, 1, 1, s * 3, 1, 9, Y + '_slab', 1); for (const z of [3, 5, 7]) b.put(s * 3, 0, z, K) }
      b.box(-2, 0, 1, 2, 1, 9, (x, y, z) => (y === 0 ? (Math.abs(x) === 2 ? K : 'aluminum') : z > 5 && Math.abs(x) < 2 ? 'grate' : Y)); b.box(-1, 2, 1, 1, 2, 4, (x, _, z) => (z === 1 ? (x ? K : 'grate') : x === 0 ? 'combustion_engine' : Y)); b.box(0, 2, 2, 0, 2, 4, 'combustion_engine', 2); b.box(-1, 3, 1, 1, 3, 4, (x, _, z) => (z === 1 ? [Y + '_slope', 0] : [Y + '_slab', 0])); b.box(1, 4, 3, 1, 5, 3, 'steel_fence'); b.tank(-2, 2, 4); b.tank(2, 2, 4)
      b.walls(-2, 2, 5, 2, 4, 9, (x, y, z) => (z === 5 && Math.abs(x) < 2 && y === 2 ? Y : Math.abs(x) === 2 && (z === 5 || z === 9) ? 'steel_fence' : y === 2 && z === 9 ? Y : y === 2 ? (z === 7 ? null : [Y, 0]) : null)); b.box(-2, 5, 5, 2, 5, 9, (_, __, z) => (z === 5 ? [Y + '_slope', 0] : [Y + '_slab', 0])); b.put(-2, 2, 7, 'air'); b.put(2, 2, 7, 'air')
      b.put(0, 2, 6, 'helm', 2, { name: 'Bulldozer' }); const seat = b.put(0, 2, 7, 'seat', 2, { role: 'driver' }); b.sign(-1, 2, 6, SOUTH, '3 blade\n2 lamps\nClick horn'); b.chest(1, 2, 8, NORTH, [['tool:wrench', 1], ['apple', 4]]); b.put(-1, 2, 8, 'barrel'); b.put(1, 2, 6, 'gauge', SOUTH, { look: 'bar', label: 'Blade' })
      // blade on arms that lift, teeth behind
      const arm = b.put(0, 1, 0, 'hinge', pinState(NORTH, 0), { to: 32, speed: 40 }); b.box(-3, 1, -1, 3, 1, -1, 'steel'); const blade: At[] = []; for (let x = -3; x <= 3; x++) { blade.push(b.put(x, 0, -2, 'plow', 2, { keep: 'sig' })); b.put(x, 1, -2, Y); b.put(x, 0, -1, 'steel_slab', 1) } b.glue([-3, 0, -2, 3, 1, -1])
      for (const x of [-1, 1]) { b.put(x, 1, 10, 'steel'); b.put(x, 0, 10, 'steel_slope', 6) } b.put(0, 1, 10, 'winch', SOUTH, { most: 32 })
      const lamps = [-2, 2].map((x) => b.put(x, 6, 6, 'headlight', NORTH)), rear = b.put(0, 6, 9, 'headlight', SOUTH), horn = b.put(0, 6, 7, 'sounder', UP, { note: 7 }); b.put(-1, 6, 7, 'steel_slab')
      const down = b.logic(-1, 0, 0, 'toggle', {}, NORTH, UP), up = b.logic(1, 0, 0, 'not', {}, NORTH, UP), lit = b.logic(0, 0, 0, 'toggle', {}, NORTH, UP); b.link(seat, down, '3'); b.link(down, up); b.link(up, arm); b.link(down, blade); b.link(down, [1, 2, 6]); b.link(seat, lit, '2'); b.link(lit, [...lamps, rear]); b.link(seat, horn, 'fire')
      // ---- borer: narrower than what it digs
      b.shifted(10, 0, 0, (c) => {
        const drill = c.put(0, 2, 1, 'hub', NORTH, { role: 'spin', speed: 14 }), heads: At[] = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.hypot(i, j) < 2.4) heads.push(c.put(i, 2 + j, 0, 'drill_head', NORTH, { keep: 'sig' })); c.glue([-2, 0, 0, 2, 4, 0])
        c.box(-1, 1, 1, 1, 3, 2, (x, y, z) => (x === 0 && y === 2 && z === 1 ? null : z === 1 ? 'riveted' : (y & 1) === (x & 1) ? Y : K)); for (const s of [-1, 1]) for (const z of [3, 5, 7, 9, 11]) wheel(c, s, 0, z, s, { track: true, soft: 0.5 }); c.box(0, 0, 2, 0, 0, 12, 'aluminum'); for (const s of [-1, 1]) for (const z of [2, 4, 6, 8, 10, 12]) c.put(s, 0, z, z === 2 || z === 12 ? 'steel_slab' : K, z === 2 || z === 12 ? 1 : 0)
        c.box(-1, 1, 3, 1, 2, 5, (x, y) => (x === 0 ? null : y === 1 ? Y : ['glass_pane', 1])); c.put(0, 1, 3, 'helm', 2, { name: 'Tunnel borer' }); const at = c.put(0, 1, 4, 'seat', 2, { role: 'driver' }); c.sign(0, 2, 3, SOUTH, '3 drill  2 lamps')
        c.box(-1, 1, 6, 1, 2, 11, (x, y, z) => (z === 6 ? (x ? Y : 'riveted') : x === 0 ? (y === 1 ? ['combustion_engine', 2] : z < 9 ? 'tank' : ['combustion_engine', 2]) : y === 1 ? (z & 1 ? Y : K) : 'barrel')); for (const z of [7, 8]) c.tank(0, 2, z); c.box(-1, 3, 3, 1, 3, 11, (x) => (x ? [Y + '_slope', x < 0 ? 3 : 1] : Y)); c.box(-1, 1, 12, 1, 2, 12, (x, y) => (x ? 'steel' : y === 1 ? 'grate' : 'riveted')); c.put(0, 3, 12, 'steel_fence'); c.box(0, 1, 13, 0, 2, 13, 'ladder', 0)
        const beams = [-1, 1].map((x) => c.put(x, 4, 3, 'headlight', NORTH)), tail = [-1, 1].map((x) => c.put(x, 1, 13, 'headlight', SOUTH | RED)), go = c.logic(-1, 4, 5, 'toggle', {}, UP, NORTH), on = c.logic(1, 4, 5, 'toggle', {}, UP, NORTH), bell = c.put(0, 4, 5, 'sounder', UP, { sound: 'bell' }), first = c.logic(0, 4, 6, 'pulse', { t: 1 }, UP, NORTH)
        c.link(at, go, '3'); c.link(go, [drill, ...heads]); c.link(at, on, '2'); c.link(on, [...beams, ...tail]); c.link(go, first); c.link(first, bell)
      })
    },
  },
]
