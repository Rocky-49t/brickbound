// The blocks of the machine update: what they are called, how they are built up, and which way they can face.
// Models are drawn against the floor, or facing south, and turned from there. Numbers are sixteenths of a block.

/** One box of a model: two corners, then the texture on it, and another for its top and bottom. */
export type Part = [number, number, number, number, number, number, string, string?]
/** How a machine can be turned: any of six ways, four ways around, or along one of three axes. */
export type Turns = 'dir' | 'rot' | 'axis' | ''
export interface Machine {
  key: string; name: string; cat: 'Working' | 'Vehicles' | 'Machines' | 'Weapons'; /** Not in the list of things one can take. */ hidden?: boolean
  turns: Turns
  /** Boxes, or none for a plain block. The second list is for when it is switched on. */
  parts?: Part[]; lit?: Part[]
  /** Boxes that move while it works. In the world they are drawn one by one, everywhere else along with the rest. */
  loose?: Part[]
  tile?: string; top?: string; bottom?: string; front?: string
  sound?: 'metal' | 'wood' | 'cloth' | 'stone' | 'glass'
  /** Light when on, 0–31. */
  emit?: number
  solid?: boolean
  /** Fills its whole cell. */
  whole?: boolean
}
const D = 'iron_dark', B = 'brass', V = 'brass_vent', W = 'oak_planks', C = 'copper', G = 'gear', R = 'rubber', S = 'steel', A = 'aluminum'

export const MACHINES: Machine[] = [
  // signals
  { key: 'cable_bundle', name: 'Cable Bundle', cat: 'Machines', turns: '', tile: 'cable_bundle', whole: true, sound: 'metal' },
  { key: 'logic', name: 'Logic Block', cat: 'Machines', turns: 'dir', parts: [[0, 0, 0, 16, 5, 16, 'logic_side', 'logic_top'], [6, 5, 1, 10, 6, 5, B]], lit: [[0, 0, 0, 16, 5, 16, 'logic_side', 'logic_top_on'], [6, 5, 1, 10, 6, 5, B]] },
  { key: 'sensor', name: 'Sensor', cat: 'Machines', turns: 'dir', parts: [[2, 0, 2, 14, 6, 14, B], [4, 6, 4, 12, 11, 12, D, 'sensor_eye'], [6, 11, 6, 10, 12, 10, 'sensor_eye']], lit: [[2, 0, 2, 14, 6, 14, B], [4, 6, 4, 12, 11, 12, D, 'sensor_eye_on'], [6, 11, 6, 10, 12, 10, 'sensor_eye_on']] },
  { key: 'gauge', name: 'Gauge', cat: 'Machines', turns: 'dir', parts: [[1, 0, 1, 15, 3, 15, B, 'gauge']] },
  { key: 'radio', name: 'Radio', cat: 'Machines', turns: 'dir', parts: [[2, 0, 3, 14, 7, 13, D, 'radio_top'], [12, 7, 11, 13, 16, 12, B]] },
  { key: 'sounder', name: 'Sounder', cat: 'Machines', turns: 'dir', parts: [[5, 0, 5, 11, 4, 11, D], [4, 4, 4, 12, 8, 12, B, 'horn'], [2, 8, 2, 14, 12, 14, B, 'horn']] },
  // movers
  { key: 'piston', name: 'Piston', cat: 'Machines', turns: 'dir', parts: [[0, 0, 0, 16, 12, 16, 'piston_side', 'piston_top'], [6, 12, 6, 10, 13, 10, S], [0, 13, 0, 16, 16, 16, W]], lit: [[0, 0, 0, 16, 12, 16, 'piston_side', 'piston_top'], [6, 12, 6, 10, 16, 10, S]] },
  { key: 'slider', name: 'Slider', cat: 'Machines', turns: 'dir', parts: [[0, 0, 0, 16, 10, 16, 'slider_side', 'piston_top'], [2, 10, 2, 5, 16, 14, S], [11, 10, 2, 14, 16, 14, S]] },
  { key: 'hinge', name: 'Hinge', cat: 'Machines', turns: 'dir', parts: [[0, 0, 0, 16, 4, 16, D], [2, 4, 5, 5, 12, 11, B], [11, 4, 5, 14, 12, 11, B], [0, 6, 6, 16, 10, 10, S]] },
  { key: 'hub', name: 'Hub', cat: 'Machines', turns: 'dir', parts: [[1, 0, 1, 15, 8, 15, 'hub_side', G], [4, 8, 4, 12, 12, 12, S, G], [6, 12, 6, 10, 16, 10, S]] },
  { key: 'coupling', name: 'Coupling', cat: 'Vehicles', turns: 'dir', parts: [[3, 0, 3, 13, 3, 13, D], [6, 3, 6, 10, 10, 10, S], [4, 10, 5, 12, 14, 11, D]] },
  { key: 'winch', name: 'Winch', cat: 'Vehicles', turns: 'dir', parts: [[1, 0, 1, 4, 12, 15, D], [12, 0, 1, 15, 12, 15, D], [4, 3, 3, 12, 13, 13, 'rope']] },
  // power
  { key: 'shaft', name: 'Shaft', cat: 'Machines', turns: 'axis', parts: [[6, 0, 6, 10, 16, 10, S]], solid: true },
  { key: 'gearbox', name: 'Gearbox', cat: 'Machines', turns: '', parts: [[1, 1, 1, 15, 15, 15, 'gearbox'], [5, 0, 5, 11, 16, 11, S], [0, 5, 5, 16, 11, 11, S], [5, 5, 0, 11, 11, 16, S]] },
  { key: 'crank', name: 'Hand Crank', cat: 'Machines', turns: 'dir', sound: 'wood', parts: [[4, 0, 4, 12, 5, 12, W], [7, 5, 7, 9, 9, 9, S]], loose: [[7, 9, 1, 9, 11, 9, W], [7, 11, 1, 9, 16, 3, W]] },
  { key: 'steam_engine', name: 'Steam Engine', cat: 'Machines', turns: 'rot', emit: 14, parts: [[0, 0, 0, 16, 4, 16, 'brick'], [1, 4, 1, 15, 13, 15, 'boiler', C], [3, 4, 15, 13, 11, 16, 'engine_door'], [11, 13, 3, 14, 16, 6, D]], lit: [[0, 0, 0, 16, 4, 16, 'brick'], [1, 4, 1, 15, 13, 15, 'boiler', C], [3, 4, 15, 13, 11, 16, 'engine_fire'], [11, 13, 3, 14, 16, 6, D]] },
  { key: 'combustion_engine', name: 'Combustion Engine', cat: 'Machines', turns: 'rot', parts: [[1, 0, 1, 15, 9, 15, 'engine_side', 'engine_top'], [3, 9, 2, 6, 14, 14, D, 'cylinder'], [10, 9, 2, 13, 14, 14, D, 'cylinder'], [6, 9, 5, 10, 12, 11, R], [5, 3, 15, 11, 9, 16, G]] },
  { key: 'motor', name: 'Electric Motor', cat: 'Machines', turns: 'rot', parts: [[1, 0, 2, 15, 3, 14, D], [2, 3, 1, 14, 14, 15, 'motor'], [6, 7, 15, 10, 11, 16, S], [5, 14, 5, 11, 16, 11, 'cable_red']] },
  { key: 'generator', name: 'Generator', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 3, 16, D], [2, 3, 1, 14, 15, 15, C], [1, 5, 4, 15, 13, 12, 'motor'], [6, 7, 15, 10, 11, 16, S]] },
  { key: 'battery', name: 'Battery', cat: 'Machines', turns: '', parts: [[1, 0, 1, 15, 13, 15, 'battery', 'battery_top'], [3, 13, 6, 6, 15, 10, C], [10, 13, 6, 13, 15, 10, S]] },
  { key: 'solar_panel', name: 'Solar Panel', cat: 'Machines', turns: '', parts: [[0, 0, 0, 16, 4, 16, A, 'solar']], sound: 'glass' },
  { key: 'power_cable', name: 'Power Cable', cat: 'Machines', turns: '', parts: [[5, 5, 5, 11, 11, 11, 'power_cable']] },
  { key: 'pipe', name: 'Pipe', cat: 'Machines', turns: '', parts: [[4, 4, 4, 12, 12, 12, 'pipe']] },
  { key: 'tank', name: 'Tank', cat: 'Machines', turns: '', parts: [[0, 0, 0, 16, 2, 16, D], [1, 2, 1, 15, 14, 15, 'tank'], [0, 14, 0, 16, 16, 16, D]] },
  { key: 'pump', name: 'Pump', cat: 'Machines', turns: 'dir', parts: [[1, 0, 1, 15, 9, 15, C, V], [4, 9, 4, 12, 13, 12, 'pipe'], [2, 13, 2, 14, 16, 14, 'grate']] },
  // vehicles
  { key: 'helm', name: 'Helm', cat: 'Vehicles', turns: 'rot', sound: 'wood', parts: [[3, 0, 5, 13, 10, 12, 'walnut_planks'], [2, 10, 4, 14, 13, 13, 'helm_side', 'helm_top'], [5, 11, 2, 11, 16, 4, B]] },
  { key: 'wheel', name: 'Wheel', cat: 'Vehicles', turns: 'rot', parts: [[6, 6, 0, 10, 10, 6, D], [5, 10, 0, 11, 13, 4, S]], loose: [[2, 0, 5, 14, 16, 11, R], [0, 2, 5, 16, 14, 11, R], [4, 4, 11, 12, 12, 12, S], [7, 7, 12, 9, 9, 13, B]] },
  { key: 'rail_truck', name: 'Rail Truck', cat: 'Vehicles', turns: 'rot', parts: [[1, 8, 0, 15, 14, 16, D], [5, 14, 5, 11, 16, 11, S], [0, 0, 1, 2, 7, 7, S], [14, 0, 1, 16, 7, 7, S], [0, 0, 9, 2, 7, 15, S], [14, 0, 9, 16, 7, 15, S], [2, 3, 3, 14, 5, 5, S], [2, 3, 11, 14, 5, 13, S]] },
  { key: 'burner', name: 'Burner', cat: 'Vehicles', turns: '', emit: 26, parts: [[2, 0, 2, 14, 5, 14, B, V], [4, 5, 4, 12, 9, 12, D, 'grate']], lit: [[2, 0, 2, 14, 5, 14, B, V], [4, 5, 4, 12, 9, 12, D, 'glow']] },
  { key: 'headlight', name: 'Headlight', cat: 'Vehicles', turns: 'dir', emit: 31, parts: [[3, 0, 3, 13, 5, 13, D, 'headlight']], lit: [[3, 0, 3, 13, 5, 13, D, 'headlight_on']] },
  // machines
  { key: 'crusher', name: 'Crusher', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 9, 16, 'machine_side'], [0, 9, 0, 16, 16, 3, D], [0, 9, 13, 16, 16, 16, D], [0, 9, 3, 3, 16, 13, D], [13, 9, 3, 16, 16, 13, D]], loose: [[3, 9, 4, 13, 14, 7, G], [3, 9, 9, 13, 14, 12, G]] },
  { key: 'press', name: 'Press', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 4, 16, 'machine_side', S], [0, 4, 1, 3, 13, 15, D], [13, 4, 1, 16, 13, 15, D], [0, 13, 0, 16, 16, 16, 'machine_side', D]], loose: [[6, 9, 6, 10, 13, 10, S], [4, 7, 4, 12, 9, 12, S]] },
  { key: 'saw', name: 'Saw', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 9, 16, 'machine_side', W]], loose: [[7, 9, 2, 9, 15, 14, 'saw_blade']] },
  { key: 'mixer', name: 'Mixer', cat: 'Machines', turns: 'rot', parts: [[1, 0, 1, 15, 2, 15, D], [2, 2, 2, 14, 11, 14, C, D], [0, 11, 5, 16, 13, 11, B], [6, 13, 6, 10, 16, 10, S]] },
  { key: 'refinery', name: 'Refinery', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 5, 16, 'machine_side', S], [1, 5, 2, 8, 16, 9, 'pipe', D], [9, 5, 6, 15, 13, 12, C, B], [8, 9, 5, 9, 11, 7, B], [2, 5, 11, 6, 9, 15, 'gauge']] },
  { key: 'drill_head', name: 'Drill Head', cat: 'Machines', turns: 'dir', parts: [[1, 0, 1, 15, 5, 15, 'machine_side', D]], loose: [[3, 5, 3, 13, 9, 13, 'drill'], [5, 9, 5, 11, 13, 11, 'drill'], [7, 13, 7, 9, 16, 9, 'drill']] },
  { key: 'plow', name: 'Plow Blade', cat: 'Machines', turns: 'rot', parts: [[0, 0, 11, 16, 3, 16, S], [0, 3, 9, 16, 9, 12, 'riveted'], [0, 9, 8, 16, 16, 11, 'riveted'], [4, 5, 0, 7, 11, 9, D], [9, 5, 0, 12, 11, 9, D]] },
  { key: 'blueprint_table', name: 'Blueprint Table', cat: 'Machines', turns: 'rot', sound: 'wood', parts: [[1, 0, 1, 3, 12, 3, W], [13, 0, 1, 15, 12, 3, W], [1, 0, 13, 3, 12, 15, W], [13, 0, 13, 15, 12, 15, W], [0, 12, 0, 16, 15, 16, W, 'blueprint_top']] },
]
/** Those that came with v0.3. They stand in a list of their own, so that the numbers of older blocks stay what they were. */
export const LATER: Machine[] = [
  // weapons
  { key: 'breech', name: 'Breech', cat: 'Weapons', turns: 'dir', parts: [[1, 0, 1, 15, 3, 15, D, 'breech_door'], [0, 3, 0, 16, 16, 16, 'gunmetal', 'gun_bore']] },
  { key: 'hardpoint', name: 'Hardpoint', cat: 'Weapons', turns: 'dir', parts: [[3, 0, 3, 13, 2, 13, D, S], [5, 2, 5, 11, 5, 11, 'hardpoint']] },
  { key: 'shell', name: 'Placed Shell', hidden: true, cat: 'Weapons', turns: 'dir', parts: [[4, 0, 4, 12, 1, 12, D]], loose: [[5, 1, 5, 11, 9, 11, 'gunmetal'], [6, 9, 6, 10, 12, 10, B]] },
  { key: 'weapon_bench', name: 'Weapon Workbench', cat: 'Weapons', turns: 'rot', parts: [[0, 0, 1, 3, 11, 15, 'gunmetal'], [13, 0, 1, 16, 11, 15, 'gunmetal'], [3, 3, 2, 13, 9, 3, D], [3, 5, 3, 13, 6, 14, W], [0, 11, 0, 16, 14, 16, D, 'weapon_top'], [11, 14, 4, 14, 16, 10, 'gunmetal', S]] },
  { key: 'gun_mount', name: 'Gun Mount', cat: 'Weapons', turns: 'dir', parts: [[2, 0, 2, 14, 3, 14, D, S], [6, 3, 6, 10, 9, 10, S]], loose: [[3, 9, 6, 5, 14, 10, D], [11, 9, 6, 13, 14, 10, D], [3, 8, 6, 13, 9, 10, D]] },
  { key: 'targeting', name: 'Targeting Block', cat: 'Weapons', turns: 'dir', parts: [[1, 0, 1, 15, 6, 15, 'gunmetal'], [3, 6, 3, 13, 12, 13, D, 'target_eye'], [1, 6, 6, 3, 15, 8, S]], lit: [[1, 0, 1, 15, 6, 15, 'gunmetal'], [3, 6, 3, 13, 12, 13, D, 'target_eye_on'], [1, 6, 6, 3, 15, 8, S]] },
  // eyes and ears
  { key: 'radar', name: 'Radar', cat: 'Machines', turns: '', parts: [[3, 0, 3, 13, 4, 13, D, S], [7, 4, 7, 9, 8, 9, S]], loose: [[1, 8, 7, 15, 15, 8, 'radar_mesh'], [6, 9, 8, 10, 12, 11, D]] },
  { key: 'sonar', name: 'Sonar', cat: 'Vehicles', turns: 'dir', parts: [[1, 0, 1, 15, 4, 15, D], [3, 4, 3, 13, 10, 13, 'sonar'], [5, 10, 5, 11, 12, 11, 'sonar']] },
  { key: 'camera', name: 'Camera', cat: 'Machines', turns: 'dir', parts: [[5, 0, 5, 11, 3, 11, D], [3, 3, 3, 13, 11, 13, 'gunmetal'], [5, 11, 5, 11, 15, 11, D, 'camera_lens']] },
  { key: 'screen', name: 'Screen', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 16, 16, 2, D, D], [0, 0, 2, 16, 16, 3, 'screen']] },
  // boats and aircraft
  { key: 'ballast', name: 'Ballast Tank', cat: 'Vehicles', turns: '', parts: [[0, 0, 0, 16, 2, 16, D], [1, 2, 1, 15, 14, 15, 'ballast'], [0, 14, 0, 16, 16, 16, D, 'grate']] },
  { key: 'jet_engine', name: 'Jet Engine', cat: 'Vehicles', turns: 'dir', emit: 12, parts: [[2, 0, 2, 14, 3, 14, D, 'jet_hot'], [0, 3, 0, 16, 14, 16, 'jet_side'], [1, 14, 1, 15, 16, 15, S, 'jet_fan']], lit: [[2, 0, 2, 14, 3, 14, D, 'jet_hot_on'], [0, 3, 0, 16, 14, 16, 'jet_side'], [1, 14, 1, 15, 16, 15, S, 'jet_fan']] },
  // moving things about
  { key: 'belt', name: 'Belt', cat: 'Machines', turns: 'rot', parts: [[0, 0, 0, 2, 6, 16, 'belt_side'], [14, 0, 0, 16, 6, 16, 'belt_side'], [2, 1, 0, 14, 5, 16, D, 'belt']] },
  { key: 'chute', name: 'Chute', cat: 'Machines', turns: 'dir', parts: [[1, 0, 1, 15, 6, 15, 'chute', 'chute_in'], [4, 6, 4, 12, 16, 12, 'chute', 'chute_in']] },
  { key: 'arm', name: 'Mechanical Arm', cat: 'Machines', turns: '', parts: [[1, 0, 1, 15, 3, 15, D, S], [4, 3, 4, 12, 7, 12, B, G]], loose: [[7, 7, 7, 9, 15, 9, S], [6, 13, 6, 10, 16, 14, B]] },
  { key: 'keeper', name: 'Area Keeper', cat: 'Machines', turns: '', emit: 14, parts: [[1, 0, 1, 15, 4, 15, D], [3, 4, 3, 13, 13, 13, 'keeper'], [1, 13, 1, 15, 16, 15, D, B]], lit: [[1, 0, 1, 15, 4, 15, D], [3, 4, 3, 13, 13, 13, 'keeper_on'], [1, 13, 1, 15, 16, 15, D, B]] },
  // for ships that planes land on: both lie flush with the deck. The arrow points where the catapult throws
  { key: 'catapult', name: 'Catapult Track', cat: 'Vehicles', turns: 'rot', parts: [[0, 0, 0, 16, 15, 16, D], [0, 15, 0, 5, 16, 16, 'gunmetal'], [11, 15, 0, 16, 16, 16, 'gunmetal'], [6, 15, 1, 10, 16, 8, S], [5, 15, 8, 11, 16, 11, B], [6, 15, 11, 10, 16, 13, B], [7, 15, 13, 9, 16, 15, B]] },
  { key: 'arrester', name: 'Arresting Cable', cat: 'Vehicles', turns: 'rot', parts: [[0, 0, 0, 16, 14, 16, D], [0, 14, 0, 16, 16, 5, 'gunmetal'], [0, 14, 11, 16, 16, 16, 'gunmetal'], [0, 14, 7, 16, 16, 9, 'rope']] },
]
/** Those that came with v0.3.1: from ore to bomb. */
export const NEWEST: Machine[] = [
  { key: 'centrifuge', name: 'Centrifuge', cat: 'Machines', turns: 'rot', emit: 6, parts: [[1, 0, 1, 15, 3, 15, D, S], [3, 3, 3, 13, 5, 13, 'centrifuge_ring'], [5, 13, 5, 11, 16, 11, B, V], [2, 3, 7, 3, 14, 9, C], [13, 3, 7, 14, 14, 9, C], [5, 0, 15, 11, 4, 16, 'centrifuge_dial']], lit: [[1, 0, 1, 15, 3, 15, D, S], [3, 3, 3, 13, 5, 13, 'centrifuge_ring_on'], [5, 13, 5, 11, 16, 11, B, V], [2, 3, 7, 3, 14, 9, C], [13, 3, 7, 14, 14, 9, C], [5, 0, 15, 11, 4, 16, 'centrifuge_dial_on']], loose: [[4, 5, 4, 12, 13, 12, 'centrifuge', S]] },
  { key: 'reactor', name: 'Reactor', cat: 'Machines', turns: 'rot', emit: 20, parts: [[0, 0, 0, 16, 2, 16, D], [1, 2, 1, 15, 12, 15, 'reactor', 'reactor_top'], [0, 12, 0, 16, 14, 16, 'riveted', 'reactor_top']], lit: [[0, 0, 0, 16, 2, 16, D], [1, 2, 1, 15, 12, 15, 'reactor_on', 'reactor_top_on'], [0, 12, 0, 16, 14, 16, 'riveted', 'reactor_top_on']], loose: [[4, 12, 4, 6, 15, 6, S], [10, 12, 4, 12, 15, 6, S], [4, 12, 10, 6, 15, 12, S], [10, 12, 10, 12, 15, 12, S]] },
  { key: 'bomb_bench', name: 'Bomb Assembly Bench', cat: 'Weapons', turns: 'rot', parts: [[0, 0, 1, 3, 9, 15, 'hazard'], [13, 0, 1, 16, 9, 15, 'hazard'], [3, 2, 2, 13, 4, 14, D], [0, 9, 0, 16, 11, 16, D, 'bomb_top'], [1, 11, 1, 3, 16, 3, S], [13, 11, 1, 15, 16, 3, S], [1, 14, 3, 15, 16, 5, 'hazard'], [7, 11, 3, 9, 14, 5, D]] },
  { key: 'nuke', name: 'Nuclear Bomb', hidden: true, cat: 'Weapons', turns: 'rot', parts: [[2, 0, 1, 14, 1, 15, D], [2, 1, 3, 4, 4, 5, 'hazard'], [12, 1, 3, 14, 4, 5, 'hazard'], [2, 1, 11, 4, 4, 13, 'hazard'], [12, 1, 11, 14, 4, 13, 'hazard']], loose: [[4, 2, 1, 12, 10, 15, 'gunmetal']] },
]
export const ALL_MACHINES = [...MACHINES, ...LATER, ...NEWEST]
export const machineOf = new Map(ALL_MACHINES.map((m) => [m.key, m]))
/** The bit that says a machine is switched on. */
export const ON: Record<Turns, number> = { dir: 8, rot: 4, axis: 4, '': 1 }
/** Ways a wing or flap can lie: flat, upright facing east or south, and rising towards one of the four sides. */
export const WING_FORMS = 4
