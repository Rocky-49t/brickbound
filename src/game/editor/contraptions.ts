import { pinState } from '../../content/blocks'
import type { At, Bench, Preset } from './bench'

const UP = 2, DOWN = 3, EAST = 0, WEST = 1, SOUTH = 4, NORTH = 5
/** Colors of enamel that go together: walls and what stands out from them. */
const PAIRS: [string, string][] = [['cream', 'teal'], ['white', 'navy'], ['silver', 'red'], ['tan', 'forest'], ['white', 'orange']]
const FLOWERS = ['poppy', 'bluebell', 'daisy', 'tulip', 'rose', 'lavender']

/** Two movements in a row, and back in the opposite order. `go` says when. */
function inTurn(b: Bench, go: At, first: At, second: At, or: At, and: At) {
  b.link(go, or); b.link(second, or, 'moving'); b.link(second, or, 'end'); b.link(or, first)
  b.link(go, and); b.link(first, and, 'end'); b.link(and, second)
}

export const CONTRAPTIONS: Preset[] = [
  {
    name: 'Automatic glass door', group: 'Contraptions', text: 'A sensor sees whoever comes and sends two sliders apart. A logic block keeps the door open a little longer.',
    draw(b) {
      const [wall, trim] = b.r.pick(PAIRS), W = `enamel_${wall}`, T = `enamel_${trim}`
      b.box(0, -1, 0, 9, -1, 4, 'smooth_stone'); b.box(0, -1, -3, 9, -1, -1, 'polished_andesite'); b.box(0, 0, 0, 9, 4, 0, W); b.box(3, 0, 0, 6, 2, 0, 'air')
      for (const x of [1, 8]) { b.box(x, 0, 0, x, 2, 0, 'glass'); b.box(x - (x > 5 ? 0 : 1), 0, -1, x + (x > 5 ? 1 : 0), 0, -1, 'terra'); b.box(x - (x > 5 ? 0 : 1), 1, -1, x + (x > 5 ? 1 : 0), 1, -1, () => b.r.pick(FLOWERS)) }
      b.box(2, 3, -1, 7, 3, -1, (x) => [x % 2 ? `${T}_slope` : 'carpet_slope', 0]); b.box(0, 5, 0, 9, 5, 0, `${T}_slab`); b.box(3, 0, -1, 6, 0, -1, 'rug_' + (trim === 'navy' ? 'blue' : trim === 'forest' ? 'green' : trim))
      for (const x of [2, 7]) b.put(x, 2, -1, 'hand_lantern', 1)
      // Behind the wall: two leaves, each hanging on a bar that a slider pushes aside.
      const l = b.put(4, 3, 1, 'slider', WEST, { to: 2, speed: 5 }), r = b.put(5, 3, 1, 'slider', EAST, { to: 2, speed: 5 })
      for (const [x0, x1, h] of [[3, 4, 3], [5, 6, 6]]) { b.box(x0, 0, 1, x1, 0, 1, 'aluminum_pane'); b.box(x0, 1, 1, x1, 2, 1, 'glass_pane'); b.put(h, 3, 1, 'steel'); b.glue([x0, 0, 1, x1, 2, 1], [h, 2, 1, h, 3, 1]) }
      const eye = b.put(4, 4, -1, 'sensor', NORTH, { what: 'player', range: 5.5 }), stay = b.logic(2, 4, 1, 'stay', { t: 1 }, SOUTH, EAST)
      b.link(eye, stay); b.cable('red', NORTH, [3, 4, 1], [5, 4, 1]); void l; void r
      b.sign(0, 2, 1, SOUTH, 'Sensor outside: anyone within 5 blocks'); b.sign(9, 2, 1, SOUTH, 'Logic block: stay on for 1 second more'); b.put(9, 4, 1, 'lantern'); b.put(0, 4, 1, 'lantern')
    },
  },
  {
    name: 'Drawbridge gate', group: 'Contraptions', text: 'One lever rings the bell, lowers the bridge on its hinge and, once it lies, lifts the portcullis on a slider.',
    draw(b) {
      const S = b.seed % 3 === 1 ? 'sandstone' : b.seed % 3 === 2 ? 'deep_brick' : 'stone_brick', rough = S === 'stone_brick' ? ['stone_brick', 'stone_brick', 'mossy_brick', 'cracked_brick'] : [S], st = () => b.r.pick(rough)
      // the moat, and the rest for the bridge on its far side
      b.box(-8, -4, -7, 8, -1, 4, (x, y, z) => (z > -7 && z < -1 ? (y === -4 || x === -8 || x === 8 ? 'cobble' : y > -2 ? 'air' : 'water') : z === -7 && y === -1 && Math.abs(x) < 3 ? 'air' : z === -7 ? 'cobble' : S))
      b.box(-8, -1, -9, 8, -1, -8, (x) => (Math.abs(x) < 3 ? 'path' : 'grass')); b.box(-3, 0, -8, -3, 0, -8, 'cobble_fence'); b.box(3, 0, -8, 3, 0, -8, 'cobble_fence'); for (const x of [-3, 3]) b.put(x, 1, -8, 'hand_lantern')
      // two towers with a wall between them, and a gap in the wall for the portcullis
      b.both(0, (X, s) => {
        b.walls(Math.min(X(3), X(6)), 0, -1, Math.max(X(3), X(6)), 9, 3, st); b.air(X(4), 0, 0, X(5), 9, 2)
        for (const y of [4, 9]) b.box(X(4), y, 0, X(5), y, 2, 'oak_planks')
        b.ring(X(2), 10, -2, X(7), 4, S + '_slab', 1); b.box(X(3), 10, -1, X(6), 10, 3, st); b.air(X(5), 10, 1); b.ring(X(2), 11, -2, X(7), 4, S); b.ring(X(2), 12, -2, X(7), 4, (x, _, z) => ((x + z) & 1 ? null : S + '_slab'))
        for (const y of [2, 7]) { b.put(X(4), y, -1, S + '_fence'); b.put(X(6), y, 1, S + '_fence') } b.door(X(5), 0, 3, 'oak', 0); b.put(X(4), 5, 2, 'barrel'); b.put(X(4), 6, 2, 'hand_lantern'); b.put(X(4), 11, 2, 'hand_lantern'); b.put(X(4), 5, 0, 'crate'); b.put(X(4), 0, 2, 'crate')
        for (let y = 0; y <= 10; y++) b.put(X(5), y, 1, 'ladder', s > 0 ? 3 : 1); b.put(X(6), 7, 1, S)
        b.box(X(4), 4, -2, X(5), 8, -2, (x, y) => (x === X(4) ? null : y === 4 ? 'wool_yellow' : 'wool_red'))
        b.put(X(4), 3, -2, 'hand_lantern', 1)
      })
      b.box(-2, 4, 0, 2, 8, 0, st); b.box(-2, 4, 2, 2, 8, 2, st); for (const z of [0, 2]) b.box(-2, 9, z, 2, 9, z, (x) => (x & 1 ? S + '_slab' : S)); for (const x of [-2, 2]) for (const z of [0, 2]) b.put(x, 3, z, S + '_stairs', x < 0 ? 5 : 7)
      // the portcullis hangs on a beam; the slider that lifts it stands in the wall of the tower
      const lift = b.put(3, 3, 1, 'slider', UP, { to: 4, speed: 2 }); b.air(3, 4, 1, 3, 8, 1); b.box(-2, 0, 1, 2, 3, 1, 'steel_fence'); b.box(-2, 4, 1, 3, 4, 1, 'oak_log', 1); b.glue([-2, 0, 1, 3, 4, 1])
      // the bridge, standing up. Its lowest row turns on the spot, so no gap is left.
      const pin = b.put(0, -1, -1, 'hinge', pinState(UP, 0), { to: -90, speed: 30 })
      for (const x of [-2, -1, 1, 2]) b.put(x, -1, -1, 'oak_log', 1); b.box(-2, 0, -1, 2, 5, -1, (x, y) => (y === 5 || y === 2 ? 'walnut_planks' : 'oak_planks')); b.glue([-2, -1, -1, -1, -1, -1], [1, -1, -1, 2, -1, -1], [-2, 0, -1, 2, 5, -1])
      b.box(-2, -2, -1, 2, -2, -1, S)
      // what the lever does
      b.box(-2, -1, 0, 2, -1, 4, 'cobble'); b.box(-3, -1, 4, 3, -1, 6, 'path')
      const lever = b.put(-3, 1, 4, 'lever', SOUTH), bell = b.put(1, 7, 3, 'sounder', SOUTH, { sound: 'bell' }), ring = b.logic(-4, 2, 4, 'pulse', { t: 2.5 }, SOUTH, EAST), wait = b.logic(-4, 1, 4, 'delay', { t: 1 }, SOUTH, WEST)
      b.link(lever, [ring, wait]); b.link(ring, bell); b.link(wait, pin); b.link(pin, lift, 'end'); b.sign(-3, 2, 4, SOUTH, 'GATE: down opens, up closes')
      const visitor = b.put(-3, 0, -9, 'button', NORTH), chime = b.put(-1, 7, 3, 'sounder', SOUTH, { sound: 'horn', note: 6 }); b.link(visitor, chime); b.post(-4, 0, -9, NORTH, 'Visitors: press here')
    },
  },
  {
    name: 'Secret bookshelf', group: 'Contraptions', text: 'Pull the right book: a piston draws the shelf back, a slider takes it aside, and closing runs the other way round.',
    draw(b) {
      const W = b.r.pick(['walnut_planks', 'oak_planks', 'pine_planks']), rug = b.r.pick(['red', 'green', 'blue', 'purple'])
      b.box(0, -1, -6, 10, -1, 5, W); b.walls(0, 0, -6, 10, 5, 5, 'brick'); b.box(1, 0, 0, 9, 5, 0, 'brick'); b.box(0, 6, -6, 10, 6, 5, 'walnut_planks'); b.air(1, 0, -5, 9, 5, -1); b.air(1, 0, 1, 9, 5, 4)
      // the library
      b.box(1, 0, -1, 9, 3, -1, (x) => (x >= 3 && x <= 5 ? null : 'shelf')); b.box(1, 0, 0, 9, 3, 0, 'shelf'); b.box(1, 4, 0, 9, 4, 0, 'walnut_planks'); b.box(1, 4, -1, 9, 4, -1, 'walnut_planks_slab'); b.box(3, 0, -4, 7, 0, -3, 'rug_' + rug)
      b.put(8, 0, -4, 'walnut_planks_stairs', 3); b.put(7, 0, -5, 'loom', 0); b.put(9, 0, -5, 'barrel'); b.put(9, 1, -5, 'hand_lantern'); b.put(1, 0, -5, 'pot', 3); b.put(1, 4, -3, 'hand_lantern', 1); b.put(5, 5, -3, 'hand_lantern', 1); b.door(2, 0, -6, 'walnut', 0); b.put(5, 2, -6, 'glass'); b.put(7, 2, -6, 'glass')
      // the shelf that moves, three wide and three high, held by a bracket from behind
      const back = b.put(4, 3, 1, 'piston', SOUTH, { to: 1, speed: 2 }); b.put(4, 3, 2, 'steel'); b.put(4, 2, 2, 'steel'); b.put(4, 2, 1, 'steel'); b.glue([3, 0, 0, 5, 2, 0], [4, 2, 1, 4, 2, 2], [4, 3, 2, 4, 3, 2])
      const aside = b.put(2, 4, 1, 'slider', EAST, { to: 3, speed: 2 }); b.box(3, 4, 1, 4, 4, 1, 'steel'); b.glue([3, 4, 1, 4, 4, 1], [4, 3, 1, 4, 3, 1])
      // pulling the book
      const book = b.put(7, 2, -2, 'lever', NORTH), or = b.logic(1, 1, 1, 'or', {}, SOUTH, EAST), and = b.logic(1, 2, 1, 'and', {}, SOUTH, EAST); inTurn(b, book, back, aside, or, and)
      const inside = b.put(1, 1, 3, 'button', EAST); b.link(inside, or); b.sign(6, 3, -2, NORTH, 'Travels, volume 7. Do not lend out!')
      const lamp = b.put(9, 3, 2, 'lamp_off'); b.link(and, lamp); b.put(9, 0, 4, 'gold'); b.chest(8, 0, 4, NORTH, [['gold_ingot', 12], ['map', 1], ['diamond', 3]]); b.put(7, 0, 4, 'barrel'); b.put(1, 0, 4, 'bed', 3); b.put(2, 0, 4, 'bed', 7); b.put(5, 0, 4, 'candle', 2)
      b.sign(1, 3, 1, SOUTH, 'Or: first back, then aside'); b.sign(9, 2, 1, SOUTH, 'And: aside only once it is back')
    },
  },
  {
    name: 'Vault', group: 'Contraptions', text: 'Three levers make the code. Wrong three times and the siren goes. The wheel turns before the door swings open.',
    draw(b) {
      const M = 'riveted'
      b.box(-4, -1, -6, 8, -1, 7, 'polished_andesite'); b.box(-4, 0, 1, 4, 5, 7, M); b.air(-2, 0, 1, 2, 4, 5); b.box(-4, 0, 0, 8, 5, 0, M); b.box(-4, 5, 0, 8, 6, 0, (_, y) => (y === 6 ? 'steel_slab' : 'steel'))
      // the round door, with the wheel on a hub of its own
      const round = (x: number, y: number) => Math.abs(x) + Math.abs(y - 2) < 4
      b.box(-2, 0, 0, 2, 4, 0, (x, y) => (round(x, y) ? (Math.abs(x) + Math.abs(y - 2) > 2 ? 'steel' : 'brass') : M)); for (const y of [1, 3]) b.put(-3, y, 0, 'steel')
      const pin = b.put(-3, 2, 0, 'hinge', pinState(EAST, 1), { to: 90, speed: 35 }), wheel = b.put(0, 2, -1, 'hub', NORTH, { mode: 'on', to: 180, speed: 120 })
      b.put(0, 2, -2, 'brass'); for (const [x, y] of [[1, 2], [-1, 2], [0, 1], [0, 3]]) b.put(x, y, -2, 'brass_slab', 2); b.glue([-1, 2, -2, 1, 2, -2], [0, 1, -2, 0, 3, -2])
      b.glue([-1, 0, 0, 1, 4, 0], [-2, 1, 0, 2, 3, 0], [0, 2, -1, 0, 2, -1], [-3, 1, 0, -3, 1, 0], [-3, 3, 0, -3, 3, 0])
      // the code: up, down, up
      const lv = [5, 6, 7].map((x) => b.put(x, 2, -1, 'lever', NORTH)), ask = b.put(5, 1, -1, 'button', NORTH), shut = b.put(7, 1, -1, 'button', NORTH)
      b.sign(6, 3, -1, NORTH, 'CODE: three levers, then the left button'); b.sign(6, 1, -1, NORTH, '< Open    Close >')
      const Z = 1, no = b.logic(5, 1, Z, 'not', {}, SOUTH, WEST), code = b.logic(5, 3, Z, 'and', {}, SOUTH, EAST), wrong = b.logic(6, 3, Z, 'not', {}, SOUTH, EAST), ok = b.logic(5, 4, Z, 'and', {}, SOUTH, EAST), bad = b.logic(7, 3, Z, 'and', {}, SOUTH, UP), open = b.logic(6, 4, Z, 'hold', {}, SOUTH, EAST), three = b.logic(8, 3, Z, 'count', { n: 3 }, SOUTH, UP)
      b.link(lv[1], no); b.link(lv[0], code); b.link(no, code); b.link(lv[2], code); b.link(code, [ok, wrong]); b.link(ask, [ok, bad]); b.link(wrong, bad); b.link(ok, open); b.link(shut, open, '', 'b'); b.link(bad, three); b.link(ok, three, '', 'b')
      const or = b.logic(5, 2, Z, 'or', {}, SOUTH, EAST), and = b.logic(6, 2, Z, 'and', {}, SOUTH, EAST); inTurn(b, open, wheel, pin, or, and)
      const siren = b.put(6, 6, 0, 'sounder', UP, { sound: 'siren' }), reset = b.put(8, 1, 1, 'button', SOUTH); b.link(three, siren); b.link(reset, three, '', 'b'); b.sign(8, 2, 1, SOUTH, 'Guard: silence the siren'); for (const x of [5, 7]) { const l = b.put(x, 4, -1, 'headlight', NORTH | 32); b.link(three, l) }
      for (const x of [-4, 8]) b.put(x, 4, -1, 'hand_lantern', 1)
      // what is worth all this
      b.box(-2, 0, 5, 2, 1, 5, (x, y) => (y === 0 ? 'gold' : x & 1 ? 'gold' : null)); b.chest(-2, 1, 4, EAST, [['gold_ingot', 32], ['diamond', 8]]); b.chest(2, 1, 4, WEST, [['emberite_ingot', 2], ['azurite', 24]]); b.put(-2, 0, 4, 'gold_slab'); b.put(2, 0, 4, 'gold_slab'); b.put(-2, 0, 4, 'gold'); b.put(2, 0, 4, 'gold'); b.put(0, 4, 3, 'lantern')
    },
  },
  {
    name: 'Elevator', group: 'Contraptions', text: 'Four floors with call buttons. A slider set by a number carries the cabin, and a door only opens where the cabin stands.',
    draw(b) {
      const [wall, trim] = b.r.pick(PAIRS), W = `enamel_${wall}`, T = `enamel_${trim}`, F = [0, 5, 10, 15]
      b.box(-2, -1, -5, 6, -1, 5, 'smooth_stone'); b.box(1, -1, 1, 3, -1, 3, 'air'); b.box(0, -3, 0, 4, -2, 4, 'concrete'); b.air(1, -2, 1, 3, -2, 3)
      b.walls(0, 0, 0, 4, 19, 4, (x, y, z) => ((x === 0 || x === 4) && (z === 0 || z === 4) ? 'steel' : z === 0 || (z === 4 && y < 5) ? W : 'glass')); b.box(0, 20, 0, 4, 20, 4, T); b.box(1, 21, 1, 3, 21, 3, T + '_slab')
      const motor = b.put(2, -2, 2, 'slider', UP, { mode: 'set', to: 20, speed: 6 })
      // the cabin
      b.box(1, -1, 1, 3, -1, 3, 'walnut_planks'); b.box(1, 0, 3, 3, 2, 3, 'aluminum'); b.box(1, 3, 1, 3, 3, 3, (x, _, z) => (x === 2 && z === 2 ? 'glow' : 'aluminum')); b.put(1, 0, 1, 'steel_pane'); b.air(1, 0, 1); b.glue([1, -1, 1, 3, 3, 3])
      const inner = [b.put(1, 1, 2, 'button', NORTH), b.put(3, 1, 2, 'button', NORTH), b.put(1, 2, 2, 'button', NORTH), b.put(3, 2, 2, 'button', NORTH)]; b.sign(2, 2, 2, NORTH, '3    4\n\n1    2'); b.put(2, 1, 2, 'air')
      // floors: a landing, a door, a call button, a lamp, and a sensor that feels the cabin's floor
      const calls: At[] = [], bell = b.put(2, 19, -1, 'sounder', NORTH, { sound: 'bell' })
      F.forEach((y, i) => {
        if (y) { b.box(-2, y - 1, -5, 6, y - 1, -1, (x, _, z) => (x === -2 || x === 6 || z === -5 ? 'steel' : 'walnut_planks')); b.walls(-2, y, -5, 6, y, -1, (_, __, z) => (z === -1 ? null : 'aluminum_fence')); b.air(-1, y, -1, 5, y, -1) }
        b.door(2, y, 0, 'steel', 0); const lamp = b.put(2, y + 2, 0, 'lamp_off'); calls.push(b.put(3, y + 1, -1, 'button', NORTH)); b.sign(1, y + 2, -1, NORTH, ['Lobby', 'First floor', 'Second floor', 'View'][i])
        const feel = b.put(4, y - 1, 2, 'sensor', WEST, { what: 'block' }), ding = b.logic(5, y - 1, 2, 'pulse', { t: 0.6 }, EAST, UP); b.link(feel, [[2, y, 0], lamp, ding]); b.link(ding, bell); b.put(5, y, -4, 'pot', [1, 4, 6, 9][i])
        if (y) for (let q = y - 5; q < y; q++) b.put(-1, q, -1, 'ladder', 0)
      })
      for (const y of F.slice(1)) b.put(-1, y - 1, -1, 'ladder', 0); for (let y = 0; y < 15; y++) b.put(-1, y, 0, 'steel')
      // Which floor was asked for last: one block remembers it, the next turns it into a height.
      const holds = [1, 2, 3].map((i) => b.logic(1, i, 5, 'hold', {}, SOUTH, EAST)), sizes = [1, 2, 3].map((i) => b.logic(3, i, 5, 'scale', { n: i * 25 }, SOUTH, EAST))
      holds.forEach((h, i) => { b.cable(['red', 'yellow', 'blue'][i], NORTH, [2, i + 1, 5]); b.link(sizes[i], motor); F.forEach((_, q) => { for (const k of [calls[q], inner[q]]) if (q === i + 1) b.link(k, h); else b.link(k, h, '', 'b') }) })
      b.sign(0, 4, 5, SOUTH, 'Hold: the floor asked for last'); b.sign(4, 4, 5, SOUTH, 'Scale: 25, 50 or 75 of 100 make 5, 10 or 15 blocks'); const dial = b.put(5, 2, 4, 'air'); void dial
      const gauge = b.put(4, 2, 5, 'gauge', SOUTH, { look: 'number', label: 'Height' }); for (const s of sizes) b.link(s, gauge); b.put(-1, 0, -4, 'pot', 11)
    },
  },
  {
    name: 'Garage', group: 'Contraptions', text: 'The gate rolls up for whoever sends on channel "garage", such as the Roadster with key 1. A turntable turns the car around.',
    draw(b) {
      const [wall, trim] = b.r.pick(PAIRS), W = `enamel_${wall}`, T = `enamel_${trim}`
      b.box(-1, -1, -1, 9, -1, 13, 'concrete'); b.box(1, -1, -6, 7, -1, -1, 'asphalt'); b.walls(-1, 0, 0, 9, 8, 13, W); b.air(0, 0, 1, 8, 8, 12); b.air(2, 0, 0, 6, 3, 0); b.box(-1, 9, 0, 9, 9, 13, T); b.box(0, 4, 3, 8, 4, 12, W); b.box(-1, 4, 0, 9, 4, 0, T)
      for (const z of [4, 5, 6, 8, 9, 10]) for (const x of [-1, 9]) b.box(x, 1, z, x, 2, z, 'glass'); b.box(1, 6, 0, 7, 6, 0, (x) => (x & 1 ? 'glass' : W))
      // the gate, hanging on a beam that reaches into the pocket of its slider
      const roll = b.put(7, 3, 1, 'slider', UP, { to: 4, speed: 3 }); b.box(2, 0, 1, 6, 3, 1, (_, y) => (y === 2 ? 'glass_pane' : 'aluminum')); b.box(2, 4, 1, 7, 4, 1, 'steel'); b.glue([2, 0, 1, 7, 4, 1]); b.air(7, 0, 1, 7, 2, 1); b.box(7, 0, 1, 7, 2, 1, 'steel')
      // a round plate that turns
      const hub = b.put(4, -2, 7, 'hub', UP, { mode: 'on', to: 180, speed: 40 }); b.box(0, -3, 3, 8, -2, 11, (x, y, z) => (y === -2 && x === 4 && z === 7 ? null : 'concrete'))
      b.box(0, -1, 3, 8, -1, 11, (x, _, z) => { const d = Math.hypot(x - 4, z - 7); return d < 4.4 ? (d > 3.4 ? 'steel' : 'asphalt') : null }); b.box(4, -1, 5, 4, -1, 9, 'steel'); { const l: [number, number, number, number, number, number][] = []; for (let z = 3; z <= 11; z++) { let w = 0; while (Math.hypot(w + 1, z - 7) < 4.4) w++; l.push([4 - w, -1, z, 4 + w, -1, z]) } b.glue(...l) }
      // what opens it
      const ear = b.put(0, 3, 1, 'radio', SOUTH, { mode: 'receive', ch: 'garage' }), eye = b.put(4, 5, 0, 'air'); void eye
      const near = b.put(4, 3, 3, 'sensor', DOWN, { what: 'vehicle', range: 4 }), stay = b.logic(0, 3, 2, 'stay', { t: 6 }, EAST, UP), btn = b.put(0, 1, 2, 'button', EAST), out = b.put(8, 1, -1, 'button', NORTH), turn = b.put(8, 1, 7, 'button', WEST), flip = b.logic(8, 2, 6, 'toggle', {}, WEST, UP)
      b.link(ear, stay); b.link(near, stay); b.link(btn, stay); b.link(out, stay); b.link(stay, roll); b.link(turn, flip); b.link(flip, hub)
      const lamps = [b.put(1, 4, 5, 'lamp_off'), b.put(7, 4, 5, 'lamp_off'), b.put(1, 4, 9, 'lamp_off'), b.put(7, 4, 9, 'lamp_off')], warn = [b.put(1, 4, -1, 'headlight', NORTH | 16), b.put(7, 4, -1, 'headlight', NORTH | 16)], blink = b.logic(0, 5, 2, 'timer', { t: 0.4 }, EAST, UP); b.link(stay, lamps); b.link(roll, blink, 'moving'); b.link(blink, warn)
      b.sign(4, 5, -1, NORTH, 'GARAGE'); b.sign(8, 2, 7, WEST, 'Turntable'); b.sign(0, 2, 2, EAST, 'Gate'); b.sign(8, 2, -1, NORTH, 'Radio channel: garage')
      b.box(0, 0, 11, 0, 1, 12, 'crate'); b.tank(1, 0, 12); b.put(2, 0, 12, 'craft'); b.chest(3, 0, 12, NORTH, [['tool:wrench', 1], ['rubber', 16]]); b.put(7, 0, 12, 'barrel'); b.put(8, 0, 12, 'barrel'); b.put(8, 1, 12, 'hand_lantern')
    },
  },
]
