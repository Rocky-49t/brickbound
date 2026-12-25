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
      const lamp = b.put(9, 3, 2, 'lamp_off'); b.link(and, lamp); b.put(9, 0, 4, 'gold'); b.chest(8, 0, 4, NORTH, [['gold_ingot', 12], ['old_map', 1], ['diamond', 3]]); b.put(7, 0, 4, 'barrel'); b.put(1, 0, 4, 'bed', 3); b.put(2, 0, 4, 'bed', 7); b.put(5, 0, 4, 'candle', 2)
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
  {
    name: 'Working windmill', group: 'Contraptions', text: 'The wind turns the sails, and shafts and a gearbox lead it down to the crusher. A lever sets the brake; a bell tells when the chest is full.',
    draw(b) {
      const W = b.r.pick(['cobble', 'stone_brick', 'enamel_cream', 'brick'])
      const R = (y: number) => (y < 4 ? 4.25 : y < 8 ? 3.65 : 3.2), inside = (x: number, y: number, z: number) => Math.hypot(x, z) <= R(y), wall = (x: number, y: number, z: number) => inside(x, y, z) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, k]) => inside(x + i, y, z + k))
      b.box(-5, -1, -6, 5, -1, 5, (x, _, z) => (Math.hypot(x, z) < 4.3 ? 'stone_brick' : Math.abs(x) < 2 && z < 0 ? 'path' : 'grass'))
      b.box(-5, 0, -5, 5, 11, 5, (x, y, z) => (wall(x, y, z) ? (y === 4 || y === 8 ? 'oak_planks' : W) : inside(x, y, z) ? (y === 4 || y === 8 ? 'oak_planks' : 'air') : null))
      b.box(-5, 12, -5, 5, 15, 5, (x, y, z) => { const r = [3.65, 2.9, 2.0, 1.0][y - 12], d = Math.hypot(x, z); return d <= r ? (y === 12 && d < 2.5 ? 'air' : 'walnut_planks') : d <= r + 0.75 ? 'walnut_planks_slab' : null })
      // windows, the door, and a gallery to look out from
      for (const [x, z] of [[-3, 0], [3, 0], [0, 3]]) b.put(x, 9, z, 'glass'); for (const [x, z] of [[4, 0], [0, 4]]) b.put(x, 1, z, 'glass'); for (const [x, z] of [[3, 0], [0, 3]]) b.put(x, 6, z, 'glass')
      b.door(0, 0, -4, 'oak', 0); b.put(-1, 2, -5, 'hand_lantern', 1); b.put(-1, 3, -5, 'oak_planks_slab', 1); b.put(1, 3, -5, 'oak_planks_slab', 1); b.put(0, 3, -5, 'oak_planks_slab', 1)
      // sails, hub, shafts, crusher
      const hub = b.put(0, 10, -4, 'hub', NORTH, { speed: 26 }); for (let z = -3; z < 0; z++) b.put(0, 10, z, 'shaft', 2); b.put(0, 10, 0, 'gearbox'); for (let y = 1; y < 10; y++) b.put(0, y, 0, 'shaft', 1)
      b.put(0, 10, -5, 'oak_log', 2); const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]
      dirs.forEach(([u, v], q) => { const [p, o] = dirs[(q + 1) % 4]; for (let i = 1; i < 8; i++) { b.put(u * i, 10 + v * i, -5, 'oak_log', u ? 1 : 0); if (i > 1) for (const w of [1, 2]) if (w === 1 || i > 3) { b.put(u * i + p * w, 10 + v * i + o * w, -5, 'wing', 2) } } })
      b.glue([-7, 3, -5, 7, 17, -5]); b.glue([-9, 1, -5, 9, 19, -5])
      const mill = b.put(0, 0, 0, 'crusher', 3); void mill; b.chest(-1, 0, 0, NORTH, [['raw_iron', 32], ['raw_copper', 32], ['stone', 48], ['sandstone', 24]]); b.chest(1, 0, 0, NORTH)
      const full = b.put(1, 0, 1, 'sensor', SOUTH, { what: 'fill', n: 60 }), bell = b.put(-1, 7, -4, 'sounder', NORTH, { sound: 'bell' }), ding = b.logic(2, 0, 2, 'timer', { t: 2 }, UP, NORTH); b.link(full, ding); b.link(ding, bell)
      b.put(2, 0, -2, 'oak_planks'); const lever = b.put(2, 1, -2, 'lever', UP); b.link(lever, hub, '', 'stop'); b.sign(1, 0, -2, WEST, 'Brake')
      // ladders, a room to sleep, a room with the gears
      for (let y = 0; y <= 8; y++) { b.put(-2, y, 1, 'ladder', 3); if (y < 8) b.put(-3, y, 1, 'oak_log') } b.put(-3, 8, 1, 'oak_log')
      b.put(2, 5, 1, 'bed', 0); b.put(2, 5, 2, 'bed', 4); b.air(2, 5, 1, 2, 5, 2); b.put(1, 5, 2, 'barrel'); b.put(2, 5, 0, 'crate'); b.put(2, 5, -1, 'oak_planks_stairs', 1); b.put(1, 5, -2, 'pot', 3); b.put(1, 6, 2, 'hand_lantern'); b.put(-1, 9, 1, 'crate'); b.put(1, 9, 1, 'barrel'); b.put(-1, 10, 1, 'hand_lantern'); b.put(-1, 3, 1, 'hand_lantern', 1); b.put(1, 3, -1, 'hand_lantern', 1)
    },
  },
  {
    name: 'Water mill and power station', group: 'Contraptions', text: 'A stream turns the wheel, a generator fills two batteries, and they run a saw. Street lamps come on by themselves at dusk.',
    draw(b) {
      const W = b.r.pick(['oak', 'pine', 'walnut']), roof = b.r.pick(['roof_tile', 'walnut_planks', 'slate_brick'])
      // the stream: seven steps down from the pool, then away under a grate
      b.box(-6, -1, -11, 12, -1, 8, (x, _, z) => (x >= 6 && x <= 9 ? null : x === 5 || x === 10 ? 'cobble' : z < -5 && z > -8 && x < 6 ? 'path' : 'grass'))
      b.box(5, -3, -11, 10, -2, 8, (x, y, z) => (x === 5 || x === 10 || y === -3 || z === 8 || z === -11 ? 'cobble' : z >= -2 ? 'gravel' : 'water')); b.box(6, -1, -11, 9, -1, 8, (_, __, z) => (z === -11 || z > 5 ? 'cobble' : z < -2 ? 'water' : z < 5 ? ['water', z + 3] : 'grate')); b.box(6, -2, 5, 9, -2, 6, 'cobble')
      b.put(6, 0, -9, 'lily'); b.put(8, 0, -8, 'lily')
      for (const z of [-6, -7]) for (let x = 5; x <= 10; x++) b.put(x, 0, z, W + '_planks_slab'); for (const x of [5, 10]) for (const z of [-5, -8]) { b.put(x, 0, z, W + '_planks_fence') }
      // the wheel
      const hub = b.put(6, 4, 0, 'hub', EAST, { speed: 40 }); for (const x of [7, 8]) for (let y = 0; y <= 8; y++) for (let z = -4; z <= 4; z++) { const d = Math.hypot(y - 4, z); if (d < 0.5) b.put(x, y, z, W + '_log', 1); else if (d <= 4.3 && d > 3.35) b.put(x, y, z, W + '_planks'); else if (d < 3.4 && (y === 4 || z === 0)) b.put(x, y, z, W + '_log', y === 4 ? 2 : 0) }
      b.glue([7, 0, -4, 8, 8, 4])
      // the house
      b.box(-4, -1, -4, 5, -1, 4, 'stone_brick'); b.walls(-4, 0, -4, 5, 5, 4, (x, y, z) => ((x === -4 || x === 5) && Math.abs(z) === 4 ? [W + '_log', 0] : y < 2 ? 'cobble' : W + '_planks')); b.air(-3, 0, -3, 4, 5, 3)
      for (let i = 0; i <= 5; i++) { b.box(-5, 5 + i, -5 + i, 6, 5 + i, -5 + i, roof + '_stairs', 0); b.box(-5, 5 + i, 5 - i, 6, 5 + i, 5 - i, roof + '_stairs', 2); if (i < 5) for (const x of [-4, 5]) b.box(x, 5 + i, -4 + i, x, 5 + i, 4 - i, W + '_planks') } b.box(-5, 10, 0, 6, 10, 0, roof + '_slab'); b.air(-3, 5, -3, 4, 5, 3)
      b.door(-1, 0, -4, W, 0); for (const x of [-3, 1, 3]) b.put(x, 2, -4, 'glass'); for (const x of [-3, -2, 1, 2]) b.put(x, 2, 4, 'glass'); b.put(-4, 2, 0, 'glass'); for (const x of [-4, 5]) b.put(x, 7, 0, 'glass')
      // from the wheel to the generator, on to the batteries and the motor of the saw
      for (const x of [5, 4, 3]) b.put(x, 4, 0, 'shaft', 0); b.put(2, 4, 0, 'gearbox'); for (const y of [3, 2, 1]) b.put(2, y, 0, 'shaft', 1); b.put(2, 0, 0, 'generator', 2); 
      b.put(2, 0, 1, 'power_cable'); b.put(2, 0, 2, 'power_cable'); b.put(2, 0, 3, 'power_cable'); b.put(1, 0, 3, 'power_cable'); const bat = b.battery(0, 0, 3), up = b.battery(0, 1, 3); void up; b.put(-1, 0, 3, 'power_cable'); b.put(-2, 0, 3, 'motor'); b.put(-2, 0, 2, 'shaft', 2)
      const saw = b.put(-2, 0, 1, 'saw', 2); b.chest(-3, 0, 1, EAST, [[W + '_log', 48]]); b.chest(-2, 0, 0, NORTH)
      const lever = b.put(-3, 1, 3, 'lever', NORTH); b.link(lever, saw); b.sign(-3, 2, 3, NORTH, 'Saw'); b.put(-3, 1, 4, 'cobble')
      const eye = b.put(1, 1, 3, 'sensor', EAST, { what: 'fill', mode: 'value' }), dial = b.put(1, 2, 3, 'gauge', NORTH, { look: 'bar', label: 'Charge' }); b.link(eye, dial); b.sign(0, 2, 3, NORTH, 'Batteries'); void bat
      const brake = b.put(4, 1, -1, 'lever', WEST); b.link(brake, hub, '', 'stop'); b.sign(4, 2, -1, WEST, 'Brake of the wheel'); b.sign(4, 2, 1, WEST, 'From the wheel by shaft, from the generator by cable'); b.put(0, 4, -2, 'hand_lantern', 1); b.put(0, 5, -2, W + '_planks'); b.put(-3, 0, -3, 'barrel'); b.put(3, 0, -3, 'crate'); b.put(3, 1, -3, 'hand_lantern'); b.put(4, 0, 3, 'craft')
      // lamps along the road
      const dusk = b.put(1, 4, -5, 'sensor', NORTH, { what: 'dark' }); 
      for (const [x, z] of [[-5, -5], [0, -8], [5, -9], [11, -5], [-5, -9]] as const) { b.box(x, 0, z, x, 2, z, 'steel_fence'); b.link(dusk, b.put(x, 3, z, 'lamp_off')); b.put(x, 4, z, 'steel_slab') }
      b.sign(1, 3, -5, NORTH, 'Sensor: dusk')
    },
  },
  {
    name: 'Harbor crane', group: 'Contraptions', goes: true, text: 'Take the seat in the cab: A and D turn it, W and S move the hook, Space and Ctrl wind the rope, 1 lets go. It takes hold of a container by itself.',
    draw(b) {
      const Y = b.r.pick(['yellow', 'orange', 'red', 'blue']), E = `enamel_${Y}`
      b.box(-5, -1, -4, 13, -1, 8, (x, _, z) => (z === -4 ? 'steel' : 'concrete')); b.box(-5, -4, -18, 13, -1, -5, (x, y, z) => (x === -5 || x === 13 || z === -18 || y === -4 ? 'concrete' : 'water')); b.box(-5, -4, -4, 13, -2, -4, 'concrete')
      // a barge that waits for its load
      b.box(-3, -2, -16, 3, 0, -7, (x, y, z) => (y === -2 ? (Math.abs(x) === 3 || z === -16 || z === -7 ? null : 'riveted') : x === -3 || x === 3 || z === -16 || z === -7 ? (y === 0 ? 'steel_fence' : 'riveted') : y === -1 ? 'oak_planks' : null)); b.put(-2, 0, -8, 'barrel'); b.put(2, 0, -8, 'hand_lantern')
      // legs, a platform, and the turning part on its hub
      for (const x of [-3, 3]) for (const z of [-3, 3]) { b.box(x, 0, z, x, 5, z, E); b.put(x, 0, z, 'steel') } b.box(-3, 6, -3, 3, 6, 3, (x, _, z) => (Math.abs(x) === 3 || Math.abs(z) === 3 ? E : 'grate')); b.put(0, 6, 0, 'steel'); for (const s of [-3, 3]) { b.box(-2, 5, s, 2, 5, s, E + '_slab', 1); b.box(s, 5, -2, s, 5, 2, E + '_slab', 1) }
      for (let y = 0; y <= 6; y++) b.put(-2, y, -3, 'ladder', 1); b.ring(-3, 7, -3, 3, 3, 'steel_fence'); b.air(-2, 7, -3)
      const turn = b.put(0, 7, 0, 'hub', UP, { mode: 'on', from: -180, to: 180, speed: 24 })
      b.box(-2, 8, -3, 2, 8, 6, (x, _, z) => (x === 0 && z === 0 ? 'steel' : Math.abs(x) === 2 || z === -3 || z === 6 ? E : 'grate'))
      // the boom: two beams, the slider between them, stays from the mast
      for (const x of [0, 2]) { b.box(x, 9, -3, x, 14, -3, E); b.box(x, 12, -17, x, 12, 4, (_, __, z) => (z % 4 === 0 ? 'steel' : E)); b.box(x, 9, 3, x, 11, 3, E); for (let i = 0; i < 6; i++) { b.put(x, 14 - (i >> 1), -4 - i, 'steel_slab', i & 1 ? 0 : 1) } b.put(x, 13, -2, 'steel'); b.put(x, 13, -1, 'steel_slab') } b.put(1, 12, -17, E); b.put(1, 14, -3, E); b.put(1, 13, -17, 'headlight', UP | 32); b.put(1, 15, -3, 'headlight', UP | 32)
      b.box(0, 9, 4, 2, 11, 6, 'riveted'); b.put(1, 9, 2, 'combustion_engine', 2); b.tank(0, 9, 2); b.put(1, 10, 2, 'shaft', 1); b.put(1, 11, 2, 'shaft', 1); b.put(1, 12, 2, 'gearbox'); for (let z = 1; z >= -4; z--) b.put(1, 12, z, 'shaft', 2)
      const out = b.put(1, 12, -5, 'slider', NORTH, { to: 10, speed: 3 }), hook = b.put(1, 12, -6, 'winch', DOWN, { most: 24, speed: 4 }); b.put(1, 13, -6, E + '_slab'); b.glue([-3, 8, -17, 2, 15, 6]); b.part([1, 12, -6, 1, 13, -6])
      // the cab
      b.box(-3, 8, -6, -1, 8, -3, 'riveted'); b.box(-3, 9, -6, -1, 11, -3, (x, y, z) => (y === 11 ? E : x === -2 && z !== -6 && z !== -3 ? 'air' : x === -2 && z === -3 ? 'air' : 'glass')); b.box(-3, 9, -3, -3, 10, -3, E); b.box(-1, 9, -3, -1, 10, -3, E); const seat = b.put(-2, 9, -4, 'seat', 2, { role: 'driver' }); b.put(-2, 9, -5, 'gauge', SOUTH, { look: 'number', label: 'Rope' }); b.air(-2, 9, -5); b.put(-2, 10, -6, 'glass')
      // keys: what turns or moves stops as soon as they are let go
      const at = (n: number, y: number, fn: string, more = {}, nose = UP) => b.logic(-1, y, n, fn, more, WEST, nose)
      b.box(0, 9, 0, 0, 10, 1, 'riveted'); b.put(0, 11, 0, 'riveted_slab'); b.put(0, 11, 1, 'riveted_slab')
      const h1 = at(0, 9, 'hold'), o1 = at(1, 9, 'or'), n1 = at(1, 10, 'not', {}, NORTH), beep = at(0, 10, 'timer', { t: 0.7 }), h2 = b.logic(0, 9, -1, 'hold', {}, NORTH, UP), o2 = b.logic(0, 10, -1, 'or', {}, NORTH, UP); b.put(0, 11, -1, 'riveted_slab'); const n2 = b.logic(1, 10, 1, 'not', {}, EAST, UP), rev = b.logic(1, 10, 0, 'scale', { n: -100 }, EAST, UP)
      b.link(seat, h1, 'a'); b.link(seat, h1, 'd', 'b'); b.link(seat, o1, 'a'); b.link(seat, o1, 'd'); b.link(o1, n1); b.link(o1, beep); b.link(h1, turn); b.link(n1, turn, '', 'stop')
      b.link(seat, h2, 'w'); b.link(seat, h2, 's', 'b'); b.link(seat, o2, 'w'); b.link(seat, o2, 's'); b.link(o2, n2); b.link(h2, out); b.link(n2, out, '', 'stop')
      b.link(seat, rev, 'lift'); b.link(rev, hook); b.link(seat, hook, '1', 'drop'); const horn = b.put(-3, 12, -4, 'sounder', UP, { sound: 'beep' }); b.link(beep, horn); b.sign(-2, 10, -5, SOUTH, 'A D turn  W S hook\nSpace Ctrl rope\n1 let go');
      // two containers: hollow, with a handle inside so that they can be lifted
      ;[['red', 0], ['teal', 5]].forEach(([c, z], i) => { const z0 = Number(z) - 1, K = `enamel_${c}`; b.box(9, 0, z0, 11, 2, z0 + 3, (x, y, q) => (x === 10 && y === 1 && (q === z0 + 1 || q === z0 + 2) ? 'air' : (x === 9 || x === 11) && (q === z0 || q === z0 + 3) ? 'steel' : y === 1 ? K : K)); b.put(10, 1, z0 + 2, 'helm', 2, { name: 'Container' }); b.chest(10, 1, z0 + 1, NORTH, i ? [['oak_planks', 64], ['glass', 32]] : [['iron_ingot', 32], ['copper_ingot', 32]]); b.part([9, 0, z0, 11, 2, z0 + 3]) })
      b.post(6, 0, 7, SOUTH, 'Harbor crane. The ladder is on the side of the water'); b.put(12, 0, -3, 'barrel'); b.put(12, 0, -2, 'crate'); for (const x of [-4, 6, 12]) b.put(x, 0, -4, 'steel_fence')
    },
  },
  {
    name: 'Railway loop', group: 'Contraptions', goes: true, text: 'A little tram runs by itself: the station stops it by radio, opens its doors, rings and sends it on. Barriers close where the road crosses.',
    draw(b) {
      const [car, stripe] = b.r.pick([['cream', 'red'], ['cream', 'forest'], ['yellow', 'navy'], ['white', 'teal']] as const), A = 18, Z = 11
      for (let x = -A; x <= A; x++) for (let z = -Z; z <= Z; z++) if (Math.abs(x) === A || Math.abs(z) === Z) { const c = Math.abs(x) === A && Math.abs(z) === Z; b.put(x, 0, z, 'rail', c ? 2 + (x < 0 ? (z < 0 ? 0 : 3) : z < 0 ? 1 : 2) : Math.abs(z) === Z ? 1 : 0) }
      b.box(-A - 1, -1, -Z - 6, A + 1, -1, Z + 4, (x, _, z) => { const d = Math.min(Math.abs(Math.abs(x) - A), Math.abs(Math.abs(z) - Z)), on = Math.abs(x) <= A + 1 && Math.abs(z) <= Z + 1 && (Math.abs(x) >= A - 1 || Math.abs(z) >= Z - 1); return Math.abs(x) < 3 && z > Z - 6 ? 'asphalt' : on && d < 2 ? 'gravel' : 'grass' })
      // the station: a platform as high as the floor of the tram, where the rails run straight
      const c = 4, F = -Z - 2
      b.box(c - 7, 0, F - 4, c + 7, 2, F, (_, y, z) => (z === F ? [y === 2 ? 'enamel_yellow_slab' : 'brick_slab', 4] : y === 2 ? 'smooth_stone' : 'brick')); for (const s of [-1, 1]) for (const i of [0, 1, 2]) b.box(c + s * (10 - i), 0, F - 3, c + s * (10 - i), i, F - 2, (_, y) => (y === i ? ['cobble_stairs', s < 0 ? 3 : 1] : 'cobble'))
      for (const x of [c - 6, c, c + 6]) b.box(x, 3, F - 3, x, 5, F - 3, 'steel_fence'); b.box(c - 7, 6, F - 4, c + 7, 6, F - 1, 'enamel_forest_slab'); for (const x of [c - 4, c + 4]) { b.box(x - 1, 3, F - 4, x + 1, 3, F - 4, 'oak_planks_stairs', 2); b.put(x, 5, F - 2, 'hand_lantern', 1) }
      b.box(c - 7, 3, F - 4, c + 7, 5, F - 4, (x, y) => (Math.abs(Math.abs(x - c) - 4) < 2 && y === 3 ? null : y === 5 ? 'enamel_forest' : y === 3 || !((x - c) % 3) ? 'enamel_cream' : 'glass'))
      b.air(c - 6, 1, F, c + 6, 1, F)
      const eye = b.put(c + 5, 1, F, 'sensor', SOUTH, { what: 'vehicle', range: 1.2 }), ring = b.logic(c + 6, 1, F, 'pulse', { t: 0.8 }, SOUTH, WEST), stop = b.logic(c + 3, 1, F, 'pulse', { t: 8 }, SOUTH, WEST), late = b.logic(c + 1, 1, F, 'delay', { t: 2.5 }, SOUTH, WEST), open = b.logic(c - 1, 1, F, 'pulse', { t: 4.5 }, SOUTH, WEST)
      const halt = b.put(c - 3, 1, F, 'radio', SOUTH, { mode: 'send', ch: 'tram' }), doors = b.put(c - 5, 1, F, 'radio', SOUTH, { mode: 'send', ch: 'tram doors' }), bell = b.put(c + 2, 5, F - 3, 'sounder', SOUTH, { sound: 'bell' }); b.put(c + 2, 5, F - 4, 'enamel_forest')
      b.link(eye, [stop, ring]); b.link(stop, [halt, late]); b.link(late, open); b.link(open, doors); b.link(ring, bell); b.put(c, 5, F - 3, 'oak_planks'); b.sign(c, 5, F - 2, SOUTH, 'Market Square')
      // the crossing
      b.put(6, 0, Z - 3, 'steel'); const near = b.put(6, 1, Z - 3, 'sensor', UP, { what: 'vehicle', range: 11 }), flash = b.logic(6, 0, Z - 4, 'timer', { t: 0.5 }, NORTH, UP), other = b.logic(7, 0, Z - 3, 'not', {}, EAST, UP), both = b.logic(5, 0, Z - 3, 'and', {}, WEST, UP)
      b.link(near, flash); b.link(flash, other); b.link(near, both); b.link(other, both)
      for (const s of [-1, 1]) { const z = Z + s * 3, x = 3 * -s, d = s < 0 ? NORTH : SOUTH; b.box(x + s * -1 * 1, 0, z, x + s * -1 * 1, 2, z, 'steel'); const p = x - s; b.put(p, 3, z, 'enamel_white'); const l = b.put(p, 3, z + s, 'headlight', d | 32), l2 = b.put(p, 2, z + s, 'headlight', d | 32); b.link(flash, l); b.link(both, l2); if (s < 0) b.link(near, b.put(p, 4, z, 'sounder', UP, { sound: 'bell' }))
        if (!(s < 0 && x === 3)) b.put(x, 0, z, 'steel'); const h = b.put(x, 1, z, 'hinge', pinState(UP, 2), { to: s < 0 ? 90 : -90, speed: 70 }); for (let i = 0; i < 5; i++) b.put(x, 2 + i, z, i & 1 ? 'enamel_red_fence' : 'enamel_white_fence'); b.glue([x, 2, z, x, 6, z]); b.link(near, h) }
      // a siding for whatever else is to run here
      const sw = b.put(A, 0, 3, 'rail_switch', 0); for (let x = A - 1; x >= 6; x--) { b.put(x, 0, 3, 'rail', 1); b.put(x, -1, 3, 'gravel') } b.box(4, 0, 2, 4, 1, 4, 'oak_log', 2); b.put(5, 1, 3, 'headlight', EAST | 32); const lever = b.put(14, 1, 5, 'lever', UP); b.put(14, 0, 5, 'cobble'); b.link(lever, sw); b.sign(13, 0, 5, WEST, 'Switch to the siding'); void sw
      // the tram
      const C = `enamel_${car}`, T = `enamel_${stripe}`, X = -A
      for (const z of [-2, 3]) b.put(X, 1, z, 'rail_truck'); b.box(X - 1, 2, -3, X + 1, 2, 4, 'riveted'); b.box(X - 1, 3, -3, X + 1, 5, 4, (x, y, z) => (x === X && z > -3 && z < 4 ? 'air' : y === 3 ? C : y === 5 ? T : (z === -3 || z === 4) && x !== X ? C : 'glass')); b.box(X - 1, 6, -3, X + 1, 6, 4, (x, _, z) => (x === X && z > -3 && z < 4 ? T : T + '_slab')); b.put(X, 6, 0, 'glow'); b.put(X, 6, 2, 'glow')
      b.box(X - 1, 3, -1, X - 1, 4, 1, C); b.box(X - 1, 4, -2, X - 1, 4, 2, 'glass'); b.door(X - 1, 3, 0, 'steel', 1); b.door(X + 1, 3, 0, 'steel', 3)
      const helm = b.put(X, 3, -2, 'helm', 2); b.put(X, 3, -1, 'seat', 2, { role: 'driver' }); for (const z of [1, 2]) b.put(X, 3, z, 'seat', 2, { role: 'passenger' }); b.put(X, 3, 3, 'combustion_engine', 0); b.tank(X, 4, 3)
      const ear = b.put(X, 5, -2, 'radio', SOUTH, { mode: 'receive', ch: 'tram' }), ear2 = b.put(X, 5, 1, 'radio', DOWN, { mode: 'receive', ch: 'tram doors' }), go = b.logic(X, 4, 2, 'not', {}, NORTH, UP), calm = b.logic(X, 5, 2, 'scale', { n: 45 }, NORTH, UP); b.link(ear, go); b.link(go, calm); b.link(calm, helm, '', 'gas'); b.link(ear, helm, '', 'brake'); b.link(ear2, [X - 1, 3, 0])
      for (const [z, d, c] of [[-4, NORTH, 0], [5, SOUTH, 32]] as const) { b.put(X - 1, 3, z, 'headlight', d | c); b.put(X + 1, 3, z, 'headlight', d | c) } b.put(X, 2, 5, 'coupling', SOUTH); b.put(X, 5, -4, 'sounder', NORTH, { sound: 'bell' }); b.sign(X, 6, -4, NORTH, 'Line 1'); b.air(X, 6, -4)
    },
  },
]
