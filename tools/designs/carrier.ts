import { pinState } from '../../src/content/blocks'
import { COLORS, example } from '../../src/content/flags'
import { gunOf, mounted } from '../../src/game/editor/arming'
import type { At, Bench } from '../../src/game/editor/bench'
import { FLYING } from '../../src/game/editor/flyers'
import { STRIKE } from '../../src/game/editor/strike'
import type { Cfg } from '../../src/net/codec'
import { ammoId } from '../../src/weapons/guns'
import { word, type Design } from './kit'

// An aircraft carrier, 150 blocks long and 45 wide at the flight deck. The front is towards −z, the water stands at y 0.
// Planes come in over the stern, are caught by one of four cables, and leave over the bow from one of two catapults.
const EAST = 0, WEST = 1, UP = 2, DOWN = 3, SOUTH = 4, NORTH = 5, RED = 32, BLUE = 48
const HULL = 'enamel_gray', LOW = 'enamel_maroon', LINE = 'enamel_charcoal', TOP = 'enamel_silver', IN = 'enamel_cream', PLATE = 'aluminum'
/** The flight deck, the hangar floor, the floor below, the keel. */
const DECK = 11, HANGAR = -1, TANK = -5, KEEL = -6, BOW = -75, STERN = 74
/** Middle of the lane planes land in, and of the two catapults. */
const LANE = -7, CATS = [-7, 7], WIRES = [28, 36, 44, 52]
/** The lift, and its way up. */
const LIFT = { x0: -16, x1: 13, z0: 1, z1: 27 }
/** Watertight walls below the hangar. */
const WALLS = [-52, -32, -12, 8, 28, 48]

const ramp = (z: number, a: number, b: number, v: number, w: number) => (z <= a ? v : z >= b ? w : v + ((w - v) * (z - a)) / (b - a))
/** How far the flight deck reaches out on each side. */
const edge = (z: number, s: number) => Math.round(s < 0 ? (z < -38 ? ramp(z, BOW, -60, 13, 16) : z < 0 ? ramp(z, -38, -28, 16, 22) : ramp(z, 58, 68, 22, 17)) : z < -28 ? ramp(z, BOW, -60, 13, 16) : z < 0 ? ramp(z, -28, -18, 16, 22) : ramp(z, 38, 48, 22, 17))
/** Half the width of the hull at a height. */
function half(z: number, y: number, s: number): number {
  if (y < KEEL || y > 10) return -1
  const z0 = -71 + (y < 0 ? -y * 0.9 : -y * 0.3), u = (z - z0) / (y < 0 ? 32 : 27); if (u < 0) return -1
  if (y < 0 ? z > 62 : z > 72) return -1
  let w = (y >= 7 ? 17 + 2 * (y - 6) : y >= -2 ? 17 : y === -3 ? 15 : y === -4 ? 14 : y === -5 ? 13 : 11) * Math.pow(Math.min(1, u + 0.02), y > 6 ? 0.42 : 0.62)
  if (y < 0 && z > 46) w *= 1 - 0.4 * ((z - 46) / 16) ** 2; else if (z > 64) w -= ((z - 64) / 8) ** 2 * 2
  return Math.floor(Math.min(w, y > 6 ? edge(z, s) : 99))
}
const has = (x: number, y: number, z: number) => Math.abs(x) <= half(z, y, x < 0 ? -1 : 1)
const rim = (x: number, y: number, z: number) => !has(x - 1, y, z) || !has(x + 1, y, z) || !has(x, y, z - 1) || !has(x, y, z + 1)
/** The skin, thick enough that every plate has another one beside it where the hull widens. */
const shell = (x: number, y: number, z: number) => rim(x, y, z) || !has(x, y - 1, z) || rim(x, y - 1, z) && (Math.abs(x) >= half(z, y - 1, x < 0 ? -1 : 1) && half(z, y, x < 0 ? -1 : 1) > half(z, y - 1, x < 0 ? -1 : 1) || !has(x, y - 1, z - 1) && has(x, y, z - 1) || !has(x, y - 1, z + 1) && has(x, y, z + 1))

export const CARRIER: Design = {
  file: 'aircraft-carrier', name: 'Aircraft Carrier',
  text: 'A hundred and fifty blocks long, with a flight deck, a hangar, a lift that carries a plane, and a jet and a fighter aboard. Place it on deep water, at least 9 blocks of it.\nLanding: come in over the stern at a third of the throttle, a little below the horizon. One of the four cables catches you; full throttle lets go of it.\nStarting: roll onto a catapult at the bow, look slightly up, and push the throttle all the way.\nAt the helm: 1 lamps, 2 lift, 3 battle stations, 4 blast deflectors, 5 holds the catapults, 6 drops the anchor, 7 weighs it, 9 siren. Click for the horn.',
  draw(b) {
    // ---------------------------------------------------------------- hull, floors, bulkheads
    const NAME = word('BRICK')
    b.box(-22, KEEL, BOW, 22, 10, STERN, (x, y, z) => {
      if (!has(x, y, z)) return null
      if (z === 72 && y > 3 && y < 9 && has(x, y, z) && NAME.at(x + (NAME.wide >> 1), 8 - y)) return 'enamel_white'
      if (rim(x, y, z) && (y === 4 || y === 9) && z < -42 && z > -62 && z % 4 === 0 && !has(x + Math.sign(x), y, z)) return 'glass'
      if (shell(x, y, z)) return y < 0 ? (y === KEEL ? (z > 36 ? PLATE : 'riveted') : LOW) : y === 0 ? LINE : HULL
      if (y === TANK) return z < -2 ? 'steel' : PLATE // the engines aft need something to weigh against
      // The hangar lies lower than the rooms in front of it and behind it: a jet with its canopy open stands eleven high.
      const inside = z > -36 && z < 60; if (y === (inside ? HANGAR : 1)) return inside ? (Math.abs(x) === 14 ? 'enamel_yellow' : 'enamel_charcoal') : PLATE
      if (y < (inside ? HANGAR : 1) && WALLS.includes(z)) return PLATE
      if (y > HANGAR && (z === -36 || z === 60)) return IN
      if (y === 6 && (z < -36 || z > 60)) return PLATE
      return 'air'
    })
    for (const z of WALLS) b.door(0, TANK + 1, z, 'steel', 0)

    // ---------------------------------------------------------------- the flight deck and what is painted on it
    const NUM = word('26'), lane = (x: number) => x - LANE
    b.box(-22, DECK, BOW, 22, DECK, STERN, (x, _, z) => {
      if (Math.abs(x) > edge(z, x < 0 ? -1 : 1)) return null
      if (z === STERN) return [LINE + '_slope', 2]
      const d = lane(x), out = Math.abs(x) === edge(z, x < 0 ? -1 : 1) || z === BOW
      if (out) return z % 6 < 3 && z > -60 ? 'enamel_yellow' : HULL
      if (z < -61 && z > -72 && NUM.at(x + 3, (z + 71) >> 1)) return 'enamel_white'
      if (z > -14 && z < 73) {
        if (Math.abs(d) === 11) return 'enamel_white'
        if (Math.abs(d) < 11) { if (z > 62 && z < 71 && (d + 11) % 3 !== 2 && Math.abs(d) > 1) return 'enamel_white'; if (!d && z % 8 < 5 && z < 60) return 'enamel_yellow'; return 'asphalt' }
        if (x === 6 && z > 23) return z % 4 < 2 ? 'enamel_red' : 'enamel_white'
      }
      for (const c of CATS) if (z < -18 && Math.abs(x - c) === 3 && z % 4 < 2) return 'enamel_white'
      return LINE
    })
    for (const z of WIRES) b.box(LANE - 10, DECK, z, LANE + 10, DECK, z, 'arrester')
    const cats = CATS.map((x) => { b.box(x, DECK, BOW + 1, x, DECK, -20, 'catapult', 2); return [x, DECK, -20] as At })

    // ---------------------------------------------------------------- the lift: a piece of the deck that starts at the hangar floor
    b.box(LIFT.x0, DECK, LIFT.z0, LIFT.x1, DECK, LIFT.z1, 'air')
    b.box(LIFT.x0, HANGAR, LIFT.z0, LIFT.x1, HANGAR, LIFT.z1, (x, _, z) => { const d = lane(x), e = x === LIFT.x0 || x === LIFT.x1 || z === LIFT.z0 || z === LIFT.z1; return e ? ((x + z) & 3) < 2 ? 'enamel_yellow' : LINE : Math.abs(d) === 11 ? 'enamel_white' : !d && z % 8 < 5 ? 'enamel_yellow' : PLATE })
    b.box(-1, TANK + 1, 14, -1, HANGAR - 2, 14, 'steel'); const lift = b.put(-1, HANGAR - 1, 14, 'slider', UP, { to: DECK - HANGAR, speed: 2 }); b.glue([LIFT.x0, HANGAR, LIFT.z0, LIFT.x1, HANGAR, LIFT.z1])
    for (const z of [LIFT.z0, LIFT.z1]) b.box(LIFT.x1 + 1, HANGAR + 1, z, LIFT.x1 + 1, 10, z, 'steel')

    // ---------------------------------------------------------------- blast deflectors behind the catapults, standing up as drawn
    const flaps = CATS.map((x) => { b.box(x - 3, DECK, -2, x + 3, DECK, 0, 'air'); b.box(x - 3, DECK, -3, x + 3, DECK, -3, 'steel'); const h = b.put(x, DECK, -3, 'hinge', pinState(UP, 0), { to: 90, speed: 45 }); b.box(x - 3, DECK + 1, -3, x + 3, DECK + 3, -3, (a, y) => ((a + y) & 1 ? 'enamel_red' : 'enamel_white')); b.glue([x - 3, DECK + 1, -3, x + 3, DECK + 3, -3]); return h })

    // ---------------------------------------------------------------- the hangar: lamps, tools, a jet, and a way up at the side
    for (let z = -32; z < 60; z += 8) for (const x of [-9, 9]) if (z < -4 || z > LIFT.z1 + 1) b.put(x, 10, z, 'lamp')
    const H = HANGAR + 1; for (const [z, s] of [[-34, 0], [58, 1]] as const) for (const x of [-10, -9, 9, 10]) b.box(x, H, z, x, H + (x & 1), z, s ? 'crate' : 'barrel')
    b.put(-16, H, 40, 'craft'); b.put(-16, H, 41, 'weapon_bench'); b.put(-16, H, 42, 'blueprint_table'); b.chest(-16, H, 43, EAST, [['tool:wrench', 1], ['iron_ingot', 64], ['chain', 32], ['rubber', 32]]); b.chest(-16, H, 44, EAST, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]]); for (const z of [-28, -26, -24]) b.tank(-15, H, z); b.sign(-16, H + 2, 42, EAST, 'Workshop'); b.box(-15, H + 1, -28, -15, H + 1, -24, (_, __, z) => (z % 2 ? null : 'barrel'))
    b.box(15, H, 21, 15, 7, 23, IN); b.box(14, H, 22, 14, 7, 22, 'ladder', 1); b.sign(14, H + 2, 21, WEST, 'To the island\nand the deck')
    b.box(14, 8, 18, 18, 10, 18, IN); b.box(14, 8, 27, 18, 10, 27, IN); b.box(14, 8, 19, 14, 8, 26, (_, __, z) => (z === 22 ? null : 'steel_fence'))
    b.box(17, 8, 24, 17, 20, 24, 'steel')

    // ---------------------------------------------------------------- the island
    const T = TOP, face = (y: number, z: number) => { const v = 18 - y, w = NUM.wide; return z >= 9 && z < 9 + w * 2 && v >= 0 && v < 5 ? [Math.floor((z - 9) / 2), v] as const : null }
    b.walls(14, 12, 4, 21, 15, 27, T); b.box(14, 16, 4, 21, 16, 27, (x, _, z) => (x === 14 || x === 21 || z === 4 || z === 27 ? T : PLATE)); b.walls(14, 17, 6, 21, 19, 25, T); b.box(14, 20, 6, 21, 20, 25, (x, _, z) => (x === 14 || x === 21 || z === 6 || z === 25 ? T : PLATE))
    for (let y = 14; y <= 18; y++) for (let z = 4; z < 28; z++) { const f = face(y, z), l = f && NUM.at(NUM.wide - 1 - f[0], f[1]), r = f && NUM.at(f[0], f[1]); if (r) b.put(14, y, z, 'enamel_navy'); if (l) b.put(21, y, z, 'enamel_navy') }
    for (const z of [6, 24, 26]) for (const x of [14, 21]) b.put(x, 14, z, 'glass'); for (const x of [16, 19]) b.put(x, 14, 4, 'glass')
    b.door(14, 12, 25, 'steel', 1); b.sign(13, 14, 25, WEST, 'Up: bridge\nDown: hangar')
    // the bridge in front, with windows all round, and the tower for flying at the back
    b.box(13, 20, 5, 22, 20, 13, (x, _, z) => (x === 13 || x === 22 || z === 5 || z === 13 ? T : PLATE)); b.walls(13, 21, 5, 22, 23, 13, (x, y, z) => (y === 22 && !((x === 13 || x === 22) && (z === 5 || z === 13)) && (z < 13 || x > 17) ? 'glass' : T)); b.box(13, 24, 5, 22, 24, 13, T); b.box(13, 24, 4, 22, 24, 4, T + '_slab', 0)
    b.box(13, 20, 18, 21, 20, 25, (x, _, z) => (x === 13 || x === 21 || z === 18 || z === 25 ? T : PLATE)); b.walls(13, 21, 18, 21, 23, 25, (x, y, z) => (y === 22 && !((x === 13 || x === 21) && (z === 18 || z === 25)) && z > 18 ? 'glass' : T)); b.box(13, 24, 18, 21, 24, 25, T); b.box(13, 24, 26, 21, 24, 26, T + '_slab', 0)
    b.door(15, 21, 13, 'steel', 0); b.door(15, 21, 18, 'steel', 2); b.box(14, 21, 14, 14, 21, 17, 'steel_fence')
    // the funnel leans over the side
    b.box(17, 21, 14, 20, 28, 17, (x, y, z) => (y > 26 ? 'enamel_black' : y === 25 ? 'enamel_navy' : x === 17 || x === 20 || z === 14 || z === 17 ? T : 'steel')); b.box(21, 21, 14, 21, 26, 17, (_, y) => (y === 26 ? [T + '_slope', 1] : T)); b.box(18, 28, 15, 19, 28, 16, 'grate')
    // the mast: a radar on top, arms with lamps, and a big antenna that keeps turning
    b.box(16, 25, 8, 18, 29, 10, (x, y, z) => (y < 27 ? T : (x === 17 || z === 9) ? T : 'steel_fence')); b.box(15, 30, 7, 19, 30, 11, T); b.box(17, 31, 9, 17, 36, 9, 'steel'); b.box(13, 34, 9, 21, 34, 9, (x) => (x === 17 ? null : 'steel_fence')); b.battery(17, 37, 9); const dish = b.put(17, 38, 9, 'radar', UP)
    b.box(18, 25, 21, 18, 26, 21, 'steel'); const spin = b.put(18, 27, 21, 'hub', UP, { mode: 'spin', speed: 40 }); b.put(18, 28, 21, 'steel'); b.box(15, 29, 21, 21, 31, 21, (x, y) => (x === 18 || y === 30 ? 'steel' : ['grate_pane', 0])); b.glue([15, 28, 21, 21, 31, 21])
    // the ladder through all of it
    b.box(17, 8, 23, 17, 20, 23, 'ladder', 2)
    for (const s of [0, 1]) b.box(16 + s * 2, 21, 23, 16 + s * 2, 21, 23, 'steel_fence')

    // ---------------------------------------------------------------- the bridge
    b.put(17, 21, 7, 'helm', 2, { name: 'Aircraft Carrier' }); const seat = b.put(17, 21, 8, 'seat', 2, { role: 'driver' })
    b.battery(0, TANK, -42); const ear = b.put(0, KEEL, -42, 'sonar', DOWN, { mode: 'ping' })
    const scr = (x: number, y: number, z: number, look: string, v = 0) => b.put(x, y, z, 'screen', v, { look })
    b.link(dish, scr(15, 21, 6, 'radar')); b.link(dish, scr(14, 21, 6, 'radar')); b.link(ear, scr(20, 21, 6, 'sonar')); scr(21, 21, 6, 'map')
    const fast = b.put(16, 21, 6, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), way = b.put(18, 21, 6, 'gauge', SOUTH, { label: 'Heading' }), deep = b.put(19, 21, 6, 'gauge', SOUTH, { look: 'number', label: 'Below keel' })
    b.link(b.put(16, 25, 6, 'sensor', UP, { what: 'speed', mode: 'value' }), fast); b.link(b.put(18, 25, 6, 'sensor', UP, { what: 'heading', mode: 'value' }), way); b.link(b.put(2, KEEL - 1, -42, 'sensor', DOWN, { what: 'ahead', mode: 'value', range: 48 }), deep)
    b.sign(14, 22, 8, EAST, '1 lamps  2 lift\n3 battle stations\n4 deflectors\n5 hold catapults'); b.sign(21, 22, 8, WEST, '6 7 anchor\n9 siren\nClick horn')
    b.put(14, 21, 10, 'seat', 3, { role: 'passenger' }); b.put(21, 21, 10, 'seat', 1, { role: 'passenger' }); b.put(20, 21, 12, 'craft'); b.put(21, 21, 12, 'shelf')

    // ---------------------------------------------------------------- the tower: whoever sits here runs the deck
    const boss = b.put(15, 21, 21, 'seat', 3, { role: 'gunner' }); b.sign(14, 23, 22, EAST, 'Deck control\n1 lift  2 hold\n3 deflectors'); b.link(dish, scr(20, 21, 20, 'radar', 1)); b.put(20, 21, 21, 'craft')

    // ---------------------------------------------------------------- dials for the water in every room, a pump in each of them
    const ROOMS: [string, number][] = [['Bow', -58], ['Crew', -40], ['Kitchen', -20], ['Command', -4], ['Fuel', 20], ['Engines', 32], ['Stern', 54]]
    ROOMS.forEach(([label, z], i) => { const y = TANK + 1; b.link(b.put(2, y, z, 'sensor', UP, { what: 'water', mode: 'value' }), b.put(15 + i % 3, 18 - Math.floor(i / 3), 7, 'gauge', SOUTH, { look: 'bar', label })); b.battery(-2, y, z); b.put(-2, y, z + 1, 'pump', DOWN) })

    // ---------------------------------------------------------------- four shafts, six engines on each, screws of twenty-four blades
    for (const x of [-11, -4, 4, 11]) {
      const y = -4, t = x === -11 || x === 4 ? 1 : -1
      for (let z = 34; z < 40; z++) { b.put(x, y, z, 'combustion_engine', 2); b.tank(x + t, y, z); b.tank(x + t, y + 1, z) }
      for (let z = 40; z < 62; z++) { const wall = z === 48 || (has(x, y, z) && shell(x, y, z)); b.put(x, y, z, wall ? 'gearbox' : 'shaft', wall ? 0 : 2) }
      if (Math.abs(x) > 4) b.box(x, -3, 61, x, -1, 61, LOW); b.put(x, y, 62, 'hub', SOUTH); b.put(x, y, 63, 'brass')
      for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (const [r, p] of [[1, 0], [2, 0], [3, 0], [2, 1], [3, 1], [3, -1]]) b.put(x + i * r - j * p, y + j * r + i * p, 63, 'brass_slab', 4)
      b.glue([x - 3, y - 3, 63, x + 3, y + 3, 63])
    }
    for (const x of [-8, 0, 8]) b.box(x, -6, 66, x, -1, 66, 'flap', 4)

    // ---------------------------------------------------------------- below: stores, crew, kitchen, command, fuel
    const F = TANK + 1; for (const z of [-60, -46, -38, -26, -18, -4, 4, 14, 22, 32, 42, 54]) for (const x of [-5, 5]) { const y = z > -36 && z < 60 ? HANGAR - 1 : 0; if (has(x, y, z) && !rim(x, y, z)) b.put(x, y, z, 'lamp') }
    for (const x of [-6, -5, 5, 6]) for (const z of [-48, -46, -44]) for (const y of [F, F + 1]) { if (!has(x * 1.3, F, z)) continue; b.put(x, y, z, 'bed_blue', 0); b.put(x, y, z + 1, 'bed_blue', 4) } b.sign(-1, F + 1, -51, SOUTH, 'Crew')
    for (const s of [-1, 1]) for (const z of [-28, -24]) { b.put(s * 7, F, z, 'oak_planks_fence'); b.put(s * 7, F + 1, z, 'oak_planks_slab', 0); b.put(s * 7, F, z - 1, 'seat', 0, { role: 'passenger' }); b.put(s * 7, F, z + 1, 'seat', 2, { role: 'passenger' }) }
    for (const z of [-20, -19]) b.put(-12, F, z, 'furnace', 3); b.put(-12, F, -18, 'craft'); b.chest(-12, F, -17, EAST, [['bread', 64], ['cooked_trout', 32], ['apple', 64]]); b.sign(-1, F + 1, -31, SOUTH, 'Kitchen')
    for (const x of [-8, -7, -6]) b.link(dish, scr(x, F + 1, -11, 'radar')); for (const x of [6, 7, 8]) b.link(ear, scr(x, F + 1, -11, 'sonar')); for (const x of [-8, -7, -6, 6, 7, 8]) { b.put(x, F, -11, 'steel'); b.put(x, F, -9, 'seat', 2, { role: 'passenger' }) } for (const z of [-4, -3, -2]) for (const y of [F, F + 1]) scr(-13, y, z, 'map', 3); b.sign(-1, F + 1, -11, SOUTH, 'Command')
    for (const s of [-1, 1]) for (const z of [12, 15, 18]) for (const x of [9, 10]) for (const y of [F, F + 1]) b.tank(s * x, y, z); b.sign(-1, F + 1, 9, SOUTH, 'Fuel for planes\nNo open fire!')
    for (const x of [-6, -5, 5, 6]) b.put(x, F, -56, x & 1 ? 'crate' : 'barrel', 0)
    // ladders from down there up to the hangar
    for (const [x, z] of [[9, -34], [9, 46]]) { b.box(x, F, z, x, HANGAR, z, 'ladder', 2); b.box(x, F, z + 1, x, HANGAR - 1, z + 1, 'steel'); b.put(x, HANGAR, z, 'steel_trapdoor1', 8) }
    // in the bow: two floors of cabins behind the hangar wall; aft, a room under the end of the deck
    b.door(0, 2, -36, 'steel', 0); b.door(0, 2, 60, 'steel', 0); for (const [z, d, v] of [[-35, 1, 0], [59, -1, 2]] as const) { b.put(0, H, z, PLATE); b.put(0, H + 1, z, PLATE + '_stairs', v); b.put(0, H, z + d, PLATE + '_stairs', v) } b.box(4, 2, -38, 4, 6, -38, 'ladder', 0); b.box(4, 2, -39, 4, 6, -39, IN); b.put(4, 2, -38, 'ladder', 0); for (const x of [-8, -6, 8]) { b.put(x, 2, -46, 'bed', 0); b.put(x, 2, -45, 'bed', 4) } for (const z of [-44, -54]) b.put(0, 5, z, 'lamp'); b.put(0, 10, -46, 'lamp'); b.put(0, 10, 66, 'lamp'); b.put(0, 5, 66, 'lamp'); b.chest(-6, 2, 62, SOUTH, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['fishing_rod', 1]])

    // ---------------------------------------------------------------- a ladder out of the water at the stern
    b.box(14, 0, 73, 14, 11, 73, 'ladder', 0); b.put(14, DECK, 74, 'air')

    // ---------------------------------------------------------------- what the keys do, under the roof of the bridge
    let n = 0; const pod = (fn: string, more: Cfg = {}): At => { const i = n++; return b.logic(15 + (i % 6), 23, 9 + Math.floor(i / 6), fn, more, DOWN, NORTH) }
    const lit = pod('toggle'), any = pod('or'), sink = pod('toggle'), rise = pod('not'), war = pod('toggle'), call = pod('pulse', { t: 4 }), shield = pod('toggle'), shields = pod('or'), flat = pod('not'), stay = pod('toggle'), stays = pod('or'), fire = pod('not'), wind = pod('sub'), siren = pod('or')
    const lamps: At[] = [], put = (x: number, y: number, z: number, d: number) => lamps.push(b.put(x, y, z, 'headlight', d))
    for (let z = -12; z < 73; z += 12) for (const x of [LANE - 11, LANE + 11]) if (!(x >= LIFT.x0 && x <= LIFT.x1 && z >= LIFT.z0 && z <= LIFT.z1)) lamps.push(b.put(x, DECK, z, 'lamp_off'))
    put(23, DECK, -4, EAST | BLUE); put(-23, DECK, -4, WEST | RED); put(17, 33, 8, NORTH); put(0, 5, 73, SOUTH); put(13, 33, 9, WEST | RED); put(21, 33, 9, EAST | BLUE); for (const x of [14, 20]) { const f = b.put(x, 23, 26, 'headlight', SOUTH); lamps.push(f) }
    b.link(seat, lit, '1'); b.link(lit, any); b.link(any, lamps)
    b.link(seat, sink, '2'); b.link(boss, sink, '1'); b.link(sink, rise); b.link(rise, lift)
    b.link(seat, shield, '4'); b.link(boss, shield, '3'); b.link(shield, shields); b.link(shields, flat); b.link(flat, flaps)
    b.link(seat, stay, '5'); b.link(boss, stay, '2'); b.link(stay, stays); b.link(stays, fire); b.link(fire, cats)
    const horn = b.put(19, 25, 7, 'sounder', NORTH, { note: 0, far: 200 }), wail = b.put(15, 25, 7, 'sounder', NORTH, { sound: 'siren', far: 200 }); b.link(seat, horn, 'fire'); b.link(seat, siren, '9'); b.link(call, siren); b.link(siren, wail)
    const anchor = b.put(16, 5, -50, 'winch', DOWN, { most: 48, speed: 4, free: 'no' }); b.battery(14, 5, -50); b.put(15, 5, -50, 'power_cable'); b.link(seat, wind, '6'); b.link(seat, wind, '7', 'b'); b.link(wind, anchor); b.link(seat, anchor, '6', 'grab'); b.link(seat, anchor, '7', 'drop')

    // ---------------------------------------------------------------- guns that look after it by themselves once battle stations are on
    const red = [b.put(17, 23, 7, 'headlight', DOWN | RED), b.put(0, HANGAR - 1, -6, 'headlight', DOWN | RED)]; b.link(seat, war, '3'); b.link(war, red); b.link(war, call)
    for (const [s, z] of [[-1, -22], [-1, 50], [1, -12], [1, 34]]) {
      b.box(s * 19, 8, z - 1, s * 25, 8, z + 1, (x, y, c) => (has(x, y, c) ? null : HULL)); b.box(s * 20, 7, z, s * 23, 7, z, (x, y, c) => (has(x, y, c) ? null : [HULL + '_slope', s < 0 ? 7 : 5])); for (const x of [23, 24, 25]) for (const c of [z - 1, z + 1]) if (x === 25 || c === z + 1) b.put(s * x, 9, c, 'steel_fence')
      const gun = mounted(b, s * 24, 9, z, gunOf('Machine Gun', { mag: 'l' }), [1, 't'], UP), eye = b.put(s * 24, 9, z - 1, 'targeting', UP, { mobs: false, shells: true, range: 64, keep: 'sig' }); b.chest(s * 23, 9, z, s < 0 ? WEST : EAST, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel'); b.link(eye, gun); b.link(war, eye)
    }

    // ---------------------------------------------------------------- flags, and two planes: a jet on the port catapult, and a smaller one in the hangar
    const hue = (k: string) => Math.max(0, COLORS.findIndex((c) => c.key === k))
    b.flag(17, 39, 9, example(false, 1, hue('navy'), [['disc', hue('white')]]), 0); b.flag(16, 12, 72, example(false, 1, hue('red'), [['rays', hue('yellow')]]), 0)
    const park = (name: string, x: number, y: number, z: number) => { const p = [...STRIKE, ...FLYING].find((q) => q.name === name)!; b.shifted(x, y + 3, z, (q: Bench) => p.draw(q)) }
    park('Jet', CATS[0], DECK, -26); park('Fighter', 0, HANGAR, 32)
  },
}
