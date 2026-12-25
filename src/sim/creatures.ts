import { B, defOf, FLUID, SOLID, variantOf, WOODS } from '../content/blocks'
import { kindOf, M, MOB, MOBS, type MobDef } from '../content/mobs'
import { nameOf, offersOf, rankOf, type TradeView } from '../content/trades'
import { biomes } from '../engine/gen/biomes'
import { flowAt, moveBody, overlaps, type Body } from '../engine/physics'
import { colKey, posKey, type World } from '../engine/world'
import type { MobSave } from '../net/codec'
import type { Carried } from '../motion/carry'
import { F, type Player } from '../net/session'
import { itemInfo, SMELT } from '../game/items'
import { leafCells, turn as turn90 } from '../net/use'
import { direct, findPath, ground, isDoor, sees, spot, type P3, type Walker } from './path'

/** What creatures need from the rest of the simulation. */
export interface Realm {
  world: World
  light(x: number, y: number, z: number): number
  biome(x: number, z: number): number
  hour(): number
  wet(): boolean
  diff(): number
  /** How crowded nights are; 1 is normal. */
  horde(): number
  spawning(): boolean
  players(): Player[]
  /** Is the land here kept awake by an Area Keeper? */
  kept?(x: number, z: number): boolean
  all(m: { t: string; [k: string]: unknown }): void
  tell(p: Player, m: { t: string; [k: string]: unknown }): void
  spill(id: string, n: number, x: number, y: number, z: number): void
  boom(x: number, y: number, z: number, power: number, by: string): void
  shoot(k: string, from: Mob, x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number): void
  door(x: number, y: number, z: number, open: boolean): void
}
type Foe = { p: Player } | { m: Mob }
const R = Math.random, rr = (a: number, b: number) => a + R() * (b - a), pick = <T,>(a: readonly T[]) => a[Math.floor(R() * a.length)]
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k)
const FIRE = B.fire >> 6
/** Blocks to a metre in the world being run: 2 where blocks are half as big. Sizes, speeds and distances below are in metres unless they say otherwise. */
let U = 1
/** Those who are never forgotten, however many others there are. */
const LASTING = new Set(['villager', 'golem', 'raft'])
/** How many ordinary creatures can be awake at once, and how many of any kind. */
const FULL = 320, PACKED = 1500
/** How much each food heals; anything else counts for 3. */
const HEAL: Record<string, number> = { sugar: 2, wheat: 3, carrot: 4, apple: 5, bread: 6, golden_apple: 22, beef: 5, mutton: 4, bone: 1, salmon: 5 }
export const raftItem = (v: number) => (v && WOODS[v] ? WOODS[v][0] + '_raft' : 'raft')
const HERD = new Set(['cow', 'sheep', 'goat', 'horse', 'boar', 'wolf', 'duck', 'pig', 'rabbit', 'fish', 'chicken'])
const PREY: Record<string, string[]> = { wolf: ['sheep', 'rabbit', 'chicken', 'duck'], bear: ['fish'], golem: ['rotter', 'rattler', 'skitter', 'mirewight', 'ashling', 'fizzler'], rotter: ['villager'], mirewight: ['duck'] }
const TIPS = [
  'Emberite hides in the deepest stone, right beside the lava. Bring a diamond pickaxe.', 'A Hollow only minds you if you stare at it. Look at its feet.', 'Fizzlers cannot stand being hit first. Strike, step back, strike again.', 'Farmland dries out more than four blocks from water.',
  'Sleep in a bed and you will wake up there next time, too.', 'Rotters and Rattlers burn at sunrise. Stay indoors until then.', 'A glider and a tall tower beat walking any day.', 'Wolves leave you alone until you hurt one. Then you meet the whole pack.', 'Copper pickaxes mine iron just fine, and copper is everywhere.',
  'Never dig straight down. My cousin did.', 'Two animals, their favourite food, a little patience. That is all farming is.', 'Charcoal burns as well as coal. Put a log in a furnace.', 'Skitters mostly ignore you in daylight.', 'Pour water on lava and you get obsidian. Pour lava on water and you get stone. Mind your toes.', 'Raw poultry will turn your stomach. Cook it.',
  'Ember stew lets you wade through lava. Do not stay too long.', 'Bone meal wakes up any sapling.', 'The golem is friendly. Keep it that way.', 'Rafts carry two. Whoever sits in front steers.', 'I heard of a red forest where the leaves never fall. Lovely spot for a house.', 'Pressing against a wall of vines will take you up it.', 'If something bites the line, pull at once. Fish do not wait.', 'A shield stops arrows, and Fizzlers too if you face them.',
  'Blast charges clear a lot of stone. Throw, then run.', 'Desert temples hold gold. They also hold other things.',
]

const SULK = ['You hurt me! Come back when I have forgotten about it.', 'No deals with ruffians.', 'Hmph. Not today.']
const SPOTS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]], BEDSIDE = [[0, 1], [-1, 0], [0, -1], [1, 0]]
const stars = (k: number) => { const n = Math.max(1, Math.min(5, Math.round(k * 5))); return '★'.repeat(n) + '☆'.repeat(5 - n) }

export class Mob implements Body {
  vx = 0; vy = 0; vz = 0; w: number; h: number; ground = false
  yaw = R() * 6.28; head = 0; pitch = 0
  hp: number; v = 0; baby = 0; bare = false
  path: P3[] = []; at = 0; run = false
  goal = 'idle'; goalT = rr(0, 4); think = R() * 0.5
  foe: Foe | null = null; angry = 0; fear = 0; from: [number, number] = [0, 0]
  cool = 0; hurtT = 0; fire = 0; love = 0; bred = 0; nap = false; eat = 0; prime = -1; shots = 0; burst = 0
  home: P3 | null = null
  seats: number[] = []
  peak: number; blocked = false; stuck = 0; lay = rr(200, 500); flash = 0; still = 0
  /** Things that make it worth remembering when the world is saved. */
  kept = false
  born = 0
  walker: Walker
  look: [number, number, number] | null = null; lookT = 0
  /** Doors it opened and still has to close. */
  open: P3[] = []
  steer: [number, number] | null = null
  /** How much a horse or wolf trusts people (0–100), whether it belongs to someone, and to whom. */
  temper = R() * 25; tame = false; owner = ''; sit = false; buck = 0
  /** A horse's top speed in metres per second and how high it jumps in metres. */
  pace = 7.5 + (R() + R() + R()) / 3 * 5.5; leap = 1.3 + (R() + R() + R()) / 3 * 3
  /** A villager's stock, and who is trading right now. */
  seed = 0; xp = 0; sold: number[] = []; stockT = rr(400, 700); busy: Player | null = null; busyT = 0; grudge = new Map<string, number>()
  /** Foot end of the bed a villager sleeps in. */
  bed: P3 | null = null; bedT = 0; late = 0
  constructor(public id: number, public kind: string, public def: MobDef, public x: number, public y: number, public z: number) {
    this.w = def.w * U; this.h = def.h * U; this.hp = def.hp; this.peak = y; this.v = Math.floor(R() * def.looks)
    this.walker = { tall: Math.ceil(def.h * U - 0.05), wide: U, up: U, fire: def.fireproof, doors: def.key === 'villager', dry: !def.swims && def.mood !== 'hostile', drop: (def.key === 'golem' ? 5 : 3) * U }
  }
  get S() { return this.baby > 0 ? 0.55 : 1 }
  get eye() { return this.y + this.h * 0.86 }
  /** Whether the rider says where to go. */
  get driven() { return this.seats.length > 0 && (this.kind === 'raft' || (this.tame && this.bare)) }
  size() { this.w = this.def.w * U * (this.baby > 0 ? 0.6 : 1); this.h = this.def.h * U * this.S }
  flags(day: boolean) {
    void day
    return (this.angry > 0 || (this.foe && this.def.mood === 'hostile') ? M.angry : 0) | (this.eat > 0 ? M.eat : 0) | (this.nap ? M.sleep : 0) | (this.baby > 0 ? M.baby : 0) | (this.fire > 0 ? M.fire : 0) | (this.prime >= 0 ? M.primed : 0) | (this.bare ? M.bare : 0) | (this.love > 0 ? M.love : 0) | (this.ground ? M.ground : 0) | (this.sit && !this.foe ? M.sit : 0) | (this.seats.length ? M.ridden : 0)
  }
}
const pos = (f: Foe) => ('p' in f ? f.p : f.m)
const D2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) / U
const D3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / U

/** Every creature in the loaded world, and the rules by which they live. Runs only on the host. */
export class Creatures {
  list = new Map<number, Mob>()
  /** Those who stand on something that moves. */
  carried: Carried | null = null
  /** Creatures waiting in land that is not loaded, by column. */
  asleep = new Map<number, MobSave[]>()
  private next = 1
  private t = 0
  private budget = 0
  private spawnT = 3
  private herdT = 20
  cages = new Map<number, { x: number; y: number; z: number; kind: string; t: number }>()
  constructor(private r: Realm) {}

  // ------------------------------------------------------------ coming and going
  add(kind: string, x: number, y: number, z: number, o: Partial<Mob> = {}): Mob | null {
    const d = MOB.get(kind)
    U = this.r.world.scale
    if (!d || this.list.size >= (o.kept || o.tame || LASTING.has(kind) ? PACKED : FULL)) return null
    while (this.list.has(this.next)) this.next = (this.next % 65000) + 1
    const m = Object.assign(new Mob(this.next, kind, d, x, y, z), o)
    this.next = (this.next % 65000) + 1
    m.size(); m.born = this.t; this.list.set(m.id, m)
    if ((kind === 'villager' || kind === 'golem') && !m.home) m.home = [Math.floor(x), Math.floor(y), Math.floor(z)]
    if (kind === 'villager' && !m.seed) m.seed = Math.floor(R() * 0xffffffff)
    return m
  }
  private keep(m: Mob): MobSave {
    const q = (n: number) => Math.round(n * 10) / 10, d: Record<string, unknown> = {}
    if (m.v) d.v = m.v; if (m.baby > 0) d.b = Math.round(m.baby); if (m.bare) d.s = 1; if (m.home) d.o = m.home; if (m.kept) d.k = 1
    if (m.tame) { d.t = 1; if (m.owner) d.w = m.owner; if (m.sit) d.y = 1 }
    if (m.kind === 'horse') d.p = [q(m.pace), q(m.leap)]
    if (m.kind === 'villager') d.j = [m.seed, Math.round(m.xp), ...Array.from(m.sold, (n) => n | 0)]
    return { k: m.kind, x: q(m.x), y: q(m.y), z: q(m.z), ...(m.hp < m.def.hp ? { h: q(m.hp) } : {}), ...(Object.keys(d).length ? { d } : {}) }
  }
  /** False if there is no room yet; then it goes on waiting. */
  private wake(s: MobSave): boolean { const d = (s.d ?? {}) as { v?: number; b?: number; s?: number; o?: P3; k?: number; t?: number; w?: string; y?: number; p?: number[]; j?: number[] }, o = d.o
    const m = this.add(s.k, s.x, s.y, s.z, { v: d.v ?? 0, baby: d.b ?? 0, bare: !!d.s, home: d.o ?? null, kept: !!d.k, tame: !!d.t, owner: d.w ?? '', sit: !!d.y, ...(d.p ? { pace: d.p[0], leap: d.p[1] } : {}), ...(d.j ? { seed: d.j[0], xp: d.j[1], sold: d.j.slice(2) } : s.k === 'villager' && o ? { seed: ((o[0] * 73856093) ^ (o[2] * 19349663) ^ 0x5bd1e995) >>> 0 } : {}) })
    if (m && s.h) m.hp = s.h
    return !!m
  }
  load(l: MobSave[]) { this.list.clear(); this.asleep.clear(); for (const s of l) this.store(s); for (const k of this.asleep.keys()) if (this.r.world.cols.has(k)) this.column(k) }
  private store(s: MobSave) { const k = colKey(Math.floor(s.x) >> 5, Math.floor(s.z) >> 5); let a = this.asleep.get(k); if (!a) this.asleep.set(k, (a = [])); a.push(s) }
  /** Someone came near a column: whoever was waiting there wakes up. */
  column(k: number) { const l = this.asleep.get(k); if (!l) return; const rest = l.filter((s) => !this.wake(s)); if (rest.length) this.asleep.set(k, rest); else this.asleep.delete(k) }
  /** The first inhabitants of a place. Villagers and guards stay for good. */
  settle(l: readonly { kind: string; x: number; y: number; z: number }[]) { for (const q of l) { const d = MOB.get(q.kind); this.add(q.kind, q.x + 0.5, q.y, q.z + 0.5, { ...(LASTING.has(q.kind) || d?.mood === 'hostile' ? { kept: true } : {}), ...(R() < 0.1 && d?.food.length ? { baby: 1200 } : {}) }) } }
  /** When villagers died, by their home. */
  private mourned = new Map<string, number>()
  /** Empty homes find new people after a while, so that no village stays deserted. */
  refill(l: readonly { kind: string; x: number; y: number; z: number }[]) {
    const homes = new Set<string>(), at = (h: readonly number[]) => h.join()
    for (const m of this.list.values()) if (m.kind === 'villager' && m.home) homes.add(at(m.home))
    for (const a of this.asleep.values()) for (const s of a) if (s.k === 'villager' && s.d?.o) homes.add(at(s.d.o as P3))
    this.settle(l.filter((q) => { const k = at([q.x, q.y, q.z]); return q.kind === 'villager' && !homes.has(k) && this.t - (this.mourned.get(k) ?? -1e9) > 1500 }))
  }
  /** A column is leaving: animals wait there, monsters vanish. */
  drop(k: number) { for (const m of [...this.list.values()]) if (colKey(Math.floor(m.x) >> 5, Math.floor(m.z) >> 5) === k) { this.list.delete(m.id); if (m.def.mood !== 'hostile' || m.kept) this.store(this.keep(m)) } }
  save(): MobSave[] {
    const out: MobSave[] = []
    for (const m of this.list.values()) if (m.def.mood !== 'hostile' || m.kept) out.push(this.keep(m))
    for (const l of this.asleep.values()) out.push(...l)
    if (out.length <= 1600) return out
    // Too many to keep: wild animals met longest ago are the first to be forgotten, and nobody else is.
    const dear = (s: MobSave) => !!s.d?.k || !!s.d?.t || LASTING.has(s.k), wild = out.filter((s) => !dear(s)), l = out.filter(dear).slice(0, 6000)
    return l.concat(wild.slice(0, this.list.size), wild.slice(this.list.size).slice(-1200))
  }

  // ------------------------------------------------------------ being hurt
  /** Everyone nearby hears it. Loud things frighten, others only wake or draw attention. */
  noise(x: number, y: number, z: number, r: number, loud = false) {
    for (const m of this.list.values()) {
      const d = Math.hypot(m.x - x, m.y - y, m.z - z) / U
      if (d > r) continue
      if (m.nap) { m.nap = false; m.goalT = rr(2, 5); m.goal = 'idle' }
      if (loud && m.def.mood !== 'hostile' && m.kind !== 'golem') this.scare(m, x, z, rr(3, 6))
      else if (m.def.mood === 'hostile' && !m.foe && m.kind !== 'hollow' && R() < 0.6) { m.goal = 'seek'; m.goalT = 8; this.go(m, x, y, z, false) }
      else if (!m.look) { m.look = [x, y + 1, z]; m.lookT = 2 }
    }
  }
  scare(m: Mob, x: number, z: number, t: number) { if (m.def.gait === 'none') return; m.nap = false; m.fear = Math.max(m.fear, t); m.from = [x, z]; m.goal = 'flee'; m.path = []; m.eat = 0; m.think = Math.min(m.think, R() * 0.15) }
  strike(m: Mob, n: number, o: { by?: Foe | null; kx?: number; kz?: number; kb?: number; fire?: number; kind?: string }): boolean {
    if (!this.list.has(m.id) || n <= 0) return false
    if (m.def.fireproof && (o.kind === 'fire' || o.kind === 'lava' || o.kind === 'ember')) return false
    if (m.hurtT > 0 && o.kind !== 'fire') return false
    if (m.kind === 'hollow' && (o.kind === 'arrow' || o.kind === 'shot')) { this.blink(m); return false }
    if (m.def.armor) n *= 1 - m.def.armor * 0.04
    // Small animals survive the first blow, whatever it was dealt with.
    if (o.by && 'p' in o.by && !o.kind && m.def.mood !== 'hostile' && m.def.hp <= 8 && m.hp >= m.def.hp) n = Math.min(n, m.def.hp - 1)
    m.hp -= n; m.hurtT = 0.45; m.nap = false; m.eat = 0
    if (o.kb && m.kind !== 'golem' && m.def.gait !== 'none') { const k = 6.4 * U * o.kb * (m.baby > 0 ? 1.3 : 1); m.vx = m.vx * 0.4 + (o.kx ?? 0) * k; m.vz = m.vz * 0.4 + (o.kz ?? 0) * k; m.vy = Math.max(m.vy, 5.4 * U * Math.min(1.25, o.kb)); m.ground = false; m.still = 0.28 }
    if (o.fire) m.fire = Math.max(m.fire, o.fire)
    const by = o.by ?? null
    if (by && 'p' in by) for (const q of this.list.values()) if (q.kind === 'wolf' && q.tame && q !== m && !q.sit && q.owner === by.p.id && m.owner !== q.owner && m.kind !== 'villager' && D2(q, m) < 24) this.rage(q, { m }, 20)
    if (m.kind === 'villager' && by) this.guard(m, by)
    if (m.hp <= 0) { this.kill(m, by); return true }
    this.r.all({ t: 'mob', id: m.id, e: 'hurt' }); this.vital(m)
    this.react(m, by)
    return true
  }
  private react(m: Mob, by: Foe | null) {
    if (m.def.gait === 'none') return
    const a = by ? pos(by) : null
    if (m.def.mood === 'passive') {
      this.scare(m, a?.x ?? m.x + rr(-1, 1), a?.z ?? m.z + rr(-1, 1), rr(4.5, 7))
      if (a) for (const q of this.list.values()) {
        if (q !== m && q.kind === m.kind && D2(q, m) < 11 && !q.seats.length) this.scare(q, a.x, a.z, rr(2, 4))
      }
      return
    }
    if (by && 'p' in by && m.owner && by.p.id === m.owner) { m.sit = false; return } // forgiven
    if (!by || !this.fair(by)) return
    if ('m' in by && by.m.kind === m.kind) return
    this.rage(m, by, 26)
    if (m.def.mood === 'neutral' && m.kind !== 'golem') { for (const q of this.list.values()) if (q !== m && q.kind === m.kind && !q.foe && D2(q, m) < 18) this.rage(q, by, 20); this.r.all({ t: 'mob', id: m.id, e: 'call' }) }
  }
  /** Golems come running when somebody hurts a villager. */
  private guard(m: Mob, by: Foe) {
    if ('p' in by) m.grudge.set(by.p.id, this.t + 150)
    if ('m' in by && by.m.kind === 'golem') return
    const ok = this.fair(by)
    for (const q of this.list.values()) if (q.kind === 'golem' && D2(q, m) < 42) { if (ok) { if (!q.foe || D3(pos(q.foe), q) > 5) this.rage(q, by, 35) } else { const a = pos(by); q.look = [a.x, a.y + 1.6 * U, a.z]; q.lookT = 4 } }
  }
  private rage(m: Mob, f: Foe, t: number) { if (m.baby > 0) return this.scare(m, pos(f).x, pos(f).z, 5); m.foe = f; m.angry = t; m.nap = false; m.goal = 'hunt'; m.eat = 0; m.think = 0 }
  /** May this one be attacked at all? */
  private fair(f: Foe) { if ('m' in f) return this.list.has(f.m.id); const p = f.p; return this.r.diff() > 0 && !!(p.flags & F.survival) && !(p.flags & (F.dead | F.hidden | F.editor)) && this.r.players().includes(p) }
  private kill(m: Mob, by: Foe | null) {
    this.list.delete(m.id)
    for (const id of m.seats) { const p = this.r.players().find((q) => q.pid === id); if (p) this.r.tell(p, { t: 'ride', id: 0 }) }
    this.r.all({ t: 'mob', id: m.id, e: 'die', x: m.x, y: m.y, z: m.z })
    if (m.kind === 'villager' && m.home) this.mourned.set(m.home.join(), this.t)
    if (m.kind === 'raft') return this.r.spill(raftItem(m.v), 1, m.x, m.y + 0.4, m.z)
    if (m.baby > 0) return
    for (const [id, a, b, c = 1] of m.def.loot) {
      if (R() > c || (c < 0.1 && !(by && 'p' in by)) || (m.bare && id === 'wool')) continue
      const n = a + Math.floor(R() * (b - a + 1)), it = m.fire > 0 && SMELT[id] && itemInfo(id)?.kind === 'food' ? SMELT[id] : id
      if (n > 0) this.r.spill(it, n, m.x, m.y + 0.4, m.z)
    }
  }

  // ------------------------------------------------------------ finding the way
  private go(m: Mob, x: number, y: number, z: number, run: boolean, max = 240): boolean {
    m.run = run; m.stuck = 0
    if (m.ground && direct(this.r.world, m.x, m.y, m.z, x, z, m.walker) && Math.abs(y - m.y) < 2.2 * U) { m.path = [[x - U / 2, y, z - U / 2]]; m.at = 0; return true }
    if (this.budget <= 0) return false
    this.budget--
    const w = this.r.world, q = (U - 1) / 2, a: P3 = [Math.floor(m.x - q), Math.floor(m.y + 0.2), Math.floor(m.z - q)], gy = ground(w, a[0], a[1], a[2], m.walker, U, 3 * U)
    if (gy === null) { m.path = []; return false }
    a[1] = gy
    const ty = ground(w, Math.floor(x - q), Math.floor(y + 0.2), Math.floor(z - q), m.walker, 3 * U, 5 * U) ?? Math.floor(y)
    const p = findPath(w, a, [Math.floor(x - q), ty, Math.floor(z - q)], m.walker, max * U)
    m.path = p ?? []; m.at = 0
    this.cut(m)
    return !!p
  }
  /** Skips corners of the path that a straight walk covers, so that nobody zigzags across an open field. */
  private cut(m: Mob) {
    const p = m.path, y = Math.floor(m.y + 0.1)
    if (!m.ground) return
    for (let j = Math.min(p.length - 1, m.at + 7); j > m.at; j--) if (Math.abs(p[j][1] - y) <= U && direct(this.r.world, m.x, m.y, m.z, p[j][0] + U / 2, p[j][2] + U / 2, m.walker)) { m.at = j; return }
  }
  /** Somewhere to walk to, no further than `d` metres, liking what `score` likes. */
  private stroll(m: Mob, d: number, score?: (x: number, y: number, z: number) => number, tries = 7): P3 | null {
    let best: P3 | null = null, bs = -Infinity
    for (let i = 0; i < tries; i++) {
      const a = R() * 6.283, l = rr(2, d) * U, x = Math.floor(m.x + Math.cos(a) * l), z = Math.floor(m.z + Math.sin(a) * l), y = ground(this.r.world, x, Math.floor(m.y), z, m.walker, 4 * U, 5 * U)
      if (y === null || (m.walker.dry && spot(this.r.world, x, y, z, m.walker) === 2)) continue
      const s = (score?.(x, y, z) ?? 0) + R() * 0.5
      if (s > bs) { bs = s; best = [x, y, z] }
    }
    return best
  }
  private flee(m: Mob) {
    const [fx, fz] = m.from, away = this.stroll(m, 12, (x, _y, z) => Math.hypot(x - fx, z - fz) * 0.4 - Math.hypot(x - m.x, z - m.z) * 0.05, 10)
    if (away) this.go(m, away[0] + U / 2, away[1], away[2] + U / 2, true, 160)
  }

  // ------------------------------------------------------------ deciding
  private decide(m: Mob, near: Player | null, nd: number) {
    const w = this.r.world, h = this.r.hour(), night = h > 19.3 || h < 5.4, d = m.def, k = m.kind
    if (d.gait === 'none' || m.driven) return
    if (d.gait === 'fish') return this.swim(m, near, nd)
    // ---- picking a fight
    if (m.foe && (!this.fair(m.foe) || (m.angry <= 0 && d.mood !== 'hostile') || D3(pos(m.foe), m) > (d.mood === 'hostile' ? 34 : 26))) { m.foe = null; m.angry = 0; m.prime = -1; m.path = []; m.goal = 'idle'; m.goalT = 1 }
    if (d.mood === 'hostile' && k !== 'hollow' && !(m.foe && 'p' in m.foe)) {
      const calm = k === 'skitter' && (this.r.light(Math.floor(m.x), Math.floor(m.y + 0.5), Math.floor(m.z)) >> 4) - (night ? 11 : 0) > 11 && m.angry <= 0
      if (!calm) for (const p of this.r.players()) {
        const q = D3(p, m), quiet = !!(p.flags & F.crouch), range = quiet ? 9 : p.flags & F.sprint ? 26 : 19
        if (q > range || !this.fair({ p })) continue
        if (q < 4 || sees(w, m.x, m.eye, m.z, p.x, p.y + 1.5 * U, p.z)) { m.foe = { p }; m.goal = 'hunt'; this.r.all({ t: 'mob', id: m.id, e: 'spot' }); break }
      }
    }
    if (k === 'hollow' && !(m.foe && 'p' in m.foe)) for (const p of this.r.players()) {
      const q = D3(p, m)
      if (q > 42 || !this.fair({ p })) continue
      const c = Math.cos(p.pitch), dx = m.x - p.x, dy = m.y + 2.5 * U - (p.y + 1.6 * U), dz = m.z - p.z, l = Math.hypot(dx, dy, dz)
      if ((-Math.sin(p.yaw) * c * dx + Math.sin(p.pitch) * dy - Math.cos(p.yaw) * c * dz) / l > 1 - 0.03 / Math.max(1, l * 0.5) && sees(w, p.x, p.y + 1.6 * U, p.z, m.x, m.y + 2.5 * U, m.z)) { this.rage(m, { p }, 40); this.r.all({ t: 'mob', id: m.id, e: 'scream' }) }
    }
    const prey = PREY[k]
    if (!m.foe && prey && m.baby <= 0 && !m.tame && (k === 'golem' || k === 'rotter' || R() < 0.012)) { let bd = k === 'golem' ? 22 : 14, b: Mob | null = null; for (const q of this.list.values()) if (prey.includes(q.kind)) { const e = D3(q, m); if (e < bd && !q.owner && ((k !== 'golem' && k !== 'rotter') || sees(w, m.x, m.eye, m.z, q.x, q.eye, q.z))) { bd = e; b = q } } if (b) { m.foe = { m: b }; m.angry = 14; m.goal = 'hunt' } }
    // A mother bear keeps people away from her cubs.
    if (k === 'bear' && !m.foe && m.baby <= 0 && near && nd < 7 && this.fair({ p: near })) for (const q of this.list.values()) if (q.kind === 'bear' && q.baby > 0 && D2(q, near) < 6) { this.rage(m, { p: near }, 18); break }
    if (k === 'goat' && !m.foe && near && nd < 9 && nd > 3 && this.fair({ p: near }) && R() < 0.006) this.rage(m, { p: near }, 5)

    // ---- fear comes first
    if (d.mood !== 'hostile' && k !== 'golem') for (const q of this.list.values()) {
      if (q === m || D3(q, m) > 9) continue
      // Whoever lies in bed sleeps through what prowls outside.
      const threat = (k === 'villager' && q.def.mood === 'hostile' && (!m.nap || D3(q, m) < 2.5 || sees(w, m.x, m.eye, m.z, q.x, q.eye, q.z))) || (q.foe && 'm' in q.foe && q.foe.m === m) || (PREY[q.kind]?.includes(k) && q.kind === 'wolf' && D2(q, m) < 6)
      if (threat) { this.scare(m, q.x, q.z, 3); break }
    }
    if (k === 'rabbit' && near && nd < 5.5 && !(near.flags & F.crouch) && !d.food.includes(near.held) && m.love <= 0) this.scare(m, near.x, near.z, 2)
    // ---- a stranger on its back
    if (m.seats.length && !m.tame) { if (m.at >= m.path.length || R() < 0.2) { const s = this.stroll(m, 9); if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, true, 90) } return }
    if (m.fear > 0) { if (m.path.length === 0 || m.at >= m.path.length) this.flee(m); return }
    if (m.foe) return this.hunt(m)
    // ---- burning: water, or at least shade
    if (d.sun && (m.fire > 0 || (!night && h > 5.6))) {
      if (m.goal !== 'shade') { const s = this.stroll(m, 16, (x, y, z) => (FLUID[w.get(x, y, z)] === 1 ? 14 : 15 - (this.r.light(x, y + 1, z) >> 4)), 26); if (s) { m.goal = 'shade'; m.goalT = 14; this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, true) } }
      if (m.goal === 'shade' && m.at >= m.path.length) { m.goalT = 3; if (this.r.light(Math.floor(m.x), Math.floor(m.y + 1), Math.floor(m.z)) >> 4 > 13) m.goal = 'idle' }
      return
    }
    // ---- courting
    if (m.love > 0) {
      let b: Mob | null = null, bd = 12
      for (const q of this.list.values()) if (q !== m && q.kind === k && q.love > 0 && q.baby <= 0) { const e = D2(q, m); if (e < bd) { bd = e; b = q } }
      if (b) {
        m.goal = 'mate'
        if (bd < 1.7) {
          m.love = b.love = 0; m.bred = b.bred = 300
          const mix = (u: number, v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, (u + v) / 2 + rr(-0.12, 0.16) * (hi - lo)))
          const c = this.add(k, (m.x + b.x) / 2, m.y, (m.z + b.z) / 2, { baby: 1200, v: R() < 0.5 ? m.v : b.v, kept: true, ...(m.tame && b.tame ? { tame: true, owner: m.owner, bare: k === 'wolf' } : {}), ...(k === 'horse' ? { pace: mix(m.pace, b.pace, 7, 14.5), leap: mix(m.leap, b.leap, 1.2, 5.2) } : {}) }); m.kept = b.kept = true
          if (c) this.r.all({ t: 'mob', id: c.id, e: 'born', x: c.x, y: c.y, z: c.z })
        } else this.go(m, b.x, b.y, b.z, false)
        return
      }
    }
    // ---- the way to an animal's heart
    if (near && nd < 9 && d.food.includes(near.held) && d.mood !== 'hostile') {
      m.nap = false; m.goal = 'follow'; m.goalT = 1; m.look = [near.x, near.y + 1.5 * U, near.z]; m.lookT = 0.8
      if (nd > 2.4) this.go(m, near.x, near.y, near.z, nd > 6 && k !== 'cow'); else m.path = []
      return
    }
    if (m.goal === 'follow') { m.goal = 'idle'; m.goalT = 1; m.path = [] }
    if (m.baby > 0) { let b: Mob | null = null, bd = 20; for (const q of this.list.values()) if (q.kind === k && q.baby <= 0) { const e = D2(q, m); if (e < bd) { bd = e; b = q } } if (b && bd > 4) { m.goal = 'wander'; m.goalT = 3; m.nap = false; this.go(m, b.x, b.y, b.z, bd > 8); return } if (R() < 0.05) { const s = this.stroll(m, 5); if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, true) } }
    if (k === 'wolf' && m.tame) return this.heel(m)
    // ---- people of the village
    if (k === 'villager') return this.live(m, near, nd, night, h)
    // ---- nights and rain
    const sky = this.r.light(Math.floor(m.x), Math.floor(m.y + 0.5), Math.floor(m.z)) >> 4
    if (d.mood !== 'hostile' && k !== 'golem') {
      const owl = k === 'wolf', rest = owl ? h > 10 && h < 16 : h > 20.6 || h < 5.2
      if (rest) { if (!m.nap && m.goal !== 'bed' && R() < 0.06) { m.goal = 'bed'; m.goalT = 6; const s = this.stroll(m, 7, (x, y, z) => 8 - (this.r.light(x, y, z) >> 4) * 0.3 - this.apart(m, x, z) * 0.12); if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, false) } if (m.goal === 'bed' && m.at >= m.path.length) { m.nap = m.ground; m.goalT = 5 } if (m.nap && near && nd < 4 && near.flags & F.sprint) { m.nap = false; this.scare(m, near.x, near.z, 2) } if (m.nap) return }
      else m.nap = false
      if (this.r.wet() && sky > 13 && m.goal !== 'shelter' && k !== 'duck' && R() < 0.08) { const s = this.stroll(m, 14, (x, y, z) => 15 - (this.r.light(x, y, z) >> 4), 20); if (s && this.r.light(s[0], s[1], s[2]) >> 4 < 13) { m.goal = 'shelter'; m.goalT = 25; this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, true); return } }
    }
    if (m.goalT > 0 || (m.at < m.path.length && m.goal !== 'idle')) return
    // ---- nothing pressing
    const roll = R()
    if (d.mood !== 'hostile' && k !== 'golem' && roll < 0.36 && m.ground && defOf(w.get(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z))).sound === 'grass') { m.goal = 'graze'; m.goalT = rr(2.5, 6); m.eat = m.goalT - 0.4; m.path = []; if (k === 'sheep' && m.bare && R() < 0.3) { m.bare = false; this.r.all({ t: 'mob', id: m.id, e: 'wool' }) } }
    else if (roll < 0.8) {
      const far = HERD.has(k) && m.baby <= 0 ? this.apart(m, m.x, m.z) : 0
      const s = this.stroll(m, d.mood === 'hostile' ? 12 : 9, (x, y, z) => (d.mood === 'hostile' ? (15 - (this.r.light(x, y, z) >> 4)) * 0.06 : (defOf(w.get(x, y - 1, z)).sound === 'grass' ? 1 : 0) + (k === 'duck' && FLUID[w.get(x, y, z)] ? 2.5 : 0)) - (far > 7 ? this.apart(m, x, z) * 0.2 : 0) - (m.home ? Math.hypot(x - m.home[0], z - m.home[2]) * 0.1 : 0))
      m.goal = 'wander'; m.goalT = rr(1, 4)
      if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, k === 'horse' && R() < 0.15, 140)
    } else { m.goal = 'idle'; m.goalT = rr(2, 6); if (near && nd < 9 && R() < 0.6) { m.look = [near.x, near.y + 1.5 * U, near.z]; m.lookT = rr(1.5, 4) } else { const a = R() * 6.28; m.look = [m.x + Math.cos(a) * 5, m.eye + rr(-1, 1), m.z + Math.sin(a) * 5]; m.lookT = rr(1, 3) } }
  }
  /** How far a place is from the rest of the herd. */
  private apart(m: Mob, x: number, z: number) { let sx = 0, sz = 0, n = 0; for (const q of this.list.values()) if (q !== m && q.kind === m.kind && D2(q, m) < 26) { sx += q.x; sz += q.z; n++ } return n ? Math.hypot(x - sx / n, z - sz / n) : 0 }

  /** A tame wolf stays with its owner, unless it was told to sit. */
  private heel(m: Mob) {
    const p = this.r.players().find((q) => q.id === m.owner), w = this.r.world
    m.nap = false
    if (!p || m.sit || p.flags & F.dead) { m.path = []; m.goal = 'idle'; return }
    const d = D3(p, m)
    if (d > 20 && !(p.flags & (F.fly | F.glide | F.raft))) for (let i = 0; i < 10; i++) {
      const x = Math.floor(p.x + rr(-3, 4) * U), z = Math.floor(p.z + rr(-3, 4) * U), y = ground(w, x, Math.floor(p.y + 0.2), z, m.walker, 2 * U, 3 * U)
      if (y !== null && spot(w, x, y, z, m.walker) === 1) { m.x = x + U / 2; m.y = m.peak = y; m.z = z + U / 2; m.vx = m.vy = m.vz = 0; m.path = []; return }
    }
    m.look = [p.x, p.y + 1.5 * U, p.z]; m.lookT = 1
    if (d > 4.5) { m.goal = 'heel'; this.go(m, p.x, p.y, p.z, d > 7, 300) } else if (m.goal === 'heel') { m.goal = 'idle'; m.goalT = rr(2, 6); m.path = [] } else if (m.goalT <= 0) { m.goalT = rr(3, 8); const s = this.stroll(m, 3.5); if (s && R() < 0.5) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, false, 40) }
  }
  /** The bed a villager sleeps in: the nearest free one around home. Returns its foot end, the middle of it, how high one lies and the way its head points. */
  private bedOf(m: Mob): { at: P3; mid: P3; to: number[] } | null {
    const w = this.r.world, isFoot = (x: number, y: number, z: number) => { const s = w.get(x, y, z), q = defOf(s).shape; return q === 'bed' ? !(variantOf(s) & 4) : q === 'bed2' && !(variantOf(s) >> 2) }, taken = (b: P3) => { for (const q of this.list.values()) if (q !== m && q.bed && q.bed[0] === b[0] && q.bed[1] === b[1] && q.bed[2] === b[2]) return true; return this.r.players().some((p) => p.flags & F.sleep && Math.hypot(p.x - b[0] - 0.5, p.y - b[1], p.z - b[2] - 0.5) < 1.8 * U) }
    if (m.bed && (!isFoot(...m.bed) || taken(m.bed))) { m.bed = null; m.bedT = 0 }
    if (!m.bed && m.bedT <= this.t) {
      m.bedT = this.t + rr(15, 25)
      const [hx, hy, hz] = m.home!, all: [number, P3][] = []
      for (let dy = -5 * U; dy <= 6 * U; dy++) for (let dx = -14 * U; dx <= 14 * U; dx++) for (let dz = -14 * U; dz <= 14 * U; dz++) if (isFoot(hx + dx, hy + dy, hz + dz)) all.push([Math.hypot(dx, dy * 1.5, dz), [hx + dx, hy + dy, hz + dz]])
      m.bed = all.sort((a, b) => a[0] - b[0]).find((a) => !taken(a[1]))?.[1] ?? null
    }
    if (!m.bed) return null
    const [x, y, z] = m.bed, s = w.get(x, y, z), to = BEDSIDE[variantOf(s) & 3], wide = defOf(s).shape === 'bed2', side = wide ? turn90(0.5, 1.5, variantOf(s) & 3) : [to[0] / 2, to[1] / 2]
    return { at: m.bed, mid: [x + 0.5 + side[0], y + (wide ? 0.8125 : 0.5625), z + 0.5 + side[1]], to }
  }
  /** Out of bed, onto the floor beside it. */
  private rise(m: Mob) {
    if (!m.nap) return
    m.nap = false
    if (!m.bed) return
    const w = this.r.world, y = m.bed[1]
    for (const [x, , z] of leafCells(w, ...m.bed)) for (const [a, b] of SPOTS) if (spot(w, x + a * U, y, z + b * U, { ...m.walker, doors: false }) === 1) { m.x = x + a * U + U / 2; m.z = z + b * U + U / 2; m.y = m.peak = y; m.vx = m.vy = m.vz = 0; return }
  }
  /** Villagers keep hours: out and about by day, home by dusk, asleep in bed at night. */
  private live(m: Mob, near: Player | null, nd: number, night: boolean, h: number) {
    const H = m.home!, dusk = h > 18.6 || h < 5.4
    if (m.busy) { m.path = []; return }
    if (night || dusk || this.r.wet()) {
      const bed = dusk ? this.bedOf(m) : null, T = bed?.at ?? H, bx = bed ? bed.mid[0] : T[0] + 0.5, bz = bed ? bed.mid[2] : T[2] + 0.5, d = Math.hypot(bx - m.x, bz - m.z) / U
      if (m.nap) { if (bed && (d > 0.6 || Math.abs(m.y - bed.mid[1]) > 0.3)) m.nap = false; else { if (!night) this.rise(m); return } }
      // Whoever cannot find the way home gets there while nobody is watching.
      m.late = night ? m.late + 0.5 : 0
      const lost = m.late > 45 && !this.r.players().some((p) => D3(p, m) < 14 || Math.hypot(p.x - bx, p.y - T[1], p.z - bz) < 14)
      if (lost || (d < (bed ? 2.1 : 1.4) && Math.abs(m.y - T[1]) < 1.8 * U)) {
        if (!night) { if (m.goalT <= 0) { m.goalT = rr(3, 7); m.goal = 'idle'; m.path = []; const a = R() * 6.28; m.look = [m.x + Math.cos(a) * 4, m.eye, m.z + Math.sin(a) * 4]; m.lookT = rr(1, 3) } return }
        m.path = []; m.nap = true; m.late = 0; m.vx = m.vy = m.vz = 0
        if (bed) { m.x = bx; m.z = bz; m.y = m.peak = bed.mid[1]; m.yaw = Math.atan2(bed.to[0], bed.to[1]); m.head = m.pitch = 0; m.look = null } else if (lost) { m.x = bx; m.y = m.peak = T[1]; m.z = bz }
      } else if (m.goal !== 'home' || m.at >= m.path.length) { m.goal = 'home'; this.go(m, bx, T[1], bz, h > 19.5 || h < 5, 700) }
      return
    }
    if (m.nap) this.rise(m)
    m.late = 0
    if (near && nd < 5 && m.goal !== 'chat' && R() < 0.1) { m.goal = 'chat'; m.goalT = rr(2, 5); m.path = []; m.look = [near.x, near.y + 1.6 * U, near.z]; m.lookT = m.goalT }
    if (m.goalT > 0 || (m.at < m.path.length && m.goal !== 'idle')) { if (m.goal === 'chat' && near) { m.look = [near.x, near.y + 1.6 * U, near.z] } return }
    const q = R()
    if (q < 0.3) for (const o of this.list.values()) if (o !== m && o.kind === 'villager' && D2(o, m) < 14 && o.goal !== 'chat') { m.goal = 'chat'; m.goalT = 9; this.go(m, o.x + rr(-1, 1), o.y, o.z + rr(-1, 1), false); m.look = [o.x, o.eye, o.z]; m.lookT = 9; if (D2(o, m) < 3) { o.goal = 'chat'; o.goalT = 6; o.path = []; o.look = [m.x, m.eye, m.z]; o.lookT = 6 } return }
    if (q < 0.85) { const s = this.stroll(m, 14, (x, y, z) => (this.r.world.get(x, y - 1, z) === B.path ? 2.5 : 0) - Math.max(0, Math.hypot(x - H[0], z - H[2]) - 22) * 0.4, 9); m.goal = 'wander'; m.goalT = rr(1, 4); if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, false, 420) } else { m.goal = 'idle'; m.goalT = rr(2, 6) }
  }
  private swim(m: Mob, near: Player | null, nd: number) {
    const w = this.r.world, wet = (x: number, y: number, z: number) => FLUID[w.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1
    if (near && nd < 3.5 && Math.abs(near.y - m.y) < 3) m.fear = 1.2
    if (m.goalT > 0 && m.fear <= 0 && m.look && wet(...m.look)) return
    m.goalT = rr(1.5, 5); m.run = m.fear > 0
    let cx = 0, cy = 0, cz = 0, n = 0
    for (const q of this.list.values()) if (q !== m && q.kind === 'fish' && D3(q, m) < 9) { cx += q.x; cy += q.y; cz += q.z; n++ }
    for (let i = 0; i < 9; i++) {
      const a = m.fear > 0 && near ? Math.atan2(m.z - near.z, m.x - near.x) + rr(-0.8, 0.8) : n && R() < 0.6 ? Math.atan2(cz / n - m.z, cx / n - m.x) + rr(-1.2, 1.2) : R() * 6.28, l = rr(3, 8) * U, p: P3 = [m.x + Math.cos(a) * l, m.y + rr(-2, 2) * U, m.z + Math.sin(a) * l]
      if (wet(...p) && wet(p[0], p[1] + 0.6, p[2])) { m.look = p; m.lookT = 99; return }
    }
    m.look = null
  }

  // ------------------------------------------------------------ fighting
  private hunt(m: Mob) {
    const t = pos(m.foe!), d = D3(t, m), k = m.kind, th = 'p' in m.foe! ? 1.8 * U : m.foe!.m.h, can = sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + th * 0.8, t.z)
    m.look = [t.x, t.y + th * 0.85, t.z]; m.lookT = 0.8; m.goal = 'hunt'; m.nap = false
    if (d < 40 && can) m.goalT = 7 // remembers for a while after losing sight
    else if (m.goalT <= 0 && m.def.mood === 'hostile') { m.foe = null; m.path = []; m.goal = 'idle'; return }
    if (k === 'rattler' || k === 'ashling') {
      const near = k === 'rattler' ? 6 : 7, far = k === 'rattler' ? 13 : 12
      if (can && d < far && d > near) { m.path = []; const s = (Math.floor(this.t / 2.2 + m.id) & 1 ? 1 : -1) * 0.7, a = Math.atan2(t.z - m.z, t.x - m.x); m.steer = [-Math.sin(a) * s, Math.cos(a) * s]; return }
      m.steer = null
      if (can && d <= near) { const s = this.stroll(m, 9, (x, _y, z) => Math.hypot(x - t.x, z - t.z) * 0.4, 8); if (s) this.go(m, s[0] + U / 2, s[1], s[2] + U / 2, true, 120); return }
    }
    if (k === 'hollow') { if ((d > 11 && R() < 0.12) || (!can && R() < 0.06)) this.blink(m, t); if (FLUID[this.r.world.get(Math.floor(m.x), Math.floor(m.y + 0.3), Math.floor(m.z))] === 1) { this.strike(m, 1, { kind: 'water' }); this.blink(m) } }
    if (k === 'fizzler' && m.prime >= 0) { m.path = []; return }
    const end = m.path[m.path.length - 1]
    if (!end || m.at >= m.path.length || Math.hypot(end[0] + U / 2 - t.x, end[2] + U / 2 - t.z) / U > Math.min(3, 0.8 + d * 0.15)) this.go(m, t.x, t.y, t.z, true, d < 18 ? 420 : 260)
  }
  private fight(m: Mob, dt: number) {
    const f = m.foe
    if (!f || !this.fair(f)) { if (m.prime >= 0) m.prime = -1; return }
    const t = pos(f), th = 'p' in f ? 1.8 : f.m.h / U, tw = 'p' in f ? 0.6 : f.m.w / U, flat = D2(t, m) - (tw + m.w / U) / 2, dy = (t.y - m.y) / U, d = D3(t, m), k = m.kind, dx = (t.x - m.x) / U / Math.max(0.01, D2(t, m)), dz = (t.z - m.z) / U / Math.max(0.01, D2(t, m))
    if (k === 'fizzler') {
      if (m.prime < 0) { if (flat < 1.9 && Math.abs(dy) < 2.6 && sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + U, t.z)) { m.prime = 0; this.r.all({ t: 'mob', id: m.id, e: 'fuse' }) } }
      else if (flat > 6.2) m.prime = -1
      else { m.prime += dt; if (m.prime > 1.5) { this.list.delete(m.id); this.r.all({ t: 'mob', id: m.id, e: 'pop' }); this.r.boom(m.x, m.y + 0.6, m.z, 3, 'a Fizzler') } }
      return
    }
    if (m.cool > 0) return
    if (k === 'rattler') {
      if (d > 17 || !sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + 1.2 * U, t.z)) return
      const v = 30, T = d / v, off = [0, 0.13, 0.09, 0.055][this.r.diff()], ax = (t.x - m.x) / U, ay = dy + th * 0.62 - 1.5 + 10 * T * T, az = (t.z - m.z) / U, l = Math.hypot(ax, ay, az)
      this.r.shoot('arrow', m, m.x + dx * 0.4 * U, m.y + 1.5 * U, m.z + dz * 0.4 * U, (ax / l + rr(-off, off)) * v, (ay / l + rr(-off, off)) * v, (az / l + rr(-off, off)) * v, m.def.dmg + R())
      m.cool = rr(1.9, 2.9) - this.r.diff() * 0.2; this.r.all({ t: 'mob', id: m.id, e: 'shoot' }); return
    }
    if (k === 'ashling') {
      if (d > 16 || !sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + 1.2 * U, t.z)) return
      const v = 13, T = d / v, ax = (t.x - m.x) / U, ay = dy + th * 0.6 - 1 + 1.6 * T * T, az = (t.z - m.z) / U, l = Math.hypot(ax, ay, az)
      this.r.shoot('ember', m, m.x + dx * 0.5 * U, m.y + U, m.z + dz * 0.5 * U, (ax / l + rr(-0.05, 0.05)) * v, (ay / l + rr(-0.04, 0.04)) * v, (az / l + rr(-0.05, 0.05)) * v, m.def.dmg)
      m.burst = (m.burst + 1) % 3; m.cool = m.burst ? 0.32 : rr(2.6, 3.6); this.r.all({ t: 'mob', id: m.id, e: 'shoot' }); return
    }
    if (k === 'skitter' && flat > 1.4 && flat < 4.5 && m.ground && R() < dt * 1.6) { m.vx = dx * 7.5 * U; m.vz = dz * 7.5 * U; m.vy = 6.2 * U; m.ground = false; m.still = 0.5 }
    if (flat > m.def.reach * 0.75 || dy > m.h / U + 0.4 || dy < -th - 0.3) return
    m.cool = k === 'golem' ? 1.2 : k === 'goat' ? 4 : 1
    this.r.all({ t: 'mob', id: m.id, e: 'swing' })
    const kb = k === 'golem' ? 1.6 : k === 'goat' ? 2 : k === 'boar' || k === 'bear' ? 1.35 : 1
    if ('m' in f) { this.strike(f.m, m.def.dmg, { by: { m }, kx: dx, kz: dz, kb: kb * 0.8 }); if (k === 'golem') f.m.vy = 9 * U }
    else this.r.tell(f.p, { t: 'hurt', n: m.def.dmg, kind: 'mob', by: `a ${m.def.name}`, kx: dx, kz: dz, kb, from: [m.x, m.z], ...(m.fire > 0 ? { fire: 3 } : {}), ...(k === 'mirewight' ? { effect: ['slow', 4] } : {}) })
    if (k === 'goat') { m.foe = null; m.angry = 0; m.path = [] }
  }
  private blink(m: Mob, near?: { x: number; y: number; z: number }) {
    for (let i = 0; i < 14; i++) {
      const a = R() * 6.283, l = (near ? rr(3, 8) : rr(8, 22)) * U, x = Math.floor((near ?? m).x + Math.cos(a) * l), z = Math.floor((near ?? m).z + Math.sin(a) * l), y = ground(this.r.world, x, Math.floor((near ?? m).y), z, m.walker, 6 * U, 8 * U)
      if (y === null || spot(this.r.world, x, y, z, m.walker) !== 1) continue
      this.r.all({ t: 'mob', id: m.id, e: 'blink', x: m.x, y: m.y, z: m.z, to: [x + U / 2, y, z + U / 2] })
      m.x = x + U / 2; m.y = y; m.z = z + U / 2; m.vx = m.vy = m.vz = 0; m.path = []; m.peak = y
      return
    }
  }

  // ------------------------------------------------------------ hands on
  /** Would it eat this now, and have young? */
  willing(m: Mob, item: string) { return m.def.food.includes(item) && m.baby <= 0 && m.love <= 0 && m.bred <= 0 && !m.foe && !m.seats.length && this.list.get(m.id) === m }
  /** A machine shears or feeds a creature. Whether that came to anything. */
  tend(m: Mob, item: string): boolean {
    if (item === 'shears') { if (m.kind !== 'sheep' || m.bare || m.baby > 0) return false; m.bare = m.kept = true; this.r.all({ t: 'mob', id: m.id, e: 'shear' }); return true }
    if (!this.willing(m, item)) return false
    m.love = 30; m.nap = m.sit = false; m.kept = true; this.r.all({ t: 'mob', id: m.id, e: 'love' }); return true
  }
  /** A player uses what they hold on a creature. */
  touch(p: Player, id: number, item: string): void {
    const m = this.list.get(id)
    if (!m || D3(p, m) > 7) return
    const did = (what: string, x: Record<string, unknown> = {}) => this.r.tell(p, { t: 'did', what, id, item, ...x }), k = m.kind
    if (k === 'raft') { if (m.seats.length < 2 && !m.seats.includes(p.pid)) { this.off(p); m.seats.push(p.pid); this.ride(m) } return }
    const like = (e = 'love') => this.r.all({ t: 'mob', id, e })
    if (k === 'horse' && item === 'saddle') { if (!m.tame) this.r.tell(p, { t: 'note', text: 'Tame it first: climb on until it accepts you' }); else if (!m.bare && m.baby <= 0) { m.bare = m.kept = true; did('spend'); like('wool'); if (m.seats.length) this.ride(m) } return }
    const heal = HEAL[item] ?? 3
    if (k === 'horse' && !m.tame && m.def.food.includes(item)) { m.temper = Math.min(95, m.temper + 14); m.kept = true; m.hp = Math.min(m.def.hp, m.hp + heal); like('munch'); this.vital(m); return did('feed') }
    if (k === 'wolf' && !m.tame && item === 'bone' && !m.foe && m.baby <= 0) {
      if (R() < 0.36) { m.tame = m.bare = m.kept = m.sit = true; m.owner = p.id; m.path = []; m.hp = m.def.hp; like(); this.r.tell(p, { t: 'note', text: 'The wolf trusts you now. Right-click it to make it sit or follow' }) } else like('no')
      return did('feed')
    }
    if (item === 'bucket' && (k === 'cow' || k === 'goat') && m.baby <= 0) return did('milk')
    if (item === 'shears' && k === 'sheep' && !m.bare && m.baby <= 0) { m.bare = true; m.kept = true; this.r.spill('wool', 1 + Math.floor(R() * 3), m.x, m.y + 1, m.z); this.r.all({ t: 'mob', id, e: 'shear' }); return did('shear') }
    if (item === 'flint_steel') { m.fire = 6; this.react(m, { p }); return did('light') }
    if (m.def.food.includes(item)) {
      if (m.baby > 0) { m.baby = Math.max(1, m.baby * 0.9); m.kept = true; this.r.all({ t: 'mob', id, e: 'love' }); return did('feed') }
      if (m.hp < m.def.hp) { m.hp = Math.min(m.def.hp, m.hp + heal); m.kept = true; if (m.foe && 'p' in m.foe && m.foe.p === p) { m.foe = null; m.angry = 0 } like('munch'); this.vital(m); return did('feed') }
      if (m.love <= 0 && m.bred <= 0 && !m.foe && !m.seats.length) { m.love = 30; m.nap = false; m.sit = false; m.kept = true; like(); return did('feed') }
      return
    }
    if (k === 'wolf' && m.tame && m.owner === p.id) { m.sit = !m.sit; m.path = []; m.foe = null; like('wool'); return }
    if (k === 'horse' && m.baby <= 0) {
      if (p.flags & F.crouch && !item && m.bare && !m.seats.length) { m.bare = false; this.r.spill('saddle', 1, m.x, m.y + 1.4, m.z); like('wool'); return }
      if (m.seats.length || p.flags & F.crouch) return
      this.off(p); m.seats = [p.pid]; m.nap = false; m.eat = 0; m.path = []; m.goalT = 0; m.fear = 0; m.kept = true; m.buck = rr(1.7, 3.4)
      this.ride(m)
      return
    }
    if (k === 'villager' && m.baby <= 0) {
      if (m.nap) return void this.r.tell(p, { t: 'say', id, text: pick(['Zzz…', 'Mmh… five more minutes…', 'Zzz… best price in the village… zzz…']) })
      if (m.fear > 0) return
      if ((m.grudge.get(p.id) ?? 0) > this.t) { this.scare(m, p.x, p.z, 2); return void this.r.tell(p, { t: 'say', id, text: pick(SULK) }) }
      m.busy = p; m.busyT = 120; m.look = [p.x, p.y + 1.6 * U, p.z]; m.lookT = 5; m.path = []
      this.r.tell(p, { t: 'trade', view: this.stall(m) })
    }
  }
  /** What a villager has on offer. */
  private stall(m: Mob): TradeView { const rank = rankOf(m.xp); return { id: m.id, name: nameOf(m.seed), job: m.v % 8, rank, xp: m.xp, tip: pick(TIPS), offers: offersOf(m.v, m.seed, rank).map((o, i) => ({ ...o, left: Math.max(0, o.max - (m.sold[i] | 0)) })) } }
  /** Someone wants offer `i`, `n` times over. They pay once they hear how often it went through. */
  deal(p: Player, id: number, i: number, n: number) {
    const m = this.list.get(id)
    if (!m || m.kind !== 'villager' || D3(p, m) > 9) return void this.r.tell(p, { t: 'dealt', i, n: 0 })
    const rank = rankOf(m.xp), o = offersOf(m.v, m.seed, rank)[i], k = o ? Math.max(0, Math.min(n, o.max - (m.sold[i] | 0))) : 0
    if (k) { m.sold[i] = (m.sold[i] | 0) + k; m.xp += o.xp * k; m.kept = true; m.busyT = 120; if (rankOf(m.xp) > rank) { this.r.all({ t: 'mob', id, e: 'rank' }); m.hp = m.def.hp } }
    this.r.tell(p, { t: 'dealt', i, n: k, view: this.stall(m) })
  }
  bye(p: Player) { for (const m of this.list.values()) if (m.busy === p) { m.busy = null; m.goalT = 1 } }
  private ride(m: Mob) { this.r.all({ t: 'ride', id: m.id, kind: m.kind, seats: m.seats, x: m.x, y: m.y, z: m.z, yaw: m.yaw, drive: m.driven, pace: m.pace, leap: m.leap, tame: m.tame, hp: Math.max(0, Math.ceil(m.hp)), full: m.def.hp }) }
  /** Tells riders how their animal is doing. */
  private vital(m: Mob) { if (m.kind === 'raft') return; for (const id of m.seats) { const p = this.r.players().find((q) => q.pid === id); if (p) this.r.tell(p, { t: 'vital', id: m.id, hp: Math.max(0, Math.ceil(m.hp)) }) } }
  off(p: Player) { this.bye(p); for (const m of this.list.values()) if (m.seats.includes(p.pid)) { m.seats = m.seats.filter((q) => q !== p.pid); m.peak = m.y; this.ride(m) } }
  /** The one steering says where the raft or horse is. */
  row(p: Player, id: number, x: number, y: number, z: number, yaw: number, fell = 0) { const m = this.list.get(id); if (m && m.driven && m.seats[0] === p.pid && Math.hypot(x - m.x, z - m.z) < 12 * U) { m.vx = (x - m.x) / 0.066; m.vz = (z - m.z) / 0.066; m.x = x; m.y = m.peak = y; m.z = z; m.yaw = yaw; m.ground = true; if (fell > 6) this.strike(m, Math.floor((fell - 6) * 0.6) + 1, { kind: 'fall' }) } }

  // ------------------------------------------------------------ time passes
  step(dt: number) {
    this.t += dt; this.budget = 5; U = this.r.world.scale
    const ps = this.r.players(), w = this.r.world, day = this.r.hour() > 5.8 && this.r.hour() < 18.6
    for (const m of [...this.list.values()]) {
      let near: Player | null = null, nd = Infinity
      for (const p of ps) { const d = D3(p, m); if (d < nd) { nd = d; near = p } }
      if (this.r.diff() === 0 && m.def.mood === 'hostile') { this.list.delete(m.id); continue }
      if (m.def.mood === 'hostile' && !m.kept) { if (nd > 100 || (nd > 40 && !m.foe && this.t - m.born > 30 && R() < dt / 35)) { this.list.delete(m.id); continue } }
      // Around an Area Keeper life goes on, at the pace of things far off.
      if (nd > 60 && this.r.kept?.(m.x, m.z)) nd = 60
      if (nd > 136 && ps.length && !m.seats.length) { this.list.delete(m.id); if (m.def.mood !== 'hostile' || m.kept) this.store(this.keep(m)); continue }
      if (nd > 84 || !w.has(Math.floor(m.x), Math.floor(m.z))) continue
      m.think -= dt
      if (m.think <= 0) { m.think = m.foe || m.fear > 0 ? rr(0.18, 0.34) : nd > 48 ? rr(1.2, 2) : rr(0.35, 0.7); this.decide(m, near, nd); if (!this.list.has(m.id)) continue }
      if (m.foe) { this.fight(m, dt); if (!this.list.has(m.id)) continue }
      this.live1(m, dt, day); if (!this.list.has(m.id)) continue
      if (m.seats.length && m.seats.some((id) => { const p = ps.find((q) => q.pid === id); return !p || p.flags & F.dead })) { m.seats = m.seats.filter((id) => { const p = ps.find((q) => q.pid === id); return p && !(p.flags & F.dead) }); this.ride(m) }
      if (m.kind === 'horse' && m.seats.length && !m.tame) this.break(m, dt)
      if (m.busy) { m.busyT -= dt; const p = m.busy; if (m.busyT < 0 || m.fear > 0 || !ps.includes(p) || D3(p, m) > 7) m.busy = null; else { m.path = []; m.look = [p.x, p.y + 1.6 * U, p.z]; m.lookT = 1 } }
      if (m.driven && m.kind !== 'raft') continue
      this.walk(m, dt)
    }
    this.crowd(dt)
    if ((this.spawnT -= dt) < 0) { this.spawnT = 0.7; if (this.r.spawning()) { this.hostiles(); if ((this.herdT -= 0.7) < 0) { this.herdT = 35; this.herds() } } this.caged(0.7) }
  }
  /** An untamed horse decides whether it keeps its rider. */
  private break(m: Mob, dt: number) {
    m.run = true
    if (m.ground && R() < dt * 2.6) { m.vy = 5.6 * U; m.ground = false }
    if ((m.buck -= dt) > 0) return
    const p = this.r.players().find((q) => q.pid === m.seats[0])
    if (R() * 100 < m.temper) {
      m.tame = m.kept = true; m.owner = p?.id ?? ''; m.path = []; m.goal = 'idle'; m.goalT = 3
      this.r.all({ t: 'mob', id: m.id, e: 'love' }); if (p) this.r.tell(p, { t: 'note', text: `The horse is yours now. ${m.bare ? '' : 'Put a saddle on it to steer it. '}Speed ${stars((m.pace - 7) / 7)}, jump ${stars((m.leap - 1.2) / 3.4)}` }); this.ride(m)
      return
    }
    m.temper = Math.min(95, m.temper + 14); m.seats = []; m.vy = 6 * U; m.goal = 'idle'; m.goalT = 0
    this.r.all({ t: 'mob', id: m.id, e: 'buck' }); this.ride(m)
    if (p) this.r.tell(p, { t: 'thrown' })
  }
  /** Clocks, fire and growing up. */
  private live1(m: Mob, dt: number, day: boolean) {
    m.goalT -= dt; m.cool -= dt; m.hurtT -= dt; m.angry -= dt; m.fear -= dt; m.eat -= dt; m.lookT -= dt; m.love -= dt; m.bred -= dt; m.still -= dt
    if (m.lookT <= 0 && m.def.gait !== 'fish') m.look = null
    if (m.kind === 'villager' && (m.stockT -= dt) < 0) { m.stockT = rr(500, 700); m.sold = [] }
    if (m.baby > 0) { m.baby -= dt; m.size(); if (m.baby <= 0) m.size() }
    if ((m.kind === 'chicken' || m.kind === 'duck') && m.baby <= 0 && (m.lay -= dt) < 0) { m.lay = rr(300, 600); this.r.spill('egg', 1, m.x, m.y + 0.3, m.z); this.r.all({ t: 'mob', id: m.id, e: 'lay' }) }
    const x = Math.floor(m.x), z = Math.floor(m.z), s = this.r.world.get(x, Math.floor(m.y + 0.3), z), f = FLUID[s]
    if (s >> 6 === FIRE && !m.def.fireproof && m.kind !== 'raft' && f !== 1) { m.fire = 8; if ((m.flash += dt) > 0.5) { m.flash = 0; this.strike(m, 1, { kind: 'fire' }) } }
    else if (f === 2 && !m.def.fireproof && m.kind !== 'raft') { m.fire = 8; if ((m.flash += dt) > 0.5) { m.flash = 0; this.strike(m, 4, { kind: 'lava' }) } }
    else if (m.fire > 0) { if (f === 1 || (this.r.wet() && this.r.light(x, Math.floor(m.y + 1), z) >> 4 > 14)) m.fire = 0; else { m.fire -= dt; if ((m.flash += dt) > 1) { m.flash = 0; this.strike(m, 1, { kind: 'fire' }) } } }
    if (m.def.sun && day && !this.r.wet() && m.fire < 1 && f !== 1 && this.r.light(x, Math.floor(m.eye), z) >> 4 > 14) m.fire = 6
    if (m.y < -4) this.list.delete(m.id)
    if (m.def.wet && f !== 1 && m.ground && (m.flash += dt) > 2) { m.flash = 0; this.strike(m, 1, { kind: 'air' }) }
    if (m.hp < m.def.hp && m.def.mood !== 'hostile' && R() < dt * 0.05) { m.hp = Math.min(m.def.hp, m.hp + 1); this.vital(m) }
    if (m.open.length) this.shut(m)
  }
  private walk(m: Mob, dt: number) {
    const w = this.r.world, d = m.def, fl = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + 0.25), Math.floor(m.z))], mid = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + m.h * 0.6), Math.floor(m.z))]
    if (d.gait === 'none') return this.drift(m, dt)
    let tx = 0, tz = 0, v = 0, ny = m.y
    if (d.gait === 'fish') {
      if (fl === 1) {
        const l = m.look, sp = (m.fear > 0 ? d.run : d.walk) * U
        if (l) { const q = Math.hypot(l[0] - m.x, l[1] - m.y, l[2] - m.z) || 1; if (q < 0.7) { m.look = null; m.goalT = 0 } const k = Math.min(1, dt * 2.4); m.vx += ((l[0] - m.x) / q * sp - m.vx) * k; m.vy += ((l[1] - m.y) / q * sp * 0.6 - m.vy) * k; m.vz += ((l[2] - m.z) / q * sp - m.vz) * k } else { m.vx *= 1 - dt; m.vz *= 1 - dt; m.vy *= 1 - dt * 2 }
        if (!mid && m.vy > 0) m.vy = -0.4
        m.yaw = turn(m.yaw, Math.atan2(-m.vx, -m.vz), dt * 6); m.pitch = Math.atan2(m.vy, Math.hypot(m.vx, m.vz) + 0.1)
      } else { m.vy -= 24 * U * dt; if (m.ground && R() < dt * 3) { m.vy = 4 * U; m.vx = rr(-2, 2) * U; m.vz = rr(-2, 2) * U } }
      this.shift(m, dt, 0); return
    }
    if (m.at < m.path.length && m.still <= 0 && !m.nap) {
      const p = m.path[m.at], px = p[0] + U / 2, pz = p[2] + U / 2, q = Math.hypot(px - m.x, pz - m.z), last = m.at === m.path.length - 1
      ny = p[1]
      if (q < (last ? 0.35 : 0.42 + m.w * 0.15) && Math.abs(p[1] - m.y) < 1.6 * U) { m.at++; m.stuck = 0; if (m.at < m.path.length - 1) this.cut(m) } else { tx = (px - m.x) / q; tz = (pz - m.z) / q; v = (m.run || m.foe ? d.run : d.walk) * U; m.stuck += dt; if (m.stuck > 2.4) { m.path = []; m.at = 0; m.stuck = 0; m.goalT = 0 } }
      if (d.key === 'villager') this.doors(m, p)
      // Animals stop at arm's length from whoever feeds them; fighters just outside their target.
      if (m.foe) { const t = pos(m.foe); if (D2(t, m) < (m.w / U + 0.6) / 2 + d.reach * 0.3 && Math.abs(t.y - m.y) < 1.2 * U) v = 0 }
    } else if (m.steer && m.foe && m.still <= 0) { const X = m.x + m.steer[0] * 1.2 * U, Z = m.z + m.steer[1] * 1.2 * U; if (spot(w, Math.floor(X), Math.floor(m.y + 0.1), Math.floor(Z), m.walker) === 1) { [tx, tz] = m.steer; v = d.walk * 1.4 * U } }
    if (!m.foe) m.steer = null
    if (d.mood === 'hostile' && v && !m.foe) v = d.walk * U
    if (m.baby > 0) v *= 1.15
    if (fl) v *= d.swims ? 0.9 : 0.55
    const k = Math.min(1, dt * (m.still > 0 ? 1.2 : m.ground ? 11 : fl ? 4 : 3))
    if (m.still <= 0 || m.ground) { m.vx += (tx * v - m.vx) * k; m.vz += (tz * v - m.vz) * k }
    // ---- up and down
    if (fl) {
      const [fx, fz] = flowAt(w, m.x, m.y + 0.2, m.z); m.vx += fx * 1.6 * dt * 4; m.vz += fz * 1.6 * dt * 4
      const deep = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + (d.swims ? 0.45 * U : m.h * 0.72)), Math.floor(m.z))]
      m.vy += ((deep ? 2.1 : -0.5) * U - m.vy) * Math.min(1, dt * 5); if (m.blocked && v) m.vy = 5 * U
      m.peak = m.y
    } else {
      const slow = (d.gait === 'bird' ? -2.4 : d.gait === 'float' ? -1.8 : -50) * U
      m.vy = Math.max(slow, m.vy - 32 * U * dt)
      if (m.blocked && v && m.ground && !m.nap) m.vy = (ny > m.y + 0.3 || m.foe || m.fear > 0 ? 8.7 : 8.2) * U
      if (d.climbs && m.blocked && v && m.foe) { m.vy = 3.2 * U; m.peak = m.y }
    }
    this.shift(m, dt, 0.6 * U)
    // ---- facing
    const go = Math.hypot(m.vx, m.vz), f = m.foe ? pos(m.foe) : null, face = f && (D2(f, m) < 5 || m.steer) ? Math.atan2(m.x - f.x, m.z - f.z) : go > 0.25 && m.still <= 0 ? Math.atan2(-m.vx, -m.vz) : null
    if (face !== null) m.yaw = turn(m.yaw, face, dt * (m.foe || m.fear > 0 ? 10 : 6))
    if (m.look && !m.nap) {
      const dx = m.look[0] - m.x, dy = m.look[1] - m.eye, dz = m.look[2] - m.z, want = Math.atan2(-dx, -dz), rel = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw))
      m.head = turn(m.head, Math.max(-1.2, Math.min(1.2, rel)), dt * 7); m.pitch += (Math.max(-0.8, Math.min(0.8, Math.atan2(dy, Math.hypot(dx, dz)))) - m.pitch) * Math.min(1, dt * 6)
      if (Math.abs(rel) > 1.2 && go < 0.3) m.yaw = turn(m.yaw, want, dt * 3)
    } else { m.head = turn(m.head, 0, dt * 4); m.pitch *= 1 - Math.min(1, dt * 4) }
  }
  private shift(m: Mob, dt: number, step: number) {
    const w = this.r.world, was = m.ground, ox = m.vx, oz = m.vz, n = Math.max(1, Math.ceil(dt * Math.max(Math.abs(m.vx), Math.abs(m.vy), Math.abs(m.vz)) / 0.4))
    m.blocked = false
    const from = this.carried?.lift(m)
    for (let i = 0; i < n; i++) { const a = m.vx, b = m.vz; moveBody(w, m, dt / n, step); if ((Math.abs(a) > 0.2 && !m.vx) || (Math.abs(b) > 0.2 && !m.vz)) m.blocked = true }
    if (from) { this.carried!.land(m, from, dt, step); if (this.carried!.of(m)) { m.path = []; m.peak = m.y } }
    if (m.blocked && !m.ground) { m.vx = ox * 0.6; m.vz = oz * 0.6 }
    if (m.ground) { const fell = (m.peak - m.y) / U; if (!was && fell > 3.4 && !['chicken', 'duck', 'skitter', 'golem', 'hollow', 'ashling', 'goat'].includes(m.kind)) this.strike(m, Math.floor(fell - 3), { kind: 'fall' }); m.peak = m.y } else m.peak = Math.max(m.peak, m.y)
  }
  /** Opens any door on the next step or so of the way to `p`. */
  private doors(m: Mob, p: P3) {
    const w = this.r.world, dx = p[0] + U / 2 - m.x, dz = p[2] + U / 2 - m.z, l = Math.hypot(dx, dz) || 1, y = Math.floor(m.y + 0.1)
    for (let a = 0; a <= Math.min(l, 1.15 * U); a += 0.23) {
      const x = Math.floor(m.x + (dx / l) * a), z = Math.floor(m.z + (dz / l) * a), s = w.get(x, y, z)
      if (!isDoor(s)) continue
      if (!m.open.some((q) => q[0] === x && q[1] === y && q[2] === z)) { if (s & 4) continue; m.open.push([x, y, z]) }
      if (!(s & 4)) this.r.door(x, y, z, true)
    }
  }
  /** Closes the doors behind it, unless somebody is standing in one. */
  private shut(m: Mob) {
    m.open = m.open.filter((q) => {
      const near = (o: { x: number; y: number; z: number }, r: number) => Math.hypot(q[0] + 0.5 - o.x, q[2] + 0.5 - o.z) < r * U && Math.abs(o.y - q[1]) < 2 * U
      if (near(m, 1.35)) return true
      for (const o of this.list.values()) if (o !== m && near(o, 1.1)) return true
      if (this.r.players().some((o) => near(o, 1))) return true
      if (isDoor(this.r.world.get(...q))) this.r.door(...q, false)
      return false
    })
  }
  /** Rafts without a rower float along with the water. */
  private drift(m: Mob, dt: number) {
    if (m.seats.length) return
    const w = this.r.world, X = Math.floor(m.x), Z = Math.floor(m.z), fl = FLUID[w.get(X, Math.floor(m.y + 0.1), Z)]
    let top = -1
    for (let y = Math.floor(m.y) + U; y >= Math.floor(m.y) - U; y--) if (FLUID[w.get(X, y, Z)] && !FLUID[w.get(X, y + 1, Z)]) { top = y + 0.76; break }
    if (top > 0 && (fl || m.y < top + 0.3 * U)) { const [fx, fz] = flowAt(w, m.x, m.y + 0.1, m.z), k = Math.min(1, dt * 0.9); m.vy = Math.max(-3, Math.min(3, (top - m.y) * 6)); m.vx += (fx * 1.5 - m.vx) * k; m.vz += (fz * 1.5 - m.vz) * k } else { m.vy -= 24 * U * dt; if (m.ground) { m.vx *= 0.8; m.vz *= 0.8 } }
    if (Math.abs(m.vx) + Math.abs(m.vy) + Math.abs(m.vz) > 0.01) this.shift(m, dt, 0)
    m.peak = m.y
  }
  /** Nobody stands inside anybody else. */
  private crowd(dt: number) {
    const l = [...this.list.values()].filter((m) => m.def.gait !== 'none' && !m.nap && !m.driven)
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], dx = b.x - a.x, dz = b.z - a.z, r = (a.w + b.w) * 0.5
      if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(a.y - b.y) > 1.2 * U) continue
      const d = Math.hypot(dx, dz) || 0.01
      if (d < r) { const k = (r - d) * 5 * dt * 8; a.vx -= (dx / d) * k; a.vz -= (dz / d) * k; b.vx += (dx / d) * k; b.vz += (dz / d) * k }
    }
  }

  // ------------------------------------------------------------ arriving
  private dark(x: number, y: number, z: number) { const l = this.r.light(x, y, z), h = this.r.hour(), sun = h > 19.2 || h < 5 ? 11 : h > 18.2 || h < 6 ? 6 : this.r.wet() ? 3 : 0; return (l & 15) === 0 && (l >> 4) - sun <= Math.floor(R() * 8) }
  private hostiles() {
    if (this.r.diff() === 0) return
    const ps = this.r.players().filter((p) => p.flags & F.survival), w = this.r.world
    if (!ps.length) return
    let n = 0
    for (const m of this.list.values()) if (m.def.mood === 'hostile') n++
    // Nights should be dangerous, not crowded: a few monsters around each player, and fewer still on open ground.
    const horde = this.r.horde(), most = (4 + this.r.diff() * 2) * horde
    if (n >= (2 + most) * Math.min(4, ps.length) + 4) return
    for (const p of ps) for (let i = 0; i < 2; i++) {
      let by = 0; for (const m of this.list.values()) if (m.def.mood === 'hostile' && D2(m, p) < 64) by++
      if (by >= most || R() > 0.55 * horde) break
      const a = R() * 6.283, l = rr(24, 58), x = Math.floor(p.x + Math.cos(a) * l), z = Math.floor(p.z + Math.sin(a) * l)
      if (!w.has(x, z)) continue
      const top = w.top(x, z, SOLID), y0 = R() < 0.45 ? top + 1 : Math.floor(rr(Math.max(3, p.y - 26), Math.min(top + 1, p.y + 26)))
      let y = y0
      while (y > 2 && !SOLID[w.get(x, y - 1, z)] && y0 - y < 12) y--
      if (y < 3 || SOLID[w.get(x, y, z)] || !SOLID[w.get(x, y - 1, z)] || FLUID[w.get(x, y, z)] || !this.dark(x, y, z)) continue
      if (ps.some((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < 24)) continue
      const kind = this.choose(x, y, z), d = MOB.get(kind)!, pack = kind === 'hollow' || kind === 'fizzler' || R() < 0.55 ? 1 : 2
      for (let j = 0; j < pack; j++) {
        const X = x + (j ? Math.floor(rr(-3, 4)) : 0), Z = z + (j ? Math.floor(rr(-3, 4)) : 0), Y = ground(w, X, y, Z, { tall: Math.ceil(d.h), drop: 3 }, 2, 3)
        if (Y === null || spot(w, X, Y, Z, { tall: Math.ceil(d.h), drop: 3 }) !== 1 || overlaps(w, X + 0.5, Y, Z + 0.5, d.w / 2, d.h) || !this.dark(X, Y, Z)) continue
        this.add(kind, X + 0.5, Y, Z + 0.5)
      }
      break
    }
  }
  private choose(x: number, y: number, z: number): string {
    const b = biomes[this.r.biome(x, z)]?.key ?? 'plains', deep = y < 60, swamp = b === 'swamp' || b === 'river'
    const t: [string, number][] = [['rotter', b === 'desert' ? 60 : 100], ['rattler', b.includes('snow') || b === 'glacier' ? 140 : 95], ['fizzler', 75], ['skitter', b === 'dark_forest' || b === 'jungle' ? 130 : 85], ['hollow', deep ? 14 : 9], ['mirewight', swamp ? 170 : 0], ['ashling', b === 'ashlands' ? 220 : y < 34 ? 70 : 0]]
    let r = R() * t.reduce((s, q) => s + q[1], 0)
    for (const [k, v] of t) if ((r -= v) < 0) return k
    return 'rotter'
  }
  /** Now and then a new herd wanders in where few animals are left. */
  private herds() {
    const w = this.r.world
    // A village that lost its golem builds another one.
    const folk = [...this.list.values()].filter((m) => m.kind === 'villager'), v = folk.length ? pick(folk) : null
    if (v && folk.filter((m) => D2(m, v) < 48).length > 3 && ![...this.list.values()].some((m) => m.kind === 'golem' && D2(m, v) < 72) && R() < 0.4) { const s = this.stroll(v, 9), y = s && ground(w, s[0], s[1], s[2], { tall: 3, drop: 3 }, 1, 2); if (s && y !== null) this.add('golem', s[0] + 0.5, y, s[2] + 0.5, { kept: true, home: v.home }) }
    for (const p of this.r.players()) {
      let n = 0
      for (const m of this.list.values()) if (m.def.mood !== 'hostile' && m.kind !== 'villager' && m.kind !== 'raft' && D2(m, p) < 80) n++
      if (n >= 10) continue
      for (let i = 0; i < 12; i++) {
        const a = R() * 6.283, l = rr(28, 60), x = Math.floor(p.x + Math.cos(a) * l), z = Math.floor(p.z + Math.sin(a) * l), b = biomes[this.r.biome(x, z)]
        if (!w.has(x, z) || !b?.fauna.length) continue
        const kind = pick(b.fauna), wet = kind === 'fish', y = w.top(x, z, SOLID) + 1
        if (wet ? FLUID[w.get(x, y + 1, z)] !== 1 : FLUID[w.get(x, y, z)] || !['grass', 'snow', 'sand'].includes(defOf(w.get(x, y - 1, z)).sound)) continue
        for (let j = 0; j < 2 + R() * 3; j++) { const X = x + Math.floor(rr(-3, 4)), Z = z + Math.floor(rr(-3, 4)), Y = wet ? y + 1 : ground(w, X, y, Z, { tall: 2, drop: 3 }); if (Y !== null && w.has(X, Z)) this.add(kind, X + 0.5, Y, Z + 0.5, R() < 0.12 && !wet ? { baby: 1200 } : {}) }
        break
      }
    }
  }
  /** Old cages in dungeons call up monsters while someone is near. */
  private caged(dt: number) {
    if (this.r.diff() === 0) return
    for (const [k, c] of this.cages) {
      if (this.r.world.get(c.x, c.y, c.z) >> 6 !== B.cage >> 6) { this.cages.delete(k); continue }
      if (!this.r.players().some((p) => p.flags & F.survival && Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < 16) || (c.t -= dt) > 0) continue
      c.t = rr(10, 28)
      let n = 0; for (const m of this.list.values()) if (m.kind === c.kind && Math.hypot(m.x - c.x, m.z - c.z) < 9) n++
      for (let i = 0; i < 3 && n < 6; i++) { const X = c.x + Math.floor(rr(-4, 5)), Z = c.z + Math.floor(rr(-4, 5)), Y = ground(this.r.world, X, c.y, Z, { tall: 2, drop: 3 }, 1, 2); if (Y !== null && (this.r.light(X, Y, Z) & 15) < 8 && this.add(c.kind, X + 0.5, Y, Z + 0.5)) { n++; this.r.all({ t: 'puff', x: X + 0.5, y: Y + 0.8, z: Z + 0.5 }) } }
    }
  }
  cage(x: number, y: number, z: number, kind: string) { this.cages.set(posKey(x, y, z), { x, y, z, kind, t: rr(1, 4) }) }

  // ------------------------------------------------------------ telling the others
  /** Everything within sight of a player, packed small. */
  pack(p: Player): Uint8Array {
    const l = [...this.list.values()].filter((m) => D3(m, p) < 98), d = new Uint8Array(3 + l.length * 22), v = new DataView(d.buffer), day = true
    d[0] = 5; v.setUint16(1, l.length)
    l.forEach((m, i) => {
      const o = 3 + i * 22, ang = (a: number) => Math.round((((a / 6.283185) % 1) + 1) * 256) & 255
      v.setUint16(o, m.id); d[o + 2] = kindOf(m.kind); v.setFloat32(o + 3, m.x); v.setFloat32(o + 7, m.y); v.setFloat32(o + 11, m.z)
      d[o + 15] = ang(m.yaw); d[o + 16] = ang(m.head); v.setInt8(o + 17, Math.max(-127, Math.min(127, Math.round(m.pitch * 80)))); v.setUint16(o + 18, m.flags(day)); d[o + 20] = m.v; d[o + 21] = Math.min(255, Math.round((m.def.gait === 'fish' ? Math.hypot(m.vx, m.vy, m.vz) : Math.hypot(m.vx, m.vz)) / U * 16))
    })
    return d
  }
}
/** Reads what `pack` wrote. */
export interface Seen { id: number; kind: string; x: number; y: number; z: number; yaw: number; head: number; pitch: number; flags: number; v: number; speed: number }
export function unpackMobs(d: Uint8Array): Seen[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), out: Seen[] = [], n = v.getUint16(1), a = (b: number) => (b / 256) * 6.283185
  for (let i = 0; i < n; i++) { const o = 3 + i * 22; out.push({ id: v.getUint16(o), kind: MOBS[d[o + 2]]?.key ?? 'cow', x: v.getFloat32(o + 3), y: v.getFloat32(o + 7), z: v.getFloat32(o + 11), yaw: a(d[o + 15]), head: d[o + 16] > 128 ? a(d[o + 16]) - 6.283185 : a(d[o + 16]), pitch: v.getInt8(o + 17) / 80, flags: v.getUint16(o + 18), v: d[o + 20], speed: d[o + 21] / 16 }) }
  return out
}
