import { CLOTH } from './blocks'
import type { Recipe, RGB, Tex } from './textures'

/** The brushes of textures.ts, handed over so that the two files do not need each other to start. */
interface Kit {
  hex: (h: string) => RGB; mul: (a: RGB, k: number) => RGB; mix: (a: RGB, b: RGB, t: number) => RGB; pal: (cs: string[]) => (t: number) => RGB
  plate: (c: string, rivets?: boolean) => Recipe; speckle: (cs: string[], blob?: number, grit?: number) => Recipe; planks: (cs: string[]) => Recipe; hue: (k: string) => RGB
}
/** Pictures for the machine update: 16×16 pixels, row 0 at the top. */
export function machineTiles(R: Record<string, Recipe | ((t: Tex) => void)>, { hex, mul, mix, pal, plate, speckle, planks, hue }: Kit) {
  const DARK = '#3d434c', BRASS = '#c9a04a', STEEL = '#9aa4ae'
  const rect = (t: Tex, x0: number, y0: number, x1: number, y1: number, c: RGB, noise = 0.06) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t.set(x, y, mul(c, 1 - noise / 2 + t.r() * noise)) }
  const frame = (t: Tex, x0: number, y0: number, x1: number, y1: number, c: RGB) => { for (let x = x0; x <= x1; x++) { t.set(x, y0, mul(c, 1.15)); t.set(x, y1, mul(c, 0.75)) } for (let y = y0; y <= y1; y++) { t.set(x0, y, mul(c, 1.08)); t.set(x1, y, mul(c, 0.8)) } }
  const disc = (t: Tex, cx: number, cy: number, r: number, f: (d: number, a: number) => RGB | null) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= r) { const c = f(d, Math.atan2(y - cy, x - cx)); if (c) t.set(x, y, c) } } }
  const rivets = (t: Tex, l: number[][], c: RGB) => { for (const [x, y] of l) { t.set(x, y, mul(c, 1.35)); t.shade(x, y + 1, 0.72) } }
  const on = (base: (t: Tex) => void, f: (t: Tex) => void) => (t: Tex) => { base(t); f(t) }

  R.iron_dark = plate(DARK, false); R.brass = plate(BRASS); R.aluminum = plate('#c3ccd4', false)
  R.riveted = on(plate('#6f7a86', false), (t) => { const c = hex('#6f7a86'); for (let i = 1; i < 16; i += 3) rivets(t, [[i, 1], [i, 13]], c); for (let x = 0; x < 16; x++) { t.shade(x, 7, 0.72); t.shade(x, 8, 1.12) } })
  R.brass_vent = on(plate(BRASS, false), (t) => { for (const y of [4, 7, 10]) for (let x = 3; x < 13; x++) { t.set(x, y, hex('#33291a')); t.shade(x, y + 1, 1.2) } })
  R.rubber = (t) => { const n = t.noise(4); t.each((x, y) => mul([44, 45, 49], 0.85 + n(x, y) * 0.2 + ((x + y) % 4 === 0 ? 0.18 : 0) + t.r() * 0.06)) }
  R.gear = (t) => { rect(t, 0, 0, 15, 15, hex('#2c3138')); const c = hex('#b9914a'); disc(t, 7.5, 7.5, 7.6, (d, a) => (d > 6 && Math.sin(a * 10) < 0 ? null : mul(c, d < 2 ? 0.45 : d > 2.2 && d < 4.6 && Math.sin(a * 5 + 0.4) > 0.55 ? 0.45 : 0.9 + (7 - d) * 0.03 + t.r() * 0.08))) }
  // signals
  for (const [k] of CLOTH) { const c = hue(k); R[`cable_${k}`] = (t) => t.each((x, y) => mul(c, 0.84 + (((x + y) & 3) === 0 ? 0.24 : 0) + t.r() * 0.08)) }
  R.cable_bundle = on(plate('#4c535d', false), (t) => { CLOTH.forEach(([k], i) => { const x = 2 + (i & 3) * 3 + (i & 2 ? 1 : 0), y = 2 + (i >> 2) * 3 + (i >> 3), c = hue(k); for (const [a, b, m] of [[0, 0, 1.1], [1, 0, 1], [0, 1, 0.95], [1, 1, 0.8]]) t.set(x + a, y + b, mul(c, m)) }) })
  R.logic_side = on(plate(DARK, false), (t) => { for (let x = 1; x < 15; x += 2) { t.set(x, 13, hex('#c9a04a')); t.set(x, 14, hex('#8d6f34')) } })
  const board = (lit: boolean) => on(speckle(['#1f5a44', '#246a4f', '#297558'], 4, 0.4), (t: Tex) => { const g = hex(lit ? '#7dffb0' : '#c9a04a'); for (const [x0, y0, x1, y1] of [[1, 3, 5, 3], [5, 3, 5, 6], [10, 6, 10, 2], [10, 2, 14, 2], [8, 11, 8, 14], [3, 12, 3, 9], [3, 9, 5, 9], [12, 12, 12, 9]]) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) t.set(x, y, g); rect(t, 5, 6, 10, 11, hex('#23262d')); frame(t, 5, 6, 10, 11, hex('#4a505b')); t.set(7, 8, lit ? hex('#a5ffc8') : hex('#8b929c')); t.set(8, 9, lit ? hex('#a5ffc8') : hex('#8b929c')) })
  R.logic_top = board(false); R.logic_top_on = board(true)
  const eye = (lit: boolean) => on(plate('#2d323a', false), (t: Tex) => disc(t, 7.5, 7.5, 6, (d) => (d > 5 ? hex(BRASS) : mix(hex(lit ? '#ffe9e0' : '#8fc7e8'), hex(lit ? '#ff4a2e' : '#1d3f63'), d / 5))))
  R.sensor_eye = eye(false); R.sensor_eye_on = eye(true)
  R.gauge = on(plate(BRASS, false), (t) => { disc(t, 7.5, 7.5, 6.4, (d, a) => { if (d > 5.6) return hex('#6d5423'); const k = ((a + Math.PI * 2.5) % (Math.PI * 2)) / (Math.PI * 2); return d > 4.2 && k > 0.12 && k < 0.88 ? (k > 0.72 ? hex('#cf3a33') : Math.floor(k * 24) % 3 ? hex('#efe7d2') : hex('#3a3527')) : hex('#efe7d2') }); t.set(7, 7, hex('#4a4030')); t.set(8, 8, hex('#4a4030')) })
  R.radio_top = on(plate(DARK, false), (t) => { for (let y = 3; y < 9; y += 2) for (let x = 2; x < 9; x++) t.set(x, y, hex('#1d2026')); disc(t, 11.5, 5.5, 2, () => hex(BRASS)); rect(t, 3, 11, 12, 12, hex('#ffc46b')); t.set(6, 11, hex('#cf3a33')); t.set(6, 12, hex('#cf3a33')) })
  R.horn = on(plate(BRASS, false), (t) => disc(t, 7.5, 7.5, 6, (d) => mul(hex(BRASS), d < 2 ? 0.25 : 0.45 + d * 0.11)))
  // movers
  R.piston_side = on(planks(['#6a5232', '#7a5f3a', '#8a6c43', '#99794c']), (t) => { rect(t, 0, 0, 15, 2, hex(STEEL)); rect(t, 0, 13, 15, 15, hex(DARK)); rivets(t, [[2, 1], [7, 1], [13, 1]], hex(STEEL)) })
  R.piston_top = on(plate(STEEL, false), (t) => { rect(t, 5, 5, 10, 10, hex('#565e69')); frame(t, 4, 4, 11, 11, hex(DARK)); rivets(t, [[1, 1], [13, 1], [1, 13], [13, 13]], hex(STEEL)) })
  R.slider_side = on(plate('#7a5f3a', false), (t) => { for (let y = 1; y < 15; y += 3) { rect(t, 3, y, 5, y, hex(STEEL)); rect(t, 10, y, 12, y, hex(STEEL)) } rect(t, 7, 0, 8, 15, hex(DARK)) })
  R.hub_side = on(plate(DARK, false), (t) => { rect(t, 0, 5, 15, 9, hex(BRASS)); for (let x = 1; x < 16; x += 3) rivets(t, [[x, 6]], hex(BRASS)) })
  R.rope = (t) => t.each((x, y) => mul(hex('#b69a66'), 0.7 + ((x + y * 2) % 4) * 0.11 + (y % 4 === 0 ? -0.2 : 0) + t.r() * 0.08))
  // power
  R.gearbox = on(R.gear, (t) => { frame(t, 0, 0, 15, 15, hex(DARK)); frame(t, 1, 1, 14, 14, hex('#59616c')); rivets(t, [[2, 2], [13, 2], [2, 12], [13, 12]], hex('#8b929c')) })
  R.boiler = on(plate('#a9602f', false), (t) => { for (const x of [3, 12]) for (let y = 0; y < 16; y++) t.set(x, y, mul(hex(BRASS), y % 3 ? 0.9 : 1.2)) })
  const stove = (lit: boolean) => on(plate('#2f343c', false), (t: Tex) => { frame(t, 3, 3, 12, 12, hex('#59616c')); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) t.set(x, y, x === 7 || x === 9 ? hex('#1b1d22') : lit ? mix(hex('#ff6a1a'), hex('#ffd76a'), t.r()) : hex('#14161a')) })
  R.engine_door = stove(false); R.engine_fire = stove(true)
  R.engine_side = on(plate('#b0463a', false), (t) => { for (let x = 2; x < 14; x += 2) for (let y = 4; y < 12; y++) t.shade(x, y, 0.62); rect(t, 0, 13, 15, 15, hex(DARK)) })
  R.engine_top = on(plate('#b0463a', false), (t) => { rect(t, 6, 3, 9, 12, hex('#23262d')); rivets(t, [[2, 2], [13, 2], [2, 12], [13, 12]], hex(STEEL)) })
  R.cylinder = on(plate(STEEL, false), (t) => { for (let y = 1; y < 15; y += 3) rect(t, 1, y, 14, y, hex('#59616c')) })
  R.motor = (t) => { t.each((x, y) => mul(hex(y > 3 && y < 12 ? (x % 2 ? '#b5682f' : '#d98645') : '#3f6f9e'), 0.88 + t.r() * 0.16)); for (let x = 0; x < 16; x++) { t.shade(x, 3, 0.6); t.shade(x, 12, 0.6) } }
  R.battery = on(plate(DARK, false), (t) => { rect(t, 2, 2, 13, 5, hex('#c57b52')); for (let i = 0; i < 4; i++) rect(t, 3, 7 + i * 2, 12, 7 + i * 2, hex(i < 3 ? '#5dc98a' : '#2f6b48')) })
  R.battery_top = on(plate(DARK, false), (t) => { rect(t, 3, 7, 5, 7, hex('#e8ecf0')); rect(t, 4, 6, 4, 8, hex('#e8ecf0')); rect(t, 10, 7, 12, 7, hex('#e8ecf0')) })
  R.solar = (t) => { t.each((x, y) => mix(hex('#152a5a'), hex('#3563b0'), (x + y) / 40 + t.r() * 0.12)); for (let i = 0; i < 16; i++) for (const k of [0, 5, 10, 15]) { t.set(i, k, hex('#aab4c2')); t.set(k, i, hex('#aab4c2')) } }
  R.power_cable = (t) => t.each((x, y) => mul(hex((x + y) % 8 < 2 ? '#f0b429' : '#2a2c31'), 0.9 + t.r() * 0.15))
  R.pipe = (t) => { t.each((_, y) => mul(hex('#b87a4b'), [0.75, 0.9, 1.1, 1.2, 1.12, 1.02, 0.95, 0.88, 0.95, 1.05, 1.15, 1.1, 1, 0.92, 0.82, 0.7][y] + t.r() * 0.05)); for (const x of [0, 15]) for (let y = 0; y < 16; y++) t.shade(x, y, 0.75) }
  R.tank = on(plate('#8f98a3', false), (t) => { rect(t, 6, 2, 9, 13, hex('#22303a')); frame(t, 5, 1, 10, 14, hex(BRASS)); for (let y = 4; y < 13; y += 3) t.set(9, y, hex('#e8ecf0')) })
  // vehicles
  R.helm_side = planks(['#4b3122', '#5e3f2c', '#6f4c36', '#805a41'])
  R.helm_top = on(planks(['#4b3122', '#5e3f2c', '#6f4c36', '#805a41']), (t) => { disc(t, 4.5, 5, 3, (d) => (d > 2 ? hex(BRASS) : hex('#efe7d2'))); disc(t, 11.5, 5, 3, (d) => (d > 2 ? hex(BRASS) : hex('#efe7d2'))); t.set(4, 4, hex('#cf3a33')); t.set(5, 5, hex('#cf3a33')); t.set(12, 4, hex('#33291a')); for (const [x, c] of [[4, '#5dc98a'], [7, '#ffc46b'], [10, '#cf3a33']] as [number, string][]) rect(t, x, 11, x + 1, 12, hex(c)) })
  const lamp = (a: string, b: string) => on(plate(DARK, false), (t: Tex) => disc(t, 7.5, 7.5, 6, (d) => (d > 5 ? hex(STEEL) : mix(hex(a), hex(b), d / 5))))
  for (const [k, off, dim, on1, on2] of [['', '#d5dde2', '#8d989f', '#fffef4', '#ffe9a8'], ['_amber', '#b8741e', '#7a4a12', '#fff0b0', '#ff9d1e'], ['_red', '#8d2320', '#56120f', '#ffb09a', '#ff2a1c'], ['_blue', '#2a4a86', '#182a50', '#c8e4ff', '#2f7dff']]) { R['headlight' + k] = lamp(off, dim); R['headlight_on' + k] = lamp(on1, on2) }
  for (const [k] of CLOTH) {
    const c = hue(k)
    R[`wing_${k}`] = (t) => { const n = t.noise(8); t.each((x, y) => mul(mix(c, [206, 212, 218], 0.18), 0.93 + n(x, y) * 0.08 + t.r() * 0.02)); for (let i = 0; i < 16; i++) { t.shade(i, 0, 1.12); t.shade(i, 15, 0.82); t.shade(i, 8, 0.9); t.shade(0, i, 1.05); t.shade(15, i, 0.86) } for (let i = 2; i < 16; i += 4) rivets(t, [[i, 2], [i, 12]], mix(c, [206, 212, 218], 0.2)) }
    R[`balloon_${k}`] = (t) => { const n = t.noise(8); t.each((x, y) => mul(c, 0.86 + Math.sin((x / 15) * Math.PI) * 0.16 + n(x, y) * 0.06 + (t.r() - 0.5) * 0.05)); for (let y = 0; y < 16; y++) { t.set(0, y, mul(c, y % 3 ? 0.62 : 0.95)); t.shade(15, y, 0.86) } }
  }
  R.flap = on(plate('#b9c2ca', false), (t) => { for (let i = 0; i < 16; i++) { t.set(i, 14, hex((i >> 1) % 2 ? '#e9bd49' : '#33363c')); t.set(i, 15, hex((i >> 1) % 2 ? '#c9a04a' : '#2a2c31')) } })
  // machines
  R.machine_side = on(plate('#5d6670', false), (t) => { rect(t, 2, 11, 13, 12, hex(BRASS)); rivets(t, [[2, 2], [13, 2], [2, 8], [13, 8]], hex('#7f8994')); for (let x = 5; x < 11; x += 2) for (let y = 4; y < 8; y++) t.set(x, y, hex('#23262d')) })
  R.saw_blade = (t) => { t.each(() => [hex('#c3ccd4'), 255]); disc(t, 7.5, 7.5, 12, (d, a) => mul(hex('#c3ccd4'), d < 2 ? 0.4 : 0.8 + Math.abs(Math.sin(a * 8)) * 0.25)) }
  R.drill = (t) => t.each((x, y) => mul(hex('#aeb7c0'), (x + y * 2) % 8 < 3 ? 0.55 : 0.95 + t.r() * 0.12))
  R.blueprint_top = on(planks(['#8a6a40', '#9a784a', '#a98554', '#b8925e']), (t) => { rect(t, 1, 2, 14, 13, hex('#2456a0')); const w = hex('#dcecff'); for (const [x0, y0, x1, y1] of [[3, 5, 10, 5], [3, 5, 3, 10], [3, 10, 12, 10], [10, 5, 12, 8], [12, 8, 12, 10], [6, 5, 6, 10]]) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) t.set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w) } })
  // weapons
  const GUN = '#4b545f', bolts = (t: Tex, r: number, n: number, c: RGB) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.3; t.set(Math.round(7.5 + Math.cos(a) * r), Math.round(7.5 + Math.sin(a) * r), c) } }
  R.gunmetal = on(plate(GUN, false), (t) => { for (let x = 0; x < 16; x++) { t.shade(x, 5, 0.8); t.shade(x, 6, 1.14) } rivets(t, [[2, 2], [13, 2], [2, 12], [13, 12]], hex('#7d8894')) })
  const door = (lit: boolean) => on(plate(GUN, false), (t: Tex) => { disc(t, 7.5, 7.5, 6.6, (d) => mul(hex(d > 5.4 ? DARK : STEEL), 1.1 - d * 0.05)); bolts(t, 5, 8, hex('#e2e8ec')); rect(t, 6, 3, 9, 12, hex(BRASS)); rect(t, 3, 7, 12, 8, hex(BRASS)); disc(t, 7.5, 7.5, 1.6, () => hex(lit ? '#7dff9a' : '#5b3a1a')) })
  R.breech_door = door(false); R.breech_ready = door(true)
  R.gun_bore = on(plate(GUN, false), (t) => disc(t, 7.5, 7.5, 7, (d) => (d > 5.6 ? mul(hex(STEEL), 1.05) : d > 4.6 ? hex('#2c3138') : hex('#0d0f12'))))
  R.hardpoint = on(plate('#6f7a86', false), (t) => { for (let x = 0; x < 16; x++) for (const y of [12, 13]) t.set(x, y, hex((x + y) % 6 < 3 ? '#e9bd49' : '#2a2c31')); rivets(t, [[3, 3], [12, 3], [7, 6]], hex(STEEL)) })
  R.weapon_top = on(plate('#59616c', false), (t) => { rect(t, 1, 2, 9, 13, hex('#39664a')); const c = hex('#c9a04a'); rect(t, 2, 4, 6, 5, c); t.set(7, 4, hex('#cf3a33')); t.set(7, 5, hex('#cf3a33')); rect(t, 2, 8, 5, 9, hex(STEEL)); t.set(6, 8, hex(STEEL)); t.set(6, 9, hex(STEEL)); rect(t, 2, 12, 8, 12, hex('#8a6a40')); rect(t, 11, 3, 13, 12, hex('#3d434c')); rivets(t, [[12, 4], [12, 10]], hex(STEEL)) })
  const aimed = (lit: boolean) => on(plate(DARK, false), (t: Tex) => { disc(t, 7.5, 7.5, 6, (d) => (d > 5 ? hex(BRASS) : mix(hex(lit ? '#ffd9c8' : '#7d8f9c'), hex(lit ? '#ff3a1e' : '#22303a'), d / 5))); for (let i = 2; i < 14; i++) if (i < 6 || i > 9) { t.set(i, 7, hex('#14171c')); t.set(7, i, hex('#14171c')) } })
  R.target_eye = aimed(false); R.target_eye_on = aimed(true)
  R.radar_mesh = on(plate('#b9c2ca', false), (t) => { for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) if (x % 3 && y % 3) t.set(x, y, hex('#59616c')) })
  R.sonar = on(speckle(['#c9a21e', '#d9b32c', '#e8c43c'], 5, 0.3), (t) => { for (let x = 0; x < 16; x++) { t.set(x, 13, hex('#2a2c31')); t.set(x, 2, mul(hex('#e8c43c'), 1.15)) } })
  R.camera_lens = on(plate(DARK, false), (t) => { disc(t, 7.5, 7.5, 6, (d) => (d > 4.8 ? hex(STEEL) : mix(hex('#5b7ec0'), hex('#0d1424'), d / 5))); t.set(5, 5, hex('#dcecff')); t.set(6, 5, hex('#a9c4ee')) })
  R.screen = on(plate('#2d323a', false), (t) => { rect(t, 1, 1, 14, 14, hex('#0e1a1c'), 0.1); for (let i = 2; i < 6; i++) t.set(i, 8 - i, hex('#24403f')) })
  R.ballast = on(plate('#8f98a3', false), (t) => { rect(t, 0, 6, 15, 10, hex('#2f7fc4')); for (let x = 0; x < 16; x++) { t.set(x, 7 + Math.round(Math.sin(x / 2.5)), hex('#bfe0ff')) } rivets(t, [[2, 2], [13, 2], [2, 13], [13, 13]], hex('#c8d0d9')) })
  R.jet_side = on(plate('#a9b3bd', false), (t) => { for (const y of [3, 9, 14]) for (let x = 0; x < 16; x++) t.shade(x, y, 0.68); rect(t, 5, 5, 10, 7, hex('#3d434c')); rivets(t, [[2, 11], [7, 11], [13, 11]], hex('#c8d0d9')) })
  R.jet_fan = (t) => { t.each(() => [hex('#7d8894'), 255]); disc(t, 7.5, 7.5, 7.6, (d, a) => (d > 6.8 ? hex('#c8d0d9') : d < 1.8 ? hex('#c9a04a') : mul(hex('#59616c'), 0.55 + 0.6 * (((a / (Math.PI * 2)) * 14 + d * 0.16 + 28) % 1)))) }
  const nozzle = (lit: boolean) => (t: Tex) => { t.each(() => [hex('#59616c'), 255]); disc(t, 7.5, 7.5, 7.6, (d, a) => (d > 6.6 ? hex('#8b929c') : lit ? mix(hex('#fff4c8'), hex('#ff7a1e'), d / 6.6) : mul(hex('#2a2c31'), 0.7 + 0.5 * Math.abs(Math.sin(a * 6))))) }
  R.jet_hot = nozzle(false); R.jet_hot_on = nozzle(true)
  // moving things about
  R.belt_side = on(plate('#5d6670', false), (t) => { for (let x = 1; x < 16; x += 4) { t.set(x, 11, hex(STEEL)); t.set(x + 1, 11, hex(STEEL)); t.set(x, 12, hex(DARK)); t.set(x + 1, 12, hex(DARK)) } })
  R.belt = (t) => t.each((x, y) => mul(hex(y % 4 === 0 ? '#24262b' : '#383b42'), 0.88 + t.r() * 0.16))
  R.chute = on(plate('#7d8894', false), (t) => { for (let i = 0; i < 4; i++) for (let k = -i; k <= i; k++) t.set(7 + k, 11 - i, hex('#e9bd49')); rect(t, 6, 3, 8, 7, hex('#e9bd49')) })
  R.chute_in = on(plate('#7d8894', false), (t) => { rect(t, 2, 2, 13, 13, hex('#1d2026')); frame(t, 1, 1, 14, 14, hex(STEEL)) })
  const heart = (lit: boolean) => on(plate('#3d434c', false), (t: Tex) => { rect(t, 2, 2, 13, 13, hex(lit ? '#1b5a63' : '#20353a')); disc(t, 7.5, 7.5, 5, (d) => (d > 4 ? hex(lit ? '#5fe0d8' : '#35646a') : d > 2 ? hex(lit ? '#1b7a80' : '#24444a') : hex(lit ? '#e8fffb' : '#5b8f94'))) })
  R.keeper = heart(false); R.keeper_on = heart(true)
  // from ore to bomb
  R.hazard = on(plate('#e9bd49', false), (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 8 < 4) t.set(x, y, mul(hex('#2a2c31'), 0.9 + t.r() * 0.2)) })
  const sign = (t: Tex, x: number, y: number, r: number, a: RGB, b: RGB) => { disc(t, x, y, r, (d, q) => (d < r * 0.2 ? b : d < r * 0.34 ? a : ((q / Math.PI) * 3 + 12.5) % 2 < 1 && d < r * 0.9 ? b : a)) }
  R.centrifuge = on(plate('#c3ccd4', false), (t) => { for (let i = 0; i < 16; i++) { for (const x of [0, 5, 10, 15]) t.shade(x, i, 0.72); t.shade(3, i, 1.12); t.shade(8, i, 1.1); t.shade(13, i, 1.08); t.set(i, 3, hex(BRASS)); t.set(i, 12, hex(BRASS)) } })
  const ringed = (lit: boolean) => on(plate(DARK, false), (t: Tex) => { for (let x = 0; x < 16; x++) for (const y of [6, 7, 8, 9]) t.set(x, y, hex(lit ? (x % 4 < 2 ? '#c8ff7a' : '#86d83a') : (x % 4 < 2 ? '#56653f' : '#3e4a30'))) })
  R.centrifuge_ring = ringed(false); R.centrifuge_ring_on = ringed(true)
  const dial = (lit: boolean) => on(plate('#5d6670', false), (t: Tex) => { rect(t, 2, 3, 9, 12, hex('#14221a')); for (let y = 5; y < 12; y += 2) for (let x = 3; x < (lit ? 9 : 5); x++) t.set(x, y, hex(lit ? '#8dff6a' : '#39573a')); disc(t, 12, 7, 2, () => hex(lit ? '#ffcf4a' : '#5b4a1a')) })
  R.centrifuge_dial = dial(false); R.centrifuge_dial_on = dial(true)
  const vessel = (lit: boolean) => on(plate('#8f98a3', false), (t: Tex) => { rect(t, 3, 3, 12, 12, hex('#23272e')); frame(t, 2, 2, 13, 13, hex(BRASS)); rect(t, 4, 4, 11, 11, hex(lit ? '#39c8ff' : '#1b3a4a')); for (let x = 5; x < 11; x += 2) for (let y = 4; y < 12; y++) t.set(x, y, hex(lit ? '#d8f8ff' : '#2c5266')); rivets(t, [[1, 1], [14, 1], [1, 14], [14, 14]], hex('#c8d0d9')) })
  R.reactor = vessel(false); R.reactor_on = vessel(true)
  const lid = (lit: boolean) => on(plate('#737c87', false), (t: Tex) => { disc(t, 7.5, 7.5, 6.6, (d) => (d > 5.4 ? hex(BRASS) : hex(lit ? '#2aa6d8' : '#2c343d'))); for (const x of [4, 7, 10]) for (const y of [4, 7, 10]) rect(t, x, y, x + 1, y + 1, hex(lit ? '#e2fbff' : '#8b949e')) })
  R.reactor_top = lid(false); R.reactor_top_on = lid(true)
  R.bomb_top = on(plate('#59616c', false), (t) => { rect(t, 1, 1, 14, 14, hex('#49525d')); frame(t, 1, 1, 14, 14, hex('#e9bd49')); sign(t, 7.5, 7.5, 5, hex('#e9bd49'), hex('#1d2026')) })
  // rails: a bend from the south side to the east side, then the same turned
  const wood = pal(['#5f4526', '#74562f', '#8a683a']), iron = pal(['#7d848c', '#a5acb4', '#c9cfd5'])
  const turn = (f: (x: number, y: number) => [number, number], base: (put: (x: number, y: number, c: RGB) => void, t: Tex) => void) => (t: Tex) => { t.each(() => [hex('#8d949c'), 0]); base((x, y, c) => { const [a, b] = f(x, y); if (a >= 0 && a < 16 && b >= 0 && b < 16) t.set(a, b, c) }, t) }
  // On the ground x goes east and the picture's rows go north, as the shader reads them; so south is the bottom row.
  const spin = (r: number) => (x: number, y: number): [number, number] => { for (let i = 0; i < r; i++) [x, y] = [y, 15 - x]; return [x, y] }
  const bend = (put: (x: number, y: number, c: RGB) => void, t: Tex, sleepers = true, dim = 1) => {
    if (sleepers) for (const a of [0.2, 0.62, 1.0, 1.38]) for (let r = 1; r < 15; r += 0.5) { const x = 15.5 - Math.cos(a) * r, y = 15.5 - Math.sin(a) * r; put(Math.round(x), Math.round(y), wood(t.r())); put(Math.round(x + 0.7), Math.round(y + 0.7), wood(t.r() * 0.6)) }
    for (const r of [3, 12]) for (let a = 0; a <= 1.5708; a += 0.03) { put(Math.round(15.5 - Math.cos(a) * r), Math.round(15.5 - Math.sin(a) * r), mul(iron(0.5 + t.r() * 0.5), dim)); put(Math.round(15.5 - Math.cos(a) * (r + 0.8)), Math.round(15.5 - Math.sin(a) * (r + 0.8)), mul(iron(t.r() * 0.4), dim)) }
  }
  for (let r = 0; r < 4; r++) R[`rail_curve_${r}`] = turn(spin((4 - r) & 3), bend)
  // The way that is not set is dull; the red or green plate says which way it leads.
  for (let r = 0; r < 16; r++) R[`rail_switch_${r}`] = turn((x, y) => spin((4 - (r & 3)) & 3)(r & 4 ? 15 - x : x, y), (put, t) => {
    for (const y of [2, 6, 10, 14]) for (let x = 1; x < 15; x++) { put(x, y, wood(t.r())); put(x, y + 1, wood(t.r() * 0.6)) }
    const on = r > 7, main = () => { for (let y = 0; y < 16; y++) for (const x of [3, 12]) { const k = on ? 0.5 : 1; put(x, y, mul(iron(0.5 + t.r() * 0.5), k)); put(x + 1, y, mul(iron(t.r() * 0.4), k)) } }
    if (on) { main(); bend(put, t, false) } else { bend(put, t, false, 0.5); main() }
    for (const [x, y] of [[6, 8], [7, 8], [6, 9], [7, 9]]) put(x, y, hex(on ? '#3fae5a' : '#cf3a33'))
  })
}
export const NEW_ORES: Record<string, [string[], 0 | 1 | 2]> = { sulfur: [['#a8901c', '#d6bd2c', '#f0dc4e', '#fff6a0'], 2], bauxite: [['#8f3f26', '#b5563a', '#cf7a58', '#e6a98c'], 0], uranium: [['#3f7a16', '#6fc21e', '#a6f03c', '#e6ff9a'], 1] }
