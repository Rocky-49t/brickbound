import { pinState } from '../../content/blocks'
import type { Cfg } from '../../net/codec'
import { ammoId } from '../../weapons/guns'
import { CAMO, camo, DOWN, EAST, gunOf, mounted, NORTH, rack, RED, round, slim, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'

// Armed things that drive or stand on land. The front of all of them is towards −z.
const G = 'Weapons' as const
const wheel = (b: Bench, x: number, y: number, z: number, side: number, cfg: Cfg = {}) => b.put(x, y, z, 'wheel', side < 0 ? 1 : 3, cfg)

export const ARMED: Preset[] = [
  {
    name: 'Tank', group: G, goes: true, text: 'Three seats: the driver sits low in front, the gunner turns the turret by looking around and fires with a click, and the commander has a gun of their own on the roof. 3 makes smoke, 2 is for the lamps. The hatches shut as soon as somebody sits below them.',
    draw(b) {
      const P = camo(b, b.r.pick(CAMO)), H = 'steel_trapdoor1', NUM = b.r.pick(['07', '12', '23', '31', '44'])
      // ---- the hull: steel below, paint above, and a front that lets shells slide off
      b.box(-2, 0, 0, 2, 0, 9, 'steel'); b.box(-2, 0, -1, 2, 0, -1, 'steel_slope', 4); b.box(-2, 0, 10, 2, 0, 10, 'steel_slope', 6); for (const s of [-1, 1]) { b.box(s * 2, 1, 0, s * 2, 1, 10, 'steel'); for (const z of [1, 3, 5, 7, 9]) wheel(b, s * 3, 0, z, s, { size: 1.5, track: true, soft: 0.7 }); b.box(s * 3, 1, 0, s * 3, 1, 10, 'steel_slab', 1); b.box(s * 3, 2, -1, s * 3, 2, 10, (x, y, z) => [P(x, y, z) + '_slope', s < 0 ? 3 : 1]) }
      b.box(-2, 1, -1, 2, 1, -1, 'riveted'); b.box(-2, 2, -1, 2, 2, -1, (x, y, z) => [P(x, y, z) + '_slope', 0]); b.box(-2, 2, 0, 2, 2, 2, P); b.put(-1, 1, -1, 'glass_pane'); for (const s of [-1, 1]) b.box(s * 2, 2, 3, s * 2, 2, 7, 'air')
      // the engine room behind a wall, under a grille
      b.box(-1, 1, 10, 1, 1, 10, 'riveted'); b.box(-2, 2, 8, 2, 2, 9, (x, y, z) => (Math.abs(x) === 2 ? P(x, y, z) : 'grate')); b.box(-2, 2, 10, 2, 2, 10, (x, y, z) => [P(x, y, z) + '_slope', 2]); for (const z of [8, 9]) { b.put(0, 1, z, 'combustion_engine', 2); b.put(1, 1, z, 'combustion_engine', 2); b.tank(-1, 1, z) } for (const s of [-1, 1]) b.put(s, 1, 11, 'steel_fence')
      // ---- the driver, low down behind a slit of glass, with a fuel gauge at the end of the red cable
      b.put(-1, 0, 0, 'helm', 2, { name: 'Tank' }); const driver = b.put(-1, 0, 1, 'seat', 2, { role: 'driver' }), fuel = b.put(-1, 1, 7, 'sensor', NORTH, { what: 'fill', mode: 'value' }); b.put(0, 1, 0, 'gauge', SOUTH, { look: 'bar', label: 'Fuel' }); b.sign(1, 1, 0, SOUTH, '2 lamps  3 smoke\nClick horn'); b.cable('red', DOWN, [-1, 1, 6], [-1, 1, 3], [0, 1, 3], [0, 1, 1]); void fuel; b.put(-1, 2, 1, H, 12)
      const eyes = [-2, 2].map((x) => b.put(x, 1, -2, 'headlight', NORTH)), tail = [-2, 2].map((x) => b.put(x, 1, 11, 'headlight', SOUTH | RED)), horn = b.put(1, 1, 7, 'sounder', NORTH, { note: 4 }), lit = b.logic(1, 1, 4, 'toggle', {}, UP, NORTH), shut = b.logic(1, 1, 6, 'not', {}, UP, NORTH); b.link(driver, lit, '2');  b.link(driver, horn, 'fire'); b.link(driver, shut, 'taken'); b.link(shut, [-1, 2, 1])
      // ---- the turret: a basket that hangs down into the hull and turns with the gunner's view
      b.put(0, 1, 5, 'hub', UP, { mode: 'aim', speed: 55 }); b.box(-1, 2, 4, 1, 2, 6, 'grate'); b.put(0, 2, 5, 'steel'); const gunner = b.put(-1, 2, 4, 'seat', 2, { role: 'gunner' }), chief = b.put(1, 2, 6, 'seat', 2, { role: 'gunner' }); b.chest(1, 2, 4, WEST, [[round(0, 'b'), 32], [round(0, 's'), 32], ['blast_powder', 64], ['blast_powder', 64]], 'barrel'); b.chest(-1, 2, 6, EAST, [[ammoId(1, 't'), 64], [ammoId(1), 64], ['bread', 8], ['tool:wrench', 1]], 'barrel')
      for (const s of [-1, 1]) { b.box(s * 2, 3, 2, s * 2, 3, 8, P); b.box(s * 2, 4, 3, s * 2, 4, 7, (x, y, z) => [P(x, y, z) + '_slope', s < 0 ? 3 : 1]) } b.box(-1, 3, 8, 1, 3, 8, P); b.box(-1, 4, 3, 1, 4, 3, (x, y, z) => [P(x, y, z) + '_slope', 0]); b.box(-1, 4, 4, 1, 4, 7, P); b.put(-1, 4, 4, H, 12); b.put(1, 4, 6, H, 12); const roof = b.put(0, 3, 7, 'lamp_off')
      // a rack for luggage at the back, a pennant, the number
      b.box(-1, 3, 9, 1, 3, 9, 'grate_slab', 0); b.box(-1, 3, 9, 1, 3, 9, (x) => (x ? 'crate' : 'wool_green')); b.link(lit, [...eyes, ...tail, roof]); b.put(-1, 5, 7, 'steel_fence'); b.sign(3, 3, 5, EAST, NUM); b.sign(-3, 3, 5, WEST, NUM)
      // ---- the cannon in its shield. What it fires next lies right beside the breech
      for (const s of [-1, 1]) b.put(s, 3, 2, 'steel'); b.put(0, 3, 2, 'hinge', pinState(NORTH, 0), { mode: 'aim', from: -6, to: 30, speed: 35 }); slim(b, 0, 3, 1, 6); b.chest(1, 3, 1, NORTH, [[round(0, 'b'), 32], ['blast_powder', 64]], 'barrel'); b.put(-1, 3, 1, 'steel'); b.put(-1, 3, 0, 'riveted'); const eye = b.put(1, 3, 0, 'camera', NORTH, { label: 'Gun sight' }); b.box(-1, 4, 1, 1, 4, 1, 'steel_slab'); b.glue([-1, 3, -5, 1, 4, 1])
      const sight = b.put(-1, 3, 3, 'screen', 2), sight2 = b.put(1, 3, 5, 'screen', 2); b.link(eye, sight); b.link(eye, sight2); b.sign(-1, 3, 4, EAST, 'Look: turret\nClick: cannon\n3 smoke'); b.sign(1, 3, 6, WEST, 'Look: roof gun\nClick: fire\n3 smoke')
      mounted(b, 1, 5, 5, gunOf('Machine Gun'), [1, 't'])
      const shut2 = b.logic(-1, 3, 7, 'not', {}, NORTH, UP), shut3 = b.logic(1, 3, 7, 'not', {}, NORTH, UP); b.link(gunner, shut2, 'taken'); b.link(shut2, [-1, 4, 4]); b.link(chief, shut3, 'taken'); b.link(shut3, [1, 4, 6])
      const smoke = [-1, 1].map((s) => rack(b, s * 3, 3, 3, s < 0 ? WEST : EAST, new Array(4).fill(round(0, 'k', { drive: 'r', fuse: 't', at: 1 })), { nose: '5' })); for (const q of [driver, gunner, chief]) b.link(q, smoke, '3', 'all')
      b.glue([-1, 2, 4, 1, 2, 6], [-3, 3, 2, 3, 4, 7], [-2, 3, 8, 2, 3, 9], [-1, 5, 5, 1, 5, 7])
    },
  },
  {
    name: 'Armed off-roader', group: G, goes: true, text: 'The seat in the back turns with its gun, its shield, its ammunition box and its searchlight. Look around and click. A light on the dashboard tells the driver that somebody sits there. 2 lamps, 3 searchlight, 4 lets out the winch, 5 winds it in, 6 lets go.',
    draw(b) {
      const P = camo(b, b.r.pick(CAMO), 1.4)
      // a frame between big wheels
      b.box(-1, 1, 0, 1, 1, 6, 'aluminum'); for (const s of [-1, 1]) { for (const z of [1, 10]) { wheel(b, s * 2, 0, z, s, { size: 2, soft: 1.75 }); b.put(s, 0, z, 'steel_slab', 1) } b.box(s * 2, 1, 3, s * 2, 1, 8, 'steel_slab', 1) } for (const z of [2, 3]) b.put(0, 1, z, 'combustion_engine', 2); b.tank(0, 1, 6); b.tank(0, 1, 7); b.box(-1, 1, 4, 1, 1, 5, 'grate')
      // the bonnet, a folded windscreen, half doors
      b.box(-2, 2, 0, 2, 2, 3, (x, y, z) => (z === 0 && Math.abs(x) < 2 ? 'grate' : P(x, y, z))); b.box(-2, 3, 3, 2, 3, 3, (x) => (Math.abs(x) === 2 ? 'steel_fence' : 'glass_pane')); for (const s of [-1, 1]) { b.box(s * 2, 2, 4, s * 2, 2, 5, (x, y, z) => [P(x, y, z) + '_slab', 0]); b.box(s * 2, 2, 6, s * 2, 3, 6, (x, y, z) => (y === 3 ? 'steel_fence' : P(x, y, z))) } b.box(-1, 2, 6, 1, 2, 6, P); b.box(-2, 4, 6, 2, 4, 6, 'steel_slab')
      b.put(-1, 2, 4, 'helm', 2, { name: 'Armed off-roader' }); const seat = b.put(-1, 2, 5, 'seat', 2, { role: 'driver' }); b.put(1, 2, 5, 'seat', 2, { role: 'passenger' }); b.sign(1, 2, 4, SOUTH, '2 lamps  3 beam\n4 rope out  5 in\n6 let go  Click horn'); const aboard = b.put(0, 2, 4, 'gauge', SOUTH, { look: 'bar', label: 'Gunner' })
      // ---- the bed, with boxes along its sides, and the ring on it: seat, gun, shield, box and light all turn together
      b.box(-1, 1, 7, 1, 1, 12, 'grate'); for (const s of [-1, 1]) b.box(s * 2, 2, 7, s * 2, 2, 12, P); b.box(-1, 2, 12, 1, 2, 12, P); b.box(-1, 1, 12, 1, 1, 12, 'steel'); b.put(0, 1, 10, 'steel'); b.chest(-1, 2, 7, SOUTH, [['bread', 8], ['tool:wrench', 1], ['iron_shovel', 1], ['rubber', 4]], 'barrel'); b.chest(1, 2, 7, SOUTH, [[ammoId(1), 64], [ammoId(1), 64], [ammoId(1, 'f'), 64]], 'barrel'); b.tank(1, 2, 11); b.put(-1, 2, 11, 'wool_green'); b.put(-1, 2, 10, 'wool_green_slab')
      b.put(0, 2, 10, 'hub', UP, { mode: 'aim', speed: 110 }); const gunner = b.put(0, 3, 10, 'seat', 2, { role: 'gunner' }); b.put(0, 3, 9, 'steel'); for (const s of [-1, 1]) { b.put(s, 3, 9, 'steel_slab', 1); b.box(s, 3, 8, s, 4, 8, 'riveted_pane', 0) } b.put(0, 3, 8, 'riveted_pane', 0); b.chest(-1, 4, 9, SOUTH, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1, 'p'), 64]], 'barrel'); mounted(b, 0, 4, 9, gunOf('Machine Gun', { mag: 'l' }), [1, 't'], UP, { arc: '30' }); const beam = b.put(1, 4, 9, 'headlight', NORTH); b.sign(-1, 4, 10, SOUTH, 'Look: aim\nClick: fire\n3 searchlight'); b.glue([-1, 3, 8, 1, 4, 10])
      // lamps, a winch, a horn, and what joins it all
      const eyes = [-1, 1].map((x) => b.put(x * 2, 2, -1, 'headlight', NORTH)), stop = [-1, 1].map((x) => b.put(x, 1, 13, 'headlight', SOUTH | RED)), hook = b.put(0, 1, -1, 'winch', NORTH, { most: 32, speed: 4 }); for (const s of [-1, 1]) b.put(s, 1, -1, 'steel_fence'); b.box(-2, 1, 0, 2, 1, 0, 'steel')
      const pod = (x: number, z: number, fn: string, more: Cfg = {}) => b.logic(x, 0, z, fn, more, DOWN, NORTH), lit = pod(-1, 4, 'toggle'), brake = pod(1, 4, 'or'), shine = pod(-1, 6, 'toggle'), wind = pod(1, 6, 'scale', { n: -100 }), horn = b.put(0, 0, 3, 'sounder', DOWN, { note: 7 })
      b.link(seat, lit, '2'); b.link(lit, eyes); b.link(seat, shine, '3'); b.link(gunner, shine, '3'); b.link(shine, beam); b.link(seat, brake, 's'); b.link(seat, brake, 'up'); b.link(brake, stop); b.link(seat, hook, '4'); b.link(seat, wind, '5'); b.link(wind, hook); b.link(seat, hook, '6', 'drop'); b.link(seat, horn, 'fire'); b.link(gunner, aboard, 'taken')
      b.put(2, 3, 0, 'steel_fence')
    },
  },
  {
    name: 'Rocket truck', group: G, goes: true, text: 'Twenty-four rockets on a rack that turns and rises with the view of whoever sits on the right. 3 puts the legs down once the truck stands still; then the brake holds, and only now do the rockets go. 3 again, and it can drive off. The driver has 2 for the lamps, and a click for the horn.',
    draw(b) {
      const P = camo(b, b.r.pick(CAMO), 1.5), big = { size: 1.75, soft: 1.2 }
      // the frame, six wheels, engines and tanks under the deck
      b.box(-1, 1, 0, 1, 1, 14, (x, _, z) => (z === 0 || z === 14 || z === 9 ? 'steel' : x === 0 && z > 4 && z < 8 ? null : 'aluminum')); for (const s of [-1, 1]) for (const z of [2, 9, 11]) { wheel(b, s * 2, 0, z, s, big); b.put(s, 0, z, 'steel_slab', 1) } for (const z of [5, 6, 7]) b.put(0, 1, z, 'combustion_engine', 2); for (const s of [-1, 1]) { b.tank(s * 2, 1, 7); b.box(s * 2, 1, 9, s * 2, 1, 11, 'steel_slab', 1) }
      // ---- the cab
      b.box(-2, 1, 0, 2, 1, 0, 'riveted'); b.box(-2, 2, 0, 2, 2, 0, (x, y, z) => (Math.abs(x) === 1 ? 'grate' : P(x, y, z))); b.box(-2, 3, 0, 2, 3, 0, (x, y, z) => (Math.abs(x) === 2 ? P(x, y, z) : 'glass_pane')); b.box(-2, 2, 4, 2, 3, 4, (x, y, z) => (y === 3 && Math.abs(x) === 1 ? 'glass_pane' : P(x, y, z)))
      for (const s of [-1, 1]) { b.put(s * 2, 1, 1, 'steel_slab', 1); b.put(s * 2, 1, 3, 'steel_slab', 1); b.put(s * 2, 1, 4, 'steel_slab', 1); b.box(s * 2, 2, 1, s * 2, 3, 3, (x, y, z) => (z === 2 ? null : y === 3 && z === 1 ? ['glass_pane', 1] : P(x, y, z))); b.door(s * 2, 2, 2, 'steel', s < 0 ? 1 : 3) } b.box(-2, 4, 0, 2, 4, 4, (x, y, z) => (z === 0 ? [P(x, y, z) + '_slope', 0] : [P(x, y, z) + '_slab', 0]))
      b.put(-1, 2, 1, 'helm', 2, { name: 'Rocket truck' }); const seat = b.put(-1, 2, 2, 'seat', 2, { role: 'driver' }), aimer = b.put(1, 2, 2, 'seat', 2, { role: 'gunner' }), legs = b.put(0, 2, 1, 'gauge', SOUTH, { look: 'bar', label: 'Legs down' }), sight = b.put(1, 2, 1, 'screen', 2); b.sign(0, 2, 3, NORTH, '3 legs  2 lamps\nRight seat: look\nand hold to fire', 'oak'); b.chest(-1, 2, 3, NORTH, [['bread', 8], ['tool:wrench', 1], ['torch', 16]]); b.put(1, 2, 3, 'barrel'); const dome = b.put(0, 1, 3, 'lamp_off')
      // ---- the rack on its turntable, behind the cab
      b.put(0, 1, 9, 'hub', UP, { mode: 'aim', speed: 45 }); b.box(-1, 2, 8, 1, 2, 11, (x, _, z) => (x === 0 || z === 11 ? 'steel' : 'grate_slab')); b.box(-1, 3, 11, 1, 4, 11, 'steel'); b.put(0, 4, 11, 'hinge', pinState(NORTH, 0), { mode: 'aim', from: -8, to: 55, speed: 30 }); for (const s of [-1, 1]) b.put(s, 3, 10, 'steel_slope', 2); b.glue([-1, 2, 8, 1, 2, 11], [-1, 3, 10, 1, 4, 11])
      b.box(0, 4, 6, 0, 4, 10, 'steel'); for (const z of [6, 8, 10]) for (const s of [-1, 1]) b.put(s, 4, z, 'riveted'); for (const z of [7, 9]) for (const s of [-1, 1]) b.put(s, 4, z, 'grate'); const racks: At[] = []; for (const z of [7, 9]) for (const x of [-1, 0, 1]) racks.push(rack(b, x, 5, z, UP, new Array(4).fill(round(0, 'b', { drive: 'r' })), { nose: '5' })); for (const s of [-1, 1]) b.box(s * 2, 4, 6, s * 2, 5, 10, (x, y, z) => (y === 4 ? P(x, y, z) : [P(x, y, z) + '_slab', 0])); const eye = b.put(0, 5, 6, 'camera', NORTH, { label: 'Rocket sight' }); b.glue([-2, 4, 6, 2, 5, 10]); b.link(eye, sight)
      // ---- four legs. They only come down while the truck stands, and hold the brake
      const feet: At[] = []; for (const s of [-1, 1]) for (const z of [6, 13]) { feet.push(b.put(s * 2, 1, z, 'slider', DOWN, { to: 1, speed: 1 })); b.put(s * 2, 0, z, 'steel_slab', 1); b.put(s * 2, 2, z, 'steel_slab') }
      const pod = (x: number, z: number, fn: string, more: Cfg = {}) => b.logic(x, 0, z, fn, more, DOWN, NORTH), speed = b.put(1, 0, 4, 'sensor', DOWN, { what: 'speed', mode: 'value' }), still = pod(-1, 4, 'compare', { cmp: '<', n: 1 }), calm = pod(0, 4, 'stay', { t: 1.5 }), stand = pod(-1, 5, 'and'), down = pod(1, 5, 'delay', { t: 1.4 }), fire = pod(-1, 8, 'and'), second = pod(1, 8, 'delay', { t: 0.18 }), legsOn = pod(0, 5, 'toggle'), lit = pod(-1, 12, 'toggle'), stop = pod(1, 12, 'or')
      b.link(speed, still); b.link(still, calm); b.link(calm, stand); for (const q of [seat, aimer]) b.link(q, legsOn, '3'); b.link(legsOn, stand); b.link(stand, feet); b.link(stand, [-1, 2, 1], '', 'brake'); b.link(stand, down); b.link(stand, legs); b.link(down, fire); b.link(aimer, fire, 'fire'); b.link(fire, racks.slice(3)); b.link(fire, second); b.link(second, racks.slice(0, 3));
      const eyes = [-2, 2].map((x) => b.put(x, 1, -1, 'headlight', NORTH)), tail = [-1, 1].map((x) => b.put(x, 1, 15, 'headlight', SOUTH | RED)), horn = b.put(0, 5, 2, 'sounder', UP, { note: 2, far: 96 }), beep = b.put(0, 0, 14, 'sounder', DOWN, { sound: 'beep', far: 24 }), back = pod(1, 14, 'timer', { t: 0.6 })
      b.link(seat, lit, '2'); b.link(lit, [...eyes, dome]); b.link(lit, stop); b.link(seat, stop, 's'); b.link(seat, stop, 'up'); b.link(stand, stop); b.link(stop, tail); b.link(seat, horn, 'fire'); b.link(seat, back, 's'); b.link(back, beep)
    },
  },
]
