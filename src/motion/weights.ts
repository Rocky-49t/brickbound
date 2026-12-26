import { blocks, boxesOf, connectMask, defOf, SOLID } from '../content/blocks'
import { isBits, mainOf, type Fine } from '../engine/fine'
import type { World } from '../engine/world'
import type { Meta } from '../net/codec'

// How heavy things are, in kilograms. A "solid" block of a building material counts as a hollow plate of it,
// or no steel ship could ever float. A block of water weighs 1,000.
export const WATER = 1000
const KEY: Record<string, number> = {
  balloon: 20, wing: 100, wing_slope: 100, flap: 80, aluminum: 500, brass: 1500, steel: 1600, riveted: 1600, rubber: 700, copper: 1500, copper_old: 1500, gold: 3000, grate: 500, concrete: 2000, plaster: 1200, asphalt: 1800, bedrock: 9000, obsidian: 2600,
  coal_block: 900, hay: 150, thatch: 120, sponge: 60, ice: 900, packed_ice: 900, bone_block: 1200, cage: 400, tnt: 900, web: 1, gel_block: 700, carpet: 100, lamp: 300, lamp_off: 300,
  helm: 150, seat: 40, wheel: 180, rail_truck: 700, burner: 200, headlight: 40, coupling: 150, winch: 300,
  breech: 1400, hardpoint: 120, shell: 80, weapon_bench: 600, gun_mount: 200, targeting: 300, radar: 250, sonar: 250, camera: 60, screen: 120, ballast: 400, jet_engine: 700, belt: 120, chute: 150, arm: 300, keeper: 500, catapult: 900, arrester: 900, centrifuge: 400, reactor: 4000, bomb_bench: 700, nuke: 500,
  piston: 300, slider: 300, hinge: 200, hub: 300, shaft: 120, gearbox: 250, crank: 60, steam_engine: 1800, combustion_engine: 500, motor: 350, generator: 500, battery: 600, solar_panel: 120, power_cable: 10, pipe: 60, tank: 250, pump: 200,
  cable_bundle: 60, logic: 20, sensor: 20, gauge: 10, radio: 20, sounder: 20, crusher: 900, press: 900, saw: 500, mixer: 500, refinery: 900, drill_head: 600, plow: 500, blueprint_table: 200,
  chest: 150, chest2: 150, barrel: 150, furnace: 900, furnace_lit: 900, craft: 250, loom: 200, lantern: 20, hand_lantern: 10, torch: 1, ladder: 20, bed: 60, bed2: 60, sign: 10, flag: 5, chain: 30, rail: 60, rail_switch: 90, text: 1, campfire: 80,
}
const SOUND: Record<string, number> = { wood: 450, cloth: 50, leaves: 60, plant: 5, glass: 900, stone: 2300, deep: 2600, brick: 2000, ceramic: 1800, metal: 1600, crystal: 1800, grass: 400, dirt: 1500, sand: 1600, gravel: 1700, mud: 1700, snow: 300, water: 1000 }
const FULL = new Float32Array(1024), VOL = new Float32Array(65536).fill(-1)
/** Things whose weight above is for the whole thing, whatever its shape. */
const WHOLE = new Uint8Array(1024)
for (const b of blocks) {
  if (!b.id) continue
  FULL[b.id] = KEY[b.key] ?? (KEY[b.base] || (b.key.startsWith('enamel') ? 600 : 0) || (b.shape === 'log' ? 600 : b.shape === 'cable' ? 2 : b.key.startsWith('stained') || b.key.startsWith('glass') ? 900 : SOUND[b.sound] ?? 1000))
  if ((b.shape === 'mach' || b.shape === 'seat' || b.shape === 'wing' || b.shape === 'flap' || b.shape === 'cable' || KEY[b.key] !== undefined && !['cube', 'log'].includes(b.shape)) && !['slab', 'stairs', 'slope', 'pane', 'fence'].includes(b.shape)) WHOLE[b.id] = 1
}
/** Share of its cell a block fills, 0–1. */
export function volumeOf(s: number): number {
  let v = VOL[s]
  if (v < 0) { v = 0; if (SOLID[s]) for (const b of boxesOf(s)) v += ((b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2])) / 4096; VOL[s] = v = Math.min(1, v) }
  return v
}
const fineShare = (f: Fine) => { let n = 0; for (const v of f.vox) if (v) n++; return n / 4096 }
const LIQUID = new Set(['fuel', 'water', 'lava', 'milk', 'oil'])
/** What is inside a block that holds things: a full chest weighs 2.6 tons, a full tank 320 kg. */
export function cargo(m?: Meta | null): number { let n = 0; for (const e of m?.items ?? []) if (e) n += e[1] * 1.5; return n + (m?.tank && LIQUID.has(m.tank[0]) ? m.tank[1] * 20 : 0) }
/** What stands in a cell weighs this much, and pushes this much water aside (0–1). */
export function weigh(w: World, x: number, y: number, z: number, s: number): [number, number] {
  if (isBits(s)) { const f = w.fineAt(x, y, z); if (!f) return [100, 0.1]; const k = fineShare(f); return [FULL[mainOf(f) >> 6] * k, k] }
  const id = s >> 6
  if (WHOLE[id]) return [FULL[id], volumeOf(s)]
  const d = defOf(s), v = d.shape === 'pane' || d.shape === 'fence' ? boxVolume(w, x, y, z, s) : d.shape.startsWith('door') || d.shape.startsWith('trapdoor') || d.shape === 'gate' ? 0.19 : SOLID[s] ? volumeOf(s) : 0.05
  return [FULL[id] * v, v]
}
function boxVolume(w: World, x: number, y: number, z: number, s: number) { let v = 0; for (const b of boxesOf(s, connectMask(w.get, x, y, z, s))) v += ((b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2])) / 4096; return Math.min(1, v) }
