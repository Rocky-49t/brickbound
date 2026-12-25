import { BLUE, DOWN, EAST, NORTH, rack, RED, round, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'
import { oneByOne } from './strike'
import type { Cfg } from '../../net/codec'

// What goes under water. It faces −z.
const PAINT: [string, string, string][] = [['charcoal', 'black', 'red'], ['navy', 'charcoal', 'yellow'], ['gray', 'maroon', 'white'], ['yellow', 'orange', 'navy'], ['forest', 'black', 'cream']]
const NAMES = ['Pike', 'Nautilus Two', 'Deep Otter', 'Quiet Lady', 'Barracuda', 'Lantern Fish']

export const DEEP: Preset[] = [
  {
    name: 'Submarine', group: 'Weapons', goes: true, text: 'Sneak dives, jump comes up, and it keeps its depth in between. A right click lets a torpedo go from one of the four tubes, one after the other, and the mechanical arm loads the next. 1 lamps, 2 raises and lowers the periscope: look through it with the key that changes the view. The lever in the airlock shuts its inner doors, opens the one to the sea, and pumps the room dry again when you push it back.',
    draw(b) {
      const [h, u, t] = b.r.pick(PAINT), H = `enamel_${h}`, U = `enamel_${u}`, T = `enamel_${t}`, D = 'aluminum', name = b.r.pick(NAMES), END = 38
      // ---- the hull: a tube of steel and enamel with a round nose and a pointed tail
      const R = (z: number) => (z < 0 || z > END ? -1 : z < 6 ? 3.4 * Math.sqrt(1 - ((6 - z) / 6.6) ** 2) : z > 31 ? 3.4 - (z - 31) * 0.4 : 3.4), has = (x: number, y: number, z: number) => x * x + y * y <= R(z) ** 2 + 0.6 && R(z) > 0
      b.box(-3, -3, 0, 3, 3, END, (x, y, z) => { if (!has(x, y, z)) return null; if (z < 4) return D; const shell = !has(x - 1, y, z) || !has(x + 1, y, z) || !has(x, y - 1, z) || !has(x, y + 1, z) || !has(x, y, z + 1) || z > 34; return z === 4 ? 'riveted' : shell ? (y < 0 ? (y === -1 && z % 6 !== 4 ? U : 'riveted') : y === 0 && z > 6 && z < 30 ? T : H) : y === -2 ? 'riveted' : 'air' })
      for (const z of [10, 18, 23, 26]) b.box(-2, -2, z, 2, 2, z, (x, y) => (Math.abs(x) === 2 && Math.abs(y) === 2 ? null : 'riveted')); for (const z of [10, 18]) b.door(0, -1, z, 'steel', 0); for (const z of [23, 26]) b.door(0, -1, z, 'steel', 4)
      for (const z of [7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 27, 28]) for (const s of [-1, 1]) b.put(s, -2, z, 'ballast'); b.box(0, 4, 6, 0, 4, 33, (_, __, z) => (z > 12 && z < 18 ? null : [H + '_slab', 0]))
      // ---- four tubes in the nose, and the arm that loads them
      const tubes: At[] = []; for (const y of [0, -1]) for (const s of [-1, 1]) { b.air(s, y, 0, s, y, 3); tubes.push(rack(b, s, y, 4, NORTH, [round(2, 'b', { drive: 'p', guide: 's' })], { nose: '5' })) }
      const fish: [string, number][] = [1, 2, 3, 4, 5, 6].map(() => [round(2, 'b', { drive: 'p', guide: 's' }), 1]); b.battery(0, -2, 7); b.arm(0, -1, 7, null, { take: [b.chest(-2, -1, 7, EAST, fish, 'barrel'), b.chest(2, -1, 7, WEST, fish, 'barrel')], put: tubes }); for (const s of [-1, 1]) { b.put(s * 2, -1, 8, 'crate'); b.put(s * 2, 0, 8, 'barrel', 2); b.put(s * 2, 0, 7, 'barrel', 2) } b.put(2, -1, 9, 'weapon_bench'); b.put(-2, -1, 9, 'craft'); b.sign(-1, 0, 9, NORTH, 'Keep clear\nof the arm')
      b.battery(0, -2, 5); b.put(0, -3, 5, 'sonar', DOWN, { mode: 'ping' }); const ear: At = [0, -3, 5]
      // ---- the control room
      b.put(-1, -1, 12, 'helm', 2, { name }); const seat = b.put(-1, -1, 13, 'seat', 2, { role: 'driver' }), mate = b.put(1, -1, 13, 'seat', 2, { role: 'gunner' }); b.box(1, -1, 12, 1, -1, 12, D + '_slab')
      for (const z of [14, 15]) b.put(-2, 0, z, 'screen', 3, { look: 'map' }); b.put(-2, 0, 11, 'screen', 0, { look: 'cam' }); b.put(2, 0, 11, 'screen', 0, { look: 'sonar' }); const scope = b.put(-1, 0, 11, 'screen', 0, { look: 'cam' }), heard = b.put(1, 0, 11, 'screen', 0, { look: 'sonar' }), high = b.put(-1, 1, 11, 'gauge', SOUTH, { look: 'number', label: 'Height' }), full = b.put(0, 1, 11, 'gauge', SOUTH, { look: 'bar', label: 'Ballast' }), below = b.put(1, 1, 11, 'gauge', SOUTH, { look: 'number', label: 'Water below' }); for (const x of [-2, -1, 1, 2]) b.put(x, -1, 11, D)
      b.link(ear, heard); b.link([1, -2, 13], full); b.sign(-2, 1, 12, EAST, 'Sneak: dive\nJump: come up\nRight click: fire\n1 lamps 2 periscope'); b.put(2, -1, 15, 'barrel'); b.put(2, -1, 16, 'shelf'); b.chest(-2, -1, 16, EAST, [['parachute', 1], ['bread', 32], ['tool:wrench', 1]]); b.put(-2, -1, 15, 'craft'); b.put(0, -2, 14, 'riveted')
      // ---- the tower, with a ladder up to the hatch, and the periscope that slides out of its roof
      b.box(-1, 4, 13, 1, 6, 17, (x, _, z) => (x || z === 13 || z === 17 ? H : 'air')); b.box(-1, 7, 13, 1, 7, 17, (x, _, z) => (x ? [H + '_slab', 0] : z === 14 || z === 16 ? null : [H + '_slab', 0])); b.box(-1, 4, 12, 1, 6, 12, (x, y) => (x ? null : [H + '_slope', y === 4 ? 0 : 0])); b.box(0, 5, 12, 0, 6, 12, 'air'); b.box(0, -1, 16, 0, 6, 16, 'ladder', 2); b.box(0, 3, 14, 0, 3, 15, H); b.put(0, 7, 16, 'steel_trapdoor1'); b.sign(-2, 5, 15, WEST, name); b.sign(2, 5, 15, EAST, name); for (const s of [-1, 1]) b.box(s * 2, 4, 14, s * 3, 4, 15, 'wing')
      const lift = b.put(0, 7, 14, 'slider', UP, { to: 3, speed: 2 }), eye = b.put(0, 9, 14, 'camera', NORTH, { label: 'Periscope', free: true, zoom: 2 }); b.put(0, 8, 14, 'steel_fence'); b.glue([0, 8, 14, 0, 9, 14]); b.link(eye, scope)
      // ---- beds, a kitchen, a table
      for (const s of [-1, 1]) for (const y of [-1, 1]) { b.put(s * 2, y, 19, 'bed', 0); b.put(s * 2, y, 20, 'bed', 4) } b.put(-2, -1, 21, 'furnace', 3); b.put(-2, -1, 22, 'craft'); b.chest(2, -1, 21, WEST, [['bread', 64], ['cooked_trout', 16], ['apple', 32]]); b.put(2, -1, 22, 'barrel'); b.put(2, 0, 22, 'pot', 2); b.battery(0, -2, 20); b.put(0, -2, 21, 'pump', DOWN)
      // ---- the airlock
      b.door(3, -1, 24, 'steel', 3); const pull = b.put(2, 0, 25, 'lever', WEST), damp = b.put(0, -1, 25, 'sensor', UP, { what: 'water' }), wet = b.logic(0, 2, 24, 'or', {}, DOWN, NORTH), dry = b.logic(0, 2, 25, 'not', {}, DOWN, NORTH); b.link(pull, [3, -1, 24]); b.link(pull, wet); b.link(damp, wet, '', 'b'); b.link(wet, dry); for (const z of [23, 26]) b.link(dry, [0, -1, z]); b.battery(0, -2, 24); b.put(0, -2, 25, 'pump', DOWN); b.sign(-2, 0, 24, EAST, 'Lever: to the sea\nThe inner doors shut\nby themselves')
      // ---- motors that run on the batteries under them, and two engines that fill those up
      b.box(0, -2, 27, 0, -2, 31, 'battery'); for (let z = 27; z < 32; z++) b.battery(0, -2, z); for (const y of [0, 1]) { b.box(0, y, 28, 0, y, 31, 'motor', 2); b.put(0, y, 32, 'gearbox') } for (const s of [-1, 1]) for (const y of [-1, 0]) for (const z of [30, 31]) b.battery(s * 2, y, z); b.put(0, 0, 27, 'power_cable'); b.put(0, 1, 27, 'power_cable'); b.box(-1, -1, 29, 1, -1, 29, 'power_cable'); for (const s of [-1, 1]) { b.tank(s * 2, -1, 27); b.put(s * 2, -1, 28, 'combustion_engine', 2); b.put(s * 2, -1, 29, 'generator', 2) } b.box(0, 0, 33, 0, 0, 37, 'shaft', 2)
      b.put(0, 0, END, 'hub', SOUTH); b.put(0, 0, END + 1, 'brass'); for (const d of [-3, -2, -1, 1, 2, 3]) { b.put(d, 0, END + 1, 'brass_slab', 4); b.put(0, d, END + 1, 'brass_slab', 4) } b.glue([-3, 0, END + 1, 3, 0, END + 1], [0, -3, END + 1, 0, 3, END + 1])
      // ---- planes and rudders
      for (const s of [-1, 1]) { b.box(s * 4, 0, 8, s * 4, 0, 9, 'wing'); b.box(s * 2, 0, 35, s * 3, 0, 36, 'wing'); b.box(0, s * 2, 35, 0, s * 3, 36, 'wing', 1) }
      // ---- lamps, the bell that rings when it dives, and what the keys do
      let n = 0; const pod = (fn: string, more: Cfg = {}): At => b.logic(n % 2 ? 1 : -1, 2, 12 + (n++ >> 1), fn, more, UP, NORTH), lit = pod('toggle'), up = pod('toggle'), fire = pod('or'), dive = pod('pulse', { t: 2 }); for (const z of [6, 13, 21, 30]) b.put(0, 3, z, 'lamp'); const bell = b.put(0, 2, 12, 'sounder', DOWN, { sound: 'siren', far: 24 })
      const lamps = [b.put(-1, 5, 12, 'headlight', NORTH), b.put(1, 5, 12, 'headlight', NORTH), b.put(-4, 0, 14, 'headlight', WEST | RED), b.put(4, 0, 14, 'headlight', EAST | BLUE), b.put(0, 5, 18, 'headlight', SOUTH)]; b.link(seat, lit, '1'); b.link(lit, lamps); b.link(seat, up, '2'); b.link(mate, up, '2'); b.link(up, lift); b.link(seat, dive, 'down'); b.link(dive, bell); b.link(seat, fire, 'aim'); b.link(mate, fire, 'aim', 'b'); oneByOne(b, fire, '', tubes, pod)
      const alt = b.put(0, 2, 15, 'sensor', DOWN, { what: 'height', mode: 'value' }), deep = b.put(0, -4, 15, 'sensor', DOWN, { what: 'ahead', mode: 'value', range: 24 }); b.link(alt, high); b.link(deep, below)
    },
  },
]
