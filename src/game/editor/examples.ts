import { pinState } from '../../content/blocks'
import { shellId, type Shell } from '../../weapons/design'
import { ammoId, gunId, GUNS, type Gun } from '../../weapons/guns'
import type { At, Bench, Preset } from './bench'
import { dye } from './flyers'

// One small working thing for each page of the handbook. They stand on flat ground, seen from −z, and vehicles face −z.
const EAST = 0, WEST = 1, UP = 2, DOWN = 3, SOUTH = 4, NORTH = 5
const G = 'Examples' as const
/** Current from a full battery at one place to a motor at another, by cable. */
function current(b: Bench, bat: At, motor: At, rot: number) { b.battery(...bat); b.put(...motor, 'motor', rot); const [x, y, z] = bat, d = Math.sign(motor[0] - x); for (let i = x + d; i !== motor[0]; i += d) b.put(i, y, z, 'power_cable') }
/** A machine that makes something, with a motor on a full battery, a chest to put things into and one for what comes out. */
function works(b: Bench, key: string, items: [string, number][]) {
  current(b, [3, 0, 0], [1, 0, 0], 1); b.put(0, 0, 0, key, 2); b.chest(-1, 0, 0, NORTH, items); b.chest(0, 0, -1, NORTH)
  b.put(0, 0, 1, 'oak_planks'); b.put(0, 1, 1, 'oak_planks'); b.sign(0, 1, 0, NORTH, 'In: left\nOut: front')
}
/** Four wheels under a floor. */
const wheels = (b: Bench, x: number, y: number, z0: number, z1: number) => { for (const z of [z0, z1]) { b.put(-x, y, z, 'wheel', 1); b.put(x, y, z, 'wheel', 3) } }

/** A shell by the parts that matter. */
export const round = (size: 0 | 1 | 2, fill: Shell['fill'], o: Partial<Shell> = {}) => shellId({ size, fill, fuse: 'i', at: 0, drive: 'n', guide: 'n', ...o })
/** The tube of a cannon that points north, with its breech at the back. `n` rings of `wall` around a hole of one block, and one more around the breech, which holds it all together. */
export function gunTube(b: Bench, x: number, y: number, z: number, n: number, wall: string | ((ring: number) => string)) { b.put(x, y, z, 'breech', NORTH); for (let i = 0; i <= n; i++) { const w = typeof wall === 'string' ? wall : wall(i); for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) b.put(x + u, y + v, z - i, w) } }

const gunOf = (n: string): Gun => GUNS.find((g) => g[0] === n)![1]

export const EXAMPLES: Preset[] = [
  // ------------------------------------------------------------ weapons
  { id: 'ex_breech', name: 'A cannon on a turntable', group: G, text: 'Sit down in the gunner\'s seat and look where the shell should go. The hub turns the platform, the hinge raises the barrel, and a click fires.', draw(b) {
    b.box(-2, 0, -2, 2, 0, 2, (x, _y, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? 'stone_brick_slab' : 'stone_brick')); b.put(0, 0, 0, 'hub', UP, { mode: 'aim', speed: 60 })
    b.box(-2, 1, -1, 2, 1, 3, 'oak_planks'); b.box(0, 2, 3, 0, 3, 3, 'steel'); b.put(0, 3, 2, 'hinge', pinState(NORTH, 0), { mode: 'aim', from: 0, to: 45, speed: 45 }); b.put(2, 2, 2, 'seat', 2, { role: 'gunner' })
    gunTube(b, 0, 3, 1, 5, (i) => (i === 5 ? 'brass' : 'steel')); b.chest(-1, 3, 1, WEST, [[round(1, 'b'), 16], ['blast_powder', 64], ['blast_powder', 32]], 'barrel')
    b.glue([-2, 1, -1, 2, 1, 3], [0, 2, 3, 0, 3, 3], [0, 3, 2, 0, 3, 2], [2, 2, 2, 2, 2, 2]); b.glue([-1, 2, -4, 1, 4, 1])
  } },
  { id: 'ex_shell', name: 'A charge and a lever', group: G, text: 'A shell stands in front of a wall. Step back, and throw the lever. Behind the wall lies a mine: do not go there.', draw(b) {
    b.box(-4, 0, -1, 4, 3, -1, (x, y) => (y === 3 && x & 1 ? null : 'cobble')); const s = b.put(0, 0, 0, 'shell', UP); b.note(s, { shell: round(1, 'b') }); b.box(-1, 0, 8, 1, 1, 8, 'stone_brick'); b.link(b.put(0, 0, 9, 'lever', UP), s)
    b.note(b.put(0, 0, -10, 'shell', UP), { shell: round(1, 'b', { fuse: 'n' }) })
  } },
  { id: 'ex_hardpoint', name: 'A rack with rockets', group: G, text: 'The button lets one rocket go, the lever all of them. They fly into the planks over there.', draw(b) {
    for (const x of [-1, 2]) b.box(x, 0, 0, x, 2, 0, 'steel'); b.box(-1, 3, 0, 2, 3, 0, 'steel'); const l = [0, 1].map((x) => { const h = b.put(x, 2, 0, 'hardpoint', DOWN); b.note(h, { items: Array.from({ length: 4 }, () => [round(0, 'b', { drive: 'r' }), 1]) }); return h })
    b.box(-3, 0, 5, 3, 0, 5, 'stone_brick'); b.link(b.put(-1, 1, 5, 'button', UP), l); b.link(b.put(2, 1, 5, 'lever', UP), l, '', 'all'); b.box(-3, 0, -24, 4, 5, -24, 'oak_planks')
  } },
  { id: 'ex_weapon_bench', name: 'A corner for making shells', group: G, text: 'Take what you need out of the barrels, and choose what to make at the bench.', draw(b) {
    b.box(-2, 0, -1, 2, 2, -1, 'stone_brick'); b.put(0, 0, 0, 'weapon_bench', 1); b.chest(-1, 0, 0, SOUTH, [['plate', 64], ['blast_powder', 64], ['steel', 32], ['gear', 32], ['circuit', 32], ['aluminum_ingot', 32], ['copper_ingot', 32]], 'barrel'); b.chest(1, 0, 0, SOUTH, [['ember_dust', 32], ['charcoal', 32], ['sulfur', 32], ['iron_nugget', 64], ['azurite', 16]], 'barrel'); b.put(0, 2, 0, 'lantern')
  } },
  { id: 'ex_guns', name: 'A shooting range', group: G, text: 'One of each gun lies in the barrel on the left, and rounds in the one on the right. The rings stand 10, 20 and 35 blocks away.', draw(b) {
    b.box(-4, 0, 0, 4, 0, 0, 'oak_planks'); b.box(-4, 1, 0, 4, 1, 0, 'oak_planks_slab'); b.box(-5, 0, 0, -5, 3, 0, 'oak_log'); b.box(5, 0, 0, 5, 3, 0, 'oak_log'); b.box(-5, 4, -1, 5, 4, 2, (x) => (x & 1 ? 'wool_red' : 'wool_silver')); b.box(-5, 0, 2, -5, 3, 2, 'oak_log'); b.box(5, 0, 2, 5, 3, 2, 'oak_log')
    b.chest(-4, 0, 1, SOUTH, GUNS.map(([, g]) => [gunId(g), 1] as [string, number]), 'barrel'); b.chest(4, 0, 1, SOUTH, [...[0, 1, 2, 3].flatMap((c) => [[ammoId(c as 0), 64], [ammoId(c as 0), 64]] as [string, number][]), [ammoId(1, 't'), 64], [ammoId(1, 'p'), 64], [ammoId(1, 'f'), 64], [round(0, 'b', { drive: 'r' }), 16], [round(0, 'r', { fuse: 't', at: 3 }), 16]], 'barrel')
    for (const [x, z] of [[-3, -10], [0, -20], [3, -35]]) { b.box(x - 2, 0, z - 1, x + 2, 5, z - 1, 'dirt'); b.box(x - 1, 1, z, x + 1, 3, z, (u, y) => (u === x && y === 2 ? 'wool_yellow' : 'wool_red')); b.box(x - 1, 0, z, x + 1, 0, z, 'stone_brick') }
  } },
  { id: 'ex_gun_mount', name: 'A gun on a wall', group: G, text: 'Sit down behind it, look where it should shoot, and hold the left mouse button. The right one brings the view closer. The barrel under it is full of rounds. The button fires it, too.', draw(b) {
    b.box(-2, 0, -1, 2, 0, 0, 'stone_brick'); b.box(-2, 1, -1, 2, 1, -1, (x) => (x & 1 ? 'stone_brick' : 'stone_brick_slab')); b.box(-2, 0, 1, 2, 0, 2, 'stone_brick'); b.chest(0, 1, 0, SOUTH, [[ammoId(1, 't'), 64], [ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel'); const m = b.put(0, 2, 0, 'gun_mount', UP, { arc: '90' }); b.note(m, { items: [[gunId(gunOf('Machine Gun')), 1], [ammoId(1, 't'), 64]] }); b.box(-1, 1, 2, 1, 1, 2, 'stone_brick')
    b.put(0, 2, 2, 'seat', 2, { role: 'gunner' }); b.link(b.put(-1, 1, 0, 'button', UP), m); b.box(-6, 0, -30, 6, 3, -30, (x, y) => ((x + y) & 1 ? 'oak_planks' : 'walnut_planks'))
  } },
  { id: 'ex_targeting', name: 'A watchman of steel', group: G, text: 'The red eye looks for creatures that attack, points the gun at them and fires. Let some out of the barrel, behind the glass if you like.', draw(b) {
    b.box(-1, 0, -1, 1, 0, 1, 'stone_brick'); b.box(0, 1, 0, 0, 2, 0, 'steel'); const m = b.put(0, 3, 0, 'gun_mount', UP); b.note(m, { items: [[gunId(gunOf('Machine Gun')), 1], [ammoId(1), 64]] }); const eye = b.put(0, 2, 1, 'targeting', SOUTH, { range: 32 }); b.put(1, 2, 0, 'steel'); b.chest(1, 3, 0, SOUTH, [[ammoId(1), 64], [ammoId(1), 64], [ammoId(1), 64]], 'barrel')
    b.link(eye, m); b.chest(0, 0, 6, SOUTH, [['spawn_rotter', 16], ['spawn_rattler', 16]], 'barrel'); b.box(-2, 0, 5, 2, 2, 5, 'glass')
  } },
  // ------------------------------------------------------------ signals
  { id: 'ex_cable', name: 'A lever, a cable, a lamp', group: G, text: 'Throw the lever: the signal runs along the cable.', draw(b) { b.put(0, 0, 0, 'lever', UP); b.cable('red', DOWN, [1, 0, 0], [4, 0, 0], [4, 0, 2]); b.put(4, 0, 3, 'lamp_off') } },
  { id: 'ex_cable_bundle', name: 'Two colors through one wall', group: G, text: 'The bundle carries red and blue side by side. Each lamp listens to its own color.', draw(b) {
    b.box(-1, 0, 1, 3, 2, 1, 'brick'); b.box(1, 0, 0, 1, 0, 2, 'cable_bundle')
    b.put(-1, 0, 0, 'lever', UP); b.cable('red', DOWN, [0, 0, 0]); b.put(3, 0, 0, 'lever', UP); b.cable('blue', DOWN, [2, 0, 0])
    b.cable('red', DOWN, [0, 0, 2]); b.put(-1, 0, 2, 'lamp_off'); b.cable('blue', DOWN, [2, 0, 2]); b.put(3, 0, 2, 'lamp_off')
  } },
  { id: 'ex_link', name: 'A link across a gap', group: G, text: 'No cable: the Link Tool joined the lever to the lamp.', draw(b) { const l = b.put(0, 0, 0, 'lever', UP); b.box(5, 0, 0, 5, 1, 0, 'oak_planks_fence'); b.link(l, b.put(5, 2, 0, 'lamp_off')) } },
  { id: 'ex_logic', name: 'Both levers at once', group: G, text: 'An And block: the lamp shines only while both levers are on.', draw(b) { const n = b.logic(1, 0, 1, 'and', {}, UP, SOUTH); b.link(b.put(0, 0, 0, 'lever', UP), n); b.link(b.put(2, 0, 0, 'lever', UP), n); b.link(n, b.put(1, 0, 3, 'lamp_off')) } },
  { id: 'ex_sensor', name: 'A lamp that sees you', group: G, text: 'Come closer than four blocks, and it lights up.', draw(b) { b.link(b.put(0, 0, 0, 'sensor', UP, { what: 'player', range: 4 }), b.put(0, 0, 2, 'lamp_off')) } },
  { id: 'ex_gauge', name: 'How full is the chest?', group: G, text: 'A sensor on the chest gives 0 to 100, and the gauge shows it. Take something out.', draw(b) { b.chest(0, 0, 0, NORTH, Array.from({ length: 14 }, () => ['cobble', 64])); b.box(1, 0, 1, 1, 1, 1, 'oak_planks'); b.link(b.put(0, 1, 0, 'sensor', UP, { what: 'fill', mode: 'value' }), b.put(1, 1, 0, 'gauge', NORTH, { look: 'bar' })); b.put(1, 0, 0, 'oak_planks') } },
  { id: 'ex_radio', name: 'A signal through the air', group: G, text: 'One radio sends on a channel, the other listens to it.', draw(b) { b.link(b.put(0, 0, 0, 'lever', UP), b.put(1, 0, 0, 'radio', UP, { mode: 'send', ch: 'handbook' })); b.link(b.put(7, 0, 0, 'radio', UP, { mode: 'receive', ch: 'handbook' }), b.put(8, 0, 0, 'lamp_off')) } },
  { id: 'ex_sounder', name: 'A doorbell with a tune', group: G, text: 'Three notes, each a little later than the last.', draw(b) {
    const go = b.put(0, 0, 0, 'button', UP); [12, 16, 19].forEach((note, i) => { const s = b.put(1 + i, 0, 2, 'sounder', UP, { sound: 'note', note }); if (!i) return b.link(go, s); const d = b.logic(1 + i, 0, 1, 'delay', { t: i * 0.35 }, UP, SOUTH); b.link(go, d); b.link(d, s) })
  } },
  // ------------------------------------------------------------ movers
  { id: 'ex_glue', name: 'With glue and without', group: G, text: 'Both columns touch the floor, so the piston takes only the block in front of it. The yellow column is glued together and comes along whole.', draw(b) {
    b.box(0, 0, 0, 5, 0, 2, 'oak_planks'); const l = b.put(0, 1, 1, 'lever', UP); for (const z of [0, 2]) { b.put(0, 1, z, 'oak_log'); b.link(l, b.put(1, 1, z, 'piston', EAST, { to: 2 })); b.box(2, 1, z, 2, 2, z, z ? 'wool_yellow' : 'wool_silver') } b.glue([2, 1, 2, 2, 2, 2])
  } },
  { id: 'ex_piston', name: 'A step that rises', group: G, text: 'Stand on the planks and press the button.', draw(b) { b.put(0, 0, 0, 'piston', UP, { to: 3, speed: 3 }); b.put(0, 1, 0, 'oak_planks'); const s = b.logic(1, 0, 0, 'stay', { t: 2 }, UP, WEST); b.link(b.put(1, 0, -1, 'button', UP), s); b.link(s, [0, 0, 0]) } },
  { id: 'ex_slider', name: 'A sliding gate', group: G, text: 'The slider carries one block, and the glued bars go with it.', draw(b) {
    b.box(0, 0, 0, 5, 2, 0, (x, y) => ((x === 2 || x === 3) && y < 2 ? null : 'stone_brick')); b.put(3, 2, 1, 'steel'); b.box(2, 0, 1, 3, 1, 1, 'aluminum_pane'); b.glue([2, 0, 1, 3, 2, 1])
    b.link(b.put(1, 1, -1, 'lever', NORTH), b.put(2, 2, 1, 'slider', EAST, { to: 2 }))
  } },
  { id: 'ex_hinge', name: 'A garden gate', group: G, text: 'The pin of the hinge stands upright, so the gate swings to the side.', draw(b) { b.box(-1, 0, 0, -1, 1, 0, 'oak_log'); const h = b.put(0, 0, 0, 'hinge', pinState(EAST, 1), { to: 90, speed: 90 }); b.box(1, 0, 0, 2, 1, 0, 'oak_planks'); b.glue([1, 0, 0, 2, 1, 0]); b.box(3, 0, 0, 3, 1, 0, 'oak_log'); b.link(b.put(-1, 2, 0, 'lever', UP), h) } },
  { id: 'ex_hub', name: 'A small windmill', group: G, text: 'Four sails on a hub turn in the wind, and the shaft behind them drives a crusher.', draw(b) {
    b.put(0, 4, 0, 'hub', NORTH, { speed: 40 }); b.put(0, 4, -1, 'oak_log', 2); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 1; i < 4; i++) { b.put(u * i, 4 + v * i, -1, 'wing', 2); if (i > 1) b.put(u * i - v, 4 + v * i + u, -1, 'wing', 2) } b.glue([-3, 1, -1, 3, 7, -1])
    b.box(0, 0, 0, 0, 3, 0, 'oak_log'); b.put(0, 4, 1, 'gearbox'); b.box(0, 1, 1, 0, 3, 1, 'shaft', 1); b.put(0, 0, 1, 'crusher', 0); b.chest(-1, 0, 1, WEST, [['cobble', 32]]); b.chest(0, 0, 2, SOUTH)
  } },
  { id: 'ex_winch', name: 'A hook on a rope', group: G, text: 'One lever lets the rope out. The other one gives −100 and winds it in. A winch needs power: here a battery touches it.', draw(b) {
    b.box(0, 0, 0, 0, 5, 0, 'oak_log'); b.put(1, 5, 0, 'oak_log', 1); b.battery(2, 5, 0); const w = b.put(2, 4, 0, 'winch', DOWN, { most: 6, speed: 2 }); b.box(-1, 0, 0, -1, 0, 1, 'oak_planks')
    b.link(b.put(-1, 1, 0, 'lever', UP), w); const back = b.logic(0, 0, 1, 'scale', { n: -100 }, UP, SOUTH); b.link(b.put(-1, 1, 1, 'lever', UP), back); b.link(back, w); b.sign(0, 2, -1, NORTH, 'Front: down\nBack: up')
  } },
  // ------------------------------------------------------------ power
  { id: 'ex_shaft', name: 'Sawing by hand', group: G, text: 'Turn the crank with the right mouse button. The gearbox takes the turning around the corner.', draw(b) { b.put(0, 1, 0, 'crank', UP); b.put(0, 0, 0, 'gearbox'); b.box(1, 0, 0, 2, 0, 0, 'shaft', 0); b.put(3, 0, 0, 'saw', 2); b.chest(4, 0, 0, NORTH, [['oak_log', 16]]); b.chest(3, 0, -1, NORTH) } },
  { id: 'ex_gearbox', name: 'Slow side, fast side', group: G, text: 'One motor, two turntables: the gearbox turns its east side three times as fast.', draw(b) {
    b.put(0, 0, 0, 'gearbox', 0, { fast: '0', gear: 3 }); b.put(0, 0, 1, 'motor', 2); b.battery(0, 0, 2)
    for (const s of [-1, 1]) { b.put(s, 0, 0, 'shaft', 0); b.put(s * 2, 0, 0, 'gearbox'); b.put(s * 2, 1, 0, 'hub', UP, { speed: 120 }); b.put(s * 2, 2, 0, s < 0 ? 'wool_blue' : 'wool_red'); b.put(s * 2 + 1, 2, 0, 'oak_planks_slab'); b.put(s * 2 - 1, 2, 0, 'oak_planks_slab'); b.glue([s * 2 - 1, 2, 0, s * 2 + 1, 2, 0]) }
  } },
  { id: 'ex_steam', name: 'Steam for a crusher', group: G, text: 'The engine takes coal from the chest beside it by itself.', draw(b) { b.chest(0, 0, 1, SOUTH, [['coal', 16]]); b.put(0, 0, 0, 'steam_engine', 2); b.box(1, 0, 0, 2, 0, 0, 'shaft', 0); b.put(3, 0, 0, 'crusher', 2); b.chest(4, 0, 0, NORTH, [['cobble', 48]]); b.chest(3, 0, -1, NORTH) } },
  { id: 'ex_combustion', name: 'An engine and its tank', group: G, text: 'It takes fuel from any tank that touches it, or through pipes. The lever stops it.', draw(b) { b.tank(-1, 0, 0); b.put(0, 0, 0, 'combustion_engine', 2); b.box(1, 0, 0, 2, 0, 0, 'shaft', 0); b.put(3, 0, 0, 'press', 2); b.chest(4, 0, 0, NORTH, [['iron_ingot', 32]]); b.chest(3, 0, -1, NORTH); b.put(0, 0, 1, 'oak_planks'); b.link(b.put(0, 1, 1, 'lever', 8 | UP), [0, 0, 0]) } },
  { id: 'ex_generator', name: 'Current from an engine', group: G, text: 'The engine turns the generator, and the generator fills the battery. The gauge shows how full it is.', draw(b) { b.tank(-1, 0, 0); b.put(0, 0, 0, 'combustion_engine', 2); b.put(1, 0, 0, 'shaft', 0); b.put(2, 0, 0, 'generator', 1); b.put(3, 0, 0, 'power_cable'); b.battery(4, 0, 0, 0.05); b.put(5, 0, 0, 'oak_planks'); b.put(5, 1, 0, 'gauge', UP, { look: 'bar' }); b.link(b.put(4, 1, 0, 'sensor', UP, { what: 'fill', mode: 'value' }), [5, 1, 0]) } },
  { id: 'ex_solar', name: 'Power from the sun', group: G, text: 'Four panels fill the battery by day, and the turntable keeps going at night.', draw(b) { b.box(0, 0, 0, 3, 0, 0, 'solar_panel'); b.put(4, 0, 0, 'power_cable'); b.battery(5, 0, 0, 0.3); b.put(6, 0, 0, 'power_cable'); b.put(7, 0, 0, 'motor', 1); b.put(8, 0, 0, 'gearbox'); b.put(8, 1, 0, 'hub', UP, { speed: 90 }); b.box(7, 2, 0, 9, 2, 0, 'oak_planks_slab'); b.put(8, 2, 0, 'glow'); b.glue([7, 2, 0, 9, 2, 0]) } },
  { id: 'ex_pump', name: 'Water into a tank', group: G, text: 'The pump looks into the pool. A pipe takes the water to the tank.', draw(b) { b.box(-1, -2, -1, 1, -1, 1, (x, y, z) => (y === -2 || x || z ? 'cobble' : 'water')); b.box(-1, -1, -1, 1, -1, 1, (x, _, z) => (x || z ? 'cobble' : 'water')); b.put(0, 0, 0, 'pump', DOWN); b.put(0, 1, 0, 'pipe'); b.put(1, 1, 0, 'pipe'); b.put(2, 1, 0, 'pipe'); b.put(2, 0, 0, 'tank'); b.put(-1, 0, 0, 'motor', 3); b.battery(-2, 0, 0); b.put(3, 0, 0, 'oak_planks'); b.link(b.put(2, 0, -1, 'sensor', NORTH, { what: 'fill', mode: 'value' }), b.put(3, 0, -1, 'gauge', NORTH, { look: 'bar' })) } },
  // ------------------------------------------------------------ machines
  { id: 'ex_crusher', name: 'Ore to dust', group: G, text: 'A piece of raw ore gives two of dust.', draw: (b) => works(b, 'crusher', [['raw_iron', 16]]) },
  { id: 'ex_press', name: 'Ingots to plates', group: G, text: 'Iron becomes plates, brass becomes gears.', draw: (b) => works(b, 'press', [['iron_ingot', 16], ['brass_ingot', 8]]) },
  { id: 'ex_saw', name: 'Logs to planks', group: G, text: 'Six planks from a log, half as many again as by hand.', draw: (b) => works(b, 'saw', [['oak_log', 16]]) },
  { id: 'ex_mixer', name: 'Brass and steel', group: G, text: 'Copper and gold dust become brass; iron and coal become steel.', draw: (b) => works(b, 'mixer', [['copper_ingot', 12], ['gold_dust', 4], ['iron_ingot', 16], ['coal', 4]]) },
  { id: 'ex_refinery', name: 'Oil to fuel and rubber', group: G, text: 'Oil comes from one tank, fuel goes into the other, and rubber into the chest.', draw(b) { current(b, [3, 0, 0], [1, 0, 0], 1); b.put(0, 0, 0, 'refinery', 2); b.tank(0, 0, 1, 'oil', 12); b.put(-1, 0, 0, 'tank'); b.chest(0, 0, -1, NORTH) } },
  { id: 'ex_drill', name: 'A drill on a slider', group: G, text: 'The slider pushes the drill into the rock, and the chest behind it takes what comes loose.', draw(b) {
    b.box(3, 0, -1, 8, 2, 1, (x, y, z) => (y === 1 && !z && x === 5 ? 'iron_ore' : 'stone'))
    const s = b.put(-1, 1, 0, 'slider', EAST, { to: 5, speed: 0.5 }); b.put(-1, 0, 0, 'oak_log'); b.chest(0, 1, 0, NORTH); b.put(1, 1, 0, 'motor', 1); b.put(2, 1, 0, 'drill_head', EAST); b.battery(1, 2, 0); b.glue([0, 1, 0, 2, 2, 0]); b.link(b.put(-1, 0, -1, 'lever', NORTH), s)
  } },
  // ------------------------------------------------------------ vehicles
  { id: 'ex_car', name: 'The smallest car', group: G, goes: true, up: 1, text: 'A floor, a helm, a seat, an engine with its tank, and four wheels.', draw(b) { b.box(-1, 0, 0, 1, 0, 5, 'oak_planks'); wheels(b, 2, 0, 0, 5); b.put(0, 1, 1, 'helm', 2, { name: 'Small car' }); b.put(0, 1, 2, 'seat', 2, { role: 'driver' }); b.put(0, 1, 4, 'combustion_engine', 2); b.tank(1, 1, 4); b.put(-1, 1, 4, 'oak_planks_slab'); b.put(-1, 1, 0, 'headlight', UP); b.put(1, 1, 0, 'headlight', UP) } },
  { id: 'ex_trailer', name: 'A tractor and its cart', group: G, goes: true, up: 1, text: 'Two couplings close to each other join by themselves. Key 1 lets the cart go.', draw(b) {
    b.box(-1, 0, 0, 1, 0, 4, 'oak_planks'); wheels(b, 2, 0, 0, 4); b.put(0, 1, 1, 'helm', 2, { name: 'Tractor' }); const seat = b.put(0, 1, 2, 'seat', 2, { role: 'driver' }); b.put(0, 1, 0, 'combustion_engine', 2); b.tank(1, 1, 0); const c = b.put(0, 0, 5, 'coupling', SOUTH); b.link(seat, c, '1')
    b.put(0, 0, 6, 'coupling', NORTH); b.box(-1, 0, 7, 1, 0, 11, 'pine_planks'); wheels(b, 2, 0, 8, 10); b.walls(-1, 1, 7, 1, 1, 11, 'oak_planks_slab'); b.put(0, 1, 9, 'helm', 2, { name: 'Cart' }); b.put(0, 1, 8, 'hay'); b.put(0, 1, 10, 'hay')
  } },
  { id: 'ex_seat', name: 'Keys as signals', group: G, text: 'Sit down. 1 lights the lamp, 2 rings the bell, and W moves the needle.', draw(b) { const s = b.put(0, 0, 0, 'seat', 2, { role: 'passenger' }); b.link(s, b.put(-1, 0, -2, 'lamp_off'), '1'); b.link(s, b.put(1, 0, -2, 'sounder', UP, { sound: 'bell' }), '2'); b.put(0, 0, -2, 'oak_planks'); b.link(s, b.put(0, 1, -2, 'gauge', UP), 'gas') } },
  { id: 'ex_boat', name: 'The smallest boat', group: G, goes: true, up: 1, text: 'Wood floats. A hub with blades at the back pushes it along.', draw(b) {
    b.box(-1, 0, 0, 1, 0, 6, 'oak_log', 2); b.put(0, 0, -1, 'oak_planks_slope', 0); b.put(0, 1, 1, 'helm', 2, { name: 'Raft' }); b.put(0, 1, 2, 'seat', 2, { role: 'driver' }); b.put(0, 1, 5, 'combustion_engine', 2); b.tank(1, 1, 5); b.put(0, 0, 7, 'hub', SOUTH, { speed: 360 }); b.put(0, 0, 8, 'brass'); for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) b.put(x, y, 8, 'brass_slab', 4); b.glue([-1, -1, 8, 1, 1, 8])
  } },
  { id: 'ex_plane', name: 'The smallest plane', group: G, goes: true, up: 2, text: 'Wings, a tail with flaps, a propeller and three wheels. Look up a little to take off.', draw(b) {
    const A = 'aluminum'; b.box(0, 0, 0, 0, 0, 12, A); b.box(-1, 0, 3, 1, 1, 6, A); for (const s of [-1, 1]) { b.box(s * 2, 1, 3, s * 7, 1, 6, 'wing'); b.box(s * 5, 1, 7, s * 6, 1, 7, 'flap') } b.put(0, 2, 4, 'helm', 2, { name: 'Small plane' }); b.put(0, 2, 5, 'seat', 2, { role: 'driver' }); b.put(0, 1, 2, 'combustion_engine', 2); b.put(0, 1, 1, 'combustion_engine', 2); b.put(0, 1, 0, A); b.tank(0, 1, 7)
    b.put(0, 0, -1, 'hub', NORTH); b.put(0, 0, -2, 'brass'); for (const [x, y] of [[1, 0], [2, 0], [-1, 0], [-2, 0], [0, 1], [0, 2]]) b.put(x, y, -2, 'wing', 2); b.glue([-2, 0, -2, 2, 0, -2], [0, 0, -2, 0, 2, -2])
    b.box(-2, 0, 11, 2, 0, 11, (x) => (x ? 'wing' : A)); for (const x of [-2, -1, 1, 2]) b.put(x, 0, 12, 'flap'); b.box(0, 1, 11, 0, 2, 11, 'wing', 1); b.box(0, 1, 12, 0, 2, 12, 'flap', 4)
    b.box(-2, 0, 2, 2, 0, 2, A); b.put(-2, -1, 2, 'wheel', 1); b.put(2, -1, 2, 'wheel', 3); b.put(0, -1, 11, 'wheel', 1)
  } },
  { id: 'ex_balloon', name: 'A small hot-air balloon', group: G, goes: true, text: 'Jump heats the air under the cloth, sneak lets it cool.', draw(b) {
    b.box(-1, 0, -1, 1, 0, 1, 'oak_planks'); b.walls(-1, 1, -1, 1, 1, 1, 'oak_planks_fence'); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x, 2, z, x, 3, z, 'oak_planks_fence')
    // striped like a beach ball: a neck, five high, and a round top
    b.box(-3, 4, -3, 3, 10, 3, (x, y, z) => { const X = Math.abs(x), Z = Math.abs(z), m = Math.max(X, Z), stripe = Math.abs(Math.round((Math.atan2(z, x) / Math.PI) * 4)) % 2; return (y === 4 ? X + Z > 1 && X + Z < 5 : y === 10 ? X + Z < 5 : m === 3 && X + Z < 6) ? ['balloon', dye(y === 4 || y === 10 ? 'red' : stripe ? 'red' : 'white')] : null }); b.put(0, 1, -1, 'helm', 2, { name: 'Balloon' }); b.put(0, 1, 0, 'seat', 2, { role: 'driver' }); b.tank(0, 1, 1); b.put(0, 2, 1, 'burner')
  } },
  { id: 'ex_rotor', name: 'The smallest helicopter', group: G, goes: true, up: 1, text: 'Four long blades on a hub that points up, and a small upright pair at the tail that keeps it from turning around itself. Jump climbs, sneak sinks.', draw(b) {
    const A = 'aluminum'; for (const s of [-1, 1]) for (let z = -1; z < 7; z++) b.small(s, -1, z, ['steel', 2, 5, 0, z < 0 ? 8 : 0, 11, 4, 16], ...((z === 1 || z === 4 ? [['steel', 2, 6, 4, 5, 10, 16, 11]] : []) as [string, number, number, number, number, number, number, number][])); b.box(-1, 0, 0, 1, 0, 5, A); b.box(-1, 0, -1, 1, 0, -1, 'aluminum_slope', 4)
    b.put(0, 1, 1, 'helm', 2, { name: 'Small helicopter' }); b.put(0, 1, 2, 'seat', 2, { role: 'driver' }); b.box(-1, 1, 0, 1, 1, 0, 'glass_pane'); b.box(0, 1, 3, 0, 2, 3, A); b.put(0, 1, 4, 'combustion_engine', 2); b.tank(0, 1, 5); b.put(0, 3, 3, 'hub', UP); b.put(0, 4, 3, 'brass'); for (let i = 1; i < 5; i++) for (const s of [-1, 1]) { b.put(s * i, 4, 3, 'wing', dye(i > 3 ? 'red' : 'white')); b.put(0, 4, 3 + s * i, 'wing', dye(i > 3 ? 'red' : 'white')) } b.glue([-4, 4, -1, 4, 4, 7])
    b.box(0, 2, 4, 0, 2, 10, A); b.put(0, 3, 10, 'wing', 1 | dye('red')); b.put(1, 2, 10, 'hub', EAST); b.put(2, 2, 10, 'brass'); for (const y of [1, 3]) b.put(2, y, 10, 'wing', 1); b.glue([2, 1, 10, 2, 3, 10])
  } },
  { id: 'ex_jet', name: 'A cart with a jet engine', group: G, goes: true, up: 1, text: 'The jet engine pushes the way its fan looks. It needs a tank of fuel, but no shaft and no propeller. Mind the bend!', draw(b) {
    b.box(-1, 0, 0, 1, 0, 6, 'aluminum'); b.box(-1, 0, -1, 1, 0, -1, 'enamel_red_slope', 4); wheels(b, 2, 0, 1, 5); b.put(0, 1, 1, 'helm', 2, { name: 'Jet cart' }); b.put(0, 1, 2, 'seat', 2, { role: 'driver' }); b.tank(0, 1, 4); b.put(0, 1, 5, 'jet_engine', NORTH); for (const s of [-1, 1]) { b.put(s, 1, 4, 'enamel_red_slope', s < 0 ? 3 : 1); b.put(s, 1, 6, 'wing', 1 | dye('red')); b.put(s, 1, 0, 'headlight', NORTH) }
  } },
  { id: 'ex_ballast', name: 'A diving bell', group: G, goes: true, text: 'Climb in through the hatch and shut it behind you. Sneak lets water into the ballast tank, and it sinks; jump blows it out again.', draw(b) {
    b.box(-6, -10, -6, 6, -1, 6, (x, y, z) => (Math.max(Math.abs(x), Math.abs(z)) === 6 || y === -10 ? (y === -10 ? 'sand' : y === -1 ? 'stone_brick' : 'stone') : 'water')); b.chest(4, -9, -3, SOUTH, [['gold_ingot', 5], ['azurite', 6]]); for (const [x, z, k] of [[-4, -4, 'glow'], [4, 4, 'glow'], [-3, 4, 'coral_fire_block'], [-4, 4, 'coral_fire'], [-4, 3, 'coral_azure'], [4, -5, 'coral_sun'], [5, 1, 'coral_fire'], [-5, 0, 'coral_sun_block'], [2, -5, 'coral_azure_block'], [-1, 5, 'coral_azure']] as const) b.put(x, -9, z, k); b.put(-5, -8, 0, 'coral_sun'); b.put(2, -8, -5, 'coral_azure')
    b.box(-2, -3, -2, 2, -3, 2, 'riveted'); b.walls(-2, -2, -2, 2, -1, 2, (x, _, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? 'brass' : 'glass')); b.box(-1, -2, -1, 1, -1, 1, 'air'); b.box(-2, 0, -2, 2, 0, 2, 'aluminum')
    b.put(0, -2, -1, 'helm', 2, { name: 'Diving bell' }); b.put(0, -2, 0, 'seat', 2, { role: 'driver' }); b.put(-1, -2, 1, 'ballast'); b.put(-1, -1, -1, 'lantern'); b.put(1, 0, 1, 'steel_trapdoor1'); b.box(1, -2, 1, 1, -1, 1, 'ladder', 2)
  } },
  { id: 'ex_radar', name: 'A radar mast', group: G, text: 'The dish turns while it has current. Drive or fly something around here, and it appears on the screens.', draw(b) {
    for (const [x, z] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) b.box(x, 0, z, x, 5, z, 'steel_fence'); b.box(-1, 6, -1, 1, 6, 1, 'steel_slab'); b.battery(0, 0, 0); b.box(0, 1, 0, 0, 7, 0, 'power_cable'); const r = b.put(0, 8, 0, 'radar', UP)
    b.box(3, 0, 0, 5, 0, 0, 'slate_brick'); b.box(3, 1, 1, 5, 2, 1, 'slate_brick'); b.box(3, 1, 0, 5, 2, 0, 'screen', 2); b.link(r, [3, 1, 0])
  } },
  { id: 'ex_sonar', name: 'An ear under water', group: G, text: 'The sonar at the wall of the pool pings, and hears the raft. Without the ping it only hears engines.', draw(b) {
    b.box(-6, -4, -5, 6, -1, 6, (x, y, z) => (Math.abs(x) === 6 || z === -5 || z === 6 || y === -4 ? (y === -4 ? 'sand' : 'stone_brick') : 'water')); const s = b.put(5, -2, 0, 'sonar', WEST, { mode: 'ping' }); b.put(6, -2, 0, 'power_cable'); b.put(6, -1, 0, 'power_cable'); b.battery(6, 0, 0); for (const [x, z] of [[-3, -3], [3, 4], [-4, 3]]) b.put(x, -4, z, 'glow')
    b.box(6, 0, 2, 6, 0, 3, 'slate_brick'); b.box(6, 1, 2, 6, 2, 3, 'screen', 1); b.link(s, [6, 1, 2])
  } },
  { id: 'ex_camera', name: 'Who is at the gate?', group: G, text: 'The camera over the gate sends its picture to the wall behind. Right-click the camera to look through it yourself.', draw(b) {
    b.box(-3, 0, 0, 3, 3, 0, (x, y) => (Math.abs(x) < 2 && y < 3 ? 'air' : 'stone_brick')); b.box(-3, 4, 0, 3, 4, 0, (x) => (x % 2 ? 'stone_brick_slab' : 'stone_brick')); const c = b.put(0, 3, -1, 'camera', NORTH, { label: 'Gate' }); b.box(-1, -1, -6, 1, -1, -1, 'gravel'); for (const x of [-2, 2]) { b.put(x, 0, -4, 'oak_leaves'); b.put(x, 0, -6, 'oak_leaves'); b.put(x, 2, -1, 'lantern') }
    b.box(-1, 0, 5, 1, 0, 5, 'oak_planks'); b.box(-1, 1, 6, 1, 2, 6, 'oak_planks'); b.box(-1, 1, 5, 1, 2, 5, 'screen', 2); b.link(c, [-1, 1, 5])
  } },
  { id: 'ex_screen', name: 'A wall of screens', group: G, text: 'A map of four screens, a chart of the light outside, and words. Screens side by side make one picture.', draw(b) {
    b.box(-3, 0, 1, 3, 3, 1, 'slate_brick'); b.box(-3, 0, 0, 3, 0, 0, 'slate_brick'); for (const x of [-2, -1]) for (const y of [1, 2]) b.put(x, y, 0, 'screen', 2, { look: 'map', far: 60 }); const g = b.put(1, 2, 0, 'screen', 2, { look: 'gauge', label: 'Light' }); b.put(2, 2, 0, 'slate_brick'); b.box(1, 1, 0, 2, 1, 0, 'screen', 2)
    for (const x of [1, 2]) b.note([x, 1, 0], { cfg: { look: 'text', text: 'Engine room | # % light', tint: 'amber' } }); const s = b.put(0, 4, 1, 'sensor', UP, { what: 'light', mode: 'value' }); b.link(s, g); b.link(s, [1, 1, 0])
  } },
  { id: 'ex_rail', name: 'A railcar and a switch', group: G, goes: true, text: 'Two rail trucks under a floor. The lever sends the car to the other track.', draw(b) {
    b.box(0, -1, -14, 0, -1, 9, 'gravel'); b.box(0, 0, -14, 0, 0, 9, 'rail'); const sw = b.put(0, 0, -5, 'rail_switch', 0); b.box(1, -1, -5, 6, -1, -5, 'gravel'); b.box(1, 0, -5, 6, 0, -5, 'rail', 1); b.box(7, 0, -6, 7, 0, -4, 'oak_log', 2); b.box(-1, 0, -15, 1, 0, -15, 'oak_log', 1); b.box(-1, 0, 10, 1, 0, 10, 'oak_log', 1); b.link(b.put(-2, 0, -4, 'lever', UP), sw)
    for (const z of [2, 5]) b.put(0, 1, z, 'rail_truck'); b.box(-1, 2, 1, 1, 2, 6, 'oak_planks'); b.put(0, 3, 2, 'helm', 2, { name: 'Railcar' }); b.put(0, 3, 3, 'seat', 2, { role: 'driver' }); b.put(0, 3, 5, 'combustion_engine', 2); b.tank(1, 3, 5)
  } },
  // ------------------------------------------------------------ things that work by themselves
  { id: 'ex_belt', name: 'Over the hill', group: G, text: 'The belt takes things out of the chest on the right, carries them over the bridge and around the corner, and puts them into the barrel. The lever stops it. Hop on: it carries you, too.', draw(b) {
    b.chest(-6, 0, 0, NORTH, [['oak_log', 24], ['iron_ingot', 24], ['apple', 12], ['wool_red', 12], ['gold_ingot', 12]]); const first = b.put(-5, 0, 0, 'belt', 3); b.put(-4, 0, 0, 'belt', 3); b.put(-3, 0, 0, 'belt', 7); b.put(-2, 1, 0, 'belt', 7); for (const x of [-1, 0, 1]) b.put(x, 2, 0, 'belt', 3); b.put(2, 1, 0, 'belt', 11); b.put(3, 0, 0, 'belt', 11); b.put(4, 0, 0, 'belt', 0); b.put(4, 0, 1, 'belt', 0); b.put(4, 0, 2, 'belt', 0); b.put(4, 0, 3, 'barrel')
    b.put(-2, 0, 0, 'brick'); b.box(-1, 0, 0, 1, 1, 0, (x, y) => (x || y ? 'brick' : 'air')); b.put(2, 0, 0, 'brick'); b.box(0, -1, -2, 0, -1, 2, 'gravel'); for (const z of [-1, 1]) { b.put(-1, 2, z, 'lantern'); b.box(-1, 0, z, -1, 1, z, 'steel_fence') }
    b.battery(-5, 0, 1); b.link(b.put(-5, 0, -1, 'lever', UP + 8), first)
  } },
  { id: 'ex_chute', name: 'A place for everything', group: G, text: 'Chutes let only through what they are set to. Whatever nobody wants goes to the end of the belt.', draw(b) {
    b.chest(-4, 4, 0, NORTH, [['iron_ingot', 20], ['apple', 9], ['gold_ingot', 16], ['coal', 20], ['iron_ingot', 12], ['bone', 7], ['coal', 12]]); b.put(-4, 3, 0, 'chute', DOWN); b.box(-4, 2, 0, 4, 2, 0, 'belt', 3); b.put(5, 2, 0, 'barrel'); b.box(5, 0, 0, 5, 1, 0, 'oak_log'); b.box(-4, 0, 0, -4, 1, 0, 'oak_log'); b.battery(-4, 2, 1); b.box(-4, 0, 1, -4, 1, 1, 'oak_log')
    b.box(-5, 0, 1, -5, 4, 1, 'oak_log'); b.put(-4, 4, 1, 'oak_planks'); for (const [x, id, name] of [[-2, 'iron_ingot', 'Iron'], [0, 'gold_ingot', 'Gold'], [2, 'coal', 'Coal']] as const) { b.put(x, 1, 0, 'chute', DOWN, { only: [id] }); b.put(x, 0, 0, 'barrel'); b.sign(x, 0, -1, NORTH, name) } b.sign(5, 2, -1, NORTH, 'The rest'); for (const x of [-3, -1, 1, 3]) b.box(x, 0, 0, x, 1, 0, 'oak_planks_fence')
  } },
  { id: 'ex_arm', name: 'Three arms, three tools', group: G, text: 'The same machine three times. With a hoe it looks after the field, with an empty claw it feeds the furnace, and with a fishing rod it sits by the pond.', draw(b) {
    // the field, with a battery under the arm
    b.box(-11, -1, -3, -5, -1, 3, 'farmland', 1); b.box(-11, 0, -3, -5, 0, 3, (x, _, z) => ['wheat', (x * 5 + z * 3 + 99) % 4 ? 7 : 3]); for (const [x, z] of [[-9, 0], [-7, 0]]) { b.put(x, -1, z, 'water'); b.air(x, 0, z) } b.ring(-12, -1, -4, -4, 4, 'oak_log'); b.battery(-8, -1, 0); b.arm(-8, 0, 0, 'iron_hoe'); b.put(-8, -1, 1, 'oak_planks'); b.chest(-8, 0, 1, NORTH, [['wheat_seeds', 32]]); b.put(-12, 0, -4, 'oak_planks_fence'); b.put(-12, 1, -4, 'pumpkin')
    // the furnace
    b.box(-2, -1, -1, 2, -1, 2, 'slate_brick'); b.battery(0, -1, 0); const c = b.chest(-2, 0, 1, NORTH, [['raw_iron', 32], ['coal', 16]]), f = b.put(2, 0, 1, 'furnace', 2); b.arm(0, 0, 0, null, { take: [c], put: [f] }); b.box(2, 1, 1, 2, 3, 1, 'steel_fence')
    // the pond
    b.box(5, -3, -3, 11, -1, 1, (x, y, z) => (x === 5 || x === 11 || z === -3 || z === 1 || y === -3 ? 'sand' : 'water')); b.box(7, -1, 1, 9, -1, 3, 'oak_planks'); b.battery(8, -1, 2); b.arm(8, 0, 2, 'fishing_rod'); b.put(9, 0, 2, 'barrel'); b.put(5, 0, 0, 'reeds'); b.put(5, 1, 0, 'reeds'); b.put(11, 0, -3, 'reeds')
  } },
  { id: 'ex_keeper', name: 'A field that never sleeps', group: G, text: 'The land around the Area Keeper stays awake: the wheat grows and the arm brings it in, however far away you are. Look at the keeper to see how far it reaches.', draw(b) {
    b.box(-1, 0, -1, 1, 0, 1, 'slate_brick_slab'); b.put(0, 0, 0, 'slate_brick'); const k = b.put(0, 1, 0, 'keeper'); for (const x of [-1, 1]) for (const z of [-1, 1]) { b.put(x, 0, z, 'slate_brick'); b.box(x, 1, z, x, 2, z, 'brass_fence'); b.put(x, 3, z, 'brass_slab') } b.link(b.put(0, 0, -2, 'lever', UP + 8), k)
    b.box(3, -1, -3, 9, -1, 3, 'farmland', 1); b.box(3, 0, -3, 9, 0, 3, (x, _, z) => ['wheat', (x * 3 + z * 5 + 99) % 7]); b.put(6, -1, 1, 'water'); b.air(6, 0, 1); b.battery(6, -1, 0); b.arm(6, 0, 0, 'iron_hoe'); b.put(7, -1, 0, 'oak_planks'); b.chest(7, 0, 0, NORTH, [['wheat_seeds', 16]])
  } },
  // ------------------------------------------------------------ from ore to bomb
  { id: 'ex_centrifuge', name: 'Yellowcake to reactor uranium', group: G, text: 'Four of yellowcake give one of reactor uranium. Four of those give one of weapon uranium: put them in to see.', draw(b) { b.put(0, 0, 0, 'centrifuge', 2); b.chest(-1, 0, 0, NORTH, [['yellowcake', 64], ['yellowcake', 32]]); b.chest(0, 0, -1, NORTH); b.battery(1, 0, 0); b.put(0, 0, 1, 'centrifuge', 2) } },
  { id: 'ex_reactor', name: 'A small reactor with a brake', group: G, text: 'It burns reactor uranium and leaves plutonium behind. The gauge shows how hot it is, and the logic block switches it off above 60.', draw(b) {
    b.put(0, 0, 0, 'reactor', 2); b.chest(-1, 0, 0, NORTH, [['reactor_uranium', 16]]); b.chest(0, 0, -1, NORTH); b.tank(0, 0, 1, 'water', 16); b.put(1, 0, 0, 'power_cable'); b.put(2, 0, 0, 'motor', 3); b.put(3, 0, 0, 'hub', EAST, { speed: 60 }); b.box(4, 0, -1, 4, 0, 1, 'steel_fence')
    b.put(1, 0, 1, 'steel'); b.put(1, 1, 1, 'steel'); const brake = b.logic(1, 2, 1, 'compare', { cmp: '<', n: 60 }, UP, NORTH); b.link([0, 0, 0], brake, 'heat'); b.link(brake, [0, 0, 0]); b.link([0, 0, 0], b.put(1, 1, 0, 'gauge', NORTH, { look: 'bar', label: 'Heat' }), 'heat')
  } },
  { id: 'ex_bomb_bench', name: 'A corner for assembling bombs', group: G, text: 'What a Tactical Bomb is made of lies in the barrel. The bench shows how far each kind reaches.', draw(b) { b.put(0, 0, 0, 'bomb_bench', 2); b.chest(-1, 0, 0, NORTH, [['weapon_uranium', 5], ['bomb_casing', 1], ['detonator', 1], ['blast_powder', 16]], 'barrel'); b.chest(1, 0, 0, NORTH, [], 'barrel') } },
  { id: 'ex_nuke', name: 'A bomb on its cradle', group: G, text: 'A Tactical Bomb with a timer of two minutes. It is safe until somebody arms it. What you need against radiation is in the chest.', draw(b) {
    b.box(-1, -1, -1, 1, -1, 1, 'concrete'); b.put(0, 0, 0, 'nuke', 0); b.note([0, 0, 0], { shell: 'nuke:t.t120', text: 'Tactical Bomb' }); b.chest(2, 0, 0, NORTH, [['hazmat_helmet', 1], ['hazmat_chest', 1], ['hazmat_legs', 1], ['hazmat_boots', 1], ['geiger_counter', 1], ['iodine', 8]]); b.post(-2, 0, 0, NORTH, 'It reaches 70 blocks\nin every direction')
  } },
  { id: 'ex_catapult', name: 'A track that throws', group: G, text: 'Drive or roll a plane onto the end with the lever, open the throttle, and let someone throw the lever: you are off along the arrows. Leave the lever on, and the throttle alone is enough.', draw(b) {
    b.box(-2, -1, -26, 2, -1, 3, (x) => (Math.abs(x) === 2 ? 'enamel_white' : 'asphalt')); b.box(0, -1, -26, 0, -1, 2, 'catapult', 2); b.link(b.put(3, 0, 2, 'lever', UP), [[0, -1, 2]])
  } },
  { id: 'ex_arrester', name: 'Three cables on a short runway', group: G, text: 'Fly in from the lamps with the throttle low and touch down before the cables: one of them stops you within 30 blocks. Full throttle, and it lets you go again.', draw(b) {
    b.box(-6, -1, -30, 6, -1, 14, (x, _, z) => (Math.abs(x) === 6 ? 'enamel_white' : !x && z % 6 < 3 && z % 6 > -3 ? 'enamel_yellow' : 'asphalt')); for (const z of [-4, 0, 4]) b.box(-5, -1, z, 5, -1, z, 'arrester'); for (const x of [-6, 6]) b.put(x, -1, 14, 'lamp')
  } },
  { id: 'ex_headlight', name: 'A street lamp', group: G, text: 'A sensor for the night switches the headlight on at dusk.', draw(b) { b.box(0, 0, 0, 0, 3, 0, 'steel_fence'); b.put(0, 4, 0, 'steel'); b.put(1, 4, 0, 'steel'); b.link(b.put(0, 5, 0, 'sensor', UP, { what: 'dark' }), b.put(1, 3, 0, 'headlight', DOWN)) } },
  { id: 'ex_blueprint', name: 'A Blueprint Table at work', group: G, text: 'Choose a blueprint at the table. It is built by itself from what lies in the chests beside it.', draw(b) { b.put(0, 0, 0, 'blueprint_table', 2); b.chest(1, 0, 0, NORTH, [['oak_planks', 64], ['cobble', 64], ['glass', 16]]); b.put(-1, 0, 0, 'barrel') } },
  { id: 'ex_tower', name: 'A tower to jump from', group: G, text: 'A parachute and a grappling hook lie in the chest at its foot.', draw(b) { b.box(0, 0, 0, 0, 15, 0, 'oak_log'); b.box(0, 0, -1, 0, 15, -1, 'ladder', 2); b.box(-1, 16, -2, 1, 16, 1, 'oak_planks'); b.air(0, 16, -1); b.put(0, 16, -1, 'ladder', 2); b.put(0, 16, 0, 'oak_log'); b.chest(1, 0, 0, NORTH, [['parachute', 1], ['grappling_hook', 1]]) } },
]
