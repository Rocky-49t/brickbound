import { pinState } from '../../content/blocks'
import { ammoId } from '../../weapons/guns'
import { BLUE, camo, DOWN, EAST, gunOf, mounted, NORTH, rack, RED, round, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'
import { dye, propeller } from './flyers'

// Armed planes. All of them face −z.
const G = 'Weapons' as const
/** Paint for the air: patches above, the belly, the color of the squadron, and the cloth of the wings: ground, patches, tips. */
const SKIES: { c: [string, string, string]; belly: string; mark: string; w: [string, string, string] }[] = [
  { c: ['forest', 'umber', 'tan'], belly: 'sky', mark: 'yellow', w: ['green', 'brown', 'yellow'] }, { c: ['gray', 'charcoal', 'silver'], belly: 'silver', mark: 'red', w: ['gray', 'black', 'red'] },
  { c: ['navy', 'blue', 'sky'], belly: 'white', mark: 'yellow', w: ['blue', 'teal', 'yellow'] }, { c: ['silver', 'white', 'gray'], belly: 'silver', mark: 'orange', w: ['silver', 'gray', 'orange'] }, { c: ['tan', 'umber', 'cream'], belly: 'sky', mark: 'red', w: ['brown', 'silver', 'red'] },
]
/** Cloth in patches, and the tips in the color of the squadron. */
const cloth = (b: Bench, w: [string, string, string]) => { const s = b.r.next() * 40; return (x: number, z: number, tip = false) => dye(tip ? w[2] : Math.sin(x * 0.7 + s) + Math.sin(z * 0.9 - x * 0.3 + s * 2) > 0.7 ? w[1] : w[0]) }
/** A canopy like a bubble, out of small panes of glass, over a cockpit from z0 to z1. It lies on top of what is below y. */
export function bubble(b: Bench, y: number, z0: number, z1: number, frame: string, x = 0, wide = 1.5, high = 1.45) {
  const a = z0 + 0.9, c = z1 - 0.9, box: [number, number, number, number, number, number] = [x - Math.ceil(wide - 0.5), y, z0, x + Math.ceil(wide - 0.5), y + Math.ceil(high) - 1, z1]
  b.sculpt(box, (X, Y, Z) => { const d = Z < a ? (a - Z) / 1.4 : Z > c ? (Z - c) / 1.4 : 0, q = Math.hypot((X - x) / wide, (Y - y) / high, d); return q > 1 || q < 0.8 ? null : Y - y < 0.25 || Math.abs(X - x) < 0.13 && d > 0 || Math.abs(Z - a) < 0.13 || Math.abs(Z - c) < 0.13 ? frame : 'glass' }); return box
}
/** Each of these racks only listens once the one before it is empty, so that one press lets go of one of them. */
export function oneByOne(b: Bench, from: At, key: string, racks: At[], pod: (fn: string) => At) { let by = from, out = key; b.link(by, racks[0], out); for (let i = 1; i < racks.length; i++) { const g = pod('and'); b.link(by, g, out); b.link(racks[i - 1], g, 'empty'); b.link(g, racks[i]); by = g; out = '' } }
/** The canopy opens for whoever gets out, and before the seat goes up. Its hinge is at `h`; `box` is what turns on it. */
function ejector(b: Bench, seat: At, h: At, box: [number, number, number, number, number, number], pod: (fn: string, more?: Record<string, unknown>) => At, key = '9') {
  b.put(...h, 'hinge', pinState(NORTH, 0), { to: 80, speed: 260 }); b.glue(box); const lid = pod('or'), out = pod('not'), go = pod('stay', { t: 2 }), wait = pod('delay', { t: 0.4 }); b.link(seat, out, 'taken'); b.link(seat, go, key); b.link(go, [lid, wait]); b.link(out, lid); b.link(lid, h); b.link(wait, seat)
}

type Paint = (x: number, y: number, z: number) => string
const sloped = (P: Paint, v: number) => (x: number, y: number, z: number): [string, number] => [P(x, y, z) + '_slope', v]
/** A cockpit for one, from z 4 to 8: tanks in front of the feet, a dial on each side, a box for the parachute, and the wiring under the floor. */
function cockpit(b: Bench, P: Paint, U: string, hue: string, name: string, right: 'gauge' | 'screen', box: [string, number][]) {
  b.box(-1, 0, 4, 1, 0, 11, U); for (const x of [-1, 0, 1]) { b.tank(x, 1, 4); b.put(x, 2, 4, P(x, 2, 4)) }
  for (const s of [-1, 1]) { b.put(s * 2, 1, 3, ...sloped(P, 0)(s * 2, 1, 3)); for (let z = 4; z < 9; z++) { b.put(s * 2, 1, z, P(s * 2, 1, z)); b.put(s * 2, 2, z, ...sloped(P, s < 0 ? 3 : 1)(s * 2, 2, z)) } b.put(s * 2, 1, 9, ...sloped(P, 2)(s * 2, 1, 9)) }
  b.put(0, 2, 5, 'helm', 2, { name }); const seat = b.put(0, 2, 6, 'seat', 2 | dye(hue), { role: 'eject' }), fast = b.put(-1, 2, 5, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), r = right === 'gauge' ? b.put(1, 2, 5, 'gauge', SOUTH, { look: 'number', label: 'Height' }) : b.put(1, 2, 5, 'screen', 0)
  b.put(-1, 2, 6, 'aluminum_slab'); b.put(1, 2, 6, 'aluminum_slab'); b.chest(-1, 2, 7, EAST, [['parachute', 1], ['parachute', 1], ['bread', 8]]); b.chest(1, 2, 7, WEST, box, 'barrel'); b.put(0, 2, 7, 'aluminum'); b.box(-1, 2, 8, 1, 2, 8, (x, y, z) => P(x, y, z))
  let n = 0; const pod = (fn: string, more: Record<string, unknown> = {}): At => { const i = n++; return i < 9 ? b.logic((i % 3) - 1, 1, 5 + ((i / 3) | 0), fn, more, UP, NORTH) : b.logic(0, 1, i, fn, more, UP, NORTH) }
  return { seat, fast, right: r, pod }
}

export const STRIKE: Preset[] = [
  {
    name: 'Fighter', group: G, goes: true, up: 2, text: 'Click fires the guns in the nose. A right click sends off one of four heat-seeking missiles; hold it for more. 1 lamps, 2 folds the wheels in, 3 drops the two bombs, 4 throws flares that lead missiles away, 9 throws you out: first the canopy opens, then the seat goes up. Put on the parachute from the box at your side before that.',
    draw(b) {
      const { c, belly, mark, w } = b.r.pick(SKIES), P = camo(b, c, 1.6), W = cloth(b, w), M = `enamel_${mark}`, U = `enamel_${belly}`, slope = (v: number) => sloped(P, v)
      // ---- the nose: two guns side by side with nothing in front of them
      b.put(0, 1, -1, M); b.put(0, 0, 0, U + '_slope', 4); b.put(0, 2, 0, M + '_slope', 0); for (const s of [-1, 1]) { b.put(s, 1, 0, M); b.put(s, 0, 0, U + '_slope', 4); b.put(s, 2, 0, M + '_slope', 0); mounted(b, s * 2, 1, 0, gunOf('Machine Gun', { mag: 'l' }), [1, 't'], s < 0 ? WEST : EAST, { arc: '0' }) }
      for (let z = 0; z < 4; z++) { if (!z) { b.put(0, 1, z, M); continue } b.put(0, 0, z, U); b.put(0, 2, z, P(0, 2, z)); for (const s of [-1, 1]) { b.put(s, 0, z, U + '_slope', s < 0 ? 7 : 5); b.put(s, 1, z, z === 1 ? M : P(s, 1, z)); b.put(s, 2, z, ...slope(s < 0 ? 3 : 1)(s, 2, z)) } }
      // ---- two engines, each at the front of a boom that carries the tail
      for (const s of [-1, 1]) {
        const x = s * 5; b.put(x, 1, -1, 'hub', NORTH); propeller(b, x, 1, -2, 2, M); b.put(x, 1, 0, 'combustion_engine', 2); b.put(x, 1, 1, 'combustion_engine', 2); b.tank(x, 1, 2); b.put(x, 2, 0, M + '_slope', 0); b.box(x, 2, 1, x, 2, 4, (_, y, z) => (z === 4 ? [P(x, y, z) + '_slope', 2] : P(x, y, z))); b.box(x, 0, 4, x, 0, 9, (_, __, z) => (z === 9 ? [U + '_slope', 6] : z === 4 ? [U + '_slope', 4] : U)); b.box(x, 1, 3, x, 1, 17, (_, y, z) => (z === 13 ? M : P(x, y, z)))
        b.put(x, 2, 14, 'wing_slope', W(x, 14)); for (const y of [2, 3]) { b.box(x, y, 15, x, y, 16, 'wing', 1 | W(x, y, y > 2)); b.put(x, y, 17, 'flap', 4) } b.box(s, 1, 15, s * 4, 1, 16, (a, _, z) => ['wing', W(a, z)]); b.box(s, 1, 17, s * 4, 1, 17, 'flap')
      } b.box(0, 1, 15, 0, 1, 16, 'wing', W(0, 15)); b.put(0, 1, 17, 'flap')
      const { seat, fast, right: high, pod } = cockpit(b, P, U, w[2], 'Fighter', 'gauge', [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64], [round(0, 'g'), 32]])
      // ---- the back of the cabin
      for (let z = 9; z < 12; z++) { b.put(0, 2, z, P(0, 2, z)); for (const s of [-1, 1]) { b.put(s, 0, z, U + '_slope', s < 0 ? 7 : 5); b.put(s, 1, z, P(s, 1, z)); if (z > 9) b.put(s, 2, z, ...slope(s < 0 ? 3 : 1)(s, 2, z)) } } b.box(-1, 0, 12, 1, 0, 12, U + '_slope', 6); b.box(-1, 1, 12, 1, 1, 12, 'aluminum'); b.box(-1, 2, 12, 1, 2, 12, (x, y, z) => slope(2)(x, y, z)); b.put(0, 1, 13, 'headlight', SOUTH)
      // ---- the wings: narrower towards the tips, ailerons outside
      for (const s of [-1, 1]) { for (let x = 3; x <= 12; x++) if (x !== 5) for (let z = x > 10 ? 5 : x > 7 ? 4 : 3; z <= 7; z++) b.put(s * x, 1, z, 'wing', W(s * x, z, x > 10)); b.box(s * 7, 1, 8, s * 12, 1, 8, 'flap') }
      const legs = [b.put(0, -1, 2, 'hinge', pinState(DOWN, 0), { to: -90, speed: 70 })]; b.put(0, -2, 2, 'wheel', 1); for (const x of [-5, 5]) { legs.push(b.put(x, -1, 7, 'hinge', pinState(DOWN, 0), { to: -90, speed: 70 })); b.put(x, -2, 7, 'wheel', x < 0 ? 1 : 3) }
      // ---- what it is armed with
      const seek = round(1, 'b', { drive: 'r', guide: 'h' }), missiles = [-10, 10, -8, 8].map((x) => rack(b, x, 0, 5, DOWN, [seek])), bombs = [-3, 3].map((x) => rack(b, x, 0, 5, DOWN, [round(2, 'b')])), flares = [9, 10].map((z) => rack(b, 0, -1, z, DOWN, Array.from({ length: 4 }, () => round(0, 'g'))))
      ejector(b, seat, [0, 3, 9], bubble(b, 3, 4, 8, P(0, 4, 6)), pod); oneByOne(b, seat, 'aim', missiles, pod); b.link(seat, bombs, '3'); b.link(seat, flares, '4')
      // ---- lamps, wheels, dials
      const lamps = [b.put(-13, 1, 6, 'headlight', NORTH | RED), b.put(13, 1, 6, 'headlight', NORTH | BLUE), b.put(-4, 1, 2, 'headlight', NORTH), b.put(4, 1, 2, 'headlight', NORTH), b.put(-5, 1, 18, 'headlight', SOUTH), b.put(5, 1, 18, 'headlight', SOUTH), [0, 1, 13] as At], lit = pod('toggle'), fold = pod('toggle'), up = pod('and'), free = b.put(0, -1, 7, 'sensor', DOWN, { what: 'ahead', cmp: '>', n: 7, range: 24 }), pace = b.put(-1, -1, 7, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, -1, 7, 'sensor', DOWN, { what: 'height', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, lamps); b.link(seat, fold, '2'); b.link(fold, up); b.link(free, up); b.link(up, legs); b.link(pace, fast); b.link(alt, high)
    },
  },
  {
    name: 'Bomber', group: G, goes: true, up: 2, text: 'A crew of four. The pilot flies; 1 lamps, 2 folds the wheels in. The bombardier in the glass nose looks straight down on the screen: 3 opens the bomb bay, and a click drops ten bombs in a row, but only while its doors stand open. One gunner sits under the dome on the back, another in the tail.',
    draw(b) {
      const { c, belly, mark, w } = b.r.pick(SKIES), P = camo(b, c, 2), W = cloth(b, w), M = `enamel_${mark}`, U = `enamel_${belly}`, side = (s: number) => (s < 0 ? 3 : 1), D = 'aluminum'
      // ---- the hull: belly, walls, a rounded back; from the glass nose to the glass tail
      for (let z = 3; z <= 24; z++) { const bay = z >= 10 && z <= 14; if (!bay) b.box(-1, 0, z, 1, 0, z, z % 4 === 1 ? 'aluminum' : U + '_slab', z % 4 === 1 ? 0 : 1); else b.put(0, 0, z, 'aluminum'); for (const s of [-1, 1]) { if (z < 9 || z > 15) b.put(s * 2, 0, z, U + '_slope', s < 0 ? 7 : 5); else if (!bay) b.put(s * 2, 0, z, U); for (const y of [1, 2]) b.put(s * 2, y, z, y === 2 && z % 4 === 2 && !bay ? 'glass_pane' : P(s * 2, y, z) + (z > 8 && z < 24 && z !== 15 && z !== 9 ? '_pane' : ''), z > 8 && z < 24 && z !== 15 && z !== 9 || y === 2 && z % 4 === 2 ? 1 : 0); b.put(s * 2, 3, z, P(s * 2, 3, z) + '_slope', side(s)) } b.box(-1, 3, z, 1, 3, z, (x, y) => (bay || z % 5 === 0 ? P(x, y, z) : [P(x, y, z) + '_slab', 0])) }
      // ---- the nose: the bombardier lies in front of everybody, with glass all round
      b.box(-1, 0, 0, 1, 0, 2, 'glass'); b.box(-1, 0, -1, 1, 0, -1, U + '_slope', 4); b.box(-1, 1, -1, 1, 2, -1, 'glass_pane', 0); b.box(-1, 3, 0, 1, 3, 2, 'glass'); b.box(-1, 3, -1, 1, 3, -1, M + '_slope', 0); for (const s of [-1, 1]) { b.box(s * 2, 1, 0, s * 2, 2, 2, 'glass_pane', 1); b.box(s * 2, 0, 0, s * 2, 0, 2, U + '_slope', s < 0 ? 7 : 5); b.box(s * 2, 3, 0, s * 2, 3, 2, M + '_slope', side(s)); b.box(s * 2, 1, -1, s * 2, 2, -1, 'aluminum_fence'); b.put(s * 2, 3, -1, M + '_slope', 0); b.put(s * 2, 0, -1, U + '_slope', 4) }
      const aimer = b.put(0, 1, 2, 'seat', 2, { role: 'gunner' }), view = b.put(0, 1, 0, 'screen', 0, { look: 'cam' }), eye = b.put(1, -1, 4, 'camera', DOWN, { label: 'Bomb sight' }); b.link(eye, view); b.sign(1, 1, 0, SOUTH, '3 bay doors\nClick: bombs'); const open = b.put(-1, 1, 0, 'gauge', SOUTH, { look: 'bar', label: 'Bay open' })
      // ---- the flight deck above, with a step up to it
      b.box(-1, 1, 4, 1, 1, 6, D); b.put(0, 1, 7, D + '_stairs', 0); b.box(-1, 3, 3, 1, 3, 7, 'air'); b.box(-1, 2, 3, 1, 2, 3, D); b.box(-1, 3, 3, 1, 3, 3, 'glass_pane', 0); for (const s of [-1, 1]) for (let z = 3; z < 8; z++) b.put(s * 2, 3, z, z === 3 || z === 7 ? P(s * 2, 3, z) : 'glass_pane', z === 3 || z === 7 ? 0 : 1); b.box(-2, 4, 3, 2, 4, 3, (x, y, z) => [P(x, y, z) + '_slope', 0]); b.box(-2, 4, 4, 2, 4, 6, (x, y, z) => (Math.abs(x) === 2 ? [P(x, y, z) + '_slope', side(x)] : z === 5 ? 'glass' : P(x, y, z))); b.box(-2, 4, 7, 2, 4, 7, (x, y, z) => [P(x, y, z) + '_slope', 2])
      b.put(-1, 2, 4, 'helm', 2, { name: 'Bomber' }); const seat = b.put(-1, 2, 5, 'seat', 2 | dye(w[2]), { role: 'driver' }); b.put(1, 2, 5, 'seat', 2 | dye(w[2]), { role: 'passenger' }); const fast = b.put(0, 2, 4, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), high = b.put(1, 2, 4, 'gauge', SOUTH, { look: 'number', label: 'Height' }); b.door(-2, 1, 8, 'steel', 1); b.chest(1, 1, 8, NORTH, [['parachute', 1], ['parachute', 1], ['parachute', 1], ['parachute', 1], ['bread', 16], ['tool:wrench', 1]]); b.put(-1, 1, 3, 'barrel'); b.sign(0, 2, 9, NORTH, 'Mind the gap')
      // ---- the bomb bay: two doors that turn on their edge, ten racks, and a beam to walk on
      const doors = [-1, 1].map((s) => { for (let z = 10; z < 15; z++) { b.put(s * 2, 0, z, U + '_slope', s < 0 ? 7 : 5); b.small(s, 0, z, ['riveted', 2, 0, 0, 0, 16, 4, 16]) } const h = b.put(s, 0, 9, 'hub', SOUTH, { mode: 'on', to: s < 0 ? -90 : 90, speed: 90 }); b.glue([s, 0, 10, s, 0, 14]); return h })
      const racks = [10, 11, 12, 13, 14].map((z) => [-1, 1].map((x) => rack(b, x, 2, z, DOWN, [round(1, 'b')]))); let q = 0; const pod = (fn: string, more: Record<string, unknown> = {}): At => { const i = q++; return i < 10 ? b.logic(i % 2 ? 1 : -1, 1 + (((i % 4) / 2) | 0), 15 + ((i / 4) | 0), fn, more, i % 2 ? WEST : EAST, NORTH) : b.logic(i % 2 ? 1 : -1, 1, 19 + ((i - 10) >> 1), fn, more, UP, NORTH) }
      const bay = pod('toggle'), drop = pod('and'); b.link(aimer, bay, '3'); b.link(bay, doors); b.link(aimer, drop, 'fire'); b.link(doors[0], [drop, open], 'end'); racks.forEach((l, i) => { if (!i) return b.link(drop, l); const d = pod('delay', { t: +(i * 0.15).toFixed(2) }); b.link(drop, d); b.link(d, l) });
      // ---- the gunner under the dome
      b.box(-1, 3, 17, 1, 3, 19, 'air'); b.put(0, 1, 18, D); b.put(0, 2, 18, 'seat', 2, { role: 'gunner' }); b.put(0, 1, 19, D + '_stairs', 0); bubble(b, 3, 16, 20, 'riveted'); const gun = gunOf('Machine Gun', { mag: 'l' }); const belts: [string, number][] = [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1, 'p'), 64]]; for (const x of [-1, 1]) { b.chest(x, 3, 15, SOUTH, belts, 'barrel'); mounted(b, x, 4, 15, gun, [1, 't'], UP, { arc: '90' }) } b.chest(-1, 1, 21, EAST, [['bread', 16], ['parachute', 1], ['parachute', 1]])
      // ---- the tail turret, with its own window
      b.box(-1, 3, 24, 1, 3, 24, (x, y, z) => P(x, y, z)); b.put(0, 1, 24, 'seat', 0, { role: 'gunner' }); b.box(-2, 0, 25, 2, 0, 25, (x) => (Math.abs(x) < 2 ? U : [U + '_slope', 6])); b.box(-1, 0, 26, 1, 0, 26, 'riveted_slab', 1); b.box(-1, 2, 25, 1, 2, 25, 'glass_pane', 0); b.box(-1, 1, 25, 1, 1, 25, 'riveted'); for (const s of [-1, 1]) { b.put(s * 2, 1, 25, P(s * 2, 1, 25) + '_slope', 2); b.put(s * 2, 2, 25, P(s * 2, 2, 25) + '_slope', 2) } b.put(0, 1, 26, 'riveted_slab'); for (const x of [-1, 1]) { b.chest(x, 1, 25, NORTH, belts, 'barrel'); mounted(b, x, 1, 26, gun, [1, 't'], UP, { arc: '90', nose: '4' }) }
      b.box(-1, 4, 21, 1, 4, 28, (x, y, z) => (z === 21 ? [P(x, y, z) + '_slope', 0] : x ? [P(x, y, z) + '_slab', 0] : P(x, y, z))); b.box(-1, 3, 25, 1, 3, 25, (x, y, z) => P(x, y, z)); b.box(-1, 3, 26, 1, 3, 26, (x, y, z) => [P(x, y, z) + '_slope', 6])
      for (const s of [-1, 1]) { b.box(s * 2, 4, 25, s * 9, 4, 27, (x, _, z) => (Math.abs(x) > 7 && z === 25 ? null : ['wing', W(x, z, Math.abs(x) > 7)])); b.box(s * 2, 4, 28, s * 9, 4, 28, 'flap'); b.box(s * 9, 5, 26, s * 9, 7, 27, 'wing', 1 | W(9, 26, true)); b.box(s * 9, 5, 28, s * 9, 7, 28, 'flap', 4) }
      // ---- the wings, with an engine on each side of a nacelle and four propellers
      for (const s of [-1, 1]) {
        for (let x = 3; x <= 19; x++) for (let z = x > 16 ? 10 : x > 9 ? 9 : 8; z <= 14; z++) b.put(s * x, 3, z, 'wing', W(s * x, z, x > 17)); b.box(s * 11, 3, 15, s * 18, 3, 15, 'flap')
        for (const X of [6, 14]) { const x = s * X; b.put(x, 3, 6, 'hub', NORTH); propeller(b, x, 3, 5, 3, M); b.put(x, 3, 7, 'combustion_engine', 2); b.put(x, 4, 7, 'combustion_engine', 2); b.put(x, 4, 8, 'combustion_engine', 2); b.tank(x, 3, 8); b.tank(x, 4, 9); b.put(x, 4, 6, M + '_slope', 0); b.box(x, 4, 10, x, 4, 11, (_, __, z) => (z === 10 ? P(x, 4, z) : [P(x, 4, z) + '_slope', 2])); b.put(x, 2, 7, U + '_slope', 4); b.box(x, 2, 8, x, 2, 12, U); b.put(x, 2, 13, U + '_slope', 6); for (const d of [-1, 1]) { b.put(x + d, 3, 7, P(x + d, 3, 7) + '_slab'); b.box(x + d, 4, 7, x + d, 4, 9, (a, y, z) => [P(a, y, z) + '_slope', side(d)]) } }
      }
      const legs = [b.put(0, -1, 6, 'hinge', pinState(DOWN, 0), { to: -90, speed: 60 })]; b.put(0, -2, 6, 'wheel', 1); for (const x of [-6, 6]) { legs.push(b.put(x, 1, 12, 'hinge', pinState(DOWN, 0), { to: -90, speed: 60 })); b.box(x, -1, 12, x, 0, 12, 'steel_fence'); b.put(x, -2, 12, 'wheel', x < 0 ? 1 : 3, { soft: 1.5 }); b.glue([x, -2, 12, x, 0, 12]) }
      const lamps = [b.put(-20, 3, 12, 'headlight', NORTH | RED), b.put(20, 3, 12, 'headlight', NORTH | BLUE), b.put(-6, 2, 6, 'headlight', NORTH), b.put(6, 2, 6, 'headlight', NORTH), b.put(0, 4, 29, 'headlight', SOUTH), b.put(0, 3, 9, 'lamp_off'), b.put(0, 3, 22, 'lamp_off')], lit = pod('toggle'), fold = pod('toggle'), up = pod('and'), free = b.put(0, -1, 8, 'sensor', DOWN, { what: 'ahead', cmp: '>', n: 7, range: 24 }), pace = b.put(-1, -1, 8, 'sensor', DOWN, { what: 'speed', mode: 'value' }), alt = b.put(1, -1, 8, 'sensor', DOWN, { what: 'height', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, lamps); b.link(seat, fold, '2'); b.link(fold, up); b.link(free, up); b.link(up, legs); b.link(pace, fast); b.link(alt, high)
    },
  },
  {
    name: 'Jet', group: G, goes: true, up: 2, text: 'Four jet engines and a radar in the nose. A right click sends one of four radar-guided missiles after what the nose points at; it needs the radar to go on seeing its target. 3 fires the two heat-seeking ones at the wing tips. Click for the guns, 1 lamps, 2 folds the wheels in, 4 flares, 5 the air brake, 9 the ejector seat. It beeps when the radar has found something.',
    draw(b) {
      const { c, belly, mark, w } = b.r.pick(SKIES), P = camo(b, c, 2.2), W = cloth(b, w), M = `enamel_${mark}`, U = `enamel_${belly}`, slope = (v: number) => sloped(P, v)
      // ---- the nose: a cone out of small blocks, the radar and its battery behind it, a gun on each side
      b.sculpt([-1, 0, -5, 1, 2, -1], (x, y, z) => (Math.hypot(x, y - 1.5) < 1.5 * Math.pow(Math.max(0, (z + 5.4) / 4.9), 0.62) ? (z < -4.2 ? 'enamel_charcoal' : z < -2 ? 'enamel_silver' : M) : null))
      for (let z = 0; z < 4; z++) { b.put(0, 0, z, U); b.put(0, 2, z, z === 1 ? 'glass' : P(0, 2, z)); for (const s of [-1, 1]) { b.put(s, 0, z, U + '_slope', s < 0 ? 7 : 5); b.put(s, 1, z, P(s, 1, z)); b.put(s, 2, z, ...slope(s < 0 ? 3 : 1)(s, 2, z)) } } b.put(0, 1, 0, 'aluminum'); const dish = b.put(0, 1, 1, 'radar', UP); b.battery(0, 1, 2); b.battery(0, 1, 3); for (const s of [-1, 1]) { b.chest(s, 1, 1, SOUTH, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel'); mounted(b, s * 2, 1, 1, gunOf('Machine Gun', { mag: 'l' }), [1, 't'], s < 0 ? WEST : EAST, { arc: '0' }) }
      const { seat, fast, right: scope, pod } = cockpit(b, P, U, w[2], 'Jet', 'screen', [[round(0, 'g'), 32], ['tool:wrench', 1]]); b.link(dish, scope)
      // ---- the body, with two engines side by side in a tunnel left and right: air goes in at the front, and the flames need room behind
      for (let z = 9; z < 18; z++) { b.box(-1, 0, z, 1, 0, z, z % 2 ? U : U + '_slab', z % 2 ? 0 : 1); b.box(-1, 2, z, 1, 2, z, (x, y) => P(x, y, z)); for (const s of [-1, 1]) { if (z !== 10 && z !== 11) b.put(s, 1, z, P(s, 1, z)); if (z < 10) continue; for (const x of [2, 3]) { b.put(s * x, 0, z, U + '_slab', 1); b.put(s * x, 2, z, ...(z === 10 ? slope(0)(s * x, 2, z) : [P(s * x, 2, z) + '_slab', 0] as [string, number])) } b.put(s * 4, 0, z, U + '_slope', s < 0 ? 7 : 5); b.put(s * 4, 1, z, (z === 10 ? M : P(s * 4, 1, z)) + (z === 14 ? '' : '_pane'), z === 14 ? 0 : 1); b.put(s * 4, 2, z, P(s * 4, 2, z) + '_slab') } }
      for (const s of [-1, 1]) { for (const x of [2, 3]) { b.put(s * x, 1, 10, 'grate_pane', 0); b.tank(s * x, 1, 15); b.put(s * x, 1, 16, 'jet_engine', NORTH) } b.box(s, 1, 10, s, 1, 11, 'aluminum') } b.put(0, 1, 17, 'aluminum'); b.box(-1, 1, 18, 1, 1, 18, 'riveted'); b.box(-1, 0, 18, 1, 0, 18, U + '_slope', 6); b.box(-1, 2, 18, 1, 2, 18, (x, y, z) => slope(2)(x, y, z))
      // ---- wings that sweep back, two upright tails, and a tail that lies flat
      for (const s of [-1, 1]) {
        for (let x = 5; x <= 12; x++) for (let z = 7 + Math.round((x - 5) * 0.75); z <= 14; z++) b.put(s * x, 1, z, 'wing', W(s * x, z, x > 10)); for (const x of [3, 4]) for (let z = 3 + x; z <= 9; z++) b.put(s * x, 1, z, 'wing', W(s * x, z)); b.box(s * 6, 1, 15, s * 11, 1, 15, 'flap')
        b.box(s * 5, 1, 17, s * 8, 1, 18, (x, _, z) => (Math.abs(x) === 8 && z === 17 ? null : ['wing', W(x, z, Math.abs(x) > 7)])); b.box(s * 5, 1, 19, s * 8, 1, 19, 'flap')
        b.box(s * 4, 2, 13, s * 4, 2, 17, (x, y, z) => P(x, y, z)); b.put(s * 4, 3, 13, 'wing_slope', W(3, 13)); for (const y of [3, 4, 5]) { b.box(s * 4, y, 14 + (y > 4 ? 1 : 0), s * 4, y, 16, 'wing', 1 | W(3, y, y > 4)); b.put(s * 4, y, 17, 'flap', 4) }
      }
      const brake = [-1, 0, 1].map((x) => b.put(x, 3, 12, 'flap', 0, { role: 'none' })); b.box(-1, 3, 11, 1, 3, 11, (x, y, z) => slope(0)(x, y, z))
      const legs = [b.put(0, -1, 2, 'hinge', pinState(DOWN, 0), { to: -90, speed: 70 })]; b.put(0, -2, 2, 'wheel', 1); for (const x of [-3, 3]) { b.put(x, 0, 11, U); legs.push(b.put(x, -1, 11, 'hinge', pinState(DOWN, 0), { to: -90, speed: 70 })); b.put(x, -2, 11, 'wheel', x < 0 ? 1 : 3) }
      // ---- what it carries
      const led = round(1, 'b', { drive: 'r', guide: 'd' }), seek = round(0, 'b', { drive: 'r', guide: 'h' }), missiles = [-9, 9, -7, 7].map((x) => rack(b, x, 0, 12, DOWN, [led])), tips = [-1, 1].map((s) => rack(b, s * 13, 1, 13, s < 0 ? WEST : EAST, [seek])), flares = [9, 10].map((z) => rack(b, 0, -1, z, DOWN, Array.from({ length: 4 }, () => round(0, 'g'))))
      ejector(b, seat, [0, 3, 9], bubble(b, 3, 4, 8, 'enamel_charcoal'), pod); oneByOne(b, seat, 'aim', missiles, pod); b.link(seat, tips, '3'); b.link(seat, flares, '4'); b.link(seat, brake, '5')
      const beep = b.put(0, 1, 13, 'sounder', NORTH, { sound: 'beep', far: 8 }); b.link(dish, beep, 'seen')
      const more = (i: number, fn: string): At => b.logic(0, 1, 14 + i, fn, {}, UP, NORTH), lamps = [b.put(-3, 1, 6, 'headlight', NORTH), b.put(3, 1, 6, 'headlight', NORTH), b.put(-13, 1, 14, 'headlight', SOUTH | RED), b.put(13, 1, 14, 'headlight', SOUTH | BLUE), b.put(0, 1, 19, 'headlight', SOUTH)], lit = more(0, 'toggle'), fold = more(1, 'toggle'), up = more(2, 'and'), free = b.put(0, -1, 7, 'sensor', DOWN, { what: 'ahead', cmp: '>', n: 7, range: 24 }), pace = b.put(-1, -1, 7, 'sensor', DOWN, { what: 'speed', mode: 'value' })
      b.link(seat, lit, '1'); b.link(lit, lamps); b.link(seat, fold, '2'); b.link(fold, up); b.link(free, up); b.link(up, legs); b.link(pace, fast)
    },
  },
]
