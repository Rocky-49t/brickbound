// The designs of nuclear bombs, and what each of them does to the land. A bomb carries its settings in its name, as shells do:
// what kind it is, when it goes off, at what height or after how long, and whether it falls on a parachute.
export type NukeKind = 't' | 'f' | 'h' | 'n'
/** At the ground, in the air, under the ground, or some time after it lands. */
export type NukeMode = 'g' | 'a' | 'b' | 't'
export interface Nuke { kind: NukeKind; mode: NukeMode; /** Blocks above the ground, blocks under it, or seconds. */ at: number; chute: boolean }
export interface Yield { name: string; short: string; text: string; /** Half the width of the crater, and its depth. */ crater: number; deep: number; /** As far as windows break: half the width of all that is destroyed. */ reach: number; /** As far as the rays kill. */ rays: number; /** How hard it is on buildings, 1 for an ordinary one. */ force: number; /** How much fallout there is, and half the width of where it lies at first. */ dust: number; plume: number; kg: number }
export const YIELDS: Record<NukeKind, Yield> = {
  t: { name: 'Tactical Bomb', short: 'Tactical', text: 'The smallest. It takes out a village or an airfield', crater: 25, deep: 13, reach: 70, rays: 45, force: 1, dust: 0.55, plume: 40, kg: 500 },
  f: { name: 'Fission Bomb', short: 'Fission', text: 'Splits plutonium. Enough for a whole town', crater: 42, deep: 22, reach: 120, rays: 75, force: 1, dust: 0.85, plume: 70, kg: 1500 },
  h: { name: 'Hydrogen Bomb', short: 'Hydrogen', text: 'A fission bomb sets it off. Nothing is larger', crater: 65, deep: 35, reach: 200, rays: 105, force: 1, dust: 1, plume: 110, kg: 3000 },
  n: { name: 'Neutron Bomb', short: 'Neutron', text: 'Kills what lives and leaves most buildings standing', crater: 12, deep: 6, reach: 100, rays: 100, force: 0.13, dust: 0.35, plume: 45, kg: 800 },
}
export const NUKE_KINDS = Object.keys(YIELDS) as NukeKind[]
export const MODES: [NukeMode, string, string][] = [['g', 'On the ground', 'The largest crater and the most fallout'], ['a', 'In the air', 'Reaches the farthest and knocks out electricity, but digs a small crater'], ['b', 'Under the ground', 'Drills down first. A deep crater, and it reaches bunkers, but less far'], ['t', 'After a while', 'Lands and waits. Anyone who gets there in time can disarm it']]
/** The least, the most, the step, and what it starts at for each way of going off. */
export const RANGE: Record<NukeMode, [number, number, number, number]> = { g: [0, 0, 1, 0], a: [10, 120, 5, 50], b: [6, 30, 2, 14], t: [5, 300, 5, 30] }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const isNuke = (id: string | undefined | null): id is string => !!id && id.startsWith('nuke:')
export const nukeId = (n: Nuke) => `nuke:${n.kind}.${n.mode}${n.mode === 'g' ? '' : n.at}${n.chute ? '.p' : ''}`
export function tidyNuke(n: Nuke): Nuke { const [a, b, s, d] = RANGE[n.mode], v = Number.isFinite(n.at) ? n.at : d; return { ...n, at: n.mode === 'g' ? 0 : clamp(Math.round(v / s) * s, a, b) } }
const seen = new Map<string, Nuke | null>()
export function readNuke(id: string | undefined | null): Nuke | null {
  if (!isNuke(id)) return null
  let n = seen.get(id); if (n !== undefined) return n
  const m = /^nuke:([tfhn])\.([gabt])(\d{0,3})(\.p)?$/.exec(id); n = m ? tidyNuke({ kind: m[1] as NukeKind, mode: m[2] as NukeMode, at: m[3] ? +m[3] : NaN, chute: !!m[4] }) : null
  if (seen.size > 300) seen.clear(); seen.set(id, n); return n
}
export const plainNuke = (kind: NukeKind): Nuke => ({ kind, mode: 'g', at: 0, chute: false })
export const nukeText = (n: Nuke) => `${YIELDS[n.kind].text}. ${n.mode === 'g' ? 'Goes off on the ground' : n.mode === 'a' ? `Goes off ${n.at} blocks up` : n.mode === 'b' ? `Goes off ${n.at} blocks under the ground` : `Goes off ${n.at} seconds after it lands`}${n.chute ? ', falls on a parachute' : ''}`

/** What this bomb really does with its settings. `up` is how far above the ground it goes off, below zero under it. */
export interface Burst { kind: NukeKind; crater: number; deep: number; reach: number; rays: number; force: number; dust: number; plume: number; up: number; /** As far as electricity fails, and for how many seconds. */ pulse: number; dark: number }
export function burstOf(n: Nuke, up = n.mode === 'a' ? n.at : n.mode === 'b' ? -n.at : 0): Burst {
  const y = YIELDS[n.kind], a = Math.max(0, up), u = Math.max(0, -up), near = clamp(1 - a / (y.crater * 1.1), 0, 1), high = clamp(a / (y.crater * 1.1), 0, 1), low = clamp(u / 24, 0, 1)
  return { kind: n.kind, up, crater: y.crater * near ** 0.6 * (1 - low * 0.08), deep: y.deep * near * (1 + low * 0.45), reach: y.reach * (1 + high * 0.15) * (1 - low * 0.3), rays: y.rays * (1 - low * 0.75), force: y.force, dust: clamp(y.dust * (1 - high * 0.72) * (1 + low * 0.25), 0, 1.2), plume: y.plume * (1 - high * 0.25), pulse: high > 0.2 ? y.reach * (1.1 + high * 0.6) : 0, dark: high > 0.2 ? 10 + high * 25 : 0 }
}
/** How wide a bomb with these settings reaches, for warnings and the map: crater, flattened buildings, burning trees, broken glass. */
export function ringsOf(n: Nuke): [name: string, r: number, color: string][] {
  const b = burstOf(n), l: [string, number, string][] = [['Everything is broken up to here', b.reach, '#ffd95e'], ['Trees burn', b.reach * 0.82, '#ff9d3c']]
  if (b.force > 0.5) l.push(['Buildings fall', b.reach * 0.58, '#ff5a36']); else l.push(['The rays kill', b.rays, '#8dff6a']); if (b.crater > 3) l.push(['The crater', b.crater, '#c02a2a']); return l
}

/**
 * What a building or the land at a distance has to stand, from 0 at the edge up to about 60 in the middle.
 * A block falls when it is weaker than that; see worth.ts for how strong each one is.
 */
export function force(b: Pick<Burst, 'reach' | 'force'>, d: number) { const s = d / b.reach; return s >= 1 ? 0 : (s < 0.82 ? 0.45 + 62 * (1 - s / 0.82) ** 1.7 : 0.45 * (1 - (s - 0.82) / 0.18) + 0.12) * (s < 0.82 ? b.force : Math.max(0.6, b.force)) }

/** What the bench asks for. */
export const NUKE_COST: Record<NukeKind, [string, number][]> = {
  t: [['weapon_uranium', 5], ['bomb_casing', 1], ['detonator', 1], ['blast_powder', 16]],
  f: [['bomb_core', 2], ['bomb_casing', 2], ['detonator', 2], ['blast_powder', 32]],
  h: [['nuke:f.g', 1], ['weapon_uranium', 8], ['fusion_fuel', 16], ['bomb_casing', 4], ['detonator', 2], ['gold_ingot', 16]],
  n: [['bomb_core', 1], ['fusion_fuel', 8], ['bomb_casing', 1], ['detonator', 2]],
}

// ---------------------------------------------------------------- fallout
/** Dust that falls out of the cloud: where it came down, how far around, how strong, which way the wind takes it, and how old it is. */
export interface Zone { x: number; z: number; r: number; p: number; wx: number; wz: number; /** Seconds. */ age: number; life: number }
/** A day lasts twenty minutes; the dust is gone after three. */
export const LINGER = 3600
export function dustAt(l: Zone[], x: number, z: number): number {
  let n = 0
  for (const q of l) {
    const t = q.age / q.life; if (t >= 1) continue
    // The middle stays where it is. The plume grows out of it with the wind for the first few minutes.
    const long = q.r * (0.4 + 2.6 * Math.min(1, q.age / 240)), dx = x - q.x, dz = z - q.z, a = dx * q.wx + dz * q.wz, c = Math.abs(dx * q.wz - dz * q.wx), u = clamp(a / long, 0, 1), w = q.r * (0.75 + u * 0.35), off = a < 0 ? Math.hypot(a, c) : a > long ? Math.hypot(a - long, c) : c
    if (off < w) n = Math.max(n, q.p * (1 - (off / w) ** 2) * (1 - u * 0.55) * (1 - t) ** 1.4)
  }
  return n
}
/** The farthest a zone can reach from where it began. */
export const zoneReach = (q: Zone) => q.r * 4.2
