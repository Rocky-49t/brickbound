import type { Quality } from '../engine/render/quality'
export type Action = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'crouch' | 'sprint' | 'inventory' | 'chat' | 'command' | 'drop' | 'swap' | 'editor' | 'emotes' | 'camera' | 'auto' | 'roster' | 'players' | 'map' | 'minimap' | 'hud' | 'shot' | 'debug' | 'feedback' | 'smaller' | 'larger' | 'merge' | 'overlay' | 'handbook' | 'reload'
export const ACTIONS: Record<Action, [string, string]> = {
  forward: ['Move forward', 'KeyW'], back: ['Move back', 'KeyS'], left: ['Move left', 'KeyA'], right: ['Move right', 'KeyD'], jump: ['Jump, swim or fly up', 'Space'], crouch: ['Crouch or fly down', 'ShiftLeft'], sprint: ['Sprint', 'KeyR'],
  inventory: ['Inventory', 'KeyE'], drop: ['Drop item', 'KeyQ'], swap: ['Swap with other hand', 'KeyF'], editor: ['Open editor', 'KeyX'], chat: ['Chat', 'KeyT'], command: ['Command', 'Slash'], emotes: ['Emote wheel', 'KeyB'], camera: ['Change camera', 'KeyV'],
  reload: ['Load your gun', 'KeyC'], roster: ['Hold to see who is here', 'Tab'], players: ['Player details', 'KeyP'], map: ['Map and waypoints', 'KeyM'], minimap: ['Show or hide minimap', 'KeyN'], hud: ['Hide interface', 'F1'], shot: ['Screenshot', 'F2'], debug: ['Debug overlay', 'F3'], feedback: ['Suggest or report something', 'KeyJ'],
  smaller: ['Smaller blocks (creative)', 'BracketLeft'], larger: ['Larger blocks (creative)', 'BracketRight'], merge: ['Join small blocks to big ones (creative)', 'KeyG'], overlay: ['Machine overlay: weight, power, signals', 'KeyO'], handbook: ['Handbook of machines and vehicles', 'KeyH'], auto: ['Autopilot on or off', 'KeyZ'],
}
export type Preset = 'low' | 'medium' | 'high' | 'ultra' | 'custom'
export const STYLES = [['pixel', 'Pixelated'], ['standard', 'Smooth'], ['glass', 'Glass'], ['blueprint', 'Blueprint'], ['toybox', 'Toybox']] as const
export type Style = (typeof STYLES)[number][0]
export interface Settings {
  v: number
  preset: Preset; quality: Quality; dynamic: boolean; fpsLimit: number; showFps: boolean; fov: number
  sensitivity: number; invert: boolean; toggleSprint: boolean; toggleCrouch: boolean; autoJump: boolean; keys: Record<Action, string>
  master: number; effects: number; ambience: number; music: number; uiVolume: number
  theme: 'dark' | 'light' | 'system'; style: Style; uiScale: number; chatSize: number; chatOpacity: number; crosshair: 'cross' | 'dot' | 'ring'; filter: boolean
  showCoords: boolean; showWays: boolean; showCompass: boolean; minimap: boolean; minimapSize: number; minimapNorth: boolean
  heldLight: boolean; grassSides: boolean
  pack: 'default' | 'real'; packUi: boolean // texture pack, and whether it also changes the menus while playing
  contrast: boolean; colorblind: boolean; reducedMotion: boolean; viewBob: boolean; readable: boolean
  hotbars: Record<string, (string | null)[]> // saved hotbar layouts, by slot number
}
export const DEFAULTS: Settings = {
  v: 3,
  preset: 'medium', quality: { clouds: 1, shadows: 1, sway: true, bloom: true, ssao: false, shafts: false, aa: 'fxaa', viewDistance: 192, scale: 1, brightness: 0.5, saturation: 1.1 }, dynamic: true, fpsLimit: 0, showFps: false, fov: 75,
  sensitivity: 1, invert: false, toggleSprint: true, toggleCrouch: false, autoJump: false, keys: Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v[1]])) as Record<Action, string>,
  master: 0.8, effects: 0.8, ambience: 0.5, music: 0.35, uiVolume: 0.6,
  theme: 'dark', style: 'pixel', uiScale: 1, chatSize: 1, chatOpacity: 0.45, crosshair: 'cross', filter: false,
  showCoords: true, showWays: true, showCompass: false, minimap: false, minimapSize: 1, minimapNorth: true,
  heldLight: true, grassSides: false, pack: 'default', packUi: true,
  contrast: false, colorblind: false, reducedMotion: false, viewBob: true, readable: false, hotbars: {},
}
export function mergeSettings(s: any): Settings {
  const o = structuredClone(DEFAULTS) as any
  if (s && (s.v ?? 1) < 2) { // before the big update: automatic quality is gone, and Tab, N and F have new jobs
    s = { ...s, v: 2, dynamic: true, keys: { ...s.keys } }
    if (!['low', 'medium', 'high', 'ultra', 'custom'].includes(s.preset)) s.preset = 'medium'
    if (s.keys.editor === 'Tab') s.keys.editor = 'KeyX'
    if (s.quality) { s.quality = { ...s.quality, saturation: DEFAULTS.quality.saturation }; if (typeof s.quality.clouds !== 'number') delete s.quality.clouds }
  }
  // Pixelated became the look everyone starts with. Whoever never chose another one gets it too.
  if (s && (s.v ?? 1) < 3) s = { ...s, v: 3, style: s.style && s.style !== 'standard' ? s.style : 'pixel' }
  for (const k of Object.keys(o)) if (s && k in s && typeof s[k] === typeof o[k]) o[k] = typeof o[k] === 'object' ? { ...o[k], ...s[k] } : s[k]
  for (const k of Object.keys(o.keys)) if (!(k in ACTIONS)) delete o.keys[k]
  return o
}
export const keyName = (c: string) => ({ Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', Slash: '/', BracketLeft: '[', BracketRight: ']', Backquote: '`', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[c] ?? c.replace(/^Key|^Digit/, '')
/** Two actions on one key, except where they never clash. */
export const conflicts = (k: Record<Action, string>) => { const m = new Map<string, Action[]>(); for (const [a, c] of Object.entries(k)) m.set(c, [...(m.get(c) ?? []), a as Action]); return new Set([...m.values()].filter((v) => v.length > 1).flat()) }
