import { COLORS, example } from '../../content/flags'
import type { At, Preset } from './bench'

// Things that float. All of them face −z, and the water stands at y 0: whatever is drawn below that takes its place.
const UP = 2, DOWN = 3, EAST = 0, WEST = 1, SOUTH = 4, NORTH = 5, RED = 32, BLUE = 48
const SMART: [string, string][] = [['white', 'navy'], ['cream', 'maroon'], ['white', 'red'], ['sky', 'white'], ['yellow', 'charcoal'], ['seafoam', 'cream']]
/** Hull, bottom, trim, and the band around the funnel. */
const LINER: [string, string, string, string][] = [['black', 'maroon', 'white', 'enamel_red'], ['navy', 'red', 'cream', 'enamel_yellow'], ['forest', 'brown', 'cream', 'enamel_orange'], ['white', 'teal', 'sky', 'enamel_navy']]
/** The color of cloth closest to a paint. */
const C16 = (k: string) => { const q = k.replace('enamel_', ''), i = COLORS.findIndex((c) => c.key === q); return i < 0 ? ({ navy: 12, forest: 9, maroon: 5 } as Record<string, number>)[q] ?? 5 : i }

export const BOATS: Preset[] = [
  {
    name: 'Motorboat', group: 'Working vehicles', text: 'Two engines and one propeller. The searchlight turns with the helm. 1 lamps, 2 searchlight, 3 lets the anchor down, 4 weighs it, the left mouse button sounds the horn.',
    draw(b) {
      const [e, t] = b.r.pick(SMART), E = `enamel_${e}`, T = `enamel_${t}`, W = b.r.pick(['walnut', 'maple', 'cherry']) + '_planks', roof = 'wool_' + (t === 'charcoal' ? 'gray' : t === 'red' || t === 'maroon' ? 'red' : t === 'navy' ? 'blue' : 'silver')
      // the hull: a flat bottom with slanting sides, a high bow, and a sweep down to the cockpit
      b.box(-1, -1, 1, 1, -1, 10, 'aluminum'); for (const s of [-1, 0, 1]) b.put(s, -1, 0, T + '_slope', 4); for (const s of [-1, 1]) { b.box(s * 2, -1, 2, s * 2, -1, 10, T + '_slope', (s < 0 ? 3 : 1) | 4); b.put(s * 2, -1, 1, T + '_slope', 4) }
      for (const y of [0, 1]) { b.put(0, y, -1, E); for (const s of [-1, 1]) { b.put(s, y, 0, E); b.box(s * 2, y, 1, s * 2, y, y ? 4 : 10, E) } } b.put(0, 1, -2, E + '_slope', 4)
      for (const s of [-1, 1]) { b.put(s * 2, 1, 5, E + '_slope', 2); b.box(s * 2, 1, 6, s * 2, 1, 10, T + '_slab') } b.box(-1, 0, 10, 1, 0, 10, E); b.box(-1, 1, 10, 1, 1, 10, T + '_slab')
      // a deck to lie on, with a cabin for two underneath
      b.box(0, 1, 0, 0, 1, 0, W); b.box(-1, 1, 1, 1, 1, 3, W + '_slab', 1); for (const x of [-1, 0, 1]) b.put(x, 2, 2, x ? 'rug_white' : 'rug_red'); b.put(1, 0, 3, 'bed', 2); b.put(1, 0, 2, 'bed', 6); b.put(-1, 0, 3, 'shelf'); b.put(0, 0, 3, 'rug_white')
      // the helm on top of the engines, a windscreen, a roof against the sun
      for (const s of [-1, 1]) { b.put(s, 0, 4, W); b.put(s, 1, 4, W); b.put(s, 0, 5, 'grate'); b.put(s, 0, 6, 'combustion_engine', 2); b.put(s * 2, 2, 4, 'glass_pane'); b.put(s, 2, 4, 'glass_pane'); for (const z of [5, 8]) b.box(s * 2, 2, z, s * 2, 3, z, 'steel_fence') } b.put(0, 2, 4, 'glass_pane'); b.box(-2, 4, 5, 2, 4, 8, roof + '_slab')
      b.put(1, 1, 5, 'helm', 2, { name: 'Motorboat' }); const seat = b.put(1, 1, 6, 'seat', 2, { role: 'driver' }), dial = b.put(-1, 1, 5, 'gauge', SOUTH, { look: 'number', label: 'Water below' }); b.put(-1, 1, 6, 'seat', 2, { role: 'passenger' })
      // the stern: a bench over the tank and the pump that keeps the bilge dry
      for (const s of [-1, 1]) b.put(s, 0, 9, 'seat', 2, { role: 'passenger' }); b.tank(-1, 0, 7); b.chest(1, 0, 7, WEST, [['bread', 4], ['apple', 6], ['tool:wrench', 1], ['torch', 8]]); b.put(0, 0, 9, 'pump', DOWN); for (const s of [-1, 0, 1]) b.put(s, 0, 8, 'rug_white')
      b.put(0, -1, 10, 'hub', SOUTH, { speed: 360 }); b.put(0, -1, 11, 'brass'); for (const [x, y] of [[-1, -1], [1, -1], [0, 0], [0, -2]] as const) b.put(x, y, 11, 'brass_slab', 4); b.glue([-1, -2, 11, 1, 0, 11])
      // lamps, a searchlight on a turning foot, the anchor on its winch
      const stern = b.put(0, 2, 10, 'headlight', SOUTH), side = [b.put(-1, 1, -1, 'headlight', NORTH | RED), b.put(1, 1, -1, 'headlight', NORTH | BLUE)], foot = b.put(0, 2, 0, 'hub', UP, { mode: 'set', to: -50, speed: 120 }), eye = b.put(0, 3, 0, 'headlight', NORTH), anchor = b.put(0, 0, -2, 'winch', DOWN, { most: 32, speed: 4, free: 'no' }), horn = b.put(-1, 2, 1, 'sounder', NORTH, { note: 8 })
      // what the keys do, in the point of the bow behind the beds
      const lit = b.logic(-1, 0, 1, 'toggle', {}, DOWN, NORTH), beam = b.logic(1, 0, 1, 'toggle', {}, DOWN, NORTH), wind = b.logic(0, 0, 1, 'sub', {}, DOWN, NORTH), deep = b.put(0, -2, 5, 'sensor', DOWN, { what: 'ahead', mode: 'value', range: 24 })
      b.link(seat, foot, 'steer'); b.link(seat, lit, '1'); b.link(lit, [stern, ...side]); b.link(seat, beam, '2'); b.link(beam, eye); b.link(seat, wind, '3'); b.link(seat, wind, '4', 'b'); b.link(wind, anchor); b.link(seat, anchor, '3', 'grab'); b.link(seat, anchor, '4', 'drop'); b.link(seat, horn, 'fire'); b.link(deep, dial)
    },
  },
  {
    name: 'Steamship', group: 'Working vehicles', text: 'Three steam engines turn the paddle wheels. Doors in the bulkheads keep water in one room, and a pump in each room gets it out again. In the wheelhouse: 1 bell, 2 lamps, 3 lowers the lifeboats, 4 raises them, 5 drops the anchor, 6 weighs it, 7 searchlight, the left mouse button blows the whistle.',
    draw(b) {
      const [h, u, t, k] = b.r.pick(LINER), H = `enamel_${h}`, U = `enamel_${u}`, T = `enamel_${t}`, W = b.r.pick(['oak', 'maple', 'birch']) + '_planks', D = 'walnut_planks', name = b.r.pick(['Morning Star', 'Queen of Bricks', 'Blue Heron', 'Old Faithful', 'Northern Light', 'Lady Walnut']), END = 40
      // ---- the hull: how wide it is at every height, with a sharp bow and a round stern
      const wide = (z: number, y: number) => { const a = z - (1 - y) * 0.6, c = END - z - (1 - y) * 0.5; return a < 0 || c < 0 ? -1 : Math.min(Math.floor(Math.sqrt(a * 3.2)), 2 + Math.floor(c), y === -4 ? 4 : 5) }, has = (x: number, y: number, z: number) => y >= -4 && Math.abs(x) <= wide(z, y), rim = (x: number, y: number, z: number) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => !has(x + i, y, z + j))) // corners as well, or the plates would only touch at their edges
      b.box(-5, -4, 0, 5, 1, END, (x, y, z) => { if (!has(x, y, z)) return null; const shell = y === -4 || rim(x, y, z) || !has(x, y - 1, z); return y === 1 ? (shell && rim(x, y, z) ? H : W) : shell ? (y < 0 ? U : H) : y === -3 ? D : 'air' })
      b.box(0, -4, 39, 0, -2, 39, D); b.box(0, -4, 40, 0, -2, 40, 'flap', 4)
      for (const z of [8, 15, 26, 33]) b.box(-4, -2, z, 4, 0, z, (x, y) => (rim(x, y, z) || !has(x, y, z) || !has(x, y - 1, z) ? null : 'aluminum')); for (const z of [8, 15, 26, 33]) b.door(0, -2, z, 'steel', 0)
      // a high bow, rails, a bowsprit with a figurehead
      b.box(-5, 2, 0, 5, 3, END, (x, y, z) => (!has(x, 1, z) || !rim(x, 1, z) ? null : z < 7 ? (y === 2 ? H : z < 4 ? [T + '_slab', 0] : null) : z > 37 ? (y === 2 ? H : [T + '_slab', 0]) : y === 2 && (z < 16 || z > 24) ? T + '_fence' : null))
      b.box(0, 3, -2, 0, 3, 1, 'walnut_log', 2); b.put(0, 3, -3, 'gold'); b.put(0, 2, -2, 'walnut_planks_stairs', 4)
      // ---- paddle wheels in their boxes, turned by a shaft right under the deck
      for (const s of [-1, 1]) {
        b.put(s * 5, 0, 20, 'hub', s < 0 ? WEST : EAST); for (const x of [6, 7]) for (let y = -3; y <= 3; y++) for (let z = -3; z <= 3; z++) { const d = Math.hypot(y, z); if (d < 0.5) b.put(s * x, y, 20 + z, 'walnut_log', 1); else if ((d === 3 || (Math.abs(y) === 2 && Math.abs(z) === 2))) b.put(s * x, y, 20 + z, 'enamel_red_slab', Math.abs(y) > Math.abs(z) ? 2 : 0); else if (Math.abs(y * z) === 2) b.put(s * x, y, 20 + z, 'grate_pane', 1); else if (!y || !z) b.put(s * x, y, 20 + z, 'walnut_log', y ? 0 : 2) }
        b.glue([s * 6, -3, 17, s * 7, 1, 23], [s * 6, 2, 17, s * 7, 2, 23], [s * 6, 3, 18, s * 7, 3, 22])
        for (let y = 1; y <= 4; y++) for (let z = -4; z <= 4; z++) { const d = Math.hypot(y, z); if (d > 4.9) continue; const edge = d > 3.7; if (edge) { b.put(s * 6, y, 20 + z, T); b.put(s * 7, y, 20 + z, T) } b.put(s * 8, y, 20 + z, edge ? T : d < 1.2 ? 'brass' : (Math.round(Math.atan2(y, z) * 4) & 1) === 0 ? 'grate_pane' : H, edge || d < 1.2 || (Math.round(Math.atan2(y, z) * 4) & 1) !== 0 ? 0 : 1) }
        b.box(s * 5, 2, 16, s * 5, 2, 24, H); b.box(s * 5, 3, 17, s * 5, 3, 23, H); b.sign(s * 9, 4, 20, s < 0 ? WEST : EAST, name)
      }
      b.box(-4, 0, 20, 4, 0, 20, 'shaft', 0); b.put(0, 0, 20, 'gearbox'); b.put(0, -1, 20, 'shaft', 1); for (const z of [19, 20, 21]) { b.put(0, -2, z, 'steam_engine', 3); b.chest(1, -2, z, EAST, [['coal', 64], ['coal', 64]]) }
      // ---- engine room: a generator charges the battery, a gauge shows how full it is, a red cable leads to the alarm
      b.put(0, -2, 22, 'generator', 2); b.put(0, -2, 23, 'power_cable'); b.put(-1, -2, 23, 'power_cable'); b.battery(-2, -2, 23, 0.8); b.put(-3, -2, 23, 'pump', DOWN); const charge = b.put(-2, -1, 23, 'sensor', UP, { what: 'fill', mode: 'value' }), level = b.put(-3, -1, 25, 'gauge', NORTH, { look: 'bar', label: 'Battery' }); b.link(charge, level); b.sign(-2, -1, 25, NORTH, 'Battery of the pumps')
      const wet = b.put(3, -2, 25, 'sensor', UP, { what: 'water' }), red = b.put(3, 0, 25, 'sounder', NORTH, { sound: 'bell' }); b.cable('red', SOUTH, [3, -1, 25]); b.put(4, -2, 17, 'craft'); b.chest(4, -2, 18, WEST, [['tool:wrench', 1], ['iron_ingot', 32], ['coal', 64]]); b.put(4, -2, 22, 'barrel'); b.put(4, -2, 23, 'barrel'); b.put(4, -1, 23, 'barrel'); b.box(-4, -2, 17, -4, -1, 19, 'coal_block'); b.put(-4, -2, 20, 'coal_block'); b.sign(2, -1, 25, NORTH, 'Water in here rings the bell')
      // the other rooms: a pump with a battery of its own in each, so that they work when the fire is out
      const dry = (x: number, z: number, d: number) => { b.battery(x, -2, z); b.put(x + d, -2, z, 'pump', DOWN) }; dry(-3, 14, 1); dry(2, 7, -1); dry(4, 32, -1); dry(3, 34, -1)
      for (const s of [-1, 1]) { b.put(s * 4, -2, 9, 'bed', 0); b.put(s * 4, -2, 10, 'bed', 4); b.put(s * 4, -2, 11, 'chest', s < 0 ? 3 : 1); b.put(s * 3, -2, 9, 'rug_red'); b.put(s * 3, -2, 10, 'rug_red') } b.put(-4, -2, 12, 'bed_blue', 0); b.put(-4, -2, 13, 'bed_blue', 4); b.put(3, -2, 12, 'craft'); b.put(4, -2, 12, 'shelf'); b.put(4, -2, 13, 'barrel'); b.sign(-1, -1, 9, SOUTH, 'Crew')
      for (const [x, y, z, key] of [[-1, -2, 7, 'crate'], [-2, -2, 7, 'crate'], [-2, -1, 7, 'crate'], [-2, -2, 6, 'barrel'], [2, -2, 6, 'barrel']] as const) b.put(x, y, z, key)
      for (const [x, y, z, key] of [[-4, -2, 27, 'crate'], [-4, -1, 27, 'crate'], [-3, -2, 27, 'crate'], [-4, -2, 28, 'hay'], [-4, -1, 28, 'hay'], [-4, -2, 29, 'barrel'], [-4, -2, 30, 'barrel'], [-3, -2, 30, 'barrel'], [3, -2, 27, 'coal_block'], [4, -2, 27, 'coal_block'], [4, -1, 27, 'coal_block'], [4, -2, 28, 'coal_block'], [-4, -2, 32, 'crate'], [-3, -2, 32, 'crate'], [-4, -1, 32, 'crate']] as const) b.put(x, y, z, key); b.chest(4, -2, 30, WEST, [['wheat', 64], ['oak_log', 64], ['iron_ingot', 48]]); b.sign(-1, -1, 27, SOUTH, 'Cargo')
      b.put(-3, -2, 34, 'craft'); b.put(-3, -2, 35, 'loom'); b.put(3, -2, 35, 'shelf'); b.chest(-2, -2, 37, NORTH, [['torch', 32], ['chain', 16], ['rubber', 8]]); b.put(2, -2, 37, 'barrel'); b.sign(-1, -1, 34, SOUTH, 'Workshop')
      // ---- the deckhouse: saloon, galley, cabin
      b.walls(-3, 2, 11, 3, 4, 31, (x, y, z) => (y === 3 && (Math.abs(x) === 3 ? z % 2 === 0 && z < 31 && z > 11 : Math.abs(x) === 2) ? ['glass_pane', Math.abs(x) === 3 ? 1 : 0] : y === 2 && Math.abs(x) === 3 ? D : T)); b.box(-4, 5, 11, 4, 5, 32, (x, _, z) => (Math.abs(x) === 4 || z === 11 || z === 32 ? T : Math.abs(x) === 3 || z > 30 ? W : [W + '_slab', 1])); for (const z of [13, 16, 20, 24, 28, 31]) for (const s of [-1, 1]) b.put(s * 4, 4, z, T + '_stairs', (s < 0 ? 3 : 1) | 4)
      for (const z of [19, 25]) b.box(-2, 2, z, 2, 4, z, D); b.door(0, 2, 11, 'walnut', 0); b.door(0, 2, 19, 'walnut', 0); b.door(0, 2, 25, 'walnut', 0); b.door(0, 2, 31, 'walnut', 2)
      for (let z = 12; z <= 18; z++) b.put(0, 2, z, 'rug_red'); const table = (x: number, z: number) => { b.put(x, 2, z, 'walnut_planks_fence'); b.put(x, 3, z, 'walnut_planks_slab', 0); b.put(x, 2, z - 1, 'seat', 0, { role: 'passenger' }); b.put(x, 2, z + 1, 'seat', 2, { role: 'passenger' }) }; table(-2, 13); table(2, 17)
      b.put(2, 2, 12, 'shelf'); b.put(1, 2, 12, 'pot', 1); b.put(-2, 2, 18, 'pot', 3); b.put(-1, 2, 18, 'barrel')
      // ladders: from the crew's room and the engine room into the saloon, from the galley to the upper deck
      b.box(2, -2, 14, 2, 1, 14, 'ladder', 2); b.box(-2, -2, 16, -2, 1, 16, 'ladder', 0); b.box(2, 2, 22, 2, 5, 22, 'ladder', 1)
      b.put(-2, 2, 20, 'furnace', 3); b.put(-2, 2, 21, 'craft'); b.chest(-2, 2, 22, EAST, [['bread', 16], ['apple', 16], ['wheat', 32]]); b.put(-2, 2, 23, 'barrel'); b.put(-2, 2, 24, 'barrel'); b.put(-2, 3, 24, 'pot', 2); b.put(2, 2, 24, 'shelf')
      b.put(2, 2, 27, 'bed_blue', 0); b.put(2, 2, 28, 'bed_blue', 4); b.put(-2, 2, 27, 'bed', 0); b.put(-2, 2, 28, 'bed', 4); b.put(-2, 2, 26, 'shelf'); b.chest(2, 2, 26, WEST); b.put(2, 2, 30, 'seat', 3, { role: 'passenger' }); b.put(-2, 2, 30, 'craft'); for (const x of [-1, 0, 1]) for (const z of [27, 28, 29]) b.put(x, 2, z, 'rug_blue')
      // ---- upper deck: rails, benches, a wheelhouse, the funnel
      b.box(-4, 6, 11, 4, 6, 32, (x, _, z) => ((Math.abs(x) === 4 && (z < 26 || z === 32)) || z === 11 || (z === 32 && x) ? T + '_fence' : null)); for (const z of [24, 26, 28]) for (const s of [-1, 1]) b.put(s, 6, z, 'seat', s < 0 ? 1 : 3, { role: 'passenger' })
      for (let i = 0; i < 4; i++) for (const x of [-1, 0, 1]) b.put(x, 2 + i, 36 - i, W + '_stairs', 2); b.put(0, 6, 32, 'air')
      b.box(-1, 2, 33, 1, 4, 33, (x, y) => (x ? (y < 4 ? W : null) : null))
      b.walls(-3, 6, 12, 3, 8, 17, (x, y, z) => (y === 7 && z < 17 && !(Math.abs(x) === 3 && z === 12) ? ['glass_pane', Math.abs(x) === 3 ? 1 : 0] : y === 6 ? D : T)); b.box(-4, 9, 11, 4, 9, 18, (x, _, z) => (Math.abs(x) === 4 || z === 11 || z === 18 ? [H + '_slab', 0] : [T + '_slab', 0])); b.door(0, 6, 17, 'walnut', 2); b.box(-2, 6, 13, 2, 6, 16, (x, _, z) => (z > 14 ? 'rug_blue' : null))
      b.walls(-1, 6, 20, 1, 12, 22, (_, y) => (y > 10 ? 'enamel_black' : y === 9 || y === 8 ? (k as string) : U)); b.put(0, 6, 21, 'steel')
      b.put(0, 6, 13, 'helm', 2, { name }); const seat = b.put(0, 6, 14, 'seat', 2, { role: 'driver' }); b.put(-2, 6, 15, 'seat', 2, { role: 'passenger' }); b.put(2, 6, 14, 'craft')
      const speed = b.put(3, 10, 14, 'sensor', UP, { what: 'speed', mode: 'value' }), fast = b.put(-1, 6, 13, 'gauge', SOUTH, { look: 'number', label: 'Speed' }), way = b.put(-3, 10, 14, 'sensor', UP, { what: 'heading', mode: 'value' }), rose = b.put(1, 6, 13, 'gauge', SOUTH, { label: 'Heading' }), flood = b.put(2, 6, 13, 'gauge', SOUTH, { look: 'number', label: 'Water aboard' }), much = b.put(-3, 10, 16, 'sensor', UP, { what: 'water', mode: 'value' }); b.link(speed, fast); b.link(way, rose); b.link(much, flood)
      b.sign(-1, 8, 13, SOUTH, '1 bell  2 lamps\n3 4 lifeboats\nClick whistle'); b.sign(1, 8, 13, SOUTH, '5 6 anchor\n7 searchlight\n8 let boats go')
      // ---- lamps in the deck that light the rooms below and above, others that come on at dusk, masts, flags
      for (const z of [6, 10, 13, 17, 23, 29, 36]) b.put(0, 1, z, 'lamp'); const lamps = [[0, 5, 14], [0, 5, 21], [0, 5, 28], [0, 9, 15]].map(([x, y, z]) => b.put(x, y, z, 'lamp_off'))
      for (const [z, top] of [[8, 13], [34, 11]] as const) { b.box(0, 2, z, 0, top - 3, z, 'walnut_log'); b.box(0, top - 2, z, 0, top, z, 'walnut_planks_fence') } b.box(-1, 9, 7, 1, 9, 9, (x, _, z) => (x || z !== 8 ? [D + '_slab', 1] : null)); b.box(-1, 10, 7, 1, 10, 9, (x, _, z) => (x || z !== 8 ? D + '_fence' : null)); b.box(0, 2, 9, 0, 9, 9, 'ladder', 0); b.flag(0, 14, 8, example(false, 1, C16(k as string), [['wedge', 0]]), 4); b.flag(0, 4, 40, example(false, 2, C16(h), [['mid', 0], ['disc', C16(k as string)]], [7, 0]), 4); b.put(0, 3, 40, T)
      const ahead = b.put(0, 11, 11, 'headlight', NORTH), foot = b.put(0, 10, 11, 'hub', UP, { mode: 'set', to: -60, speed: 90 }), mast = b.put(0, 8, 7, 'headlight', NORTH), stern = b.put(0, 2, 41, 'headlight', SOUTH), port = b.put(-4, 10, 11, 'headlight', NORTH | RED), star = b.put(4, 10, 11, 'headlight', NORTH | BLUE); b.link(seat, foot, 'steer')
      // ---- lifeboats, each hanging on two winches
      const falls: At[] = []; for (const s of [-1, 1]) for (const z of [26, 31]) { b.battery(s * 4, 6, z); b.box(s * 4, 7, z, s * 7, 7, z, 'power_cable'); b.box(s * 4, 8, z, s * 8, 8, z, 'steel_slab', 0); falls.push(b.put(s * 8, 7, z, 'winch', DOWN, { most: 12, speed: 1.5, out: 1.1 })) }
      for (const s of [-1, 1]) b.shifted(s * 8, 4, 26, (c) => {
        c.box(-1, 0, 0, 1, 0, 5, 'maple_planks'); c.walls(-1, 1, 0, 1, 1, 5, (x, _, z) => (z === 0 && x ? ['enamel_white_slope', 0] : 'enamel_white')); c.put(0, 1, 1, 'helm', 2, { name: 'Lifeboat' }); c.put(0, 1, 2, 'seat', 2, { role: 'driver' }); c.put(0, 1, 3, 'seat', 2, { role: 'passenger' }); c.put(0, 1, 4, 'combustion_engine', 2)
        c.put(0, 0, 5, 'hub', SOUTH); c.put(0, 0, 6, 'brass'); for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) c.put(x, y, 6, 'brass_slab', 4); c.glue([-1, -1, 6, 1, 1, 6])
      })
      // ---- the anchor, and what the keys do: on the back wall of the wheelhouse
      b.battery(0, 2, 1); b.put(0, 2, 0, 'power_cable'); const anchor = b.put(0, 2, -1, 'winch', DOWN, { most: 40, speed: 4, free: 'no' }), whistle = b.put(0, 10, 19, 'sounder', NORTH, { sound: 'whistle', far: 160 }), bell = b.put(0, 5, 7, 'sounder', NORTH, { sound: 'bell', far: 96 })
      const lit = b.logic(-2, 8, 16, 'toggle', {}, NORTH, UP), both = b.logic(-1, 8, 16, 'xor', {}, NORTH, UP), boats = b.logic(1, 8, 16, 'sub', {}, NORTH, UP), chain = b.logic(2, 8, 16, 'sub', {}, NORTH, UP), beam = b.logic(2, 7, 16, 'toggle', {}, NORTH, UP), dusk = b.put(3, 10, 16, 'sensor', UP, { what: 'dark' })
      b.link(seat, whistle, 'fire'); b.link(seat, bell, '1'); b.link(seat, lit, '2'); b.link(lit, both); b.link(dusk, both); b.link(both, [...lamps, mast, stern, port, star]); b.link(seat, boats, '3'); b.link(seat, boats, '4', 'b'); b.link(boats, falls); for (const f of falls) b.link(seat, f, '8', 'drop')
      b.link(seat, chain, '5'); b.link(seat, chain, '6', 'b'); b.link(chain, anchor); b.link(seat, anchor, '5', 'grab'); b.link(seat, anchor, '6', 'drop'); b.link(seat, beam, '7'); b.link(beam, ahead); void wet; void red
    },
  },
]
