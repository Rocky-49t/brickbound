// What a shell is made of. Its design is its name, like the picture of a flag: "shell:mb.t3.r.h" is a medium shell with
// blast powder that goes off after three seconds, flies as a rocket and seeks heat.

export type Size = 0 | 1 | 2
export type Fill = 's' | 'b' | 'f' | 'k' | 'r' | 'g'
export type Drive = 'n' | 'r' | 'p'
export type Guide = 'n' | 'a' | 'h' | 'd' | 's'
export interface Shell { size: Size; fill: Fill; /** Goes off when it hits, after a time, at a height above the ground or below the water, or near something. */ fuse: 'i' | 't' | 'a' | 'n'; /** Seconds or blocks for the fuse. */ at: number; drive: Drive; guide: Guide }

export const SIZES = ['Light', 'Medium', 'Heavy'] as const
export const FILLS: [Fill, string, string][] = [['s', 'Solid', 'No filling. Goes through walls'], ['b', 'Blast', 'Blows up'], ['f', 'Fire', 'Sets things alight'], ['r', 'Shrapnel', 'Splinters that hurt creatures and players, not walls'], ['k', 'Smoke', 'Hides what is behind it, from eyes and missiles'], ['g', 'Flare', 'Lights the night, and lures missiles that seek heat']]
export const FUSES: [Shell['fuse'], string, string][] = [['i', 'Impact', 'Goes off when it hits something'], ['t', 'Timed', 'Goes off after a while. It bounces and rolls until then'], ['a', 'Height', 'Goes off so far above the ground, or that deep in water'], ['n', 'Near', 'Goes off close to somebody or something. Placed on the ground or in water, it is a mine']]
export const DRIVES: [Drive, string, string][] = [['n', 'None', 'For cannons, for dropping, and for placing'], ['r', 'Rocket', 'Flies by itself from a hardpoint or a launch tube'], ['p', 'Propeller', 'Swims just below the surface of water: a torpedo']]
export const GUIDES: [Guide, string, string][] = [['n', 'None', 'Goes straight ahead'], ['a', 'My aim', 'Goes where whoever fired it is looking'], ['h', 'Heat', 'Seeks engines and flares. Look at something until the tone is steady'], ['d', 'Radar', 'Seeks what a radar has marked'], ['s', 'Sound', 'Seeks engines in the water']]
const LIMIT = { t: [0.5, 30], a: [1, 40] } as const
export const STACKS = [32, 16, 4] as const

/** Which kinds of guidance go with a drive. Nothing steers without one. */
export const guides = (d: Drive): Guide[] => (d === 'r' ? ['n', 'a', 'h', 'd'] : d === 'p' ? ['n', 'a', 's'] : ['n'])
export function tidy(s: Shell): Shell {
  const o = { ...s }
  if (!guides(o.drive).includes(o.guide)) o.guide = 'n'
  if (o.fuse === 't' || o.fuse === 'a') { const [a, b] = LIMIT[o.fuse]; o.at = Math.round(Math.min(b, Math.max(a, o.at || (o.fuse === 't' ? 3 : 4))) * 2) / 2 } else o.at = 0
  if (o.fill === 's' && o.fuse !== 'i') { o.fuse = 'i'; o.at = 0 } // nothing in it that could go off
  return o
}
export const shellId = (s: Shell) => { const o = tidy(s); return `shell:${'lmh'[o.size]}${o.fill}.${o.fuse}${o.at || ''}.${o.drive}.${o.guide}` }
const read = new Map<string, Shell | null>()
export function readShell(id: string | undefined): Shell | null {
  if (!id?.startsWith('shell:')) return null
  let s = read.get(id)
  if (s === undefined) {
    const m = /^shell:([lmh])([sbfkrg])\.([itan])([\d.]*)\.([nrp])\.([nahds])$/.exec(id), o = m && tidy({ size: 'lmh'.indexOf(m[1]) as Size, fill: m[2] as Fill, fuse: m[3] as Shell['fuse'], at: +m[4] || 0, drive: m[5] as Drive, guide: m[6] as Guide })
    s = o && shellId(o) === id ? o : null; if (read.size > 500) read.clear(); read.set(id, s)
  }
  return s
}
export const isShell = (id: string) => id.startsWith('shell:')
/** The plain shell for a cannon that has endless ammunition. */
export const standard = (size: Size) => shellId({ size, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' })
/** Is it for a hardpoint or a launch tube, or can it be fired from a cannon as well? */
export const fromCannon = (s: Shell) => s.drive !== 'p'
export const isMine = (s: Shell) => s.fuse === 'n' && s.drive === 'n'

const FILLED: Record<Fill, string> = { s: 'solid', b: 'blast', f: 'fire', k: 'smoke', r: 'shrapnel', g: 'flare' }
export function shellName(s: Shell): string {
  const seek = { n: '', a: 'guided ', h: 'heat-seeking ', d: 'radar-guided ', s: 'homing ' }[s.guide], noun = s.drive === 'p' ? 'torpedo' : s.drive === 'r' ? (s.guide === 'n' ? 'rocket' : 'missile') : isMine(s) ? 'mine' : s.fill === 's' ? 'shot' : s.fill === 'b' && s.fuse === 'a' ? 'depth charge' : 'shell'
  const what = s.fill === 'b' && noun !== 'shell' ? '' : FILLED[s.fill] + ' '
  return `${SIZES[s.size]} ${seek}${what}${noun}${s.fuse === 't' ? `, ${s.at} s` : s.fuse === 'a' ? `, ${s.at} blocks` : s.fuse === 'n' && !isMine(s) ? ', near fuse' : ''}`
}
/** What it does, in a sentence. */
export function shellText(s: Shell): string {
  const f = { i: 'when it hits', t: `after ${s.at} seconds`, a: `${s.at} blocks above the ground, or that deep in water`, n: 'when something comes near' }[s.fuse], w = s.fill === 's' ? 'Goes through walls' : `${{ b: 'Blows up', f: 'Bursts into flames', k: 'Makes smoke', r: 'Throws splinters', g: 'Burns brightly' }[s.fill as 'b']} ${f}`
  return `${w}. ${s.drive === 'p' ? 'Goes into water from a hardpoint' : s.drive === 'r' ? 'For hardpoints, launch tubes and cannons' : isMine(s) ? 'Place it on the ground, or drop it into deep water' : 'For cannons, or to drop from a hardpoint'}`
}

/** Strength of the blast in blocks, and what a solid shot can take on, per size. */
export const BLAST = [2.3, 3.5, 5.6] as const
export const PUNCH = [55, 130, 310] as const
/** How far splinters fly, fire spreads, smoke reaches. */
export const SPLINTERS = [8, 12, 17] as const, FLAMES = [2.5, 3.8, 5.6] as const, SMOKES = [4, 6.5, 10] as const
/** How close is near. */
export const NEAR = [2.5, 3.5, 5] as const
/** A shell pushes back as if it weighed this much, in kilograms. The game's cannons kick more than their shells would. */
export const KICK = [80, 400, 1300] as const

/** What a batch takes, and how many it makes. */
export function shellCost(s: Shell): { n: number; cost: [string, number][] } {
  const k = s.size + 1, c = new Map<string, number>(), need = (id: string, n: number) => c.set(id, (c.get(id) ?? 0) + n)
  need('plate', s.size === 2 ? 4 : k)
  if (s.fill === 's') need('steel', k); else if (s.fill === 'b') need('blast_powder', k * 2 - 1); else if (s.fill === 'f') { need('blast_powder', 1); need('ember_dust', k) } else if (s.fill === 'r') { need('blast_powder', 1); need('iron_nugget', k * 4) } else if (s.fill === 'k') { need('charcoal', k); need('sulfur', 1) } else { need('sulfur', k); need('charcoal', 1) }
  if (s.fuse === 't') need('gear', 1); if (s.fuse === 'a') need('circuit', 1); if (s.fuse === 'n') { need('circuit', 1); need('copper_ingot', 1) }
  if (s.drive === 'r') { need('blast_powder', k); need('aluminum_ingot', 1) } else if (s.drive === 'p') { need('gear', k); need('copper_ingot', k) }
  if (s.guide !== 'n') need('circuit', s.guide === 'd' ? 2 : 1); if (s.guide === 'h') need('azurite', 1)
  return { n: [8, 4, 1][s.size], cost: [...c] }
}
/** What a hardpoint can carry: four light ones, two medium ones or a heavy one. */
export const HANGS = [4, 2, 1] as const

/** Designs to start from, in the order the workbench shows them. */
export const STARTERS: Shell[] = [
  { size: 0, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 1, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 2, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' },
  { size: 0, fill: 's', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 1, fill: 's', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 2, fill: 's', fuse: 'i', at: 0, drive: 'n', guide: 'n' },
  { size: 0, fill: 'r', fuse: 'a', at: 3, drive: 'n', guide: 'n' }, { size: 1, fill: 'f', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 1, fill: 'k', fuse: 'i', at: 0, drive: 'n', guide: 'n' }, { size: 0, fill: 'g', fuse: 't', at: 1, drive: 'n', guide: 'n' },
  { size: 0, fill: 'b', fuse: 'i', at: 0, drive: 'r', guide: 'n' }, { size: 1, fill: 'b', fuse: 'i', at: 0, drive: 'r', guide: 'h' }, { size: 0, fill: 'b', fuse: 'i', at: 0, drive: 'r', guide: 'a' }, { size: 1, fill: 'b', fuse: 'n', at: 0, drive: 'r', guide: 'd' },
  { size: 1, fill: 'b', fuse: 'i', at: 0, drive: 'p', guide: 'n' }, { size: 2, fill: 'b', fuse: 'i', at: 0, drive: 'p', guide: 's' }, { size: 1, fill: 'b', fuse: 'a', at: 8, drive: 'n', guide: 'n' }, { size: 1, fill: 'b', fuse: 'n', at: 0, drive: 'n', guide: 'n' },
  { size: 0, fill: 'b', fuse: 't', at: 3, drive: 'n', guide: 'n' }, { size: 0, fill: 'k', fuse: 't', at: 2, drive: 'n', guide: 'n' },
]
export const SEE: Record<Fill, string> = { s: '#8b929c', b: '#c2452f', f: '#e07b2a', k: '#d9dde2', r: '#d9b32c', g: '#5fc0e8' }
