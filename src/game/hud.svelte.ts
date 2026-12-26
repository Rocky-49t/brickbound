import type { Role } from '../backend'
import type { Avatar } from '../content/avatar'
import type { TradeView } from '../content/trades'
import type { Stack } from './inventory'
import type { Clip, Mask, Region } from './editor/ops'
import type { Meta, Waypoint } from '../net/codec'
import type { Lookout, Panel } from './pilot'
import type { View } from './workshop'

export type Screen = 'none' | 'pause' | 'inventory' | 'chat' | 'emotes' | 'players' | 'map' | 'sign' | 'options' | 'game' | 'prefabs' | 'dead' | 'sleep' | 'feedback' | 'trade' | 'loom' | 'weapons' | 'bombs' | 'nuke' | 'machine' | 'blueprint' | 'handbook'
export type Bench = '' | 'table' | 'chest' | 'chest2' | 'barrel' | 'furnace' | 'grave' | 'mill' | 'hold'
export interface ChatLine { id: number; from: string; text: string; kind: 'chat' | 'info' | 'announce' | 'whisper'; role?: Role; to?: string; sent?: boolean; at: number }
export interface Seat { pid: number; name: string; role: Role; admin: boolean; ping: number; host: boolean; me: boolean; relayed: boolean; avatar: Avatar }
const START = {
  screen: 'none' as Screen,
  locked: false, // pointer lock
  loading: 'Loading…' as string, progress: 0,
  status: '' as string, // banner while reconnecting
  ended: '' as string,
  hidden: false,
  debug: [] as string[],
  fps: 0,
  slots: [] as Stack[], cursor: null as Stack, selected: 0, heldName: '', heldAt: 0,
  chat: [] as ChatLine[], draft: '',
  level: 0, size: 1, merge: false, // of the blocks being built with, and of the player; whether small blocks join bigger ones
  pos: [0, 0, 0] as number[], heading: 0, look: '', place: '',
  players: [] as Seat[], roster: false, // the quick list while its key is held
  role: 'visitor' as Role, canBuild: false, saved: '' as '' | 'saving' | 'saved' | 'failed', unsaved: false,
  toast: '', toastAt: 0, earned: 0, earnedAt: 0,
  sign: null as null | { x: number; y: number; z: number; meta: Meta; floating: boolean; /** Where in a split block a small sign is, 0–15 each way. */ cell?: [number, number, number] },
  link: null as null | { count: number; from: string; out: string; more: boolean }, loom: null as null | { x: number; y: number; z: number },
  trade: null as null | TradeView, charge: 0,
  /** Where a seeker sees its target on the screen, and how sure it is of it. */
  lock: null as null | { x: number; y: number; f: number; full: boolean }, /** Is there anything to fire on the vehicle one sits in? */ armed: false,
  /** The gun in hand: rounds in it and in the bag (−1 without end), how far loading has come, and how wide it strays on the screen. */
  gun: null as null | { n: number; most: number; left: number; load: string; busy: number; gap: number; aim: boolean; scope: number; name: string; item: string },
  /** A shot of mine has hit someone: when, whether on the head, and whether it was the last. */
  struck: { at: 0, head: false, last: false },
  /** The animal being ridden: its health, and speed and jump from 0 to 1. */
  mount: null as null | { hp: number; full: number; speed: number; jump: number; pace: number; leap: number; tame: boolean; hurt: number },
  /** The vehicle one sits in, and where on the screen its nose points. */
  /** The vehicle whose route is drawn on the map, 0 for the one I drive. */
  route: 0,
  drive: null as null | Panel, /** The frame around what a camera sees. */ lookout: null as null | Lookout, nose: null as null | [number, number],
  /** The machine whose window is open, whether the overlay is on, and what it says. */
  machine: null as null | { k: number; key: string; x: number; y: number; z: number }, overlay: false, view: null as null | View,
  /** An outline in hand, or the corner to click next; what is being saved; what the outline one points at needs; the page the handbook is open at. */
  hold: null as null | { name: string; corner?: 1 | 2 }, saving: null as null | { k: number; size: number[] }, want: '', page: '',
  ways: [] as Waypoint[], points: [] as { name: string; color: string; dist: number; angle: number }[],
  icons: null as null | { url: string; index: Map<string, number>; rows: number; pack?: number },
  packing: 0, // how much of the texture pack is still to be drawn: 0 when there is nothing to do
  // Survival
  mode: 'creative' as 'creative' | 'survival', hunger: true, combat: true, map: true,
  hp: 20, food: 20, sat: 5, air: 15, armor: 0, burning: false, effects: [] as string[], hurt: 0, death: '', sleep: 0, cool: 1, aim: false, using: '',
  /** Radiation taken in so far, 0 to 100, what a Geiger counter in hand reads in percent (−1 without one), and how white the light of a blast makes the screen. */
  dose: 0, rays: -1, glare: 0,
  /** The nuclear bomb that is about to go off nearest. */
  alarm: null as null | { name: string; left: number; far: number; angle: number; inside: boolean; by: string; safe: boolean; lies: boolean },
  /** What hangs under the vehicle one sits in. */
  slung: null as null | { k: number; id: string; armed: boolean; n: number; /** Seconds it would fall for, how far away this vehicle is by then, and how far it reaches. */ t: number; far: number; reach: number },
  /** What the window with the backpack in it shows above the backpack. */
  bench: '' as Bench, side: false, /** Whose things a gravestone holds. */ owner: '', /** Which machine is open. */ mill: '', cook: { fire: 0, heat: 0, at: 0 },
}
export const hud = $state(structuredClone(START))
/** Back to how things are before a game has loaded. The icon sheet stays. */
export function resetHud() { const { icons: _, slots: _s, ...rest } = structuredClone(START); Object.assign(hud, rest) }
export type EdTool = 'select' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'pyramid' | 'wall' | 'line' | 'curve' | 'arch' | 'path' | 'floor' | 'paint' | 'biome' | 'swap' | 'raise' | 'lower' | 'smooth' | 'flatten' | 'scatter' | 'erase' | 'flood' | 'stamp'
export type Part = { id: string; weight: number }
export const ed = $state({
  on: false, tool: 'box' as EdTool,
  hollow: false, thickness: 1, caps: true, adjust: false,
  exact: false, w: 20, h: 20, d: 20,
  mix: [{ id: 'stone_brick', weight: 100 }] as Part[],
  gradient: '' as '' | 'up' | 'x' | 'z' | 'out', // blend the mix along a direction instead of at random
  mask: 'all' as Mask, erase: false,
  from: [{ id: 'dirt', weight: 1 }] as Part[], to: [{ id: 'grass', weight: 1 }] as Part[], // for the replace tool
  symX: false, symZ: false, symRot: false, sym: [0, 0],
  size: 4, cube: false, strength: 100,
  width: 3, smooth: true, bank: true, edge: '', arch: 'round' as 'round' | 'pointed' | 'flat', points: 0, // paths, curves and arches
  look: 'plains', land: true, hues: [true, true, false], // biome brush: change the ground, and paint the colours of grass, leaves and water
  area: false, // the replace and biome tools work on an area that is dragged out instead of under a brush
  any: false, small: false, // replace every block, and with them plants, doors and the like
  assets: [] as string[], spin: true, vary: true, // scattering assets
  goes: false, ready: true, // vehicles from the library are set going where they are placed
  afloat: false, // what is pasted goes onto water instead of the ground below it
  scale: 0, detail: 0, // size of what is pasted (1 = half, -1 = twice) and of the steps in round shapes
  phase: 'idle' as 'idle' | 'drag' | 'height' | 'pending' | 'stamp' | 'points',
  swapShapes: true, trees: true, // replace stairs and slabs along with their blocks; let the biome brush plant trees
  dims: '', region: null as Region | null, clip: false, hint: '', grid: true,
  undo: 0, redo: 0, confirm: null as null | { n: number; go: () => void },
  library: false, // the library is open to choose what to scatter
})
export type { Clip }
export function toast(t: string) { hud.toast = t; hud.toastAt = Date.now() }
