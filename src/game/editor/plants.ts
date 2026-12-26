import { ammoId } from '../../weapons/guns'
import { EAST, NORTH, round, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'

// Places that work by themselves: a farm, a factory and a sawmill.
const DOWN = 3
/** The way a belt runs, by its direction. */
const TO = { south: 0, west: 1, north: 2, east: 3 } as const, RISE = 4
/** A tree of one kind, as if it had grown there. */
function tree(b: Bench, x: number, z: number, wood: string, tall: number) {
  b.box(x - 2, tall - 2, z - 2, x + 2, tall + 1, z + 2, (X, Y, Z) => { const d = Math.abs(X - x) + Math.abs(Z - z), R = Y < tall ? 3 : Y === tall ? 2 : 1; return d <= R && !b.state(X, Y, Z) ? wood + '_leaves' : null }); b.box(x, 0, z, x, tall - 1, z, wood + '_log')
}
/** A solar roof: a gable from z0 to z1 with a flat ridge that carries the panels. Says how high the ridge is. */
function gable(b: Bench, x0: number, x1: number, half: number, y: number, roof: string, fill: string) {
  let i = 0; for (; half + 1 - i > 1; i++) { const q = half + 1 - i; b.box(x0 - 1, y + i, -q, x1 + 1, y + i, -q, roof + '_stairs', 0); b.box(x0 - 1, y + i, q, x1 + 1, y + i, q, roof + '_stairs', 2); for (const x of [x0, x1]) b.box(x, y + i, -q + 1, x, y + i, q - 1, fill) }
  b.box(x0 - 1, y + i - 1, -1, x1 + 1, y + i - 1, 1, roof); b.box(x0, y + i, -1, x1, y + i, 1, 'solar_panel'); return y + i
}

export const PLANTS: Preset[] = [
  {
    name: 'Automatic farm', group: 'Contraptions', text: 'Four arms bring in wheat, carrots, potatoes and pumpkins and sow again. The belt carries everything into the barn, where each crop drops into its own barrel. A full barrel lights the lamp below it and rings the bell. Lead sheep into the pen in front and chickens into the one behind: two arms feed them out of the barrels, one shears the sheep, and one gathers eggs. It all runs on the sun.',
    draw(b) {
      const W = b.r.pick(['oak', 'birch', 'walnut', 'maple', 'pine']), [wall, trim, roof] = b.r.pick([['enamel_maroon', 'enamel_white', 'walnut_planks'], ['enamel_cream', 'enamel_umber', 'roof_tile'], ['enamel_forest', 'enamel_cream', 'slate_brick'], ['enamel_navy', 'enamel_white', 'slate_brick']]), P = W + '_planks', L = W + '_log', F = P + '_fence'
      b.box(-14, -1, -13, 24, -1, 11, 'grass'); b.box(-13, -1, 0, 7, -1, 0, 'path'); b.box(9, -1, -13, 11, -1, -5, 'path'); b.box(-5, -1, -8, -5, -1, 8, 'path'); b.box(-14, -1, -10, 9, -1, -9, 'path')
      // ---- four fields, each with an arm in the middle, water beside it, and a barrel with seeds in case something is trampled
      const arms: At[] = []
      for (const [X, Z, crop, seed] of [[-9, -4, 'wheat', 'wheat_seeds'], [-1, -4, 'carrots', 'carrot'], [-9, 4, 'potatoes', 'potato'], [-1, 4, 'pumpkin_stem', 'pumpkin_seeds']] as const) {
        const out = Math.sign(Z), gourd = crop === 'pumpkin_stem'
        for (let x = X - 3; x <= X + 3; x++) for (let z = Z - 3; z <= Z + 3; z++) {
          const row = !gourd || Math.abs(x - X) === 2, n = (x * 7 + z * 5 + 200) % 8
          if (row) { b.put(x, -1, z, 'farmland', 1); b.put(x, 0, z, crop, gourd ? 7 : Math.min(7, 3 + n)) } else { b.put(x, -1, z, 'dirt'); if (n < 2 && Math.abs(x - X) !== 0) b.put(x, 0, z, 'pumpkin') }
        }
        for (const x of [X - 1, X + 1]) { b.put(x, -1, Z, 'water'); b.air(x, 0, Z); b.put(x, 0, Z, 'lily') }
        b.battery(X, -1, Z); b.box(X, -2, Math.min(0, Z), X, -2, Math.max(0, Z), 'power_cable'); b.put(X, -1, 0, 'power_cable'); b.put(X, -1, Z + out, P); b.chest(X, 0, Z + out, NORTH, [[seed, 32]], 'barrel')
        arms.push(b.arm(X, 0, Z, 'iron_hoe', { cfg: { only: [seed], ...(gourd ? { till: false } : {}) }, put: [[X, 0, 0]] }))
      }
      b.ring(-13, -1, -8, 3, 8, L, 2); b.ring(-13, 0, -8, 3, 8, F); b.air(3, 0, 0); b.put(3, -1, 0, 'path'); for (const z of [-8, 8]) { b.put(-5, -1, z, 'path'); b.put(-5, 0, z, W + '_gate', 0) }
      b.box(-5, 0, 7, -5, 1, 7, F); b.put(-5, 2, 7, 'hay'); b.put(-5, 3, 7, 'jack', 2); for (const x of [-6, -4]) b.put(x, 2, 7, F) // it keeps nobody away
      // ---- the belt: along the fields, up into the barn, and past one barrel after another
      const first = b.put(-12, 0, 0, 'belt', TO.east); b.box(-11, 0, 0, 4, 0, 0, 'belt', TO.east); for (const i of [0, 1, 2]) { b.put(5 + i, i, 0, 'belt', TO.east + RISE); if (i) b.box(5 + i, 0, 0, 5 + i, i - 1, 0, L) }
      b.box(8, -1, -4, 23, -1, 4, P); b.walls(8, 0, -4, 23, 4, 4, (x, y, z) => ((x === 8 || x === 23) && Math.abs(z) === 4 ? trim : wall)); b.box(9, 0, -3, 22, 4, 3, 'air')
      b.box(8, 3, 0, 20, 3, 0, 'belt', TO.east); b.air(8, 4, 0); b.box(9, 0, 0, 22, 0, 0, P)
      const full: At[] = [], bins: At[] = []
      for (const [x, id, name, has] of [[10, 'potato', 'Potatoes', 40], [12, 'carrot', 'Carrots', 52], [14, 'pumpkin', 'Pumpkins', 6], [16, 'wheat_seeds', 'Seeds', 48], [18, 'wheat', 'Wheat', 64], [21, '', 'Everything else', 0]] as const) {
        if (id) b.put(x, 2, 0, 'chute', DOWN, { only: [id] }); else b.box(x, 2, 0, x, 3, 0, 'chute', DOWN)
        bins.push(b.chest(x, 1, 0, NORTH, has ? [[id, has]] : [], 'barrel')); const lamp = b.put(x, 0, 0, 'lamp_off'), much = b.put(x, 1, 1, 'sensor', SOUTH, { what: 'fill', mode: 'value' }), f = b.put(x + 1, 1, 0, 'sensor', EAST, { what: 'fill', n: 90 }); b.link(much, b.put(x, 0, -1, 'gauge', NORTH, { look: 'bar', label: name })); b.link(f, lamp); full.push(f)
      }
      // ---- the bell above the door
      const any = b.logic(9, 2, 3, 'or', {}, NORTH, UP), once = b.logic(9, 3, 3, 'pulse', { t: 2 }, NORTH, UP), bell = b.put(12, 3, -5, 'sounder', NORTH, { sound: 'bell', far: 96 }); for (const f of full) b.link(f, any); b.link(any, once); b.link(once, bell); b.sign(12, 2, -5, NORTH, 'It rings when\na barrel is full')
      b.door(10, 0, -4, W, 0); b.door(9, 0, -4, W, 0); b.put(8, 1, -3, 'glass'); b.put(8, 1, 3, 'glass'); for (const y of [1, 2]) b.put(23, y, 0, 'glass'); b.sign(8, 2, -5, NORTH, 'Automatic farm')
      // ---- two arms in the wall look after the sheep, and two after the chickens
      const window = (x: number, z: number) => { b.air(x - 1, 1, z, x + 1, 2, z); for (const s of [-1, 1]) b.put(x + s, 1, z, F); b.battery(x, 0, z); b.put(x, -1, z, 'power_cable') }
      for (const [x, z] of [[14, -4], [18, -4], [16, 4], [12, 4]]) window(x, z)
      const wool = b.chest(14, 0, -3, SOUTH, [['wool', 3]], 'barrel'), eggs = b.chest(12, 0, 3, NORTH, [['egg', 2]], 'barrel'); b.sign(15, 0, -3, SOUTH, 'Wool'); b.sign(13, 0, 3, NORTH, 'Eggs')
      arms.push(b.arm(18, 1, -4, 'wheat', { take: [bins[4]], cfg: { most: 10 } }), b.arm(14, 1, -4, 'shears', { put: [wool] }), b.arm(16, 1, 4, 'wheat_seeds', { take: [bins[3]], cfg: { most: 10 } }), b.arm(12, 1, 4, null, { put: [eggs], cfg: { only: ['egg', 'feather'] } }))
      const pen = (x0: number, z0: number, x1: number, z1: number, gate: At, text: string) => { b.ring(x0, 0, z0, x1, z1, (x, _, z) => (Math.abs(z) === 4 ? null : F)); b.put(...gate, W + '_gate', 0); b.post(gate[0] + 1, 0, gate[2] + Math.sign(gate[2]), gate[2] < 0 ? NORTH : SOUTH, text) }
      pen(12, -11, 22, -4, [17, 0, -11], 'Sheep. They follow\nwhoever holds wheat'); pen(9, 4, 19, 9, [14, 0, 9], 'Chickens. They follow\nwhoever holds seeds'); b.put(20, 0, -6, 'hay', 1); b.put(21, 0, -6, 'hay', 1); b.put(21, 1, -6, 'hay', 2); b.box(13, -1, -9, 14, -1, -8, 'water'); b.put(10, 0, 8, 'hay', 1)
      // ---- the sun: panels on the ridge, batteries below them, and cables under the floor
      const top = gable(b, 8, 23, 4, 5, roof, wall); b.box(22, 2, 1, 22, top - 1, 1, 'power_cable'); b.battery(22, 1, 1); b.battery(22, 0, 1); b.box(20, 3, 1, 21, 3, 1, 'power_cable'); b.put(22, -1, 1, 'power_cable'); b.box(12, -2, 1, 22, -2, 1, 'power_cable'); for (const [x, z] of [[14, -4], [18, -4], [16, 4], [12, 4]]) b.box(x, -2, Math.min(1, z), x, -2, Math.max(1, z), 'power_cable')
      const charge = b.put(22, 1, 2, 'sensor', SOUTH, { what: 'fill', mode: 'value' }), sun = b.put(22, 2, 2, 'gauge', WEST, { look: 'bar', label: 'Batteries' }); b.link(charge, sun)
      // ---- the switch for all arms, light, and what else belongs in a barn
      const on = b.put(9, 1, -3, 'lever', EAST + 8); b.sign(9, 2, -3, EAST, 'All arms'); b.link(on, arms); for (const x of [11, 15, 19]) { b.box(x, 5, -4, x, 5, 4, L, 1); for (const z of [-2, 2]) b.put(x, 4, z, 'hand_lantern', 1) }
      b.put(20, 0, 3, 'hay', 1); b.put(19, 0, 3, 'hay', 1); b.put(19, 1, 3, 'hay', 1); b.put(9, 0, 3, 'craft'); b.put(20, 0, -3, 'hay', 2); b.chest(22, 0, -3, WEST, [['iron_hoe', 1], ['iron_hoe', 1], ['shears', 1], ['bone_meal', 32]]); for (const [x, z] of [[-14, -9], [4, -9], [-14, 9], [24, -12], [24, 10]]) { b.box(x, 0, z, x, 1, z, F); b.put(x, 2, z, 'lantern') }
    },
  },
  {
    name: 'Ammunition works', group: 'Weapons', text: 'Sulfur and coal go in on one side, copper and gold on the other. Two mixers make powder and brass, two presses make light and medium rounds, and two arms pack them. The presses stand corner to corner, so that both reach the same two barrels. They wait until everything they need is there, or they would stamp gears out of the brass, and they stop when the crates are full.',
    draw(b) {
      const [brick, steel, roof] = b.r.pick([['brick', 'enamel_teal', 'slate_brick'], ['deep_brick', 'enamel_rust', 'copper_old'], ['stone_brick', 'enamel_navy', 'slate_brick'], ['enamel_cream', 'enamel_forest', 'roof_tile']])
      // ---- a hall with a saw-toothed roof: glass towards the west, so that the evening sun comes in
      b.box(-10, -1, -9, 18, -1, 10, 'asphalt'); b.box(-9, -1, -7, 10, -1, 8, 'smooth_stone'); b.walls(-9, 0, -7, 10, 5, 8, (x, y, z) => ((x + 9) % 5 === 0 && (z === -7 || z === 8) ? steel : (z === -7 || z === 8) && y > 1 && y < 5 && (x + 9) % 5 !== 0 ? 'glass_pane' : y === 5 ? steel : brick))
      for (let x = -9; x <= 10; x += 4) for (let i = 0; i < 4 && x + i <= 10; i++) { const y = 9 - i; b.box(x + i, y, -7, x + i, y, 8, roof + '_slope', 1); if (!i) b.box(x, 6, -7, x, 8, 8, 'glass'); for (const z of [-7, 8]) if (i) b.box(x + i, 6, z, x + i, y - 1, z, brick) }
      for (const z of [-3, 4]) b.box(-8, 5, z, 9, 5, z, 'steel_slab', 1)
      // ---- one half of it, and the other half turned around
      const gate: At[] = [], dial: [At, string][] = [], stop: At[] = []
      for (const s of [1, -1]) {
        const p = (x: number, y: number, z: number): At => (s > 0 ? [x, y, z] : [1 - x, y, 1 - z]), d = (v: number) => (s > 0 || v === 2 || v === 3 ? v : v ^ 1), r = (v: number) => (s > 0 ? v : (v & ~3) | ((v + 2) & 3)), light = s > 0
        const box = (x: number, y: number, z: number, items: [string, number][]) => b.chest(...p(x, y, z), NORTH, items, 'barrel'), belt = (x: number, z: number, way: number) => b.put(...p(x, 0, z), 'belt', r(way))
        // what is mixed: powder on one side, brass on the other
        b.put(...p(7, 0, 0), 'mixer', r(1)); const raw = light ? [['sulfur', 64], ['coal', 64]] as const : [['copper_ingot', 64], ['gold_dust', 64]] as const; for (const [i, z] of [-1, 1].entries()) { const [id] = raw[i]; box(7, 0, z, [[id, 64], [id, 64]]) } b.sign(...p(8, 0, -1), d(EAST), light ? 'Sulfur' : 'Copper'); b.sign(...p(8, 0, 1), d(EAST), light ? 'Coal' : 'Gold dust'); b.sign(...p(8, 1, 0), d(EAST), light ? '2 sulfur + 1 coal\n= 3 powder' : '3 copper + 1 gold\n= 4 brass'); b.put(...p(8, 0, 0), steel); b.put(...p(7, 1, -1), steel + '_slab')
        for (let x = 6; x > 1; x--) belt(x, 0, TO.west)
        const mix = box(1, 0, 0, [[light ? 'blast_powder' : 'brass_ingot', 48]]), own = box(-1, 0, 0, light ? [['iron_nugget', 64], ['iron_nugget', 64], ['iron_nugget', 64]] : [['iron_ingot', 64], ['iron_ingot', 32]])
        const press = b.put(...p(0, 0, 0), 'press', r(2)); gate.push(press)
        dial.push([b.put(...p(1, 0, -1), 'sensor', d(NORTH), { what: 'fill', mode: 'value' }), light ? 'Powder' : 'Brass'], [b.put(...p(-2, 0, 0), 'sensor', d(WEST), { what: 'fill', mode: 'value' }), light ? 'Nuggets' : 'Iron']); void mix; void own
        // out of the press, around the corner, and to the arm that packs. What it does not take waits on the belt
        for (const z of [-1, -2]) belt(0, z, TO.north); for (let x = 0; x > -3; x--) belt(x, -3, TO.west); b.put(...p(-3, 0, -3), steel); const crates = ([[-4, 0], [-4, 1], [0, 0], [0, 1]] as const).map(([x, y]) => box(x, y, -5, y || x ? [] : [[ammoId(light ? 0 : 1), 64], [ammoId(light ? 0 : 1), 32]]))
        b.put(...p(-2, -1, -5), 'power_cable'); b.arm(...p(-2, 0, -5), null, { take: [p(-2, 0, -3)], put: crates }); b.sign(...p(-3, 1, -6), d(SOUTH), light ? 'Light rounds' : 'Medium rounds')
        stop.push(b.put(...p(0, 2, -5), 'sensor', UP, { what: 'fill', cmp: '<', n: 95 }))
        // turning from above
        b.box(...p(7, 1, 0), ...p(7, 3, 0), 'shaft', 1); b.put(...p(7, 4, 0), 'gearbox'); b.box(...p(6, 4, 0), ...p(1, 4, 0), 'shaft', 0); b.box(...p(0, 1, 0), ...p(0, 3, 0), 'shaft', 1)
      }
      for (const [x, z] of [[0, 0], [0, 1], [1, 1], [1, 0]]) b.put(x, 4, z, 'gearbox')
      // ---- a press only runs while powder, brass and its own iron are there, and while there is room in the last crate
      const ok = [[1, 0], [0, 1], [-1, 0], [2, 1]].map(([x, z]) => b.put(x, 1, z, 'sensor', UP, { what: 'fill', n: 0.3 })), board = -8
      for (const i of [0, 1]) { const and = b.logic(board, 3, -2 + i * 5, 'and', {}, EAST, UP), lamp = b.put(board, 4, -2 + i * 5, 'lamp_off'); for (const q of [ok[0], ok[1], ok[2 + i], stop[i]]) b.link(q, and); b.link(and, [gate[i], lamp]); b.sign(board, 1, -2 + i * 5, EAST, i ? 'Lamp: the press for\nmedium rounds runs' : 'Lamp: the press for\nlight rounds runs') }
      dial.forEach(([q, label], i) => b.link(q, b.put(board, 2, -1 + i, 'gauge', EAST, { look: 'bar', label }))); b.sign(board, 1, 0, EAST, 'What is left in\nthe four barrels')
      // when the crates are full: a whistle, once
      const done = b.logic(board, 3, 5, 'not', {}, EAST, UP), once = b.logic(board, 3, 7, 'pulse', { t: 1.5 }, EAST, UP), blow = b.put(-6, 6, -8, 'sounder', NORTH, { sound: 'whistle', far: 96 }); b.link(stop[0], done); b.link(done, once); b.link(once, blow); b.put(-6, 6, -7, steel)
      // ---- the engine room: one steam engine turns everything, and a generator beside it feeds the arms
      b.box(11, -1, -3, 16, -1, 4, 'slate_brick'); b.walls(11, 0, -3, 16, 5, 4, (x, y, z) => (y === 5 ? steel : x === 16 && y > 1 && y < 4 && z > -2 && z < 4 ? 'glass_pane' : brick)); b.box(10, 6, -3, 16, 6, 4, roof + '_slab'); b.box(12, 0, -2, 15, 4, 3, 'air')
      b.put(14, 0, 1, 'steam_engine', 0); b.chest(14, 0, 2, NORTH, [['charcoal', 64], ['coal', 64], ['coal', 64]]); b.put(13, 0, 1, 'generator', 1); b.battery(12, 0, 1); b.box(14, 1, 1, 14, 3, 1, 'shaft', 1); b.put(14, 4, 1, 'gearbox'); b.put(14, 4, 0, 'gearbox'); b.box(8, 4, 0, 13, 4, 0, 'shaft', 0)
      b.box(12, -2, 1, 12, -1, 1, 'power_cable'); b.box(-2, -2, 1, 11, -2, 1, 'power_cable'); b.box(-2, -2, -5, -2, -2, 0, 'power_cable'); b.box(3, -2, 2, 3, -2, 6, 'power_cable'); b.put(3, -1, 6, 'power_cable'); for (const z of [-4, -2, -1]) b.put(-2, -1, z, 'grate'); for (const z of [2, 3, 5]) b.put(3, -1, z, 'grate')
      b.box(15, 0, -2, 15, 9, -2, 'brick'); b.ring(14, 10, -3, 16, -1, 'brick_slab'); b.put(15, 10, -2, 'campfire'); b.door(12, 0, -3, 'steel', 0); b.put(12, 3, -2, 'hand_lantern', 5); b.sign(13, 1, -2, SOUTH, 'One engine turns all\nof it. Coal in here')
      b.air(10, 0, 3, 11, 2, 3)
      // ---- gates at both ends, a bench to load shells at, and somewhere to sit
      b.air(-7, 0, -7, -5, 3, -7); b.box(-7, 4, -7, -5, 4, -7, steel); b.box(-7, -1, -9, -5, -1, -8, 'path'); b.air(6, 0, 8, 8, 3, 8); b.box(6, 4, 8, 8, 4, 8, steel); b.sign(-8, 2, -8, NORTH, 'Ammunition works'); b.sign(-4, 2, -8, NORTH, 'No open fire')
      b.put(5, 0, -6, 'weapon_bench', 2); b.put(6, 0, -6, 'craft'); b.put(7, 0, -6, 'shelf'); b.put(9, 0, -6, 'shell', 0); b.chest(8, 0, -6, SOUTH, [[round(1, 's'), 8], [round(1, 'b'), 8], ['paper', 12], ['steel', 16]]); b.put(-6, 0, 7, 'seat', 0); b.put(-5, 0, 7, 'seat', 0); b.put(-4, 0, 7, 'barrel')
      for (const [x, z] of [[-4, -3], [4, -3], [-4, 4], [4, 4], [8, -3], [8, 4]]) b.put(x, 4, z, 'hand_lantern', 1)
      for (const [x, z] of [[-10, -9], [18, -9], [-10, 10], [18, 10]]) { b.box(x, 0, z, x, 2, z, 'steel_fence'); b.put(x, 3, z, 'lantern') }
    },
  },
  {
    name: 'Tree farm and sawmill', group: 'Contraptions', text: 'Four arms with axes fell the trees and plant saplings again, which they get back off the belt. Some of the logs become charcoal for the steam engine that runs everything, just as many as it needs: a sensor on the charcoal shuts the chute to the furnace. The rest becomes planks.',
    draw(b) {
      const W = b.r.pick(['oak', 'birch', 'maple', 'cherry', 'walnut']), P = W + '_planks', L = W + '_log', F = P + '_fence', roof = b.r.pick(['slate_brick', 'copper_old', 'roof_tile', 'walnut_planks'])
      b.box(-22, -1, -9, 17, -1, 9, 'path'); b.box(0, -1, -6, 15, -1, 6, 'smooth_stone')
      // ---- the grove: a belt on posts, and on each side two arms with five trees around them
      const start = b.put(-21, 2, 0, 'belt', TO.east), axes: At[] = []; b.box(-20, 2, 0, 11, 2, 0, 'belt', TO.east)
      for (const X of [-17, -7]) {
        b.put(X + 2, 1, 0, 'chute', DOWN, { only: [W + '_sapling'] }); const young = b.chest(X + 2, 0, 0, NORTH, [[W + '_sapling', 24]], 'barrel'); b.sign(X + 2, 0, -1, NORTH, 'Saplings'); for (const x of [X - 3, X + 5]) b.box(x, 0, 0, x, 1, 0, L)
        b.box(X, -1, 0, X, 1, 0, 'power_cable'); b.box(X, -2, -4, X, -2, 4, 'power_cable')
        for (const s of [-1, 1]) {
          b.put(X, -1, 4 * s, 'power_cable'); b.battery(X, 0, 4 * s); axes.push(b.arm(X, 1, 4 * s, 'iron_axe', { cfg: { only: [W + '_sapling'] }, take: [young], put: [[X, 2, 0]] }))
          for (const [i, [x, z]] of ([[-3, 2], [-3, -1], [0, 3], [3, 2], [3, -1]] as const).entries()) { const q = [X + x, 4 * s + z * s] as const; b.put(q[0], -1, q[1], 'grass'); if ((i * 3 + (X === -7 ? 1 : 0) + (s > 0 ? 2 : 0)) % 4 === 0) tree(b, ...q, W, 5 + (i % 2)); else if (i !== 2) b.put(q[0], 0, q[1], W + '_sapling') }
        }
      }
      b.ring(-22, 0, -9, -2, 9, (x, _, z) => (x === -2 ? null : F)); b.put(-12, 0, -9, W + '_gate', 0); b.put(-12, 0, 9, W + '_gate', 0); b.post(-13, 0, -10, NORTH, 'Mind your head')
      // ---- the shed: open on all sides, so that everything can be seen
      for (const x of [0, 5, 10, 15]) for (const z of [-6, 6]) b.box(x, 0, z, x, 4, z, L); for (const z of [-6, 6]) b.box(0, 5, z, 15, 5, z, L, 2); for (const x of [0, 15]) b.box(x, 5, -5, x, 5, 5, L, 1)
      for (let i = 0; i <= 7; i++) { const y = 5 + (i >> 1), v = i & 1; b.box(-1, y, -7 + i, 16, y, -7 + i, roof + '_slab', v); if (i < 7) b.box(-1, y, 7 - i, 16, y, 7 - i, roof + '_slab', v); if (i > 1) for (const x of [0, 15]) for (const z of [-7 + i, 7 - i]) if (y > 6) b.box(x, 6, z, x, y - 1, z, P) }
      // ---- first the furnace, as long as charcoal is short and it has not got enough logs already
      const need = b.put(2, 1, 2, 'sensor', UP, { what: 'fill', cmp: '<', n: 4 }), slide = b.put(2, 1, 0, 'chute', DOWN, { only: [L] }), oven = b.put(2, 0, 0, 'furnace', 2); b.note(oven, { items: [[L, 8], ['charcoal', 64], null] }); const few = b.put(1, 0, 0, 'sensor', WEST, { what: 'fill', cmp: '<', n: 40 }), both = b.logic(3, 1, 0, 'and', {}, UP, NORTH); b.link(need, both); b.link(few, both); b.link(both, slide)
      b.put(2, 0, 1, 'chute', SOUTH); const coal = b.chest(2, 0, 2, NORTH, [['charcoal', 48]], 'barrel'); b.arm(4, 0, 1, null, { take: [coal], put: [oven], cfg: { only: ['charcoal'], n: 2 } }); b.put(4, -1, 1, 'power_cable'); b.sign(1, 0, 2, WEST, 'Charcoal'); b.sign(3, 0, -1, NORTH, 'The arm keeps the\nfire going'); b.put(3, 0, 0, P)
      // ---- the engine burns what comes out of it: a shaft to the saw, and a generator for arms and belts
      b.put(2, 0, 3, 'steam_engine', 0); b.put(2, 0, 4, 'generator', 0); b.battery(3, 0, 4); b.put(3, -1, 4, 'power_cable'); b.box(3, -2, 0, 3, -2, 4, 'power_cable'); b.box(-17, -2, 0, 3, -2, 0, 'power_cable'); b.put(4, -2, 1, 'power_cable'); b.box(3, 0, 3, 7, 0, 3, 'shaft', 0); b.put(8, 0, 3, 'gearbox'); b.box(8, 0, 1, 8, 0, 2, 'shaft', 2)
      b.box(1, 0, 5, 1, 8, 5, 'brick'); b.put(1, 9, 5, 'campfire'); b.put(1, 0, 4, 'brick'); b.put(1, 0, 3, 'brick')
      // ---- then the saw, and what it makes goes out to the front
      b.put(8, 1, 0, 'chute', DOWN, { only: [L] }); b.put(8, 0, 0, 'saw', 2); b.box(8, 0, -3, 8, 0, -1, 'belt', TO.north); b.chest(8, 0, -4, NORTH, [[P, 64], [P, 24]], 'barrel'); b.sign(8, 0, -5, NORTH, 'Planks')
      b.put(12, 2, 0, 'chute', DOWN); b.put(12, 1, 0, 'chute', DOWN); b.chest(12, 0, 0, NORTH, [['stick', 6]], 'barrel'); b.sign(12, 0, -1, NORTH, 'Apples, sticks and\nwhat else falls'); for (const x of [5, 10]) b.box(x, 0, 0, x, 1, 0, L)
      // ---- a board with a switch and two dials
      b.box(10, 0, -4, 12, 2, -4, P); const on = b.put(10, 1, -5, 'lever', NORTH + 8), c = b.put(9, 0, -4, 'sensor', EAST, { what: 'fill', mode: 'value' }); b.sign(10, 2, -5, NORTH, 'Saws and axes'); b.link(on, [...axes, [8, 0, 0], start]); b.link(c, b.put(11, 1, -5, 'gauge', NORTH, { look: 'bar', label: 'Planks' }))
      const left = b.put(3, 0, 2, 'sensor', EAST, { what: 'fill', mode: 'value' }); b.link(left, b.put(12, 1, -5, 'gauge', NORTH, { look: 'bar', label: 'Charcoal' }))
      // ---- stacks of timber, and light
      for (const [x, z, n] of [[13, 3, 3], [12, 3, 3], [11, 3, 2]]) b.box(x, 0, z, x, n - 1, z + 2, P); b.box(5, 0, 5, 7, 0, 5, L, 1); b.box(5, 1, 5, 6, 1, 5, L, 1); b.put(14, 0, -4, 'craft'); b.put(14, 0, -3, 'barrel'); b.chest(14, 0, -2, WEST, [['iron_axe', 1], ['iron_axe', 1], ['bone_meal', 32], ['tool:wrench', 1]]); for (const x of [3, 8, 13]) for (const z of [-6, 6]) b.put(x, 4, z, 'hand_lantern', 1)
      for (const [x, z] of [[-22, -10], [17, -9], [17, 9]]) { b.box(x, 0, z, x, 2, z, F); b.put(x, 3, z, 'lantern') }
    },
  },
  {
    name: 'Enrichment plant', group: 'Contraptions', text: 'Raw uranium goes in on the left. A crusher and a mixer turn it into yellowcake, and three centrifuges turn that into reactor uranium. Two more spin some of it into weapon uranium, the rest goes to a reactor that leaves plutonium behind and gives current for all of it. A pump keeps it cool, and it switches itself off when it gets too hot.',
    draw(b) {
      const [wall, trim, tower] = b.r.pick([['concrete', 'enamel_yellow', 'concrete'], ['enamel_cream', 'enamel_teal', 'smooth_stone'], ['enamel_white', 'enamel_maroon', 'concrete'], ['smooth_stone', 'enamel_navy', 'concrete']])
      b.box(-4, -1, -8, 21, -1, 7, 'asphalt'); b.box(-3, -2, -6, 10, -2, 5, 'smooth_stone'); b.box(-3, -1, -6, 10, -1, 5, 'smooth_stone')
      b.walls(-3, 0, -6, 10, 5, 5, (x, y, z) => (y === 0 || y === 5 ? trim : y > 1 && y < 5 && ((z === -6 || z === 5) && (x + 3) % 4 !== 0 || (x === -3 && Math.abs(z) < 5 && z % 3 !== 0)) ? 'glass_pane' : wall)); b.box(-3, 6, -6, 10, 6, 5, (x, _, z) => (z > -4 && z < 3 && x > -1 && x < 8 && x % 3 !== 0 ? 'glass' : [wall + '_slab']))
      // ---- current runs below the floor, and comes up wherever something stands that needs it
      const up = (x: number, z: number) => b.put(x, -1, z, 'power_cable'); b.box(1, -2, -4, 8, -2, 3, 'power_cable')
      // ---- ore to dust to yellowcake
      b.chest(0, 0, 0, NORTH, [['raw_uranium', 64], ['raw_uranium', 64], ['raw_uranium', 64]], 'barrel'); b.put(1, 0, 0, 'crusher', 3); b.chest(2, 0, 0, NORTH, [['sulfur', 64], ['sulfur', 64]], 'barrel'); b.put(3, 0, 0, 'mixer', 3); for (const x of [1, 3]) { b.put(x, 0, 1, 'motor', 2); up(x, 1) } b.chest(4, 0, 0, NORTH, [['yellowcake', 64], ['yellowcake', 32]], 'barrel')
      // ---- three centrifuges around the yellowcake, and two around what they make
      for (const [x, z, r] of [[4, 1, 3], [5, 0, 0], [4, -1, 3], [5, 2, 3], [6, 1, 0]]) { b.put(x, 0, z, 'centrifuge', r, { make: x + z > 5 ? 'weapon_uranium' : 'reactor_uranium' }); up(x, z) }
      b.chest(5, 0, 1, NORTH, [['reactor_uranium', 12]], 'barrel'); b.chest(6, 0, 2, NORTH, [], 'barrel'); b.chest(5, 0, -1, NORTH, [['reactor_uranium', 12]], 'barrel')
      // ---- the reactor, its water, and what it leaves behind
      const core = b.put(6, 0, -1, 'reactor', 3); up(6, -1); b.chest(7, 0, -1, NORTH, [], 'barrel'); b.tank(6, 0, -2, 'water', 16); b.put(6, 1, -2, 'pipe'); b.put(6, 1, -3, 'pipe'); b.put(6, 1, -4, 'pipe'); b.put(6, 0, -4, 'pump', DOWN); b.put(6, -1, -4, 'water'); b.put(5, 0, -4, 'motor', 3); up(5, -4); for (const [x, z] of [[7, 3], [8, 3], [8, 2]]) { b.battery(x, 0, z); up(x, z) }
      // ---- it stops by itself above 60, and the lever stops it as well
      const on = b.put(9, 1, -3, 'lever', WEST + 8), cool = b.logic(9, 3, -3, 'compare', { cmp: '<', n: 60 }, WEST, UP), both = b.logic(9, 3, -2, 'and', {}, WEST, UP), hot = b.logic(9, 3, -1, 'compare', { cmp: '>', n: 60 }, WEST, UP), lamp = b.put(9, 4, -1, 'lamp_off'), horn = b.put(3, 4, -7, 'sounder', NORTH, { sound: 'siren', far: 96 })
      b.link(core, [cool, hot], 'heat'); b.link(on, both); b.link(cool, both); b.link(both, core); b.link(hot, [lamp, horn]); b.sign(9, 2, -3, WEST, 'Reactor')
      const dial = (x: number, y: number, z: number, at: number, label: string) => b.link(b.put(x, y, z, 'sensor', UP, { what: 'fill', mode: 'value' }), b.put(9, 2, at, 'gauge', WEST, { look: 'bar', label })); b.link(core, b.put(9, 2, -2, 'gauge', WEST, { look: 'bar', label: 'Heat' }), 'heat'); dial(5, 1, -1, -1, 'Fuel'); dial(7, 1, -1, 0, 'Plutonium'); dial(6, 1, 2, 1, 'Weapon uranium')
      // ---- signs, a bench, and what to wear
      b.sign(0, 0, -1, NORTH, 'Raw uranium'); b.sign(2, 0, -1, NORTH, 'Sulfur and dust'); b.sign(7, 0, -2, NORTH, 'Plutonium'); b.sign(6, 0, 3, SOUTH, 'Weapon uranium'); b.put(-1, 0, 4, 'bomb_bench', 2); b.chest(-2, 0, 4, EAST, [['bomb_casing', 1], ['detonator', 1], ['blast_powder', 16]]); b.chest(-2, 0, 2, EAST, [['hazmat_helmet', 1], ['hazmat_chest', 1], ['hazmat_legs', 1], ['hazmat_boots', 1], ['geiger_counter', 1], ['iodine', 8]])
      b.air(0, 0, -6, 1, 1, -6); b.door(0, 0, -6, 'steel', 0); b.door(1, 0, -6, 'steel', 0); b.box(-1, 2, -6, 2, 2, -6, trim); b.sign(0, 2, -7, NORTH, 'Enrichment plant'); b.sign(2, 1, -7, NORTH, 'No open food.\nWear a suit'); for (const [x, z] of [[0, -4], [0, 3], [4, -4], [4, 3], [8, 0]]) b.put(x, 4, z, 'steel_slab', 1); for (const [x, z] of [[0, -4], [0, 3], [4, -4], [4, 3], [8, 0]]) b.put(x, 3, z, 'hand_lantern', 1)
      // ---- a cooling tower, wide below and narrow in the middle, with a fire at the bottom of the steam
      for (let y = 0; y <= 11; y++) { const r = 2.6 + ((y - 7.5) / 7.5) ** 2 * 1.8; b.box(11, y, -5, 21, y, 5, (x, _, z) => { const d = Math.hypot(x - 16, z); return d <= r + 0.45 && d > r - 0.6 && !(y < 2 && (x + z) % 2 === 0) ? (y === 10 ? trim : tower) : null }) }
      b.box(14, 8, -2, 18, 8, 2, (x, _, z) => (Math.hypot(x - 16, z) < 2.4 ? 'grate' : null)); for (const [x, z] of [[16, 0], [15, 0], [17, 0], [16, 1], [16, -1]]) b.put(x, 9, z, 'campfire'); b.box(14, -1, -2, 18, -1, 2, (x, _, z) => (Math.hypot(x - 16, z) < 2.4 ? 'water' : null)); b.box(14, -2, -2, 18, -2, 2, 'smooth_stone'); b.box(11, 1, 0, 12, 1, 0, 'pipe')
      for (const [x, z] of [[-4, -8], [21, -8], [-4, 7], [21, 7]]) { b.box(x, 0, z, x, 2, z, 'steel_fence'); b.put(x, 3, z, 'lantern') }
    },
  },
]
