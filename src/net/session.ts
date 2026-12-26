import { strFromU8, strToU8 } from 'fflate'
import { saysMissing } from '../backend/missing'
import { api, rpc, type Game, type Role } from '../backend'
import { cleanAvatar, type Avatar } from '../content/avatar'
import { BOXES, defOf, type BlockDef } from '../content/blocks'
import { early, settle, settled } from '../engine/gen/make'
import { touched } from '../engine/kept'
import { BatchBuilder, batchSize, chunkPos, colKey, forBatch, inYard, keyPos, LEGACY, Mod, posKey, World, yardCol, type Batch, type WorldDef } from '../engine/world'
import { Sim } from '../sim/sim'
import { Loose } from '../sim/loose'
import { Fleet } from '../motion/fleet'
import { hear, Rigs, type Live, type Rig, type RigSave } from '../motion/rigs'
import { Ties } from '../motion/ties'
import { Crashes } from '../motion/crash'
import { cargo } from '../motion/weights'
import type { Shift } from '../motion/gather'
import { REST, type Ctl } from '../motion/drive'
import { Works } from '../works/works'
import { yawOf, type Quat, type V3 } from '../motion/math'
import type { Spawn } from '../engine/gen/structures'
import { b64, decodeBatch, decodeWorld, diffWorld, encodeBatch, encodeWorld, unb64, type Extras, type Meta, type MetaMap, type MobSave, type Person, type Said } from './codec'
import { Link, patience, type Conn } from './transport'
import { tapFine, useBlock } from './use'
import type { Zone } from '../weapons/nuke'

export const PROTOCOL = 7
export const RANK: Record<Role, number> = { visitor: 0, builder: 1, coowner: 2, owner: 3 }
export const F = { crouch: 1, fly: 2, ground: 4, sprint: 8, editor: 16, hidden: 32, swim: 64, sleep: 128, guard: 256, using: 512, raft: 1024, dead: 2048, glide: 4096, survival: 8192, fire: 16384, chute: 32768 }
/** `hp` is 0–40, twice the half-hearts shown, so that it fits a byte. */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; flags: number; hp: number; /** The moving thing they stand on, and where on it: a place in the yard. */ rig?: number; lx?: number; ly?: number; lz?: number; /** How they are turned on it. */ lyaw?: number }
export interface Player extends Pose { /** How big they are; 1 is the usual size. */ size: number; pid: number; id: string; name: string; role: Role; admin: boolean; avatar: Avatar; held: string; gear: string[]; buf: { t: number; p: Pose }[]; ping: number; relayed: boolean }
export interface Env { off: number; fixed: number | null; weather: 'clear' | 'rain' | 'snow'; locked: boolean; speed: number }
export interface Drop { d: number; id: string; n: number; w?: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number; at: number }
export type State = 'connecting' | 'live' | 'moving' | 'ended'

export interface Hooks {
  /** `before` holds the old blocks for small edits. */
  edited(b: Batch, by: number, before: Batch | null): void
  meta(): void
  /** What some cells of small blocks hold has changed. */
  fine(keys: number[]): void
  players(): void
  chat(m: { from: string; text: string; kind: 'chat' | 'info' | 'announce' | 'whisper'; role?: Role; pid?: number; to?: string }): void
  state(s: State, detail?: string): void
  env(): void
  act(m: { t: string; [k: string]: any }): void // emote, swing, tp, give, drops
  saved(ok: boolean, msg?: string): void
  /** It is known what kind of world this is, but not yet what was built in it. */
  ahead(def: WorldDef): void
  /** Something that moves appeared or went; its place in the yard must be ready before its blocks arrive. */
  yard(): void
  /** Called now and then even while the page is hidden, so that the host's vehicles do not stop. */
  tick(dt: number): void
  /** The saved changes are in `world.mods`; the land can be loaded now. */
  world(def: WorldDef, kept: string): void
}
interface Remote { conn: Conn; player: Player | null; ticket: string; chatAt: number[]; hidden: boolean; guest?: boolean }

const json = (m: unknown) => { const s = strToU8(JSON.stringify(m)), d = new Uint8Array(s.length + 1); d.set(s, 1); return d }
const bin = (type: number, head: number[], d: Uint8Array) => { const r = new Uint8Array(1 + head.length * 4 + d.length), v = new DataView(r.buffer); r[0] = type; head.forEach((h, i) => v.setUint32(1 + i * 4, h)); r.set(d, 1 + head.length * 4); return r }
/** Things with settings of their own. */
const MACHINE = new Set(['mach', 'seat', 'flap', 'wing', 'track'])
const NOLINKS: MetaMap = new Map()
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const PB = 19 // bytes per pose
/** Positions go out in 1/1024 of a block. Aboard something that moves they are places in the yard, so that nobody slides about on deck. */
function putPose(v: DataView, o: number, p: Pose) { const l = p.rig ? [p.lx!, p.ly!, p.lz!] : [p.x, p.y, p.z]; l.forEach((q, i) => v.setInt32(o + i * 4, Math.round(q * 1024))); v.setInt16(o + 12, wrap(p.rig ? p.lyaw ?? p.yaw : p.yaw) * 10000); v.setInt16(o + 14, p.pitch * 10000); v.setUint16(o + 16, p.flags); v.setUint8(o + 18, Math.max(0, Math.min(255, p.hp))) }
const getPose = (v: DataView, o: number): Pose => { const p = { x: v.getInt32(o) / 1024, y: v.getInt32(o + 4) / 1024, z: v.getInt32(o + 8) / 1024, yaw: v.getInt16(o + 12) / 10000, pitch: v.getInt16(o + 14) / 10000, flags: v.getUint16(o + 16), hp: v.getUint8(o + 18) }; if (!Number.isFinite(p.x + p.y + p.z)) throw new Error('Bad position'); return p }
/** Bytes per moving thing: number, flags, place, turn, speed, spin, setting of its mover. */
const RB = 53
function putRig(v: DataView, o: number, r: Rig, mine: boolean) {
  const h = mine ? undefined : r.heard[r.heard.length - 1], p = h?.p ?? r.p, q = h?.q ?? r.q
  v.setUint16(o, r.id); v.setUint8(o + 2, (r.still > 1 ? 1 : 0) | (r.parent ? 2 : 0)); v.setUint8(o + 3, r.owner)
  for (let i = 0; i < 3; i++) { v.setInt32(o + 4 + i * 4, Math.round(p[i] * 1024)); v.setInt16(o + 24 + i * 2, clamp16(r.v[i] * 256)); v.setInt16(o + 30 + i * 2, clamp16(r.w[i] * 1024)) }
  for (let i = 0; i < 4; i++) v.setInt16(o + 16 + i * 2, clamp16(q[i] * 32767))
  v.setFloat32(o + 36, h?.t ?? r.t)
  const l = r.live; [l.gas, l.steer, l.up, l.roll, l.pitch, l.yaw, l.brake, l.heat].forEach((q, i) => v.setInt8(o + 40 + i, Math.round(Math.max(-1, Math.min(1, q || 0)) * 100))); v.setUint8(o + 48, l.driver ? 1 : 0); v.setUint16(o + 49, Math.min(65535, Math.round(l.wet * 10))); v.setUint16(o + 51, r.towed)
}
const clamp16 = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)))
export interface RigPose { id: number; still: boolean; owner: number; p: V3; q: Quat; v: V3; w: V3; t: number; live: Live; towed: number }
const live = (v: DataView, o: number): Live => { const q = (i: number) => v.getInt8(o + i) / 100; return { gas: q(0), steer: q(1), up: q(2), roll: q(3), pitch: q(4), yaw: q(5), brake: q(6), heat: q(7), driver: !!v.getUint8(o + 8), wet: v.getUint16(o + 9) / 10 } }
const getRig = (v: DataView, o: number): RigPose => ({ id: v.getUint16(o), still: !!(v.getUint8(o + 2) & 1), owner: v.getUint8(o + 3), p: [0, 1, 2].map((i) => v.getInt32(o + 4 + i * 4) / 1024) as V3, q: [0, 1, 2, 3].map((i) => v.getInt16(o + 16 + i * 2) / 32767) as Quat, v: [0, 1, 2].map((i) => v.getInt16(o + 24 + i * 2) / 256) as V3, w: [0, 1, 2].map((i) => v.getInt16(o + 30 + i * 2) / 1024) as V3, t: v.getFloat32(o + 36), live: live(v, o + 40), towed: v.getUint16(o + 51) })
/** The world a game's settings describe. Games from the first version have none. */
export const worldOf = (rules: any): WorldDef => (rules?.world?.type ? { ...rules.world, scale: rules.world.scale === 2 ? 2 : 1, size: rules.world.size || 0, seed: rules.world.seed | 0 } : LEGACY)
export const spawnOf = (g: Game): [number, number, number, number] => g.rules.spawn ?? (g.rules.world?.type ? [0.5, g.rules.world.type === 'flat' ? 64 : 300, 0.5, 0] : [256.5, 64, 256.5, 0])

/**
 * A live game. Whoever holds the room's lease runs it in their browser; everyone keeps the whole
 * world, so any player can take over.
 */
export class Session {
  world = new World()
  meta: MetaMap = new Map()
  /** What the world remembers about everyone who has played here, by account id. */
  people: Record<string, Person> = {}
  mobs: MobSave[] = []
  pop: string[] = []
  /** Everything that moves: vehicles, groups on movers, wreckage. */
  rigs = new Rigs(this.world, (x, y, z) => cargo(this.meta.get(posKey(x, y, z))))
  /** Launching, setting down and movers. Only the host has one. */
  fleet: Fleet | null = null
  /** Signals, power, machines and everything that makes vehicles go. */
  works = new Works(this)
  ties = new Ties(this)
  crashes = new Crashes(this)
  /** Who sits where: a player's number, and the cell of the seat. */
  seats = new Map<number, number>()
  /** What I do with the vehicle I drive. */
  ctl: Ctl = { ...REST }
  def: WorldDef = LEGACY
  /** Columns of a world from before version 0.2 that keep the rock they had; the others get the newer ores. */
  kept: string | undefined
  /** Fallout, wherever nuclear bombs went off. */
  dust: Zone[] = []
  /** Creatures, fluids, growth and furnaces. Only the host has one. */
  sim: Sim | null = null
  players = new Map<number, Player>()
  drops = new Map<number, Drop>()
  /** Where they lie by now. */
  loose = new Loose()
  /** What has been said here, whispers aside. Everyone keeps it, so it outlives the host. */
  log: Said[] = []
  env: Env = { off: 0, fixed: null, weather: 'clear', locked: false, speed: 1 }
  game!: Game
  role: Role = 'visitor'
  pid = 0
  hosting = false
  state: State = 'connecting'
  pose: Pose = { x: 0, y: 64, z: 0, yaw: 0, pitch: 0, flags: 0, hp: 40 }
  held = ''
  gear: string[] = []
  size = 1
  relayed = false
  private link!: Link
  private ticket = ''
  private token = ''
  private loaded = false
  private conn: Conn | null = null
  private remotes = new Map<number, Remote>()
  private seq = 1
  private pending = new Map<number, Batch>()
  private nextPid = 1
  private nextDrop = 1
  private ticker: Worker
  private tick = 0
  private dirty = 0 // time of first unsaved change
  private soft = 0 // the same for things that change all the time, such as where people stand
  private lastEdit = 0
  private lastSave = 0
  private saving: Promise<void> | null = null
  private busy = false
  private forceRelay = new URLSearchParams(location.search).has('relay')
  private guests = new Set<string>() // pretend players from the two-player test

  constructor(public me: { id: string; name: string; avatar: Avatar; admin: boolean }, private gid: string, private on: Hooks, private guest = '') {
    // Worker timers keep running when the tab is in the background.
    this.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),66)'], { type: 'text/javascript' })))
    this.ticker.onmessage = () => this.step()
  }
  /** May this player change the world, and so also drive? */
  may(p: Player) { const k = p.admin ? 3 : RANK[p.role]; return k >= 1 && (!this.env.locked || k >= 2) }
  get can() { return RANK[this.role] >= 1 && (!this.env.locked || RANK[this.role] >= 2) }
  get names() { return [...this.players.values()].map((p) => p.name) }

  async start() {
    // Everything that can happen at once does: the channel opens while the room is asked for.
    this.link = new Link(); this.opened = this.link.open(this.gid); this.opened.catch(() => {})
    const ask = (more: object) => rpc('bb_enter', { p_game: this.gid, ...more })
    const e = await (this.guest ? ask({ p_guest: this.guest }) : ask({ p_peer: this.link.me }).catch((x: Error) => { if (saysMissing(x.message)) return ask({}); throw x })) // a database from before this version knows less
    if (this.guest) this.me.id = e.id
    this.ticket = e.ticket; this.role = e.role; this.game = e.game
    this.def = worldOf(this.game.rules)
    const sp = spawnOf(this.game); this.pose = { ...this.pose, x: sp[0], y: sp[1], z: sp[2] }
    this.applyRules()
    this.on.ahead(this.def)
    await this.seek(true, e.claim)
  }
  private opened: Promise<void> = Promise.resolve()
  private applyRules() { const r = this.game.rules; this.env = { ...this.env, fixed: hourRule(r.time), weather: r.weather ?? this.env.weather, locked: !!r.locked, speed: speedOf(r) } }
  private set(s: State, d?: string) { this.state = s; this.mark(s + (this.hosting ? ' as host' : '')); this.on.state(s, d) }
  /** The last things that happened to the connection, for finding out why a room behaved oddly. */
  readonly trail: string[] = []
  private mark(s: string) { this.trail.push(`${(performance.now() / 1000).toFixed(1)} ${s}`); if (this.trail.length > 40) this.trail.shift() }

  /** Take the room if it is free, otherwise join whoever runs it. */
  private async seek(first = true, given?: { host: boolean; token: string; peer: string; world?: string | null }) {
    if (this.busy) return
    this.busy = true
    let fails = 0
    while (this.state !== 'ended') {
      try {
        const c: { host: boolean; token: string; peer: string; world?: string | null } = given ?? (await rpc('bb_claim', { p_game: this.gid, p_peer: this.guest ? '' : this.link.me })), world = c.world; given = undefined
        if (this.ended) break
        if (c.host) { await this.host(c.token, world); break }
        await this.opened
        if (c.peer === this.link.me || !(await this.link.probe(c.peer))) { this.mark('no sign of the host'); await wait(500); continue }
        this.mark('host answers')
        await this.join(c.peer); break
      } catch (e) {
        if (this.ended) break
        const m = (e as Error).message
        this.mark('failed: ' + m)
        if (/banned|private|no longer|Kicked|sign in/i.test(m) || saysMissing(m) || (first && ++fails > 6) || ++fails > 30) { this.busy = false; this.end(m); if (first) throw e; return }
        await wait(900)
      }
    }
    this.busy = false
  }
  private get ended() { return this.state === 'ended' }

  // ------------------------------------------------------------ hosting
  private async host(token: string, world?: string | null) {
    this.token = token
    if (!this.loaded) {
      const d = world !== undefined ? world : await rpc<string | null>('bb_load_world', { p_game: this.gid })
      const time = this.adopt(d ? unb64(d) : null)
      // A fresh room opens in the morning; survival worlds go on from where they stopped.
      this.env.off = (this.game.rules.mode === 'survival' ? time ?? 7.5 : 9) - ((Date.now() / 50000) * this.env.speed) % 24
      this.loaded = true
      this.lastSave = performance.now()
      void rpc<Said[]>('bb_log', { p_game: this.gid }).then((l) => { if (Array.isArray(l)) this.log = [...l, ...this.log] }).catch(() => {})
    } else this.touchDirty()
    this.pending.clear()
    this.hosting = true; this.conn = null; this.relayed = false
    this.players.clear(); this.remotes.clear(); this.nextPid = 1
    this.pid = this.nextPid++
    this.players.set(this.pid, this.mk({ pid: this.pid, id: this.me.id, name: this.me.name, role: this.role, admin: this.me.admin, avatar: this.me.avatar }))
    this.sim = new Sim(this); this.sim.load(this.mobs, this.pop); this.fleet = new Fleet(this)
    this.seats.clear(); this.on.act({ t: 'seats' })
    for (const r of this.rigs) if (!this.players.has(r.owner)) { this.fleet.back(r); r.owner = 0 }
    this.works.start()
    this.link.onconn = (c) => this.accept(c)
    this.set('live'); this.on.players(); this.on.env()
  }
  private mk(p: Pick<Player, 'pid' | 'id' | 'name' | 'role' | 'admin' | 'avatar'> & Partial<Player>): Player { return { x: this.pose.x, y: this.pose.y, z: this.pose.z, yaw: 0, pitch: 0, flags: 0, hp: 40, held: '', gear: [], size: 1, ping: 0, relayed: false, ...p, buf: [] } }
  private accept(conn: Conn) {
    const r: Remote = { conn, player: null, ticket: '', chatAt: [], hidden: false }
    conn.onmsg = (d) => { try { this.fromClient(r, d) } catch (e) { console.warn('bad message', e) } }
    conn.onclose = () => this.drop(r)
  }
  private drop(r: Remote) {
    const p = r.player
    if (!p || !this.remotes.has(p.pid)) return
    this.remotes.delete(p.pid); this.players.delete(p.pid); this.sim?.left(p); this.fleet?.left(p)
    this.cast({ t: 'left', pid: p.pid, id: p.id, rec: this.people[p.id] }); this.on.players()
    this.info(`${p.name} left`)
  }
  cast(m: unknown, except = 0) { const d = json(m); for (const [pid, r] of this.remotes) if (pid !== except) r.conn.send(d) }
  private info(text: string) { this.all({ t: 'chat', kind: 'info', from: '', text }) }
  private note(m: any) { if (m.kind === 'whisper' || m.own) return; this.log.push({ at: Date.now(), from: m.from, text: m.text, kind: m.kind, ...(m.role ? { role: m.role } : {}) }); if (this.log.length > 500) this.log.splice(0, this.log.length - 500); if (this.hosting && m.kind !== 'info') this.touchSave() }
  private pub = (p: Player) => ({ pid: p.pid, id: p.id, name: p.name, role: p.role, admin: p.admin, avatar: p.avatar, held: p.held, gear: p.gear, size: p.size, hp: p.hp, x: p.x, y: p.y, z: p.z, yaw: p.yaw, rig: p.rig, lx: p.lx, ly: p.ly, lz: p.lz, lyaw: p.lyaw })

  private async hello(r: Remote, m: any) {
    const bye = (why: string) => { r.conn.send(json({ t: 'kicked', why })); setTimeout(() => r.conn.close(), 300) }
    if (m.v !== PROTOCOL) return bye('Someone is on an older version. Refresh the page.')
    const who = await rpc('bb_ticket', { p_game: this.gid, p_token: this.token, p_ticket: m.ticket })
    if (!who) return bye('You cannot join this game')
    for (const o of [...this.remotes.values()]) if (o.player!.id === who.id) { o.conn.send(json({ t: 'kicked', why: 'You joined from another window' })); this.drop(o); setTimeout(() => o.conn.close(), 300) }
    if (this.nextPid > 250) this.nextPid = 2
    while (this.players.has(this.nextPid)) this.nextPid++
    const p = this.mk({ pid: this.nextPid++, id: who.id, name: who.username, role: who.role, admin: who.admin, avatar: cleanAvatar(who.avatar), held: String(m.held ?? ''), gear: Array.isArray(m.gear) ? m.gear.slice(0, 5).map(String) : [], size: cleanSize(m.size), relayed: r.conn.relayed, ...cleanPose(m.pose) })
    r.player = p; r.ticket = m.ticket; r.guest = !!who.guest; if (r.guest) this.guests.add(p.id)
    if (m.rec) this.people[p.id] = cleanPerson(m.rec, p.name)
    r.conn.send(json({ t: 'welcome', pid: p.pid, role: p.role, env: this.env, game: this.game, players: [...this.players.values()].map(this.pub), drops: [...this.drops.values()], log: this.log }))
    r.conn.send(bin(4, [], encodeWorld(this.world, this.extras())))
    r.conn.send(json({ t: 'sig', l: this.works.all() })); r.conn.send(json({ t: 'seats', l: [...this.seats] }))
    this.players.set(p.pid, p); this.remotes.set(p.pid, r)
    this.cast({ t: 'joined', p: this.pub(p) }, p.pid); this.on.players()
    if (!m.again) this.info(`${p.name} joined`)
    // A visitor cannot save, so hand the room to the first builder who shows up.
    if (RANK[this.role] < 1 && RANK[p.role] >= 1 && !r.guest) setTimeout(() => this.handover(), 1500)
  }

  private fromClient(r: Remote, d: Uint8Array) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
    if (d[0] === 0) {
      const m = JSON.parse(strFromU8(d.subarray(1)))
      if (m.t === 'hello') { void this.hello(r, m).catch(() => r.conn.close()); return }
      if (r.player) this.request(r.player, m, r)
    } else if (d[0] === 2 && r.player) { this.aboard(r.player, getPose(v, 1)); r.player.hp = Math.min(r.player.hp, 40); this.sample(r.player) }
    else if (d[0] === 6 && r.player) this.rigNews(d, v, r.player.pid)
    else if (d[0] === 1 && r.player) {
      const seq = v.getUint32(1), b = decodeBatch(d.subarray(5)), p = r.player
      if (RANK[p.role] < 1 || (this.env.locked && RANK[p.role] < 2) || batchSize(b) > 2_100_000) {
        r.conn.send(json({ t: 'ack', seq, no: true })); r.conn.send(bin(1, [0], encodeBatch(this.world.capture(b)))); return
      }
      this.commit(b, p.pid)
      r.conn.send(json({ t: 'ack', seq }))
    }
  }
  /** Host only: make an edit real and tell everyone else. */
  private commit(b: Batch, by: number) {
    const before = this.sim && batchSize(b) <= 4000 ? this.world.capture(b) : null
    this.applyBatch(b, by)
    const d = bin(1, [by], encodeBatch(b))
    for (const [pid, r] of this.remotes) if (pid !== by) r.conn.send(d)
    this.sim?.edited(b, before)
    this.touchDirty()
  }
  /** Host only: blocks change places together with what they hold, as when a vehicle is launched. Everyone does it in one go. */
  shift(o: { add?: RigSave[]; gone?: number[]; [k: string]: unknown }, x: Shift) {
    const b = x.cells.build(this.world), head = strToU8(JSON.stringify({ ...o, meta: x.meta }))
    const before = batchSize(b) <= 4000 ? this.world.capture(b) : null
    this.works.moved(x.to)
    this.applyShift(o, x.meta, b)
    const d = bin(7, [head.length], encodeBatch(b)), all = new Uint8Array(d.length + head.length)
    all.set(d.subarray(0, 5)); all.set(head, 5); all.set(d.subarray(5), 5 + head.length)
    for (const r of this.remotes.values()) r.conn.send(all)
    this.works.arrived()
    this.sim?.edited(b, before, true)
    this.touchDirty()
  }
  private applyShift(o: { add?: RigSave[]; gone?: number[]; [k: string]: unknown }, meta: [number, Meta | null][], b: Batch) {
    for (const r of o.add ?? []) this.rigs.add(r)
    this.on.yard()
    this.applyBatch(b, 0, true); this.setMeta(meta)
    for (const id of o.gone ?? []) this.rigs.remove(id)
    this.on.yard()
    this.on.act({ ...o, t: 'shift', moved: b })
  }
  /** Poses of moving things: from a driver to the host, and from the host to everyone. */
  private rigNews(d: Uint8Array, v: DataView, from: number) {
    const now = performance.now()
    for (let i = 0; i < d[1]; i++) {
      const m = getRig(v, 2 + i * RB), r = this.rigs.get(m.id)
      if (!r || !Number.isFinite(m.p[0] + m.p[1] + m.p[2] + m.q[0] + m.t)) continue
      if (this.hosting ? r.parent || r.owner !== from : this.mine(r)) continue
      if (!this.hosting) r.owner = m.owner
      r.v = m.v; r.w = m.w; r.still = m.still ? 9 : 0; r.live = m.live; if (!this.hosting) r.towed = m.towed
      hear(r, now, m.p, m.q, m.t)
    }
  }
  /** Is this thing moved by my computer? */
  mine(r: Rig) { return r.parent || !r.owner ? this.hosting : r.owner === this.pid }
  /** Takes in where someone is; aboard something, their place in the world follows from where that is. */
  private aboard(p: Player, q: Pose) {
    if (inYard(q.x)) { const r = this.rigs.at(q.x, q.z); if (!r) return; p.rig = r.id; p.lx = q.x; p.ly = q.y; p.lz = q.z; const w = r.real(q.x, q.y, q.z); Object.assign(p, q, { x: w[0], y: w[1], z: w[2], rig: r.id, yaw: q.yaw + yawOf(r.O), lyaw: q.yaw }) }
    else { Object.assign(p, q); p.rig = 0 }
  }
  /** Host only: works a small door, lever or button. */
  tap(x: number, y: number, z: number, v: number[], release = false) {
    const r = tapFine(this.world, x, y, z, v[0], v[1], v[2], release)
    if (!r) return
    this.worldMeta(r.meta)
    if (r.cells.length) { const b = new BatchBuilder(this.world); for (const c of r.cells) b.set(...c); this.commit(b.build(this.world), 0) }
    this.all({ t: 'creak', open: r.on, x: x + 0.5, y: y + 0.5, z: z + 0.5, k: r.shape })
    if (r.shape === 'button' && !release) this.works.press(posKey(x, y, z), v)
  }
  /** Host only: a change made by the world itself. */
  worldEdit(b: Batch) { if (b.size) this.commit(b, 0) }
  worldMeta(list: [number, Meta | null][]) { this.setMeta(list); this.cast({ t: 'meta', list }); this.touchDirty() }
  /** Host only: something that is saved but is not a building change. */
  touchSave() { if (!this.soft) this.soft = performance.now() }
  extras(): Extras { const s = this.sim; if (s) this.works.belts.stow(); return { meta: this.meta, people: this.people, mobs: s ? s.saveMobs() : this.mobs, pop: s ? s.savePop() : this.pop, time: hourOf(this.env), rigs: [...this.rigs].map((r) => r.save()), kept: this.kept, ...(this.dust.length ? { dust: this.dust.map((z) => ({ ...z, age: Math.round(z.age) })) } : {}) } }
  /** Host only: to one player, or to everyone (including the host's own game). */
  tell(p: Player, x: any) { if (p.pid === this.pid) this.handle(x); else this.remotes.get(p.pid)?.conn.send(json(x)) }
  all(x: any, except = 0) { this.cast(x, except); if (except !== this.pid) this.handle(x) }
  /** Host only: hands the host's own game what others get over the network. */
  local(d: Uint8Array) { this.on.act({ t: 'mobs', d }) }
  /** Host only: who sits where has changed. */
  /** `out` is thrown out of the seat instead of getting up. */
  tellSeats(out?: number) { this.all({ t: 'seats', l: [...this.seats], out }) }
  /** Filled in by the game: light and climate at a place, and who lives in a column. */
  lightAt: (x: number, y: number, z: number) => number = () => 0xf0
  biomeAt: (x: number, z: number) => number = () => -1
  spawnsAt: (cx: number, cz: number) => Spawn[] = () => []
  raw(p: Player, d: Uint8Array, reliable = false) { const r = this.remotes.get(p.pid); if (r && (reliable || !r.conn.relayed || this.tick % 5 === 0)) r.conn.send(d, reliable) }
  private touchDirty() { this.lastEdit = performance.now(); if (!this.dirty) this.dirty = this.lastEdit }

  /** Host only: a player's request, already identified. */
  private request(p: Player, m: any, r?: Remote) {
    const rank = p.admin ? 3 : RANK[p.role], find = (n: string) => [...this.players.values()].find((q) => q.name.toLowerCase() === String(n).toLowerCase())
    const tell = (q: Player, x: any) => this.tell(q, x)
    const all = (x: any) => this.all(x)
    const sys = (text: string) => tell(p, { t: 'chat', kind: 'info', from: '', text, own: true })
    switch (m.t) {
      case 'chat': {
        const text = String(m.text ?? '').slice(0, 300).trim(), now = performance.now()
        if (!text) return
        if (r) { r.chatAt = r.chatAt.filter((t) => now - t < 8000); if (r.chatAt.length >= 8) return sys('You are sending messages too quickly'); r.chatAt.push(now) }
        if (m.to) { const q = find(m.to); if (!q) return sys(`${m.to} is not here`); const x = { t: 'chat', kind: 'whisper', from: p.name, to: q.name, text }; if (q !== p) tell(q, x); return tell(p, { ...x, sent: true }) }
        if (m.kind === 'announce' && rank < 2) return
        return all({ t: 'chat', kind: m.kind === 'announce' ? 'announce' : 'chat', from: p.name, role: p.role, pid: p.pid, text })
      }
      case 'held': p.held = String(m.id ?? '').slice(0, 4000); return all({ t: 'held', pid: p.pid, id: p.held })
      case 'size': p.size = cleanSize(m.v); return all({ t: 'size', pid: p.pid, v: p.size })
      case 'gear': p.gear = Array.isArray(m.gear) ? m.gear.slice(0, 5).map((g: unknown) => String(g).slice(0, 4000)) : []; return all({ t: 'gear', pid: p.pid, gear: p.gear })
      case 'me': this.people[p.id] = cleanPerson(m.rec, p.name); this.touchSave(); return
      case 'avatar': p.avatar = cleanAvatar(m.avatar); return all({ t: 'avatar', pid: p.pid, avatar: p.avatar })
      case 'emote': case 'swing': return all({ t: m.t, pid: p.pid, e: String(m.e ?? '').slice(0, 20) })
      case 'vis': if (r) r.hidden = !!m.hidden; return
      case 'meta': {
        if (rank < 1 || (this.env.locked && rank < 2) || !Array.isArray(m.list) || m.list.length > 5000) return
        this.setMeta(m.list); this.cast({ t: 'meta', list: m.list }); this.touchDirty(); return
      }
      case 'use': {
        const [x, y, z] = [m.x | 0, m.y | 0, m.z | 0]
        if (!this.world.inside(x, y, z)) return
        if (/^(coupling|winch)$/.test(defOf(this.world.get(x, y, z)).key)) { const k = posKey(x, y, z), was = this.meta.get(k)?.tie; this.ties.use(k); const now = this.meta.get(k)?.tie; return this.tell(p, { t: 'note', text: was !== undefined ? 'Let go' : now !== undefined ? 'Joined' : defOf(this.world.get(x, y, z)).key === 'winch' ? 'There is nothing under the hook' : 'No other coupling is close enough' }) }
        if (defOf(this.world.get(x, y, z)).key === 'rail_switch') { if (this.works.signals?.read(posKey(x, y, z)) !== undefined) return this.tell(p, { t: 'note', text: 'A signal sets this switch' }); const q = new BatchBuilder(this.world); q.set(x, y, z, this.world.get(x, y, z) ^ 4); this.commit(q.build(this.world), 0); return this.all({ t: 'creak', k: 'lever', open: true, x: x + 0.5, y, z: z + 0.5 }) }
        if (Array.isArray(m.v)) return this.tap(x, y, z, m.v.map((q: unknown) => Math.max(0, Math.min(15, Number(q) | 0))))
        const b = useBlock(this.world, NOLINKS, x, y, z)?.build(this.world) // what is wired to it hears of it through the signals
        if (!b?.size) return
        return this.commit(b, 0)
      }
      case 'env': if (rank < 2) return sys('Only owners can do that'); this.env = { ...this.env, ...pickEnv(m.env) }; return all({ t: 'env', env: this.env })
      case 'kick': {
        const q = find(m.who)
        if (!q) return sys(`${m.who} is not here`)
        if (rank < 2 || q === p || (RANK[q.role] >= RANK[p.role] && !p.admin)) return sys('You cannot kick that player')
        tell(q, { t: 'kicked', why: `Kicked by ${p.name}${m.why ? `: ${String(m.why).slice(0, 80)}` : ''}` })
        const o = this.remotes.get(q.pid); if (o) setTimeout(() => o.conn.close(), 300)
        return
      }
      case 'order': { // something done to a player, or to everyone
        if (rank < (m.what === 'spawn' || m.what === 'heal' || m.what === 'clear' ? 1 : 2) && m.who !== p.name) return sys('Only owners can do that to others')
        const l = m.who === '*' ? [...this.players.values()] : [find(m.who)].filter((q) => !!q)
        if (!l.length) return sys(`${m.who} is not here`)
        for (const q of l) tell(q!, { t: 'order', what: String(m.what), on: m.on, id: m.id, sec: m.sec, v: m.v, from: p.name })
        return
      }
      case 'tp': { const l = m.who === '*' ? [...this.players.values()].filter((q) => q !== p) : [find(m.who)]; if (rank < 2) return sys('Only owners can move other players'); for (const q of l) if (q) tell(q, { t: 'tp', x: +m.x, y: +m.y, z: +m.z }); return }
      case 'give': { const l = m.who === '*' ? [...this.players.values()] : [find(m.who)]; if (rank < 1) return sys('Visitors cannot hand out items'); for (const q of l) if (q) tell(q, { t: 'give', id: m.id, n: m.n, from: p.name }); return }
      case 'drop': {
        for (const q of Array.isArray(m.list) ? m.list.slice(0, 60) : [m]) this.spill(String(q.id), q.n | 0, +q.x, +q.y, +q.z, +q.vx || 0, +q.vy || 0, +q.vz || 0, m.list ? 0 : p.pid, q.w | 0)
        return
      }
      case 'cleardrops': { if (rank < 2) return sys('Only owners can do that'); const l = [...this.drops.keys()]; for (const d of l) { this.drops.delete(d); all({ t: 'taken', d, pid: 0 }) } return sys(`Removed ${l.length} ${l.length === 1 ? 'thing' : 'things'} from the ground`) }
      case 'take': { const d = this.drops.get(m.d); if (!d) return; return all({ t: 'taken', d: m.d, pid: p.pid }) }
      case 'refresh': if (rank >= 2) void this.refresh(); return
      case 'reload': if (rank >= 2) void this.reload(p.name); return
      case 'save': if (rank >= 2) void this.save(String(m.note || 'Saved by ' + p.name)).then(() => sys('World saved')).catch((e) => sys(e.message)); return
      case 'day': if (rank < 2) return sys('Only owners can do that'); this.env.off += (((+m.hour - hourOf(this.env)) % 24) + 24) % 24; return all({ t: 'env', env: this.env })
      case 'ping': r?.conn.send(json({ t: 'pong', at: m.at })); if (m.rtt) p.ping = m.rtt; return
      case 'rig': return this.fleet?.request(p, m)
      case 'sit': return this.fleet?.sit(p, m.x | 0, m.y | 0, m.z | 0)
      case 'stand': return this.fleet?.stand(p)
      case 'crash': return this.crashes.hit(p, m)
      case 'crank': { const k = Number(m.k), q = this.rigs.real(...(keyPos(k) as [number, number, number])); if (Number.isSafeInteger(k) && Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < 12) this.works.hand(k, !!m.on); return }
      case 'tank': return this.works.shop?.pour(p, Number(m.k), String(m.what), Math.max(-16, Math.min(16, +m.n || 0)))
      case 'stoke': { const k = Number(m.k); if (Number.isSafeInteger(k) && defOf(this.world.get(...(keyPos(k) as [number, number, number]))).key === 'steam_engine') this.works.shop?.stoke(k, String(m.id)); return }
      case 'peer': return this.works.peer(p.pid, m.k)
      case 'keys': { const k = this.seats.get(p.pid); if (k !== undefined) this.works.signals?.press(k, m.m | 0); this.works.arms?.press(p.pid, k !== undefined ? m.m | 0 : 0); return }
      case 'aim': return this.works.arms?.aim(p, m)
      case 'fire': return this.works.arms?.mounts.fire(p, m)
      case 'lob': return this.works.arms?.lob(p, m)
      case 'nuke': return this.works.nukes?.request(p, m)
      case 'grab': return this.works.belts.grab(p, Number(m.k))
      case 'mend': { // a wrench on a cracked block
        const k = Number(m.k), A = this.works.arms; if (!A || !Number.isSafeInteger(k)) return; const c = keyPos(k) as [number, number, number], q = this.rigs.real(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5)
        if (Math.hypot(q[0] - p.x, q[1] - p.y - 1, q[2] - p.z) < 14 && A.harm.mend(k)) all({ t: 'puff', x: q[0], y: q[1], z: q[2], k: 'clank' }); return
      }
      default: this.sim?.request(p, m, rank)
    }
  }
  /** Host only: puts an item into the world. */
  spill(id: string, n: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, by = 0, w = 0) {
    if (inYard(x)) { const r = this.rigs.at(x, z); if (r) { [x, y, z] = r.real(x, y, z); const c = r.speedAt(x, y, z); vx += c[0]; vy += c[1]; vz += c[2] } }
    if (n < 1 || !Number.isFinite(x + y + z + vx + vy + vz)) return
    // Top up a pile of the same kind lying close by.
    if (!by && !w) for (const o of this.drops.values()) if (o.id === id && !o.w && !o.by && Date.now() - o.at < 60000 && o.n + n <= 64 && Math.abs(o.x - x) + Math.abs(o.y - y) + Math.abs(o.z - z) < 1.6) { o.n += n; return this.all({ t: 'pile', d: o.d, n: o.n }) }
    if (this.drops.size > 400) { const k = this.drops.keys().next().value!; this.drops.delete(k); this.all({ t: 'taken', d: k, pid: 0 }) }
    const drop: Drop = { d: this.nextDrop++, id, n: Math.min(64, n), x, y, z, vx, vy, vz, by, at: Date.now() }
    if (w) drop.w = w
    this.all({ t: 'drop', drop })
  }
  /** Settings or roles changed in the database. */
  private async refresh() {
    this.game = await rpc('bb_game', { p_game: this.gid }); this.role = this.game.role
    const rules = this.game.rules
    this.env = { ...this.env, fixed: hourRule(rules.time), weather: rules.weather ?? this.env.weather, locked: !!rules.locked }
    this.setSpeed(speedOf(rules))
    this.players.get(this.pid)!.role = this.role
    for (const r of [...this.remotes.values()]) {
      const w = await rpc('bb_ticket', { p_game: this.gid, p_token: this.token, p_ticket: r.ticket }).catch(() => undefined)
      if (w === null) { r.conn.send(json({ t: 'kicked', why: 'You no longer have access to this game' })); setTimeout(() => r.conn.close(), 300) }
      else if (w) r.player!.role = w.role
    }
    const x = { t: 'game', game: this.game, env: this.env, roles: [...this.players.values()].map((p) => [p.pid, p.role]) }
    this.cast(x); this.handle(x)
  }
  /** Changes how fast days pass without the clock jumping. */
  private setSpeed(v: number) { const h = hourOf(this.env); this.env.speed = v; this.env.off += h - hourOf({ ...this.env, fixed: null }) }
  private async reload(by: string) {
    const d = await rpc<string>('bb_load_world', { p_game: this.gid }), w = decodeWorld(unb64(d)), b = diffWorld(this.world, w.mods)
    this.cast({ t: 'metaall', list: [...w.meta] }); this.allMeta(w.meta); this.all({ t: 'rigall', list: w.rigs ?? [] }); this.commit(b, 0)
    this.sim?.load(w.mobs, w.pop)
    this.info(`${by} rolled the world back`)
  }

  save(note = ''): Promise<void> {
    if (!this.hosting || RANK[this.role] < 1) return Promise.resolve()
    if (this.saving) return this.saving.then(() => (note ? this.save(note) : undefined))
    this.dirty = this.soft = 0
    this.lastSave = performance.now()
    this.saveLog()
    this.saving = rpc('bb_save_world', { p_game: this.gid, p_token: this.token, p_data: this.packed(), p_note: note })
      .then(() => this.on.saved(true), (e) => { this.touchDirty(); this.on.saved(false, e.message); throw e }).finally(() => (this.saving = null))
    return this.saving
  }
  private logged = ''
  /** The chat log is stored apart from the world, so copies of a world do not carry it along. */
  private saveLog() { const l = this.log.slice(-400), sig = `${l.length}|${l[l.length - 1]?.at}`; if (!l.length || sig === this.logged) return; this.logged = sig; void rpc('bb_save_log', { p_game: this.gid, p_token: this.token, p_log: l }).catch(() => {}) }
  private packed() { const x = this.extras(); return b64(encodeWorld(this.world, { ...x, people: Object.fromEntries(Object.entries(x.people).filter(([id]) => !this.guests.has(id))) })) }
  get unsaved() { return this.hosting && !!this.dirty && RANK[this.role] >= 1 }

  /** Give the room to someone else without interrupting play. */
  private async handover(leaving = false) {
    if (!this.hosting) return
    const score = (r: Remote) => RANK[r.player!.role] * 2 + (r.hidden ? 0 : 4) - (r.conn.relayed ? 3 : 0)
    const next = [...this.remotes.values()].filter((r) => !r.guest).sort((a, b) => score(b) - score(a))[0]
    if (this.dirty || this.soft) await this.save().catch(() => {})
    if (!this.hosting) return
    this.hosting = false; this.link.onconn = null
    const x = this.extras(); this.cast({ t: 'backup', people: x.people, mobs: x.mobs, pop: x.pop }); this.stopSim(x)
    await rpc('bb_release', { p_game: this.gid, p_token: this.token }).catch(() => {})
    this.cast({ t: 'moved', to: next?.player!.pid ?? 0 })
    const conns = [...this.remotes.values()]
    setTimeout(() => conns.forEach((r) => { r.conn.onclose = () => {}; r.conn.close() }), 400)
    this.remotes.clear()
    if (!leaving) { this.set('moving'); await wait(1200); void this.seek(false) }
  }

  private stopSim(x = this.extras()) { if (!this.sim) return; this.mobs = x.mobs; this.pop = x.pop; this.sim = null; this.fleet = null; this.works.stop() }

  // ------------------------------------------------------------ joining
  private async join(peer: string) {
    const c = await this.link.connect(peer, this.forceRelay)
    if (this.ended) { c.close(); return }
    await new Promise<void>((ok, no) => {
      const stop = patience(12000, () => { c.onclose = () => {}; c.close(); no(new Error('The room did not answer')) })
      let welcome: any
      c.onclose = () => { stop(); no(new Error('Connection lost')) }
      c.onmsg = (d) => {
        if (d[0] === 0) { const m = JSON.parse(strFromU8(d.subarray(1))); if (m.t === 'welcome') welcome = m; else if (m.t === 'kicked') { stop(); c.onclose = () => {}; c.close(); no(new Error('Kicked: ' + m.why)) } }
        else if (d[0] === 4 && welcome) {
          stop()
          this.hosting = false; this.conn = c; this.relayed = c.relayed; this.pending.clear()
          this.pid = welcome.pid; this.role = welcome.role; this.env = welcome.env; this.game = { ...welcome.game, role: welcome.role }; this.def = worldOf(this.game.rules)
          this.players.clear(); for (const p of welcome.players) this.players.set(p.pid, this.mk(p))
          this.players.set(this.pid, this.mk({ pid: this.pid, id: this.me.id, name: this.me.name, role: this.role, admin: this.me.admin, avatar: this.me.avatar }))
          this.drops = new Map(welcome.drops.map((x: Drop) => [x.d, x])); this.log = welcome.log ?? this.log
          this.adopt(d.subarray(1)); this.loaded = true
          c.onmsg = (x) => { try { this.fromHost(x) } catch (e) { console.warn('bad message', e) } }
          c.onclose = () => this.lost()
          this.set('live'); this.on.players(); this.on.env(); ok()
        }
      }
      c.send(json({ t: 'hello', v: PROTOCOL, ticket: this.ticket, pose: this.pose, held: this.held, gear: this.gear, size: this.size, again: this.loaded, rec: this.loaded ? this.people[this.me.id] : undefined }))
    })
  }
  /** Takes in a save. Returns the hour it was made at. */
  private adopt(d: Uint8Array | null): number | undefined {
    const mine = this.people[this.me.id], w = d ? decodeWorld(d) : null
    if (this.loaded) this.kept = w?.kept ?? this.kept
    this.dust = Array.isArray(w?.dust) ? w.dust : []
    if (this.loaded) this.allMeta(w?.meta ?? new Map()); else this.meta = w?.meta ?? new Map()
    this.rigs.clear(); for (const r of w?.rigs ?? []) this.rigs.add(r)
    if (this.loaded) { this.on.yard(); const b = diffWorld(this.world, w?.mods ?? new Map()); if (b.size) this.world.apply(b); this.works.load(); if (b.size) this.on.edited(b, -1, null) }
    else {
      this.world.mods.clear()
      if (w) for (const [k, c] of w.mods) { const m = new Mod(); for (let i = 0; i < c.idx.length; i++) m.set(c.idx[i], c.val[i]); this.world.mods.set(k, m) }
      this.people = w?.people ?? {}
      this.works.load()
      // Settled once, when the world is first opened with this version, so that everyone finds the same ore ever after.
      this.kept = w?.kept; if (early(this.def) && !settled(this.kept)) { this.kept = settle(this.def, this.kept, touched([...this.world.mods.keys()].filter((k) => !yardCol(chunkPos(k)[0])).map((k) => { const [x, , z] = chunkPos(k); return colKey(x, z) }), Object.values(this.people).map((p) => p.seen))); this.touchSave() }
      this.on.world(this.def, this.kept ?? '')
    }
    this.people = w?.people ?? {}; this.mobs = w?.mobs ?? []; this.pop = w?.pop ?? []
    if (this.loaded && mine) this.people[this.me.id] = mine // what I carry is known best by me
    this.on.meta()
    return w?.time
  }
  private lost(to?: number, why = 'connection closed') {
    if (!this.conn || this.ended) return
    this.mark(to === undefined ? why : 'handed over to ' + to)
    this.conn.onclose = () => {}; this.conn.close(); this.conn = null
    this.set('moving')
    // Chosen successor first, then builders, then visitors.
    const delay = to === this.pid ? 0 : to ? 1100 + Math.random() * 400 : (RANK[this.role] >= 1 ? 0 : 2000) + (document.hidden ? 1500 : 0) + Math.random() * 500
    setTimeout(() => void this.seek(false), delay)
  }
  private fromHost(d: Uint8Array) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
    if (d[0] === 0) { const m = JSON.parse(strFromU8(d.subarray(1))); if (m.t === 'moved') this.lost(m.to); else this.handle(m) }
    else if (d[0] === 3) for (let i = 0; i < d[1]; i++) { const o = 2 + i * (PB + 1), p = this.players.get(d[o]); if (p && p.pid !== this.pid) { this.aboard(p, getPose(v, o + 1)); this.sample(p) } }
    else if (d[0] === 6) this.rigNews(d, v, 0)
    else if (d[0] === 7) { const n = v.getUint32(1), o = JSON.parse(strFromU8(d.subarray(5, 5 + n))); this.applyShift(o, o.meta, decodeBatch(d.subarray(5 + n))) }
    else if (d[0] === 5) this.on.act({ t: 'mobs', d })
    else if (d[0] === 1) {
      const by = v.getUint32(1), b = decodeBatch(d.subarray(5))
      // My own unconfirmed edits come later in the host's order, so they win here.
      if (this.pending.size) for (const mine of this.pending.values()) for (const [ci, c] of b) {
        const m = mine.get(ci)
        if (!m) continue
        const has = new Set(m.idx), keep = [...c.idx.keys()].filter((i) => !has.has(c.idx[i]))
        b.set(ci, { idx: Uint16Array.from(keep, (i) => c.idx[i]), val: Uint16Array.from(keep, (i) => c.val[i]) })
      }
      this.applyBatch(b, by)
    }
  }
  private sample(p: Player) { p.buf.push({ t: performance.now(), p: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, flags: p.flags, hp: p.hp, rig: p.rig, lx: p.lx, ly: p.ly, lz: p.lz, lyaw: p.lyaw } }); if (p.buf.length > 20) p.buf.shift() }

  /** Effects shared by host and clients. */
  private handle(m: any) {
    switch (m.t) {
      case 'joined': this.players.set(m.p.pid, this.mk(m.p)); return this.on.players()
      case 'left': this.players.delete(m.pid); if (m.rec && m.id !== this.me.id) this.people[m.id] = m.rec; return this.on.players()
      case 'backup': { const mine = this.people[this.me.id]; this.people = m.people; if (mine) this.people[this.me.id] = mine; this.mobs = m.mobs; this.pop = m.pop; return }
      case 'gear': { const p = this.players.get(m.pid); if (p) { p.gear = m.gear; this.on.act(m) } return }
      case 'pile': { const q = this.drops.get(m.d); if (q) q.n = m.n; return }
      case 'chat': this.note(m); return this.on.chat(m)
      case 'held': { const p = this.players.get(m.pid); if (p) p.held = m.id; return }
      case 'size': { const p = this.players.get(m.pid); if (p) p.size = m.v; return }
      case 'avatar': { const p = this.players.get(m.pid); if (p) { p.avatar = m.avatar; this.on.act(m) } return }
      case 'env': this.env = m.env; return this.on.env()
      case 'meta': this.setMeta(m.list); return
      case 'rig': { const r = this.rigs.add(m.r); if (m.own !== undefined) r.owner = m.own; if (m.tow !== undefined) r.towed = m.tow; if (m.r.p && !this.mine(r)) { r.heard = []; hear(r, performance.now(), r.p, r.q, r.t) } this.on.yard(); return this.on.act(m) }
      case 'sig': return this.works.hear(m.l)
      case 'fallout': if (!this.hosting) this.dust = m.l; return this.on.act(m)
      case 'arm': if (!this.hosting && Array.isArray(m.p)) this.works.poses.set(Number(m.k), { p: m.p, see: Array.isArray(m.see) ? m.see : null }); return
      case 'belt': return this.works.belts.hear(m)
      case 'shove': { const r = this.rigs.get(m.id); if (r) this.shove(r, m.v, m.w); return }
      case 'seats': this.seats = new Map(m.l); return this.on.act(m)
      case 'unrig': this.rigs.remove(m.id); this.on.yard(); return
      case 'rigall': this.rigs.clear(); for (const r of m.list) this.rigs.add(r); return this.on.yard()
      case 'metaall': return this.allMeta(new Map(m.list))
      case 'game': this.game = { ...m.game, role: this.role }; this.env = m.env; for (const [pid, r] of m.roles) { const p = this.players.get(pid); if (p) p.role = r; if (pid === this.pid) { this.role = r; this.game.role = r } } this.on.env(); return this.on.players()
      case 'drop': this.drops.set(m.drop.d, m.drop); return
      case 'taken': { const d = this.drops.get(m.d); this.drops.delete(m.d); if (d && m.pid === this.pid) this.on.act({ t: 'got', id: d.id, n: d.n, w: d.w }); else if (d) this.on.act({ t: 'grabbed', drop: d, pid: m.pid }); return }
      case 'ack': this.pending.delete(m.seq); if (m.no) this.on.act({ t: 'denied' }); return
      case 'pong': { const p = this.players.get(this.pid); if (p) p.ping = Math.round(performance.now() - m.at); return }
      case 'kicked': return this.end(m.why)
      default: this.on.act(m)
    }
  }
  /** Something knocked against it. The computer that moves it takes that up. */
  shoved: ((r: Rig) => void) | null = null
  shove(r: Rig, v: V3, w: V3) { r = this.rigs.root(r); for (let i = 0; i < 3; i++) { r.v[i] += v[i]; r.w[i] += w[i] } r.still = 0; this.shoved?.(r) }
  private allMeta(meta: MetaMap) { const old = this.meta, all = new Set([...old.keys(), ...meta.keys()]); this.meta = meta; this.on.fine([...all].filter((k) => old.get(k)?.bits !== meta.get(k)?.bits)); this.on.meta() }
  /** Did only the contents of something aboard change? Then nothing but its weight does. */
  private repacked(k: number, a: Meta | undefined, b: Meta | null): boolean {
    if ((a?.hurt ?? 0) !== (b?.hurt ?? 0)) return true // a crack
    if (!b || (!b.items && !b.tank && !a?.items && !a?.tank)) return false
    const p = keyPos(k), r = inYard(p[0]) ? this.rigs.at(p[0], p[2]) : null; if (!r) return false
    if (Math.abs(cargo(a) - cargo(b)) > 2) { r.packed++; this.rigs.root(r).still = 0 }
    return JSON.stringify(a?.cfg) === JSON.stringify(b.cfg)
  }
  private setMeta(list: [number, Meta | null][]) {
    const fine: number[] = []
    let other = false
    const same = new Set<number>()
    for (const [k, v] of list) { const was = this.meta.get(k); if (v?.bits !== was?.bits) fine.push(k); else other = true; if (this.repacked(k, was, v)) same.add(k); if (v) this.meta.set(k, v); else this.meta.delete(k) }
    for (const [k, v] of list) if (!same.has(k) && (v?.cfg || this.works.finds.at.has(k))) { const p = keyPos(k); if (inYard(p[0])) { const r = this.rigs.at(p[0], p[2]); if (r) { r.rev++; this.rigs.root(r).still = 0 } } }
    this.works.meta(list)
    if (fine.length) this.on.fine(fine)
    if (other || fine.length !== list.length) this.on.meta()
  }
  /** `quiet`: nothing breaks here, blocks only change places. */
  private applyBatch(b: Batch, by: number, quiet = false) {
    const before = !quiet && batchSize(b) <= 64 && this.world.loaded(b) ? this.world.capture(b) : null
    this.world.apply(b); if (this.rigs.size) this.rigs.touched(b)
    this.works.change(b)
    let gone = false
    if (this.meta.size) forBatch(b, (x, y, z, s) => {
      const k = posKey(x, y, z), m = this.meta.get(k), d = defOf(s)
      if (!m) return
      const n = staying(m, d, s)
      if (n === m) return
      if (n) this.meta.set(k, n); else this.meta.delete(k)
      gone = true
    })
    this.on.edited(b, by, before)
    if (gone) this.on.meta()
  }

  // ------------------------------------------------------------ what the game calls
  /** Applies locally at once and sends it on. False if not allowed. */
  edit(b: Batch): boolean {
    if (!this.can || !b.size) return false
    if (this.hosting) { this.commit(b, this.pid); return true }
    this.applyBatch(b, this.pid)
    const seq = this.seq++
    this.pending.set(seq, b)
    this.conn?.send(bin(1, [seq], encodeBatch(b)))
    return true
  }
  editMeta(list: [number, Meta | null][]) { if (!this.can || !list.length) return; if (!this.hosting) this.setMeta(list); for (let i = 0; i < list.length; i += 4000) this.send({ t: 'meta', list: list.slice(i, i + 4000) }) }
  /** Host only effects aside, this is how the game stores what this player owns and knows. */
  saveMe(rec: Person) { this.people[this.me.id] = rec; this.send({ t: 'me', rec }) }
  setGear(gear: string[]) { if (gear.join() !== this.gear.join()) { this.gear = gear; this.send({ t: 'gear', gear }) } }
  send(m: { t: string; [k: string]: any }) {
    if (this.hosting) this.request(this.players.get(this.pid)!, m)
    else this.conn?.send(json(m))
  }
  setHeld(id: string) { if (id !== this.held) { this.held = id; this.send({ t: 'held', id }) } }
  setSize(v: number) { this.size = v; this.send({ t: 'size', v }) }
  metaAt(x: number, y: number, z: number) { return this.meta.get(posKey(x, y, z)) }

  private hiddenFor = 0
  private simAt = 0
  private stepAt = 0
  private renewed = 0
  private lastHeard = 0
  private silent = 0
  private step() {
    const now = performance.now()
    // Ticks that queued up while the page was busy are dropped. Working through them would only make it slower.
    if (now - this.stepAt < 30) return
    const n = this.tick++, me = this.players.get(this.pid)
    // If this page itself froze, silence says nothing about the others.
    if (now - this.stepAt > 1500) { if (this.conn) this.conn.heard = now; for (const r of this.remotes.values()) r.conn.heard = now }
    this.stepAt = now
    if (me) Object.assign(me, this.pose)
    this.on.tick(Math.min(0.25, (now - this.simAt) / 1000 || 0.066))
    for (const p of this.players.values()) if (p.rig) { const r = this.rigs.get(p.rig); if (r) { const w = r.real(p.lx!, p.ly!, p.lz!); p.x = w[0]; p.y = w[1]; p.z = w[2] } }
    this.fleet?.step(Math.min(0.25, (now - this.simAt) / 1000 || 0.066))
    if (this.hosting && this.sim) this.sim.step(Math.min(0.25, (now - this.simAt) / 1000 || 0.066))
    this.simAt = now
    if (this.hosting) {
      if (n % 450 === 449) { const best = [...this.remotes.values()].sort((a, b) => RANK[b.player!.role] - RANK[a.player!.role])[0]; if (best) { const x = this.extras(); best.conn.send(json({ t: 'backup', people: x.people, mobs: x.mobs, pop: x.pop })) } }
      // By the clock, not by ticks: the room is given away nine seconds after the last call.
      if (now - this.renewed > 2800) { this.renewed = now; void rpc('bb_renew', { p_game: this.gid, p_token: this.token }).then((ok) => { if (!ok && this.hosting) { this.stopSim(); this.hosting = false; this.link.onconn = null; for (const r of this.remotes.values()) r.conn.close(); this.remotes.clear(); this.set('moving'); void this.seek(false) } }).catch(() => {}) }
      const ps = [...this.players.values()], d = new Uint8Array(2 + ps.length * (PB + 1)), v = new DataView(d.buffer)
      d[0] = 3; d[1] = ps.length
      ps.forEach((p, i) => { d[2 + i * (PB + 1)] = p.pid; putPose(v, 3 + i * (PB + 1), p) })
      const moving = this.rigPack((r) => r.still < 2 || n % 30 === r.id % 30)
      for (const r of [...this.remotes.values()]) {
        if (!r.conn.relayed || n % 5 === 0) { r.conn.send(d, false); for (const m of moving) r.conn.send(m, false) }
        if (now - r.conn.heard > 15000) r.conn.close()
      }
      if ((this.dirty || this.soft) && RANK[this.role] >= 1 && !this.saving && ((this.dirty && now - this.dirty > 120000) || (this.soft && now - this.soft > 60000) || (this.dirty && now - this.lastEdit > 6000 && now - this.lastSave > 25000))) void this.save().catch(() => {})
      this.hiddenFor = document.hidden && [...this.remotes.values()].some((r) => !r.hidden && !r.guest && RANK[r.player!.role] >= Math.min(1, RANK[this.role])) ? this.hiddenFor + 1 : 0
      if (this.hiddenFor > 75) { this.hiddenFor = 0; void this.handover() }
    } else if (this.conn) {
      if (!this.conn.relayed || n % 5 === 0) { const d = new Uint8Array(PB + 1); d[0] = 2; putPose(new DataView(d.buffer), 1, this.pose); this.conn.send(d, false); for (const m of this.rigPack((r) => this.mine(r) && (r.still < 2 || n % 30 === 0))) this.conn.send(m, false) }
      if (n % 45 === 0) this.conn.send(json({ t: 'ping', at: now, rtt: me?.ping }))
      // Silence only counts when this page had time to listen.
      if (this.conn.heard !== this.lastHeard) { this.lastHeard = this.conn.heard; this.silent = 0 } else this.silent++
      if (now - this.conn.heard > 5500 && this.silent > 40) this.lost(undefined, 'silence')
    }
  }
  private rigPack(which: (r: Rig) => boolean): Uint8Array[] {
    const l = [...this.rigs].filter(which), out: Uint8Array[] = []
    for (let i = 0; i < l.length; i += 24) { const part = l.slice(i, i + 24), d = new Uint8Array(2 + part.length * RB), v = new DataView(d.buffer); d[0] = 6; d[1] = part.length; part.forEach((r, j) => putRig(v, 2 + j * RB, r, this.mine(r))); out.push(d) }
    return out
  }
  /** The page is closing: free the room at once, with a last save if it is small enough to send. */
  closing() {
    if (!this.hosting) return
    this.cast({ t: 'moved', to: 0 })
    const d = (this.dirty || this.soft) && RANK[this.role] >= 1 ? this.packed() : ''
    if (d && d.length < 58000) api.beacon('bb_save_world', { p_game: this.gid, p_token: this.token, p_data: d, p_note: '', p_release: true })
    else api.beacon('bb_release', { p_game: this.gid, p_token: this.token })
    this.hosting = false; this.link.onconn = null
  }
  visibility() {
    if (document.hidden && this.hosting && (this.dirty || this.soft) && RANK[this.role] >= 1 && performance.now() - this.lastSave > 5000) void this.save().catch(() => {})
    if (!this.hosting) this.send({ t: 'vis', hidden: document.hidden })
  }
  private end(why?: string) { if (this.ended) return; this.hosting = false; this.set('ended', why); this.dispose() }
  private dispose() { this.ticker.terminate(); if (this.conn) { this.conn.onclose = () => {}; this.conn.close(); this.conn = null } setTimeout(() => this.link?.close(), 500) }
  async leave() {
    if (this.ended) return
    const h = this.hosting ? this.handover(true) : Promise.resolve()
    await h
    this.state = 'ended'; this.dispose()
  }
}
/** What stays written about a cell after its block has changed. */
function staying(m: Meta, d: BlockDef, s: number): Meta | null {
  const { g, cfg, hurt: _, ...own } = m, o: Meta = {}
  if (Object.keys(own).length && (m.bits ? d.shape === 'bits' : ['sign', 'text', 'button', 'lever', 'flag', 'grave'].includes(d.shape) || (m.items && BOXES.has(d.key)) || (MACHINE.has(d.shape) && !m.look))) Object.assign(o, own)
  if (g && s && d.shape !== 'fluid') o.g = g // glue holds whatever stands there
  if (cfg && MACHINE.has(d.shape)) o.cfg = cfg
  const n = Object.keys(o).length
  return n === Object.keys(m).length ? m : n ? o : null
}
/** Settings use minutes per day; the clock runs at 20 minutes unless told otherwise. */
const speedOf = (r: any) => Math.max(0.02, Math.min(40, +(r?.daySpeed ?? 1) || 1))
const hourRule = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? ((v % 24) + 24) % 24 : null)
export const hourOf = (e: Env) => e.fixed ?? (((((Date.now() / 50000) * e.speed + e.off) % 24) + 24) % 24)
const cleanPose = (p: any): Partial<Pose> => { const o: any = {}; for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'flags', 'hp', 'rig', 'lx', 'ly', 'lz', 'lyaw']) if (Number.isFinite(p?.[k])) o[k] = p[k]; return o }
const cleanSize = (v: unknown) => Math.max(0.1, Math.min(4, Number(v) || 1))
/** What someone says about themselves, within limits. A map that has grown too large is left out rather than everything else. */
const cleanPerson = (r: any, name: string): Person => {
  if (!r || typeof r !== 'object') return { name }
  if (JSON.stringify(r).length >= 200000) { const { seen: _, ...rest } = r; return JSON.stringify(rest).length < 200000 ? { ...rest, name } : { name } }
  return { ...r, name }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pickEnv = (e: any): Partial<Env> => { const o: Partial<Env> = {}; if (typeof e?.off === 'number') o.off = e.off; if (e && 'fixed' in e) o.fixed = e.fixed === null ? null : +e.fixed; if (['clear', 'rain', 'snow'].includes(e?.weather)) o.weather = e.weather; if (typeof e?.locked === 'boolean') o.locked = e.locked; if (+e?.speed > 0) o.speed = +e.speed; return o }
