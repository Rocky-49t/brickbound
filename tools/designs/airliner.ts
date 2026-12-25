import { pinState } from '../../src/content/blocks'
import type { At } from '../../src/game/editor/bench'
import { dye } from '../../src/game/editor/flyers'
import { chance, word, type Design } from './kit'

// An Airbus A320neo, about 1.45 times as large as life, so that people fit between its walls with an aisle in the middle.
// Real one: 37.6 m long, 35.8 m across, 11.8 m high, and a body of 3.95 m. Here a body of seven blocks sets the scale.
const EAST = 0, WEST = 1, UP = 2, DOWN = 3, SOUTH = 4, NORTH = 5, RED = 32, BLUE = 48
const R = 3.5, MID = 7.5, NOSE = 10, TAIL = 37, END = 57
const W = 'enamel_white', BELLY = 'enamel_silver', DARK = 'enamel_navy', FLOOR = 'aluminum'
/** The colors of the tail: bricks that fall into place towards the back. */
const BRICKS = ['enamel_orange', 'enamel_red', 'enamel_yellow', 'enamel_navy'], CLOTHS = ['orange', 'red', 'yellow', 'blue']

/** How wide the body is at a place along it, and how high its middle lies. */
function body(z: number): [number, number] {
  if (z < NOSE) { const t = Math.max(0, z / NOSE), u = 1 - t; return [R * Math.pow(Math.max(0, 1 - Math.pow(u, 2.1)), 0.58), MID - 0.95 * u * u] }
  if (z > TAIL) { const u = (z - TAIL) / (END - TAIL), r = R * (1 - 0.86 * Math.pow(u, 1.55)); return [r, MID + (R - r) * 0.72] }
  return [R, MID]
}
/** Leading and trailing edge of the wing, `x` blocks out. */
const LE = (x: number) => 18.6 + (x - 3) * 0.52, TE = (x: number) => (x < 10 ? 29 : 29 + (x - 10) * 0.3), HALF = 25
/** The wing rises a little towards its tips. */
const lift = (x: number) => (x < 12 ? 5 : x < 20 ? 6 : 7)

export const AIRLINER: Design = {
  file: 'airbus-a320', name: 'Airbus A320', up: 0,
  text: 'An airliner for 48 with galleys, a flight deck and folding wheels. Look where you want to fly; W and S move the throttle.\n1 lamps, 2 wheels (they come out by themselves close to the ground), 3 landing flaps, 4 speed brakes, 5 boarding ladder, 6 seat belt sign. Click for the chime.\nTo land: throttle to a third, flaps out, look a little below the horizon, and hold S once you are down.',
  draw(b) {
    // ---------------------------------------------------------------- the body: a round skin out of quarter blocks
    const title = word('BRICKBOUND'), type = word('A320'), deck = 6.5
    const inBay = (x: number, y: number, z: number) => Math.abs(x) < 1.5 && y < 5 && z > 2.5 && z < 9.5 || Math.abs(x) < 0.5 && y < 7 && z > 13.5 && z < 18.5
    const paint = (x: number, y: number, z: number, c: number): string => {
      const s = x < 0 ? -1 : 1, up = y - c
      // The name reads from the nose to the tail on the left, and the other way round on the right.
      // Its letters lie on the curve of the roof, so their height is measured along it.
      if (up > 1.3) { const v = Math.floor((1.16 - Math.asin(Math.min(1, up / R))) * R / 0.44), L = title.wide * 0.5, u = s < 0 ? (z - 12) / 0.5 : (12 + L - z) / 0.5; if (v >= 0 && v < 5 && u >= 0 && title.at(Math.floor(u), v)) return DARK }
      // Bricks, laid in a bond, more and more of them.
      const row = Math.floor(y), col = Math.floor((z + (row & 1)) / 2), k = (z - 34) / 13 + up * 0.04
      if (k > 0 && chance(row, col, s * 3) < k * 1.15) return BRICKS[Math.floor(chance(col, row, 7 + s) * 4)]
      return up < -1.55 ? BELLY : up < -1.3 ? 'enamel_orange' : W
    }
    b.sculpt([-4, 3, 0, 4, 11, END], (x, y, z) => {
      const [r, c] = body(z + 0.5), d = Math.hypot(x, y - c); if (z < -0.4 || inBay(x, y, z)) return null
      // The fairing where the wing goes through the body.
      const fair = z > 16.5 && z < 29.5 && y < 6 && y > 3.6 ? Math.min(1, (z - 16.5) / 3, (29.5 - z) / 3) : 0
      if (fair > 0 && Math.abs(x) < 3.4 + fair * 0.5 && y > 4.25 - fair * 0.6 && (Math.abs(x) > 3 || y < 4.6) && Math.hypot(Math.max(0, Math.abs(x) - 2.4) / 1.5, Math.max(0, 5 - y) / 1.35) < 1 && d > r - 0.5) return BELLY
      if (d > r) return null
      const skin = d > r - 0.5, front = z < 8.2
      // The flight deck looks out through six panes.
      if (skin && front && z > 2.6 && y > 8.05 && y < 9.35 - Math.max(0, 4.4 - z) * 0.1 && Math.abs(x) > 0.13) { const a = Math.atan2(Math.abs(x), 7.4 - z); return y < 8.3 || y > 9.15 && z < 7 || Math.abs(a - 0.62) < 0.05 || Math.abs(a - 1.25) < 0.06 || z > 7.3 ? 'enamel_charcoal' : 'glass' }
      if (skin && z > 11.4 && z < 36.4 && Math.abs(y - 8.4) < 0.45 && Math.abs(((z + 40.5) % 1) - 0.5) < 0.26 && Math.abs(x) > 2) return 'glass'
      // From inside, all of it is cream.
      if (skin) return z < 0.4 ? 'enamel_silver' : d < r - 0.26 && z > 9 ? 'enamel_cream' : paint(x, y, z, c)
      if (y > deck && y < deck + 0.5 && z > 2.6 && z < 45) return z < 9.5 ? 'enamel_charcoal' : FLOOR
      // Lockers over the seats, and a strip of light along the ceiling.
      if (z > 12.6 && z < 35.4 && Math.abs(x) > 1.25 && y > 9.5 && y < 10.05) return y < 9.75 && Math.abs(x) < 1.5 ? 'glow' : 'enamel_cream'
      return null
    })
    // The cone at the very end, with the exhaust of the small engine in it.
    b.sculpt([-1, 9, END + 1, 1, 11, END + 2], (x, y, z) => { const d = Math.hypot(x, y - 9.75), r = 0.62 - (z - END) * 0.16; return d > r ? null : z > END + 1.6 && d < 0.2 ? 'enamel_black' : BRICKS[3] })

    // ---------------------------------------------------------------- the wings
    const down: At[] = [], brakes: At[] = []
    for (const s of [-1, 1]) {
      for (let x = 3; x <= HALF; x++) {
        const y = lift(x), a = Math.round(LE(x)), e = Math.round(TE(x)), step = x === 12 || x === 20, tip = x > HALF - 2
        for (let z = a; z <= e; z++) { if (step) b.put(s * x, y - 1, z, 'wing_slope', (s < 0 ? 3 : 1) | dye('silver')); b.put(s * x, y, z, 'wing', dye(tip ? 'orange' : z === a ? 'white' : 'silver')) }
        if (x < 18) down.push(b.put(s * x, y, e + 1, 'flap', 0, { role: 'none' })); else if (x < HALF - 1) b.put(s * x, y, e + 1, 'flap')
        if (x > 12 && x < 18) brakes.push(b.put(s * x, y + 1, e - 1, 'flap', 0, { role: 'none' }))
      }
      // Sharklets: the tips bend up and back.
      const X = HALF + 1; for (let i = 0; i < 4; i++) for (let z = 31 + i; z <= 34 + (i >> 1); z++) b.put(s * X, 7 + i, z, 'wing', 1 | dye(i > 2 ? 'yellow' : i > 1 ? 'orange' : 'red'))
      // Fairings of the flap tracks below.
      for (const x of [7, 14, 18]) { const y = lift(x), e = Math.round(TE(x)); b.sculpt([s * x, y - 1, e - 3, s * x, y - 1, e + 1], (X, Y, Z) => (Math.hypot((X - s * x) / 0.38, (Y - y + 0.35) / 0.6, (Z - e + 1) / 2.4) < 1 ? 'enamel_silver' : null)) }
    }

    // ---------------------------------------------------------------- the engines
    for (const s of [-1, 1]) {
      const X = s * 9, C = 3.5, z0 = 14
      for (let x = -1; x <= 1; x++) for (let y = 2; y <= 4; y++) { b.put(X + x, y, z0 + 2, 'jet_engine', NORTH); b.tank(X + x, y, z0 + 3); if (!x || y === 3) b.put(X + x, y, z0 + 4, 'jet_engine', NORTH) }
      b.sculpt([X - 3, 0, z0, X + 3, 6, z0 + 10], (x, y, z) => {
        const t = z - z0 + 0.5, d = Math.hypot(x - X, y - C), o = t < 1.2 ? 2.05 + 0.5 * Math.sqrt(t / 1.2) : t < 5.5 ? 2.55 : 2.55 - (t - 5.5) * 0.2, i = t < 1.6 ? 1.72 + 0.1 * t : t > 5.5 ? o - 0.35 : 1.95
        // The cone in the middle of the fan, and the one in the middle of the nozzle.
        if (t > 0.8 && t < 2 && d < (t - 0.8) * 0.5) return Math.floor((Math.atan2(y - C, x - X) / Math.PI + t) * 3) % 3 ? 'enamel_charcoal' : 'enamel_white'
        if (t > 5.5 && t < 9 && d < 0.75 - (t - 5.5) * 0.2) return 'iron_dark' in {} ? null : 'riveted'
        if (t > 9 || d > o || d < i) return null
        if (t < 1.1) return 'aluminum'
        if (t > 7.6) return 'riveted'
        const v = Math.floor((C + 0.75 - y) / 0.25), L = type.wide * 0.25, u = Math.floor((s < 0 ? t - 2 : 2 + L - t) / 0.25)
        if ((x - X) * s > 0 && v >= 0 && v < 5 && type.at(u, v)) return W
        return t > 6.4 ? 'enamel_silver' : t > 6.1 ? 'enamel_orange' : DARK
      })
      // The pylon that carries it.
      b.sculpt([X, 5, z0 + 3, X, 6, z0 + 9], (x, y, z) => (Math.abs(x - X) < 0.3 && y < 5.6 + Math.min(0.5, (z - z0 - 3) * 0.15) && b.state(X, Math.floor(y), Math.round(z)) >> 6 === 0 ? W : null))
    }

    // ---------------------------------------------------------------- the tail
    const cloth = (x: number, y: number) => dye(CLOTHS[Math.floor(chance(x, y, 5) * 4)])
    for (let y = 11; y <= 19; y++) { const a = 42 + Math.round((y - 11) * 0.95), e = 52 + Math.round((y - 11) * 0.32); for (let z = a; z <= e; z++) b.put(0, y, z, 'wing', 1 | cloth(z >> 1, y)); b.put(0, y, e + 1, 'flap', 4) }
    b.sculpt([0, 10, 37, 0, 11, 53], (x, y, z) => { const [r, c] = body(z + 0.5); return b.state(0, Math.floor(y), Math.round(z)) >> 6 && y > 11 ? null : Math.abs(x) < 0.25 && y > c + r - 0.1 && y < 10.9 + (z - 37) * 0.13 && y < 12 ? (z > 41 ? DARK : W) : null })
    for (const s of [-1, 1]) for (let x = 2; x <= 10; x++) { const a = 47 + Math.round((x - 2) * 0.5), e = 52 + Math.round((x - 2) * 0.2); for (let z = a; z <= e; z++) if (x > 2 || z > 46) b.put(s * x, 9, z, 'wing', dye(x > 8 ? 'orange' : 'white')); b.put(s * x, 9, e + 1, 'flap') }

    // ---------------------------------------------------------------- wheels that fold away backwards under the wings, and forwards into the nose
    const legs: At[] = [b.put(0, 4, 8, 'hinge', pinState(DOWN, 0), { to: 90, speed: 45 })]
    b.box(0, 1, 8, 0, 3, 8, 'steel_fence'); b.put(0, 0, 8, 'steel'); for (const s of [-1, 1]) b.put(s, 0, 8, 'wheel', s < 0 ? 1 : 3, { size: 1.5, soft: 1.4 }); b.glue([-1, 0, 8, 1, 3, 8]); b.box(-1, 5, 3, 1, 5, 9, 'aluminum'); b.put(0, 5, 8, 'steel')
    for (const s of [-1, 1]) { const x = s * 5; legs.push(b.put(x, 4, 26, 'hinge', pinState(DOWN, 0), { to: -90, speed: 45 })); b.box(x, 1, 26, x, 3, 26, 'steel'); b.put(x, 0, 26, 'steel'); for (const d of [-1, 1]) b.put(x + d, 0, 26, 'wheel', d < 0 ? 1 : 3, { size: 1.5, soft: 1.5 }); b.glue([x - 1, 0, 26, x + 1, 3, 26]) }

    // ---------------------------------------------------------------- the flight deck
    const Y = 7
    b.put(-1, Y, 5, 'helm', 2, { name: 'Airbus A320' }); const seat = b.put(-1, Y, 6, 'seat', 2 | dye('blue'), { role: 'driver' }); b.put(1, Y, 6, 'seat', 2 | dye('blue'), { role: 'passenger' })
    const dish = b.put(0, 7, 2, 'radar', UP); b.battery(0, 6, 2); const map = b.put(1, Y, 5, 'screen', 0, { look: 'radar' }); b.link(dish, map)
    const fast = b.put(0, Y, 5, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), high = b.put(-1, Y + 1, 4, 'gauge', SOUTH, { look: 'number', label: 'Height' }), way = b.put(0, Y + 1, 4, 'gauge', SOUTH, { label: 'Heading' }), near = b.put(1, Y + 1, 4, 'gauge', SOUTH, { look: 'number', label: 'Ground' }); b.box(-1, Y, 4, 1, Y, 4, 'enamel_charcoal')
    b.box(-2, Y, 9, 2, Y + 2, 9, (x, y) => (x === 0 && y < Y + 2 ? null : 'enamel_cream')); b.door(0, Y, 9, 'steel', 2); b.sign(1, Y + 1, 8, NORTH, '1 lamps  2 wheels\n3 flaps  4 brakes\n5 ladder  6 belts\nClick chime')
    b.chest(2, Y, 8, WEST, [['parachute', 1], ['parachute', 1], ['tool:wrench', 1], ['bread', 8]])

    // ---------------------------------------------------------------- doors, galleys, seats
    for (const s of [-1, 1]) for (const z of [11, 36]) { b.door(s * 3, Y, z, 'steel', s < 0 ? 1 : 3) }
    b.put(2, Y, 12, 'craft'); b.put(2, Y, 10, 'furnace', 1); b.put(2, Y + 1, 10, 'shelf', 1); b.chest(-2, Y, 10, EAST, [['bread', 32], ['apple', 32], ['steak', 16], ['parachute', 1], ['parachute', 1]])
    for (let z = 13; z <= 35; z += 2) for (const x of [-2, -1, 1, 2]) b.put(x, Y, z, 'seat', 2 | dye(Math.abs(x) === 2 ? 'blue' : z % 4 === 1 ? 'orange' : 'blue'), { role: 'passenger' })
    b.box(0, Y, 13, 0, Y, 35, (_, __, z) => (z === 17 ? null : 'rug_blue'))
    b.box(-2, Y, 38, 2, Y + 2, 38, (x, y) => (x === 0 && y < Y + 2 ? null : 'enamel_cream')); b.door(0, Y, 38, 'steel', 0); b.put(2, Y, 37, 'barrel'); b.put(-2, Y, 37, 'furnace', 3)
    b.chest(1, Y, 40, WEST, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1]]); b.chest(-1, Y, 40, EAST, [['iron_ingot', 32], ['tool:wrench', 1]])
    const belts = [13, 21, 29].map((z) => b.put(0, Y + 2, z, 'headlight', DOWN | RED)), chime = b.put(0, Y + 2, 37, 'sounder', DOWN, { sound: 'bell', note: 14, far: 24 })

    // ---------------------------------------------------------------- a ladder that slides out of the belly
    const steps = b.put(0, 4, 18, 'hinge', pinState(DOWN, 0), { to: 90, speed: 60 }); b.box(0, 1, 18, 0, 3, 18, 'aluminum'); b.box(0, 1, 17, 0, 3, 17, 'ladder', 0); b.glue([0, 1, 17, 0, 3, 18]); b.box(0, 5, 18, 0, 6, 18, 'aluminum'); b.box(0, 5, 17, 0, 6, 17, 'ladder', 0); b.put(0, 7, 17, 'steel_trapdoor1', 0)

    // ---------------------------------------------------------------- lamps
    const lamps = [b.put(-(HALF + 1), 7, 30, 'headlight', NORTH | RED), b.put(HALF + 1, 7, 30, 'headlight', NORTH | BLUE), b.put(-4, 4, 17, 'headlight', NORTH), b.put(4, 4, 17, 'headlight', NORTH)], beacons = [b.put(0, 3, 20, 'headlight', DOWN | RED), b.put(0, 20, 54, 'headlight', UP | RED)], strobe = [b.put(-(HALF + 1), 7, 35, 'headlight', SOUTH), b.put(HALF + 1, 7, 35, 'headlight', SOUTH)]

    // ---------------------------------------------------------------- what the keys do, in the hold
    let n = 0; const pod = (fn: string, more: Record<string, unknown> = {}): At => { const i = n++; return b.logic((i % 3) - 1, 5, 11 + Math.floor(i / 3), fn, more, UP, NORTH) }
    const lit = pod('toggle'), flash = pod('timer', { t: 0.6 }), blink = pod('timer', { t: 1.1 }), fold = pod('toggle'), up = pod('and'), flaps = pod('toggle'), slow = pod('toggle'), belt = pod('toggle'), ding = pod('or'), open = pod('toggle'), still = pod('and'), out = pod('not')
    const S = (x: number, z: number, cfg: Record<string, unknown>) => b.put(x, 3, z, 'sensor', DOWN, cfg)
    const free = S(0, 12, { what: 'ahead', cmp: '>', n: 12, range: 30 }), ground = S(-1, 12, { what: 'ahead', mode: 'value', range: 48 }), pace = S(1, 12, { what: 'speed', mode: 'value' }), alt = S(-1, 13, { what: 'height', mode: 'value' }), turn = S(1, 13, { what: 'heading', mode: 'value' }), crawl = S(0, 11, { what: 'speed', cmp: '<', n: 2 })
    b.link(seat, lit, '1'); b.link(lit, [...lamps, flash, blink]); b.link(flash, strobe); b.link(blink, beacons)
    b.link(seat, fold, '2'); b.link(fold, up); b.link(free, up); b.link(up, legs); b.link(seat, flaps, '3'); b.link(flaps, down); b.link(seat, slow, '4'); b.link(slow, brakes)
    b.link(seat, belt, '6'); b.link(belt, belts); b.link(belt, ding); b.link(seat, ding, 'fire', 'b'); b.link(ding, chime)
    // The ladder only stays out while the plane stands still.
    b.link(seat, open, '5'); b.link(open, still); b.link(crawl, still); b.link(still, out); b.link(out, steps)
    b.link(pace, fast); b.link(alt, high); b.link(turn, way); b.link(ground, near)
  },
}
