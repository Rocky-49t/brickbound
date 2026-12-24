import { fromCannon, readShell, shellName, type Shell } from './design'

// What a gun is made of. Like a shell, it carries its design in its name: "gun:cmfbdns" is a rifle of steel that fires
// once for each click, has a medium barrel, a full stock, a box of rounds, a sight with a dot and nothing extra on it.
// A launch tube also says what is in it, after a "+", and any gun can have a name of its own, after a "~".

export type Act = 's' | 'h' | 'c' | 'a' | 't'
export type Tube = 's' | 'm' | 'l' | 'w'
export type Stock = 'g' | 'f' | 'u'
export type Mag = 'i' | 'b' | 'd' | 'l'
export type Sight = 'p' | 'd' | '4' | '8'
export type Extra = 'n' | 's' | 'b' | 'g' | 'l'
export type Mat = 'w' | 'b' | 's' | 'a'
export interface Gun { act: Act; tube: Tube; stock: Stock; mag: Mag; sight: Sight; extra: Extra; mat: Mat; /** What lies in a launch tube: a shell without the word before it. */ in?: string; name?: string }
export type Cal = 0 | 1 | 2 | 3
export type Load = 's' | 'p' | 'f' | 't'

export const ACTS: [Act, string, string][] = [['s', 'Single', 'One round, and loaded again after every shot. It hits harder'], ['h', 'By hand', 'Worked by hand after each shot. With a long barrel it takes heavy rounds'], ['c', 'Per click', 'One shot for each click'], ['a', 'Automatic', 'Fires as long as you hold the button. Each round does less'], ['t', 'Launch tube', 'Fires light rockets, or medium ones out of a wide barrel']]
export const TUBES: [Tube, string, string][] = [['s', 'Short', 'Light rounds. Light and quick'], ['m', 'Medium', 'Medium rounds'], ['l', 'Long', 'Medium rounds, or heavy ones if it is worked by hand. Straight and far'], ['w', 'Wide', 'Buckshot: eight pellets that spread']]
export const STOCKS: [Stock, string, string][] = [['g', 'Grip', 'Held in the hands alone. Light, but it kicks up'], ['f', 'Folding', 'Between the two'], ['u', 'Full', 'Rests on the shoulder. Steady, but heavier']]
export const MAGS: [Mag, string, string][] = [['i', 'Internal', 'Few rounds, put in one by one'], ['b', 'Box', 'Quick to change'], ['d', 'Drum', 'Holds more and weighs more'], ['l', 'Belt', 'Holds the most, and takes long to change']]
export const SIGHTS: [Sight, string, string][] = [['p', 'Plain', 'A notch and a post'], ['d', 'Dot', 'A red dot, quick to aim with'], ['4', 'Scope 4×', 'For far away'], ['8', 'Scope 8×', 'For very far away. Hold still']]
export const EXTRAS: [Extra, string, string][] = [['n', 'None', 'Nothing on it'], ['s', 'Silencer', 'Quieter, and creatures hear it only from close by. A little weaker'], ['b', 'Brake', 'Kicks a third less, and is louder'], ['g', 'Front grip', 'Kicks less, and strays less from the hip'], ['l', 'Two legs', 'Much steadier while you crouch']]
export const MATS: [Mat, string, string][] = [['w', 'Wood and iron', 'Cheap'], ['b', 'Brass', 'The heaviest. It hardly kicks, and slows you down'], ['s', 'Steel', 'Heavy and straight'], ['a', 'Aluminum', 'Light. It kicks more']]
const OK: Record<Exclude<keyof Gun, 'in' | 'name'>, string> = { act: 'shcat', tube: 'smlw', stock: 'gfu', mag: 'ibdl', sight: 'pd48', extra: 'nsbgl', mat: 'wbsa' }
const KEYS = ['act', 'tube', 'stock', 'mag', 'sight', 'extra', 'mat'] as const

/** What does not go together is put right. */
export function tidyGun(g: Gun): Gun {
  const o = { ...g }
  if (o.act === 's' || o.act === 't') o.mag = 'i'
  if (o.act === 't' && (o.extra === 's' || o.extra === 'b')) o.extra = 'n'
  if (o.act !== 't') delete o.in
  else if (o.in) { const d = readShell('shell:' + o.in); if (!d || !fitsTube(o, d)) delete o.in }
  const n = (o.name ?? '').replace(/[^\p{L}\p{N} '’.!?&-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24); if (n) o.name = n; else delete o.name
  return o
}
/** Rockets that go into a launch tube. */
export const fitsTube = (g: Gun, d: Shell) => d.drive === 'r' && fromCannon(d) && d.size === (g.tube === 'w' ? 1 : 0)
export const gunId = (g: Gun) => { const o = tidyGun(g); return `gun:${KEYS.map((k) => o[k]).join('')}${o.in ? '+' + o.in : ''}${o.name ? '~' + o.name : ''}` }
export const isGun = (id: string) => id.startsWith('gun:')
const read = new Map<string, Gun | null>()
export function readGun(id: string | undefined): Gun | null {
  if (!id?.startsWith('gun:')) return null
  let g = read.get(id)
  if (g === undefined) {
    const m = /^gun:(\w{7})(?:\+([\w.]+))?(?:~(.+))?$/u.exec(id), c = m?.[1] ?? ''
    g = m && KEYS.every((k, i) => OK[k].includes(c[i])) ? tidyGun({ ...(Object.fromEntries(KEYS.map((k, i) => [k, c[i]])) as unknown as Gun), in: m[2], name: m[3] }) : null
    if (g && gunId(g) !== id) g = null
    if (read.size > 400) read.clear(); read.set(id, g)
  }
  return g
}

/** Which rounds it takes, or null for a launch tube. */
export const calOf = (g: Gun): Cal | null => (g.act === 't' ? null : g.tube === 'w' ? 3 : g.tube === 's' ? 0 : g.tube === 'l' && (g.act === 'h' || g.act === 's') ? 2 : 1)
export const CALS = ['Light', 'Medium', 'Heavy', 'Buckshot'] as const
const CAL = ['light', 'medium', 'heavy', 'buck'] as const
export const LOADS: [Load, string, string][] = [['s', 'standard', ''], ['p', 'piercing', 'Goes through thin walls and armor. Hurts a little less'], ['f', 'fire', 'Sets alight what it hits'], ['t', 'tracer', 'One can see where it goes']]
export const ammoId = (cal: Cal, load: Load = 's') => 'ammo_' + CAL[cal] + (load === 's' ? '' : '_' + load)
export const ammoName = (cal: Cal, load: Load) => { const n = cal === 3 ? 'Buckshot' : CALS[cal] + ' Rounds'; return { s: '', p: 'Piercing ', f: 'Fire ', t: 'Tracer ' }[load] + n }
export function readAmmo(id: string | undefined): { cal: Cal; load: Load } | null { const m = /^ammo_(light|medium|heavy|buck)(?:_([pft]))?$/.exec(id ?? ''); return m ? { cal: CAL.indexOf(m[1] as 'light') as Cal, load: (m[2] as Load) ?? 's' } : null }
export const isAmmo = (id: string) => id.startsWith('ammo_')

/** How rounds fly: blocks a second, and how fast they fall. */
export const FLIES = [120, 185, 270, 95] as const, DROPS = 12
export interface Stats {
  cal: Cal | null; /** Points for each bullet, and how many fly at once. */ dmg: number; shots: number; /** Shots a second. */ rate: number; auto: boolean; /** Rounds it holds. */ most: number
  /** Seconds to load it again; for an internal magazine, for each round. */ load: number; each: boolean
  /** How far bullets stray, in degrees, from the hip and over the sight. */ hip: number; aim: number
  /** How much it kicks, in degrees. */ kick: number; /** Share of the usual walking speed. */ pace: number; zoom: number; /** How far away it is heard. */ loud: number; speed: number; weight: number; /** Seconds to bring it up to the eye. */ raise: number
}
export function statsOf(g: Gun): Stats {
  const cal = calOf(g), c = cal ?? (g.tube === 'w' ? 2 : 1), auto = g.act === 'a', long = g.tube === 'l' ? 1 : 0
  const mat = { w: [1, 1, 1], b: [1.45, 0.72, 0.95], s: [1.22, 0.86, 0.84], a: [0.72, 1.22, 1] }[g.mat], [mw, mk, ms] = mat
  const weight = ({ s: 1.2, h: 1.6, c: 1.7, a: 2.1, t: 2.6 }[g.act] + { s: 0.4, m: 1, l: 1.7, w: 1.2 }[g.tube] + { g: 0.1, f: 0.5, u: 1 }[g.stock] + { i: 0.2, b: 0.4, d: 1.2, l: 1.7 }[g.mag] + { p: 0, d: 0.15, '4': 0.4, '8': 0.7 }[g.sight] + { n: 0, s: 0.35, b: 0.2, g: 0.2, l: 0.5 }[g.extra]) * mw
  const base = [5, 8, 18, 8][c], dmg = cal === null ? 0 : (Math.round(base * (auto ? 0.62 : g.act === 's' ? 1.25 : 1) * (g.extra === 's' ? 0.9 : 1) * 10) / 10)
  const rate = { s: 1.5, h: [1.8, 1.5, 0.8, 1.2][c], c: [4, 3, 1.6, 2][c], a: [11, 9, 3, 3][c], t: 1 }[g.act]
  const most = g.act === 's' || g.act === 't' ? 1 : { i: [8, 5, 3, 6], b: [g.stock === 'g' ? 12 : 30, 20, 5, 8], d: [60, 45, 12, 18], l: [150, 100, 30, 30] }[g.mag][c]
  const each = g.mag === 'i' && g.act !== 't', load = g.act === 't' ? 2.4 : g.act === 's' ? 1.1 : { i: 0.5, b: 1.7, d: 2.9, l: 4.4 }[g.mag] * (0.85 + weight * 0.03)
  const kick = [0.9, 1.25, 4.2, 3.2][c] * (auto ? 0.52 : 1) * mk * { g: 1.35, f: 1.08, u: 0.85 }[g.stock] * { n: 1, s: 0.92, b: 0.66, g: 0.8, l: 0.95 }[g.extra] * (1.12 - Math.min(0.3, weight * 0.03)) * (cal === null ? 0.9 : 1)
  const stray = [1.1, 0.8, 0.5, 0.7][c] * (long ? 0.7 : g.tube === 's' ? 1.15 : 1) * ms, hip = stray * { g: 2.1, f: 1.9, u: 1.8 }[g.stock] * (g.extra === 'g' ? 0.72 : 1) * (g.sight === '8' ? 1.5 : g.sight === '4' ? 1.25 : 1) + (c === 2 ? 1.6 : 0)
  return {
    cal, dmg, shots: cal === 3 ? 8 : 1, rate, auto, most, load, each, hip, aim: stray * { p: 0.3, d: 0.24, '4': 0.13, '8': 0.06 }[g.sight] * (g.stock === 'g' ? 1.4 : 1), kick,
    pace: Math.max(0.68, Math.min(1.02, 1.05 - weight * 0.036)), zoom: { p: 1.3, d: 1.5, '4': 4, '8': 8 }[g.sight], loud: g.extra === 's' ? 7 : g.extra === 'b' ? 70 : [36, 52, 64, 46][c], speed: cal === null ? 34 : FLIES[c] * (long ? 1.08 : g.tube === 's' ? 0.95 : 1) * (g.extra === 's' ? 0.85 : 1), weight, raise: 0.12 + weight * 0.022,
  }
}
/** Buckshot has eight pellets, each worth two points. */
export const pellet = (s: Stats) => (s.shots > 1 ? (s.dmg / 8) * 2 : s.dmg)
/** How much of a bullet's strength is left after it has flown so far. */
export const fades = (cal: Cal, far: number) => { const [a, b, c] = [[25, 90, 0.5], [60, 180, 0.6], [140, 320, 0.75], [8, 45, 0.25]][cal]; return far <= a ? 1 : far >= b ? c : 1 - ((far - a) / (b - a)) * (1 - c) }

/** What is in the magazine is kept where other tools keep their wear. */
export const pack = (n: number, load: Load) => (n > 0 ? n + 1000 * 'sptf'.indexOf(load) : 0)
export const unpack = (w = 0): { n: number; load: Load } => ({ n: Math.max(0, Math.floor(w) % 1000), load: ('sptf'[Math.floor(w / 1000)] ?? 's') as Load })

/** Which way each bullet of a shot flies. The same everywhere for the same number. */
export function rays(d: [number, number, number], shots: number, wide: number, seed: number): [number, number, number][] {
  let h = (seed | 0) ^ 0x2f6e2b1; const R = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296 }
  const up = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], l = Math.hypot(u[0], u[1], u[2]) || 1; for (let i = 0; i < 3; i++) u[i] /= l
  const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], out: [number, number, number][] = []
  for (let i = 0; i < shots; i++) { const a = R() * 6.2832, r = Math.tan((wide * Math.PI) / 180) * (shots > 1 ? Math.sqrt((i + R()) / shots) : Math.sqrt(R())), x = Math.cos(a) * r, y = Math.sin(a) * r, q = [0, 1, 2].map((j) => d[j] + u[j] * x + v[j] * y), n = Math.hypot(q[0], q[1], q[2]); out.push([q[0] / n, q[1] / n, q[2] / n]) }
  return out
}
/** Pellets always spread at least this far, in degrees. */
export const SPREAD = 2.6

// ------------------------------------------------------------ names and prices
export function gunKind(g: Gun): string {
  const cal = calOf(g)
  if (g.act === 't') return g.tube === 'w' ? 'Heavy Launch Tube' : 'Launch Tube'
  if (cal === 3) return g.act === 'a' ? 'Automatic Shotgun' : 'Shotgun'
  if (cal === 2) return g.sight === '4' || g.sight === '8' ? 'Sniper Rifle' : 'Heavy Rifle'
  if (cal === 0) return g.act === 'a' ? 'Submachine Gun' : g.stock === 'g' ? 'Pistol' : 'Carbine'
  return g.act === 'a' ? (g.mag === 'l' || g.mag === 'd' ? 'Machine Gun' : 'Automatic Rifle') : 'Rifle'
}
export const gunName = (g: Gun) => (g.name || gunKind(g)) + (g.in ? ', loaded' : '')
export function gunText(g: Gun): string {
  const s = statsOf(g), i = g.in ? readShell('shell:' + g.in) : null
  if (g.act === 't') return i ? `Loaded: ${shellName(i)}` : `Takes ${g.tube === 'w' ? 'medium' : 'light'} rockets and missiles. Fired from the shoulder`
  return `${g.name ? gunKind(g) + '. ' : ''}Takes ${s.cal === 3 ? 'buckshot' : CALS[s.cal!].toLowerCase() + ' rounds'}, ${s.most} at a time`
}
const BODY: Record<Mat, [string, number][]> = { w: [['oak_planks', 3], ['iron_ingot', 3]], b: [['brass_ingot', 6]], s: [['steel', 5]], a: [['aluminum_ingot', 6]] }
export function gunCost(g: Gun): [string, number][] {
  const c = new Map<string, number>(), need = (id: string, n: number) => { if (n) c.set(id, (c.get(id) ?? 0) + n) }
  for (const [id, n] of BODY[g.mat]) need(id, n + ({ s: 0, m: 1, l: 2, w: 1 }[g.tube]) + (g.stock === 'u' ? 1 : 0) + (g.act === 't' ? 2 : 0))
  need('gear', { s: 0, h: 1, c: 2, a: 3, t: 0 }[g.act]); need('plate', { i: 0, b: 1, d: 3, l: 2 }[g.mag] + (g.extra === 'b' || g.extra === 'l' ? 1 : 0)); if (g.mag === 'l' || g.extra === 'g' || g.stock === 'f') need('leather', 1)
  if (g.sight === 'd') { need('glass', 1); need('circuit', 1) } else if (g.sight !== 'p') { need('glass', g.sight === '8' ? 4 : 2); need('copper_ingot', g.sight === '8' ? 3 : 2) }
  if (g.extra === 's') { need('wool', 2); need('plate', 1) }
  return [...c]
}
/** Rounds: what a batch takes, and how many it makes. The Press knows the plain ones as well. */
export const ROUNDS: Record<Cal, { n: number; cost: [string, number][] }> = { 0: { n: 16, cost: [['brass_ingot', 1], ['blast_powder', 1], ['iron_nugget', 3]] }, 1: { n: 12, cost: [['brass_ingot', 1], ['blast_powder', 2], ['iron_ingot', 1]] }, 2: { n: 6, cost: [['brass_ingot', 1], ['blast_powder', 3], ['steel', 1]] }, 3: { n: 8, cost: [['brass_ingot', 1], ['blast_powder', 2], ['gravel', 1]] } }
export const EXTRA_IN: Record<Load, string> = { s: '', p: 'steel', f: 'ember_dust', t: 'sulfur' }
export const ammoCost = (cal: Cal, load: Load) => { const r = ROUNDS[cal], c = new Map(r.cost); if (load !== 's') c.set(EXTRA_IN[load], (c.get(EXTRA_IN[load]) ?? 0) + 1); return { n: r.n, cost: [...c] as [string, number][] } }

/** Finished guns to start from. */
export const GUNS: [string, Gun][] = ([['Pistol', 'csgbpns'], ['Submachine Gun', 'asfbpgs'], ['Rifle', 'cmubpnw'], ['Machine Gun', 'amulpls'], ['Sniper Rifle', 'hlub8nw'], ['Shotgun', 'hwuipnw'], ['Launch Tube', 'tmgi4gs']] as const).map(([n, c]) => [n, readGun('gun:' + c)!])
