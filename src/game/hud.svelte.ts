import type { Role } from '../backend'
import type { Stack } from './inventory'
import type { Clip, Ingredient, Mask, Region } from './editor/ops'
import type { Meta } from '../net/codec'

export type Screen = 'none' | 'pause' | 'inventory' | 'chat' | 'emotes' | 'players' | 'waypoints' | 'sign' | 'options' | 'game' | 'prefabs'
export interface ChatLine { id: number; from: string; text: string; kind: 'chat' | 'info' | 'announce' | 'whisper'; role?: Role; to?: string; at: number }
export const hud = $state({
  screen: 'none' as Screen,
  locked: false, // pointer lock
  loading: 'Loading…' as string,
  status: '' as string, // banner while reconnecting
  ended: '' as string,
  hidden: false,
  debug: [] as string[],
  fps: 0,
  slots: [] as Stack[], cursor: null as Stack, selected: 0, heldName: '', heldAt: 0,
  chat: [] as ChatLine[], draft: '',
  pos: [0, 0, 0] as number[], heading: 0, look: '',
  players: [] as { pid: number; name: string; role: Role; admin: boolean; ping: number; host: boolean; me: boolean; relayed: boolean }[],
  role: 'visitor' as Role, canBuild: false, saved: '' as '' | 'saving' | 'saved' | 'failed', unsaved: false,
  prompt: '', toast: '', toastAt: 0, earned: 0, earnedAt: 0,
  sign: null as null | { x: number; y: number; z: number; meta: Meta; floating: boolean },
  link: null as null | { count: number },
  points: [] as { name: string; dist: number; angle: number }[],
  icons: null as null | { url: string; index: Map<string, number>; rows: number },
})
export type EdTool = 'select' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'pyramid' | 'wall' | 'line' | 'floor' | 'paint' | 'raise' | 'lower' | 'smooth' | 'scatter' | 'erase' | 'flood' | 'stamp'
export const ed = $state({
  on: false, tool: 'box' as EdTool,
  hollow: false, thickness: 1, caps: true, adjust: false,
  exact: false, w: 20, h: 20, d: 20,
  mix: [{ id: 'stone_brick', weight: 100 }] as { id: string; weight: number }[],
  mask: 'all' as Mask, erase: false,
  symX: false, symZ: false, symRot: false, sym: [511, 511],
  size: 4, cube: false, strength: 100,
  phase: 'idle' as 'idle' | 'drag' | 'height' | 'pending' | 'stamp',
  dims: '', region: null as Region | null, clip: false, hint: '', grid: true,
  undo: 0, redo: 0, confirm: null as null | { n: number; go: () => void },
})
export type { Clip, Ingredient }
export function toast(t: string) { hud.toast = t; hud.toastAt = Date.now() }
