import { pinState } from '../../content/blocks'
import { EXAMPLES } from '../../content/flags'
import { ammoId } from '../../weapons/guns'
import { bore, CAMO, camo, EAST, gunOf, mounted, NORTH, rack, RED, round, SOUTH, UP, WEST } from './arming'
import type { At, Bench, Preset } from './bench'

// Armed things that stay where they are, and a gun that is towed.
const G = 'Weapons' as const
/** How far something lies from the middle of an octagon. */
const oct = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.72)
const STONES: [string, string, string][] = [['stone_brick', 'cobble', 'oak'], ['slate_brick', 'slate', 'pine'], ['deep_brick', 'deep_cobble', 'birch'], ['mud_brick', 'mud_brick', 'acacia'], ['mossy_brick', 'mossy_cobble', 'walnut']]

/** A gun on two wheels, with its trail to the south. */
function towed(b: Bench) {
  const P = camo(b, b.r.pick(CAMO)), W = 'steel'
  // the axle, the trail that rests on its spade, and the eye the off-roader hooks in
  b.box(-2, 0, 2, 2, 0, 2, W); b.box(-1, 1, 1, 1, 1, 3, W); for (const s of [-1, 1]) { b.put(s * 3, 0, 2, 'wheel', s < 0 ? 1 : 3, { size: 2.5, look: 'spoke' }); b.put(s, 1, 4, W); b.put(s, 1, 5, P(s, 1, 5)); b.put(s, 1, 6, P(s, 1, 6)) } b.box(-1, 1, 7, 1, 1, 8, (x, y, z) => P(x, y, z)); b.box(0, 1, 9, 0, 1, 9, W); b.put(0, 1, 10, 'coupling', SOUTH); b.put(0, 0, 9, W); b.put(0, 1, 7, 'helm', 2, { name: 'Towed gun' }); b.put(0, 1, 8, 'steel_slab'); b.chest(0, 1, 6, SOUTH, [['tool:wrench', 1], ['bread', 6], [round(1, 'k'), 8]], 'barrel')
  // ---- what turns on it: a base, two cheeks, a shield with a slope on top, and the seat behind it
  b.put(0, 1, 2, 'hub', UP, { mode: 'aim', from: -30, to: 30, speed: 25 }); b.box(-3, 2, 2, 2, 2, 2, W); b.put(-2, 3, 2, W); b.put(-2, 4, 2, 'hub', EAST, { mode: 'aim', from: -5, to: 35, speed: 25 }); b.box(2, 3, 2, 2, 4, 2, W); b.put(2, 4, 2, 'brass')
  for (const s of [-1, 1]) b.box(s * 2, 2, 1, s * 3, 5, 1, (x, y, z) => (y === 5 ? [P(x, y, z) + '_slope', 0] : P(x, y, z))); b.box(-1, 2, 1, 1, 2, 1, 'riveted'); b.put(-3, 3, 2, 'seat', 2, { role: 'gunner' }); b.sign(3, 3, 2, SOUTH, 'Left seat: look,\nand click to fire'); b.glue([-3, 2, 1, 3, 2, 2], [-3, 3, 1, -2, 5, 2], [2, 3, 1, 3, 5, 2])
  // ---- the barrel, with what it fires next in a box behind the breech
  bore(b, 0, 4, 4, 8, (t) => (t === 8 ? 'riveted' : t < 3 ? W : 'riveted')); b.chest(0, 4, 5, SOUTH, [[round(1, 'b'), 16], [round(1, 's'), 16], ['blast_powder', 64], ['blast_powder', 64]], 'barrel'); b.glue([-1, 3, -4, 1, 5, 5])
}

export const FORTS: Preset[] = [
  {
    name: 'Fort cannon and towed gun', group: G, goes: true, text: 'Sit down beside the big cannon and look where the shell should go: it carries 350 blocks. A belt brings shells and powder out of the store, and an arm lifts them into the box at the breech whenever the cannon points to the front. The gun beside the fort hooks onto the Armed off-roader or the Rocket truck.',
    draw(b) {
      const [S0, C, w] = b.r.pick(STONES), W = w + '_planks', LOG = w + '_log'
      // ---- the walls: low towards the enemy, higher behind, with a way along the top
      b.box(-10, -1, -10, 10, -1, 10, (x, _, z) => (oct(x, z) > 10.4 ? null : oct(x, z) > 8.6 ? S0 : (x * 7 + z * 13) % 5 ? C : S0)); b.box(-10, 0, -10, 10, 5, 10, (x, y, z) => { const o = oct(x, z), back = z > 2; if (o > 10.4 || o <= 7.9) return null; const out = o > 9.4; if (!back) return o <= 8.9 ? null : y < 2 ? S0 : y === 2 && out ? ((x + z) & 1 ? S0 : S0 + '_slab') : null; return y < 3 ? (o <= 8.6 && y < 2 ? null : S0) : y === 3 && out ? ((x + z) & 1 ? S0 : S0 + '_slab') : null })
      for (const s of [-1, 1]) { b.box(s * 7, 0, 4, s * 7, 2, 4, 'air'); b.box(s * 7, 0, 5, s * 7, 2, 5, 'ladder', 2); b.put(s * 8, 3, 3, 'lantern') }
      // ---- the store behind it: shells left, powder right, and no fire
      b.box(-4, -1, 10, 4, -1, 16, S0); b.walls(-4, 0, 10, 4, 3, 16, S0); b.box(-3, 0, 11, 3, 3, 15, 'air'); b.box(-4, 4, 10, 4, 4, 16, (x, _, z) => (Math.abs(x) === 4 || z === 16 ? ((x + z) & 1 ? S0 : S0 + '_slab') : z === 10 ? null : 'air')); b.box(-3, 3, 11, 3, 3, 15, W + '_slab', 1); b.box(-4, 0, 8, 4, 2, 10, (x, y, z) => (oct(x, z) > 7.9 && (x === 0 || x === 2) && y < 2 ? 'air' : null)); b.door(0, 0, 10, 'steel', 0); b.box(2, 1, 9, 2, 1, 10, S0)
      for (const z of [12, 13, 14]) { b.chest(3, 0, z, WEST, [['blast_powder', 64], ['blast_powder', 64]], 'barrel'); b.chest(-3, 0, z, EAST, [[round(2, z === 12 ? 'b' : z === 13 ? 's' : 'f'), 4], [round(2, 'b'), 4]], 'barrel'); b.put(3, 1, z, 'barrel') } b.sign(-3, 1, 12, EAST, 'Shells'); b.sign(3, 2, 12, WEST, 'Powder.\nNo fire in here!'); b.box(-1, 0, 15, 1, 0, 15, W + '_slab', 1); b.put(-1, 1, 15, 'pot', 2); b.put(1, 0, 14, 'craft'); b.put(-1, 0, 14, 'seat', 0)
      b.put(0, 2, 13, 'lamp'); b.put(-1, 1, 11, 'lever', SOUTH + 8); b.cable('yellow', NORTH, [-1, 2, 11]); b.cable('yellow', UP, [-1, 2, 11], [-1, 2, 13]);
      // ---- a belt from the store to the foot of the cannon, and the arm that lifts everything into the box at the breech
      b.chest(2, 0, 15, NORTH, [[round(2, 'b'), 4], [round(2, 'b'), 4], ['blast_powder', 64], ['blast_powder', 32]]); for (let z = 14; z >= 7; z--) b.put(2, 0, z, 'belt', 2); b.battery(1, 0, 12); b.put(2, 0, 6, 'barrel')
      // ---- the turntable
      b.put(0, -1, 0, 'hub', UP, { mode: 'aim', speed: 14 }); b.box(-3, 0, -3, 3, 0, 3, (x, _, z) => { const d = Math.hypot(x, z); return d < 3.7 ? (d < 1.2 || d > 2.9 ? 'steel' : W) : null }); b.box(-6, 0, -6, 6, 0, 6, (x, _, z) => (Math.hypot(Math.max(0, Math.abs(x) - 0.5), Math.max(0, Math.abs(z) - 0.5)) > 4.3 && Math.hypot(x, z) < 5.9 && !(z > 4 && Math.abs(x) < 4) ? S0 + '_slab' : null))
      b.box(-2, 1, 0, -2, 2, 2, 'riveted'); b.box(3, 1, 0, 3, 3, 2, 'riveted'); b.put(-2, 3, 1, 'hub', EAST, { mode: 'aim', from: -4, to: 30, speed: 12 }); b.put(3, 3, 1, 'brass'); for (const x of [-2, 3]) { b.put(x, 1, -1, 'steel_slope', 0); b.put(x, 1, 3, 'steel_slope', 2) }
      b.put(-3, 1, 2, 'seat', 2, { role: 'gunner' }); b.sign(-3, 2, 1, WEST, 'Look: aim\nClick: fire'); b.glue([-3, 0, -3, 3, 0, 3], [-3, 1, -1, -2, 3, 3], [3, 1, -1, 3, 3, 3])
      // ---- the barrel: two blocks of hole, walls of steel, rings of brass
      bore(b, 0, 3, 3, 9, (t) => (t === 0 || t === 5 || t === 9 ? 'riveted' : 'steel'), true); b.chest(0, 3, 4, SOUTH, [[round(2, 'b'), 4], ['blast_powder', 32]], 'barrel'); b.chest(1, 3, 4, SOUTH, [], 'barrel'); for (const x of [0, 1]) b.put(x, 4, 4, 'steel_slope', 2); b.glue([-1, 2, -6, 2, 5, 4])
      b.arm(0, 0, 6, null, { take: [[2, 0, 6]], put: [[0, 3, 4], [1, 3, 4]] }); b.battery(-1, 0, 6); b.post(3, 0, 6, NORTH, 'Goes up when the\ncannon faces north')
      // a flag, lamps on the front wall, a bench
      b.box(-4, 5, 16, -4, 8, 16, LOG); b.flag(-4, 9, 16, EXAMPLES[(b.seed * 5 + 4) % EXAMPLES.length], 4); for (const s of [-1, 1]) b.put(s * 5, 2, -8, 'lantern'); for (const x of [-6, -5]) b.put(x, 0, 6, W + '_stairs', 2)
      b.shifted(18, 0, 0, towed)
    },
  },
  {
    name: 'Watchtower turret', group: G, text: 'Finds creatures that attack by itself, points the gun and the searchlight at them, rings the bell and fires. It wakes up at dusk; with the lever at the door it works by day as well. Right-click the Targeting Block up there to choose what it looks for and whom it spares.',
    draw(b) {
      const [S0, , w] = b.r.pick(STONES), W = w + '_planks', LOG = w + '_log'
      // ---- a foot of stone, a shaft of wood, a platform that sticks out
      b.box(-2, -1, -2, 2, -1, 2, S0); b.walls(-2, 0, -2, 2, 3, 2, S0); for (const [x, r] of [[-3, 3], [3, 1]] as const) b.box(x, 0, -2, x, 0, 2, S0 + '_slope', r); b.box(-2, 0, 3, 2, 0, 3, S0 + '_slope', 2); b.box(-2, 0, -3, 2, 0, -3, (x) => (x ? [S0 + '_slope', 0] : null)); b.door(0, 0, -2, w, 0); b.box(-1, 2, -2, 1, 2, -2, S0)
      b.box(-1, 4, -1, 1, 4, 1, W); b.walls(-2, 4, -2, 2, 10, 2, (x, y, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? LOG : y === 7 && (x === 0 || z === 0) ? ['glass_pane', x === 0 ? 0 : 1] : y === 4 || y === 10 ? [LOG, x === 2 || x === -2 ? 2 : 1] : W)); b.box(-3, 11, -3, 3, 11, 3, W); for (const s of [-1, 1]) for (const z of [-2, 2]) { b.put(s * 3, 10, z, LOG, 1); b.put(z, 10, s * 3, LOG, 2) }
      b.ring(-3, 12, -3, 3, 3, (x, _, z) => (Math.abs(x) === 3 && Math.abs(z) === 3 ? LOG : W + '_fence')); b.box(1, 0, 1, 1, 11, 1, 'ladder', 0)
      // ---- the room at the bottom, and the one above it
      b.chest(-1, 0, 1, NORTH, [[ammoId(1), 64], [ammoId(1), 64], [ammoId(1, 't'), 64], ['bread', 12]]); b.put(-1, 0, 0, 'craft'); b.put(0, 3, 0, 'hand_lantern', 1); b.put(-1, 5, 0, 'bed', 0); b.put(-1, 5, 1, 'bed', 4); b.put(0, 5, -1, 'shelf'); b.put(-1, 5, -1, 'barrel'); b.put(0, 9, 0, 'hand_lantern', 1)
      // ---- the switch: a lever for the day, and a sensor that knows when it is dark
      const day = b.put(1, 1, -3, 'lever', NORTH), dusk = b.put(1, 12, -2, 'sensor', UP, { what: 'dark' }), any = b.logic(0, 6, 1, 'or', {}, NORTH, UP); b.sign(2, 1, -3, NORTH, 'Guard by day too.\nAt night it always\nwatches'); b.link(day, any); b.link(dusk, any)
      // ---- the gun on its pillar, with a box of rounds behind it
      b.box(0, 12, 0, 0, 13, 0, 'steel'); const gun = mounted(b, 0, 14, 0, gunOf('Machine Gun', { mag: 'l' }), [1, 't']); b.box(0, 12, 1, 0, 13, 1, LOG); b.chest(0, 14, 1, SOUTH, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel'); const eye = b.put(0, 13, -1, 'targeting', NORTH, { range: 48, keep: 'sig' }); b.link(any, eye)
      // ---- the searchlight that follows, on a hub and a hinge of its own
      b.box(-2, 12, -2, -2, 13, -2, LOG); const foot = b.put(-2, 14, -2, 'hub', UP, { mode: 'aim', speed: 160 }), tilt = b.put(-2, 15, -3, 'hinge', pinState(NORTH, 0), { mode: 'aim', from: -70, to: 60, speed: 160 }), beam = b.put(-2, 15, -4, 'headlight', NORTH); b.put(-2, 15, -2, 'brass'); b.glue([-2, 15, -3, -2, 15, -2]); b.link(eye, [gun, foot, tilt, beam]); b.link(eye, beam, 'seen')
      const once = b.logic(0, 8, 1, 'pulse', { t: 1.2 }, NORTH, UP), bell = b.put(2, 12, 2, 'sounder', UP, { sound: 'bell', far: 96 }); b.link(eye, once, 'seen'); b.link(once, bell)
      b.box(3, 13, 3, 3, 14, 3, LOG); b.flag(3, 15, 3, EXAMPLES[(b.seed * 5 + 3) % EXAMPLES.length], 2)
    },
  },
  {
    name: 'Missile battery', group: G, text: 'The radar sees what flies or drives with somebody in it, and what is fired at you. Throw the lever in the cabin, and the four missiles turn to meet it. Only one goes at a time: the next one waits two seconds, and stays if there is nothing left to hit.',
    draw(b) {
      const paint = b.r.pick(CAMO), P = camo(b, paint, 1.3), box = b.r.pick(['forest', 'tan', 'gray', 'navy'])
      // ---- a concrete pad with a yellow edge, and a fence
      b.box(-7, -1, -7, 7, -1, 13, (x, _, z) => (z < 6 && Math.round(Math.hypot(x, z)) === 5 ? 'enamel_yellow' : 'concrete')); b.ring(-7, 0, -7, 7, 13, (x, _, z) => (Math.abs(x) < 2 && z === -7 ? null : 'steel_fence')); for (const [x, z] of [[-7, -7], [7, -7], [-7, 13], [7, 13]] as const) { b.box(x, 0, z, x, 2, z, 'steel_fence'); b.put(x, 3, z, 'lantern') } b.post(2, 0, -8, NORTH, 'Keep out')
      // ---- the launcher: a turntable, a fork, and a beam that carries four missiles
      b.put(0, 0, 0, 'hub', UP, { mode: 'aim', speed: 70 }); b.box(-1, 1, -1, 1, 1, 3, (x, y, z) => (Math.abs(x) + Math.abs(z - 1) < 3 ? 'steel' : P(x, y, z))); for (const s of [-1, 1]) b.box(s, 2, 3, s, 3, 3, 'riveted'); b.box(0, 2, 3, 0, 3, 3, 'steel'); const foot = [0, 0, 0] as At, tilt = b.put(0, 3, 2, 'hinge', pinState(NORTH, 0), { mode: 'aim', from: 0, to: 78, speed: 60 }); b.glue([-1, 1, -1, 1, 1, 3], [-1, 2, 3, 1, 3, 3], [0, 3, 2, 0, 3, 2])
      b.box(0, 3, -3, 0, 4, 1, (x, y, z) => (z === 1 ? 'steel' : P(x, y, z))); const m = round(1, 'b', { drive: 'r', guide: 'd', fuse: 'n' }), tubes = ([[-1, 3, WEST], [1, 3, EAST], [-1, 4, WEST], [1, 4, EAST]] as const).map(([x, y, v]) => rack(b, x, y, -1, v, [m], { nose: '5' })); b.glue([-1, 3, -3, 1, 4, 1])
      // ---- the radar on its mast, with current from a generator at its foot
      b.box(-5, 0, 10, -5, 7, 10, 'power_cable'); for (const [x, z] of [[-6, 10], [-4, 10], [-5, 9], [-5, 11]]) b.box(x, 0, z, x, 6, z, 'steel_fence'); b.box(-6, 7, 9, -4, 7, 11, (x, _, z) => (x === -5 && z === 10 ? null : 'steel_slab')); const dish = b.put(-5, 8, 10, 'radar', UP); b.box(-5, 0, 11, -5, 0, 11, 'power_cable'); b.battery(-5, 0, 12); b.put(-4, 0, 12, 'power_cable'); b.put(-3, 0, 12, 'generator', 1); b.put(-2, 0, 12, 'combustion_engine', 1); b.tank(-1, 0, 12)
      const eye = b.put(-5, 6, 8, 'targeting', NORTH, { range: 160, mobs: false, craft: true, shells: true, keep: 'sig' })
      // ---- the cabin: a container with a wall of screens
      const X = `enamel_${box}`; b.box(1, 0, 8, 6, 3, 12, (x, y, z) => { const edge = +(x === 1 || x === 6) + +(z === 8 || z === 12) + +(y === 0 || y === 3); return edge ? (y === 0 ? 'steel' : edge > 1 ? 'riveted' : X) : 'air' }); b.box(2, 0, 9, 5, 0, 11, 'grate'); b.door(1, 1, 10, 'steel', 1); b.put(3, 2, 8, 'glass_pane'); b.put(4, 2, 8, 'glass_pane')
      b.box(3, 1, 11, 5, 2, 11, 'screen', 2); b.link(dish, [3, 1, 11]); b.put(4, 1, 9, 'seat', 0); const arm = b.put(2, 2, 11, 'lever', NORTH), way = b.put(2, 1, 11, 'gauge', NORTH, { label: 'Which way' }), near = b.put(5, 2, 9, 'gauge', WEST, { look: 'bar', label: 'How near' }); b.sign(2, 2, 9, SOUTH, 'Lever: armed'); b.link(dish, way, 'way'); b.link(dish, near); b.link(arm, eye); b.chest(5, 1, 9, WEST, [[m, 16], [round(1, 'g'), 16], ['tool:wrench', 1]], 'barrel')
      // ---- alarm: a siren and a red light that goes round, while it is armed and sees something
      const alarm = b.logic(6, 4, 12, 'and', {}, UP, NORTH), siren = b.put(1, 4, 12, 'sounder', UP, { sound: 'siren', far: 128 }), spin = b.put(3, 4, 10, 'hub', UP, { speed: 60 }), glow = b.put(3, 5, 10, 'headlight', NORTH | RED); b.link(arm, alarm); b.link(dish, alarm, 'seen'); b.link(alarm, [siren, spin, glow])
      // ---- one after the other: the next goes when the one before is gone, a while has passed, and there still is something to hit
      b.link(eye, [foot, tilt, tubes[0]]); for (let i = 1; i < 4; i++) { const next = b.logic(6 - i, 4, 9, 'and', {}, UP, NORTH), wait = b.logic(6 - i, 4, 11, 'delay', { t: 2 }, UP, NORTH); b.link(tubes[i - 1], wait, 'empty'); b.link(wait, next); b.link(eye, next, 'fire'); b.link(next, tubes[i]) }
    },
  },
]
