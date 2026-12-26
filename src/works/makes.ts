import { WOODS } from '../content/blocks'
import type { Ing } from '../game/recipes'

/** Something a machine makes: what goes in, what comes out, and seconds at full power. `drink` and `pour` are buckets from and to tanks. */
export interface Make { in: [Ing, number][]; out: [string, number][]; t: number; drink?: [string, number]; pour?: [string, number] }
/** Slots of these machines: this many for what goes in, then this many for what comes out. */
export const MILL_IN = 4, MILL_OUT = 2, MILL = MILL_IN + MILL_OUT
const m = (t: number, ins: string, out: string, o: Partial<Make> = {}): Make => { const l = (s: string) => s.split(' + ').filter(Boolean).map((q) => { const [a, b] = q.split(' '); return b ? [b, +a] : [a, 1] }) as [string, number][]; return { in: l(ins), out: l(out), t, ...o } }
const crusher: Make[] = []
for (const q of ['iron', 'copper', 'gold']) crusher.push(m(2.5, `raw_${q}`, `2 ${q}_dust`))
crusher.push(m(2.5, 'bauxite', '2 aluminum_dust'), m(4, 'raw_uranium', '2 uranium_dust'), m(3, 'raw_emberite', '5 ember_dust'), m(2, '#cobble', 'gravel'), m(1.5, 'stone', 'gravel'), m(1.5, 'gravel', 'sand'), m(1.5, 'sandstone', '3 sand'), m(1.5, 'red_sandstone', '3 redsand'), m(1, 'bone', '5 bone_meal'), m(1, 'reeds', '2 sugar'), m(1, 'glass', 'sand'), m(1.5, 'brick', '3 clay_ball'))
for (const [f, d] of [['poppy', 'red'], ['rose', 'red'], ['tulip', 'red'], ['daisy', 'white'], ['bluebell', 'blue'], ['azurite', 'blue'], ['lavender', 'purple'], ['orchid', 'purple'], ['sunflower', 'yellow'], ['cactus', 'green'], ['berries', 'red']]) crusher.push(m(1, f, `3 dye_${d}`))
/** What each machine makes. Those that need more things come first, so that nothing is taken apart on the way to them. */
export const MAKES: Record<string, Make[]> = {
  crusher,
  press: [m(4, 'brass_ingot + blast_powder + 3 iron_nugget', '16 ammo_light'), m(4, 'brass_ingot + 2 blast_powder + iron_ingot', '12 ammo_medium'), m(5, 'brass_ingot + 3 blast_powder + steel', '6 ammo_heavy'), m(4, 'brass_ingot + 2 blast_powder + gravel', '8 ammo_buck'), m(3, 'azurite + copper_ingot + plate', '2 circuit'), m(2, 'iron_ingot', 'plate'), m(2, 'brass_ingot', 'gear'), m(2, '4 snowball', 'packed_ice')],
  saw: [...WOODS.map(([w]) => m(2, `${w}_log`, `6 ${w}_planks`)), m(1.5, 'crate', '6 stick')],
  mixer: [m(6, '3 uranium_dust + sulfur', '2 yellowcake'), m(5, '3 copper_ingot + gold_dust', '4 brass_ingot'), m(5, '3 copper_dust + gold_dust', '4 brass_ingot'), m(6, '4 iron_ingot + #coal', '2 steel'), m(6, '4 iron_dust + #coal', '2 steel'), m(4, '2 sulfur + #coal', '3 blast_powder'), m(4, '4 #sand + 2 gravel', '12 concrete'), m(4, '4 gravel + #coal', '12 asphalt'), m(4, '4 #cobble + redsand', '4 terra')],
  refinery: [m(12, '4 azurite', 'fusion_fuel', { drink: ['water', 1] }), m(8, '', '2 rubber_item', { drink: ['oil', 1], pour: ['fuel', 1] })],
  // Every turn throws out more of what is not wanted.
  centrifuge: [m(40, '4 reactor_uranium', 'weapon_uranium'), m(20, '4 yellowcake', 'reactor_uranium')],
  reactor: [m(90, '2 reactor_uranium', 'plutonium')],
}
export const isMill = (key: string) => key in MAKES
