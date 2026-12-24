import type { Cfg } from '../net/codec'
import { GIVES, NEEDS } from './power'

/** One setting in the window of a machine. */
export type Field = { id: string; name: string; when?: (c: Cfg) => boolean } & (
  | { type: 'pick'; of: [string, string][]; def: string }
  | { type: 'num'; min: number; max: number; step?: number; unit?: string; def: number | ((c: Cfg) => number) }
  | { type: 'yes'; def: boolean }
  | { type: 'text'; def: string; hint?: string; most?: number }
  | { type: 'item'; hint?: string })
export interface Form { text: string; fields: Field[] }
const yn = (id: string, name: string, auto: string, yes: string, no: string): Field => ({ id, name, type: 'pick', def: '', of: [['', auto], ['yes', yes], ['no', no]] })
const spins = (c: Cfg) => !c.mode || c.mode === 'spin'
const MODE = (on: string, set: string): Field => ({ id: 'mode', name: 'A signal', type: 'pick', def: 'on', of: [['on', on], ['set', set]] })

/** What the window of each machine offers. Logic blocks, sensors and helms have windows of their own. */
export const FORMS: Record<string, Form> = {
  piston: { text: 'Pushes the block on its plate, and everything glued to it, straight ahead.', fields: [{ id: 'to', name: 'Pushes out by', type: 'num', min: 1, max: 8, unit: 'blocks', def: 1 }, { id: 'speed', name: 'Speed', type: 'num', min: 0.5, max: 20, step: 0.5, unit: 'blocks a second', def: 5 }, MODE('pushes it out', 'sets how far, 0 to 100')] },
  slider: { text: 'Carries the block on its plate, and everything glued to it, along a line.', fields: [{ id: 'to', name: 'Carries it for', type: 'num', min: 1, max: 64, unit: 'blocks', def: 4 }, { id: 'speed', name: 'Speed', type: 'num', min: 0.5, max: 20, step: 0.5, unit: 'blocks a second', def: 3 }, MODE('sends it to the far end', 'sets how far, 0 to 100')] },
  hinge: { text: 'Turns the block on its plate, and everything glued to it, around its pin.', fields: [{ id: 'to', name: 'Turns to', type: 'num', min: -180, max: 180, step: 5, unit: 'degrees', def: 90 }, { id: 'from', name: 'Starts at', type: 'num', min: -180, max: 180, step: 5, unit: 'degrees', def: 0 }, { id: 'speed', name: 'Speed', type: 'num', min: 5, max: 360, step: 5, unit: 'degrees a second', def: 90 }, MODE('turns it', 'sets the angle, −100 to 100')] },
  hub: { text: 'Turns what is built on it. Blades make it a propeller, a windmill or a water wheel; a round ring of blocks makes it a wheel.', fields: [
    { id: 'mode', name: 'Use', type: 'pick', def: 'spin', of: [['spin', 'keeps turning'], ['on', 'turns to an angle'], ['set', 'follows a signal']] },
    { id: 'role', name: 'On a vehicle', type: 'pick', def: '', when: spins, of: [['', 'decides by itself'], ['wheel', 'is a wheel'], ['spin', 'just turns']] },
    { id: 'speed', name: 'Speed', type: 'num', min: 5, max: 360, step: 5, unit: 'degrees a second', def: (c) => (spins(c) ? 60 : 90) }, { id: 'to', name: 'Turns to', type: 'num', min: -360, max: 360, step: 5, unit: 'degrees', def: 90, when: (c) => !spins(c) }, { id: 'from', name: 'Starts at', type: 'num', min: -360, max: 360, step: 5, unit: 'degrees', def: 0, when: (c) => !spins(c) }] },
  gauge: { text: 'Shows the signal that leads to it.', fields: [{ id: 'look', name: 'Shows', type: 'pick', def: '', of: [['', 'a needle'], ['bar', 'a bar'], ['number', 'the number']] }, { id: 'label', name: 'Label', type: 'text', def: '', most: 16 }] },
  sounder: { text: 'Sounds while a signal leads to it.', fields: [{ id: 'sound', name: 'Sound', type: 'pick', def: 'horn', of: [['horn', 'horn'], ['whistle', 'steam whistle'], ['bell', 'bell'], ['siren', 'siren'], ['beep', 'beep'], ['note', 'note']] }, { id: 'note', name: 'Pitch', type: 'num', min: 0, max: 24, def: 12, unit: 'half steps', when: (c) => c.sound === 'note' || c.sound === 'horn' || !c.sound || c.sound === 'bell' }, { id: 'bend', name: 'The signal sets the pitch', type: 'yes', def: false }, { id: 'far', name: 'Heard for', type: 'num', min: 8, max: 160, step: 8, unit: 'blocks', def: 48 }] },
  radio: { text: 'Passes a signal through the air, up to 200 blocks.', fields: [{ id: 'mode', name: 'This one', type: 'pick', def: 'send', of: [['send', 'sends'], ['receive', 'receives']] }, { id: 'ch', name: 'Channel', type: 'text', def: '1', most: 24 }] },
  gearbox: { text: 'Takes turning around corners, and changes how fast one side goes.', fields: [{ id: 'fast', name: 'Faster side', type: 'pick', def: '', of: [['', 'none'], ['0', 'east'], ['1', 'west'], ['2', 'up'], ['3', 'down'], ['4', 'south'], ['5', 'north']] }, { id: 'gear', name: 'How much faster', type: 'num', min: 2, max: 8, def: 2, unit: 'times', when: (c) => c.fast !== undefined && c.fast !== '' }] },
  wheel: { text: 'Rolls, springs and steers. The helm decides what each one does, unless you say so here.', fields: [{ id: 'size', name: 'Size', type: 'num', min: 1, max: 3, step: 0.5, unit: 'blocks across', def: 1 }, { id: 'steer', name: 'Steers', type: 'pick', def: '', of: [['', 'if it is at the front'], ['yes', 'yes'], ['back', 'the other way'], ['no', 'no']] }, yn('drive', 'Driven', 'unless it is a plane', 'yes', 'no'), yn('brake', 'Brakes', 'yes', 'yes', 'no'), { id: 'soft', name: 'Suspension', type: 'num', min: 0, max: 2, step: 0.25, def: 1, unit: 'soft' }, { id: 'track', name: 'Tracks run around this side', type: 'yes', def: false }, { id: 'look', name: 'Looks like', type: 'pick', def: '', when: (c) => !c.track, of: [['', 'a tire'], ['spoke', 'spokes of red iron'], ['wood', 'wood, for a cart']] }] },
  flap: { text: 'The moving part of a wing, tail or rudder.', fields: [{ id: 'role', name: 'It', type: 'pick', def: '', of: [['', 'decides by itself'], ['pitch', 'lifts and lowers the nose'], ['roll', 'rolls'], ['yaw', 'steers'], ['none', 'only listens to signals']] }, { id: 'invert', name: 'The other way round', type: 'yes', def: false }] },
  seat: { text: 'Whoever sits here can drive, and every key they press is a signal: link it with the Link Tool.', fields: [{ id: 'role', name: 'For', type: 'pick', def: '', of: [['', 'driving, if nobody else does'], ['driver', 'the driver'], ['passenger', 'passengers'], ['eject', 'whoever a signal may throw out']] }, { id: 'own', name: 'Its own key for that', type: 'pick', def: '', when: (c) => c.role === 'eject', of: [['', 'none'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`${n}`, `key ${n}`] as [string, string])] }] },
  coupling: { text: 'Joins another coupling close to it, for trailers and wagons. A signal lets go.', fields: [{ id: 'stiff', name: 'The joint', type: 'pick', def: '', of: [['', 'turns freely'], ['bar', 'is a stiff bar']] }] },
  winch: { text: 'Lets a hook down on a rope and pulls it up. A signal of 100 lets out rope, −100 takes it in. The hook takes hold of what it touches.', fields: [{ id: 'most', name: 'Rope', type: 'num', min: 2, max: 48, unit: 'blocks', def: 24 }, { id: 'speed', name: 'Speed', type: 'num', min: 0.5, max: 8, step: 0.5, unit: 'blocks a second', def: 3 }, { id: 'free', name: 'The hook', type: 'pick', def: '', of: [['', 'takes hold by itself'], ['no', 'takes hold only when a signal says so']] }] },
  headlight: { text: 'Lights the way ahead while a signal is on, or when you use it.', fields: [] },
  burner: { text: 'Heats the air in a balloon above it. It takes fuel, coal or charcoal.', fields: [] },
  drill_head: { text: 'Breaks the blocks ahead while it has power, and puts them into chests on the same vehicle or beside it.', fields: [{ id: 'keep', name: 'Works', type: 'pick', def: '', of: [['', 'whenever it has power'], ['sig', 'only while a signal is on']] }] },
  plow: { text: 'Shaves soft ground level in front of a vehicle, and fills holes with it.', fields: [{ id: 'low', name: 'Shaves down to', type: 'pick', def: '', of: [['', 'the ground the wheels stand on'], ['1', 'one block lower'], ['-1', 'one block higher']] }, { id: 'keep', name: 'Works', type: 'pick', def: '', of: [['', 'while it moves ahead'], ['sig', 'only while a signal is on']] }] },
  pump: { text: 'Moves liquid from the side it points at into the tanks behind it, or water out of a hull.', fields: [{ id: 'keep', name: 'Works', type: 'pick', def: '', of: [['', 'by itself'], ['sig', 'only while a signal is on']] }] },
  steam_engine: { text: 'Burns coal, charcoal or wood from a chest beside it. Heavy and strong.', fields: [] },
  combustion_engine: { text: 'Burns fuel from a tank. Light and quick.', fields: [] },
  motor: { text: 'Turns current into turning, without fuel or smoke.', fields: [] },
  generator: { text: 'Makes current while something turns it.', fields: [] },
  battery: { text: 'Keeps current for later.', fields: [] }, solar_panel: { text: 'Makes current while the sun shines on it.', fields: [] }, tank: { text: 'Holds 16 buckets of water, oil or fuel. Use a bucket on it to fill or empty it.', fields: [] },
  shaft: { text: 'Carries turning along its line.', fields: [] }, pipe: { text: 'Joins tanks, pumps and engines.', fields: [] }, power_cable: { text: 'Carries current.', fields: [] }, cable_bundle: { text: 'All sixteen colors of cable in one block.', fields: [] },
  rail_truck: { text: 'Follows the rails and carries what is built on it.', fields: [{ id: 'drive', name: 'Driven', type: 'pick', def: '', of: [['', 'yes'], ['no', 'no']] }] },
  crank: { text: 'Hold the right mouse button to turn it.', fields: [] },
}
/** Outputs with names of their own, besides the plain one. */
const SEAT: [string, string][] = [['', 'any key'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`${n}`, `key ${n}`] as [string, string]), ['gas', 'gas, W and S'], ['steer', 'steering, A and D'], ['lift', 'Space and Shift'], ['fire', 'left mouse'], ['aim', 'right mouse'], ['w', 'W'], ['s', 'S'], ['a', 'A'], ['d', 'D'], ['up', 'Space'], ['down', 'Shift'], ['taken', 'someone sits here']]
const MOVER: [string, string][] = [['end', 'at the far end'], ['start', 'at the start'], ['moving', 'moving'], ['stuck', 'something is in the way']]
export const OUTS: Record<string, [string, string][]> = { seat: SEAT, piston: MOVER, slider: MOVER, hinge: MOVER, hub: MOVER, winch: [['hold', 'holds something'], ['end', 'all rope out'], ['start', 'all rope in']], coupling: [['hold', 'joined']] }
export const INS: Record<string, [string, string][]> = { logic: [['', 'first'], ['b', 'second']], helm: [['gas', 'gas'], ['steer', 'steering'], ['lift', 'up and down'], ['brake', 'brake']], piston: [['', 'move'], ['stop', 'stop']], slider: [['', 'move'], ['stop', 'stop']], hinge: [['', 'move'], ['stop', 'stop']], hub: [['', 'turn'], ['stop', 'stop']], winch: [['', 'rope'], ['grab', 'take hold'], ['drop', 'let go']] }
/** Machines that listen to a signal. */
export const HEARS = new Set(['logic', 'helm', 'piston', 'slider', 'hinge', 'hub', 'gauge', 'sounder', 'radio', 'wheel', 'flap', 'coupling', 'winch', 'headlight', 'burner', 'drill_head', 'plow', 'pump', 'steam_engine', 'combustion_engine', 'motor', 'generator', 'rail_switch', 'seat', 'crusher', 'press', 'saw', 'mixer', 'refinery'])
/** And those that give one. */
export const SAYS = new Set(['logic', 'sensor', 'radio', 'seat', 'piston', 'slider', 'hinge', 'hub', 'winch', 'coupling'])
export const POWERY = new Set([...Object.keys(GIVES), ...Object.keys(NEEDS), 'battery', 'solar_panel', 'wheel', 'shaft', 'gearbox', 'power_cable', 'burner', 'hub'])
