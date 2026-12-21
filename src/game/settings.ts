import type { Quality } from '../engine/render/quality'
export type Action = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'crouch' | 'sprint' | 'inventory' | 'chat' | 'command' | 'drop' | 'editor' | 'emotes' | 'camera' | 'players' | 'waypoint' | 'hud' | 'shot' | 'debug'
export const ACTIONS: Record<Action, [string, string]> = {
  forward: ['Move forward', 'KeyW'], back: ['Move back', 'KeyS'], left: ['Move left', 'KeyA'], right: ['Move right', 'KeyD'], jump: ['Jump / fly up', 'Space'], crouch: ['Crouch / fly down', 'ShiftLeft'], sprint: ['Sprint', 'KeyR'],
  inventory: ['Inventory', 'KeyE'], drop: ['Drop item', 'KeyQ'], editor: ['Open editor', 'Tab'], chat: ['Chat', 'KeyT'], command: ['Command', 'Slash'], emotes: ['Emote wheel', 'KeyB'], camera: ['Change camera', 'KeyV'],
  players: ['Player list', 'KeyP'], waypoint: ['Waypoints', 'KeyN'], hud: ['Hide interface', 'F1'], shot: ['Screenshot', 'F2'], debug: ['Debug overlay', 'F3'],
}
export type Preset = 'auto' | 'low' | 'medium' | 'high' | 'ultra' | 'custom'
export interface Settings {
  preset: Preset; quality: Quality; dynamic: boolean; fpsLimit: number; showFps: boolean; fov: number
  sensitivity: number; invert: boolean; toggleSprint: boolean; toggleCrouch: boolean; keys: Record<Action, string>
  master: number; effects: number; ambience: number; music: number; uiVolume: number
  theme: 'dark' | 'light' | 'system'; uiScale: number; chatSize: number; chatOpacity: number; crosshair: 'cross' | 'dot' | 'ring'; filter: boolean
  contrast: boolean; colorblind: boolean; reducedMotion: boolean; viewBob: boolean; readable: boolean
  hotbars: Record<string, (string | null)[]> // saved hotbar layouts, by slot number
}
export const DEFAULTS: Settings = {
  preset: 'auto', quality: { clouds: 1, shadows: 1, sway: true, bloom: true, ssao: false, aa: 'fxaa', viewDistance: 256, scale: 1, brightness: 0.5 }, dynamic: false, fpsLimit: 0, showFps: false, fov: 75,
  sensitivity: 1, invert: false, toggleSprint: true, toggleCrouch: false, keys: Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v[1]])) as Record<Action, string>,
  master: 0.8, effects: 0.8, ambience: 0.5, music: 0.35, uiVolume: 0.6,
  theme: 'dark', uiScale: 1, chatSize: 1, chatOpacity: 0.45, crosshair: 'cross', filter: false,
  contrast: false, colorblind: false, reducedMotion: false, viewBob: true, readable: false, hotbars: {},
}
export function mergeSettings(s: any): Settings {
  const o = structuredClone(DEFAULTS) as any
  for (const k of Object.keys(o)) if (s && k in s && typeof s[k] === typeof o[k]) o[k] = typeof o[k] === 'object' ? { ...o[k], ...s[k] } : s[k]
  return o
}
export const keyName = (c: string) => ({ Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', Slash: '/', Backquote: '`', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[c] ?? c.replace(/^Key|^Digit/, '')
/** Two actions on one key, except where they never clash. */
export const conflicts = (k: Record<Action, string>) => { const m = new Map<string, Action[]>(); for (const [a, c] of Object.entries(k)) m.set(c, [...(m.get(c) ?? []), a as Action]); return new Set([...m.values()].filter((v) => v.length > 1).flat()) }
