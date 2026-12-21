import { strFromU8, strToU8 } from 'fflate'
import { api, rpc, type Game, type Role } from '../backend'
import { cleanAvatar, type Avatar } from '../content/avatar'
import { defOf } from '../content/blocks'
import { batchSize, forBatch, inWorld, posKey, World, type Batch } from '../engine/world'
import { b64, decodeBatch, decodeWorld, diffWorld, encodeBatch, encodeWorld, unb64, type Meta, type MetaMap } from './codec'
import { Link, type Conn } from './transport'
import { useBlock } from './use'

export const PROTOCOL = 1
export const RANK: Record<Role, number> = { visitor: 0, builder: 1, coowner: 2, owner: 3 }
export const F = { crouch: 1, fly: 2, ground: 4, sprint: 8, editor: 16, hidden: 32 }
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; flags: number }
export interface Player extends Pose { pid: number; id: string; name: string; role: Role; admin: boolean; avatar: Avatar; held: string; buf: { t: number; p: Pose }[]; ping: number; relayed: boolean }
export interface Env { off: number; fixed: number | null; weather: 'clear' | 'rain' | 'snow'; locked: boolean }
export interface Drop { d: number; id: string; n: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number; at: number }
export type State = 'connecting' | 'live' | 'moving' | 'ended'

export interface Hooks {
  /** `before` holds the old blocks for small edits. */
  edited(b: Batch, by: number, before: Batch | null): void
  meta(): void
  players(): void
  chat(m: { from: string; text: string; kind: 'chat' | 'info' | 'announce' | 'whisper'; role?: Role; pid?: number; to?: string }): void
  state(s: State, detail?: string): void
  env(): void
  act(m: { t: string; [k: string]: any }): void // emote, swing, tp, give, drops
  saved(ok: boolean, msg?: string): void
}
interface Remote { conn: Conn; player: Player | null; ticket: string; chatAt: number[]; hidden: boolean }

const json = (m: unknown) => { const s = strToU8(JSON.stringify(m)), d = new Uint8Array(s.length + 1); d.set(s, 1); return d }
const bin = (type: number, head: number[], d: Uint8Array) => { const r = new Uint8Array(1 + head.length * 4 + d.length), v = new DataView(r.buffer); r[0] = type; head.forEach((h, i) => v.setUint32(1 + i * 4, h)); r.set(d, 1 + head.length * 4); return r }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
function putPose(v: DataView, o: number, p: Pose) { v.setUint16(o, Math.max(0, Math.min(65535, p.x * 64))); v.setUint16(o + 2, Math.max(0, Math.min(65535, p.y * 64))); v.setUint16(o + 4, Math.max(0, Math.min(65535, p.z * 64))); v.setInt16(o + 6, wrap(p.yaw) * 10000); v.setInt16(o + 8, p.pitch * 10000); v.setUint8(o + 10, p.flags) }
const getPose = (v: DataView, o: number): Pose => ({ x: v.getUint16(o) / 64, y: v.getUint16(o + 2) / 64, z: v.getUint16(o + 4) / 64, yaw: v.getInt16(o + 6) / 10000, pitch: v.getInt16(o + 8) / 10000, flags: v.getUint8(o + 10) })

/**
 * A live game. Whoever holds the room's lease runs it in their browser; everyone keeps the whole
 * world, so any player can take over.
 */
export class Session {
  world = new World()
  meta: MetaMap = new Map()
  players = new Map<number, Player>()
  drops = new Map<number, Drop>()
  env: Env = { off: 0, fixed: null, weather: 'clear', locked: false }
  game!: Game
  role: Role = 'visitor'
  pid = 0
  hosting = false
  state: State = 'connecting'
  pose: Pose = { x: 256, y: 64, z: 256, yaw: 0, pitch: 0, flags: 0 }
  held = ''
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
  private lastEdit = 0
  private lastSave = 0
  private saving: Promise<void> | null = null
  private busy = false
  private forceRelay = new URLSearchParams(location.search).has('relay')

  constructor(public me: { id: string; name: string; avatar: Avatar; admin: boolean }, private gid: string, private on: Hooks) {
    // Worker timers keep running when the tab is in the background.
    this.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),66)'], { type: 'text/javascript' })))
    this.ticker.onmessage = () => this.step()
  }
  get can() { return RANK[this.role] >= 1 && (!this.env.locked || RANK[this.role] >= 2) }
  get names() { return [...this.players.values()].map((p) => p.name) }

  async start() {
    const e = await rpc('bb_enter', { p_game: this.gid })
    this.ticket = e.ticket; this.role = e.role; this.game = e.game
    this.applyRules()
    this.link = await Link.open(this.gid)
    await this.seek()
  }
  private applyRules() { const r = this.game.rules; this.env = { ...this.env, fixed: r.time ?? null, weather: r.weather ?? 'clear', locked: !!r.locked } }
  private set(s: State, d?: string) { this.state = s; this.on.state(s, d) }

  /** Take the room if it is free, otherwise join whoever runs it. */
  private async seek(first = true) {
    if (this.busy) return
    this.busy = true
    let fails = 0
    while (this.state !== 'ended') {
      try {
        const c = await rpc('bb_claim', { p_game: this.gid, p_peer: this.link.me })
        if (this.ended) break
        if (c.host) { await this.host(c.token); break }
        if (c.peer === this.link.me || !(await this.link.probe(c.peer))) { await wait(500); continue }
        await this.join(c.peer); break
      } catch (e) {
        if (this.ended) break
        const m = (e as Error).message
        if (/banned|private|no longer|Kicked|sign in|not set up/i.test(m) || (first && ++fails > 6) || ++fails > 30) { this.busy = false; this.end(m); if (first) throw e; return }
        await wait(900)
      }
    }
    this.busy = false
  }
  private get ended() { return this.state === 'ended' }

  // ------------------------------------------------------------ hosting
  private async host(token: string) {
    this.token = token
    if (!this.loaded) {
      const d = await rpc<string | null>('bb_load_world', { p_game: this.gid })
      if (d) this.adopt(unb64(d))
      this.env.off = 9 - ((Date.now() / 50000) % 24) // a fresh room opens in the morning
      this.loaded = true
      this.lastSave = performance.now()
    } else this.touchDirty()
    this.pending.clear()
    this.hosting = true; this.conn = null; this.relayed = false
    this.players.clear(); this.remotes.clear(); this.nextPid = 1
    this.pid = this.nextPid++
    this.players.set(this.pid, this.mk({ pid: this.pid, id: this.me.id, name: this.me.name, role: this.role, admin: this.me.admin, avatar: this.me.avatar }))
    this.link.onconn = (c) => this.accept(c)
    this.set('live'); this.on.players(); this.on.env()
  }
  private mk(p: Pick<Player, 'pid' | 'id' | 'name' | 'role' | 'admin' | 'avatar'> & Partial<Player>): Player { return { x: 256, y: 64, z: 256, yaw: 0, pitch: 0, flags: 0, held: '', ping: 0, relayed: false, ...p, buf: [] } }
  private accept(conn: Conn) {
    const r: Remote = { conn, player: null, ticket: '', chatAt: [], hidden: false }
    conn.onmsg = (d) => { try { this.fromClient(r, d) } catch (e) { console.warn('bad message', e) } }
    conn.onclose = () => this.drop(r)
  }
  private drop(r: Remote) {
    const p = r.player
    if (!p || !this.remotes.has(p.pid)) return
    this.remotes.delete(p.pid); this.players.delete(p.pid)
    this.cast({ t: 'left', pid: p.pid }); this.on.players()
    this.info(`${p.name} left`)
  }
  private cast(m: unknown, except = 0) { const d = json(m); for (const [pid, r] of this.remotes) if (pid !== except) r.conn.send(d) }
  private info(text: string) { this.cast({ t: 'chat', kind: 'info', from: '', text }); this.on.chat({ from: '', text, kind: 'info' }) }
  private pub = (p: Player) => ({ pid: p.pid, id: p.id, name: p.name, role: p.role, admin: p.admin, avatar: p.avatar, held: p.held, x: p.x, y: p.y, z: p.z, yaw: p.yaw })

  private async hello(r: Remote, m: any) {
    const bye = (why: string) => { r.conn.send(json({ t: 'kicked', why })); setTimeout(() => r.conn.close(), 300) }
    if (m.v !== PROTOCOL) return bye('Someone is on an older version. Refresh the page.')
    const who = await rpc('bb_ticket', { p_game: this.gid, p_token: this.token, p_ticket: m.ticket })
    if (!who) return bye('You cannot join this game')
    for (const o of [...this.remotes.values()]) if (o.player!.id === who.id) { o.conn.send(json({ t: 'kicked', why: 'You joined from another window' })); this.drop(o); setTimeout(() => o.conn.close(), 300) }
    if (this.nextPid > 250) this.nextPid = 2
    while (this.players.has(this.nextPid)) this.nextPid++
    const p = this.mk({ pid: this.nextPid++, id: who.id, name: who.username, role: who.role, admin: who.admin, avatar: cleanAvatar(who.avatar), held: String(m.held ?? ''), relayed: r.conn.relayed, ...m.pose })
    r.player = p; r.ticket = m.ticket
    r.conn.send(json({ t: 'welcome', pid: p.pid, role: p.role, env: this.env, game: this.game, players: [...this.players.values()].map(this.pub), drops: [...this.drops.values()] }))
    r.conn.send(bin(4, [], encodeWorld(this.world, this.meta)))
    this.players.set(p.pid, p); this.remotes.set(p.pid, r)
    this.cast({ t: 'joined', p: this.pub(p) }, p.pid); this.on.players()
    if (!m.again) this.info(`${p.name} joined`)
    // A visitor cannot save, so hand the room to the first builder who shows up.
    if (RANK[this.role] < 1 && RANK[p.role] >= 1) setTimeout(() => this.handover(), 1500)
  }

  private fromClient(r: Remote, d: Uint8Array) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
    if (d[0] === 0) {
      const m = JSON.parse(strFromU8(d.subarray(1)))
      if (m.t === 'hello') { void this.hello(r, m).catch(() => r.conn.close()); return }
      if (r.player) this.request(r.player, m, r)
    } else if (d[0] === 2 && r.player) { Object.assign(r.player, getPose(v, 1)); this.sample(r.player) }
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
    this.applyBatch(b, by)
    const d = bin(1, [by], encodeBatch(b))
    for (const [pid, r] of this.remotes) if (pid !== by) r.conn.send(d)
    this.touchDirty()
  }
  private touchDirty() { this.lastEdit = performance.now(); if (!this.dirty) this.dirty = this.lastEdit }

  /** Host only: a player's request, already identified. */
  private request(p: Player, m: any, r?: Remote) {
    const rank = p.admin ? 3 : RANK[p.role], find = (n: string) => [...this.players.values()].find((q) => q.name.toLowerCase() === String(n).toLowerCase())
    const tell = (q: Player, x: any) => { if (q.pid === this.pid) this.handle(x); else this.remotes.get(q.pid)?.conn.send(json(x)) }
    const all = (x: any) => { this.cast(x); this.handle(x) }
    const sys = (text: string) => tell(p, { t: 'chat', kind: 'info', from: '', text })
    switch (m.t) {
      case 'chat': {
        const text = String(m.text ?? '').slice(0, 300).trim(), now = performance.now()
        if (!text) return
        if (r) { r.chatAt = r.chatAt.filter((t) => now - t < 8000); if (r.chatAt.length >= 8) return sys('You are sending messages too quickly'); r.chatAt.push(now) }
        if (m.to) { const q = find(m.to); if (!q) return sys(`${m.to} is not here`); const x = { t: 'chat', kind: 'whisper', from: p.name, to: q.name, text }; tell(q, x); if (q !== p) tell(p, x); return }
        if (m.kind === 'announce' && rank < 2) return
        return all({ t: 'chat', kind: m.kind === 'announce' ? 'announce' : 'chat', from: p.name, role: p.role, pid: p.pid, text })
      }
      case 'held': p.held = String(m.id ?? '').slice(0, 40); return all({ t: 'held', pid: p.pid, id: p.held })
      case 'avatar': p.avatar = cleanAvatar(m.avatar); return all({ t: 'avatar', pid: p.pid, avatar: p.avatar })
      case 'emote': case 'swing': return all({ t: m.t, pid: p.pid, e: String(m.e ?? '').slice(0, 20) })
      case 'vis': if (r) r.hidden = !!m.hidden; return
      case 'meta': {
        if (rank < 1 || (this.env.locked && rank < 2) || !Array.isArray(m.list) || m.list.length > 5000) return
        this.setMeta(m.list); this.cast({ t: 'meta', list: m.list }); this.touchDirty(); return
      }
      case 'use': {
        const [x, y, z] = [m.x | 0, m.y | 0, m.z | 0]
        if (!inWorld(x, y, z)) return
        const s = this.world.get(x, y, z), b = useBlock(this.world, this.meta, x, y, z)?.build(this.world)
        if (!b?.size) return
        this.commit(b, 0)
        if (defOf(s).shape === 'button') setTimeout(() => { if (this.hosting && this.world.get(x, y, z) === (s | 8)) this.commit(useBlock(this.world, this.meta, x, y, z, true)!.build(this.world), 0) }, 2500)
        return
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
      case 'tp': { const q = find(m.who); if (!q || rank < 2) return sys('You cannot move that player'); return tell(q, { t: 'tp', x: +m.x, y: +m.y, z: +m.z }) }
      case 'give': { const q = find(m.who); if (!q || rank < 1) return sys('You cannot give items to that player'); return tell(q, { t: 'give', id: m.id, n: m.n, from: p.name }) }
      case 'drop': {
        if (this.drops.size > 150) this.drops.delete(this.drops.keys().next().value!)
        const d: Drop = { d: this.nextDrop++, id: String(m.id), n: Math.min(64, m.n | 0), x: +m.x, y: +m.y, z: +m.z, vx: +m.vx, vy: +m.vy, vz: +m.vz, by: p.pid, at: Date.now() }
        return all({ t: 'drop', drop: d })
      }
      case 'take': { const d = this.drops.get(m.d); if (!d) return; return all({ t: 'taken', d: m.d, pid: p.pid }) }
      case 'refresh': if (rank >= 2) void this.refresh(); return
      case 'reload': if (rank >= 2) void this.reload(p.name); return
      case 'save': if (rank >= 2) void this.save(String(m.note || 'Saved by ' + p.name)).then(() => sys('World saved')).catch((e) => sys(e.message)); return
      case 'ping': r?.conn.send(json({ t: 'pong', at: m.at })); if (m.rtt) p.ping = m.rtt; return
    }
  }
  /** Settings or roles changed in the database. */
  private async refresh() {
    this.game = await rpc('bb_game', { p_game: this.gid }); this.role = this.game.role
    const rules = this.game.rules
    this.env = { ...this.env, fixed: rules.time ?? null, weather: rules.weather ?? this.env.weather, locked: !!rules.locked }
    this.players.get(this.pid)!.role = this.role
    for (const r of [...this.remotes.values()]) {
      const w = await rpc('bb_ticket', { p_game: this.gid, p_token: this.token, p_ticket: r.ticket }).catch(() => undefined)
      if (w === null) { r.conn.send(json({ t: 'kicked', why: 'You no longer have access to this game' })); setTimeout(() => r.conn.close(), 300) }
      else if (w) r.player!.role = w.role
    }
    const x = { t: 'game', game: this.game, env: this.env, roles: [...this.players.values()].map((p) => [p.pid, p.role]) }
    this.cast(x); this.handle(x)
  }
  private async reload(by: string) {
    const d = await rpc<string>('bb_load_world', { p_game: this.gid }), w = decodeWorld(unb64(d)), b = diffWorld(this.world, w.chunks)
    this.commit(b, 0); this.meta = w.meta; this.cast({ t: 'metaall', list: [...w.meta] }); this.on.meta()
    this.info(`${by} rolled the world back`)
  }

  save(note = ''): Promise<void> {
    if (!this.hosting || RANK[this.role] < 1) return Promise.resolve()
    if (this.saving) return this.saving.then(() => (note ? this.save(note) : undefined))
    this.dirty = 0
    this.lastSave = performance.now()
    this.saving = rpc('bb_save_world', { p_game: this.gid, p_token: this.token, p_data: b64(encodeWorld(this.world, this.meta)), p_note: note })
      .then(() => this.on.saved(true), (e) => { this.touchDirty(); this.on.saved(false, e.message); throw e }).finally(() => (this.saving = null))
    return this.saving
  }
  get unsaved() { return this.hosting && !!this.dirty && RANK[this.role] >= 1 }

  /** Give the room to someone else without interrupting play. */
  private async handover(leaving = false) {
    if (!this.hosting) return
    const score = (r: Remote) => RANK[r.player!.role] * 2 + (r.hidden ? 0 : 4) - (r.conn.relayed ? 3 : 0)
    const next = [...this.remotes.values()].sort((a, b) => score(b) - score(a))[0]
    if (this.dirty) await this.save().catch(() => {})
    if (!this.hosting) return
    this.hosting = false; this.link.onconn = null
    await rpc('bb_release', { p_game: this.gid, p_token: this.token }).catch(() => {})
    this.cast({ t: 'moved', to: next?.player!.pid ?? 0 })
    const conns = [...this.remotes.values()]
    setTimeout(() => conns.forEach((r) => { r.conn.onclose = () => {}; r.conn.close() }), 400)
    this.remotes.clear()
    if (!leaving) { this.set('moving'); await wait(1200); void this.seek(false) }
  }

  // ------------------------------------------------------------ joining
  private async join(peer: string) {
    const c = await this.link.connect(peer, this.forceRelay)
    if (this.ended) { c.close(); return }
    await new Promise<void>((ok, no) => {
      const t = setTimeout(() => { c.onclose = () => {}; c.close(); no(new Error('The room did not answer')) }, 12000)
      let welcome: any
      c.onclose = () => { clearTimeout(t); no(new Error('Connection lost')) }
      c.onmsg = (d) => {
        if (d[0] === 0) { const m = JSON.parse(strFromU8(d.subarray(1))); if (m.t === 'welcome') welcome = m; else if (m.t === 'kicked') { clearTimeout(t); c.onclose = () => {}; c.close(); no(new Error('Kicked: ' + m.why)) } }
        else if (d[0] === 4 && welcome) {
          clearTimeout(t)
          this.hosting = false; this.conn = c; this.relayed = c.relayed; this.pending.clear()
          this.pid = welcome.pid; this.role = welcome.role; this.env = welcome.env; this.game = { ...welcome.game, role: welcome.role }
          this.players.clear(); for (const p of welcome.players) this.players.set(p.pid, this.mk(p))
          this.players.set(this.pid, this.mk({ pid: this.pid, id: this.me.id, name: this.me.name, role: this.role, admin: this.me.admin, avatar: this.me.avatar }))
          this.drops = new Map(welcome.drops.map((x: Drop) => [x.d, x]))
          this.adopt(d.subarray(1)); this.loaded = true
          c.onmsg = (x) => { try { this.fromHost(x) } catch (e) { console.warn('bad message', e) } }
          c.onclose = () => this.lost()
          this.set('live'); this.on.players(); this.on.env(); ok()
        }
      }
      c.send(json({ t: 'hello', v: PROTOCOL, ticket: this.ticket, pose: this.pose, held: this.held, again: this.loaded }))
    })
  }
  private adopt(d: Uint8Array) {
    const w = decodeWorld(d), b = diffWorld(this.world, w.chunks)
    this.meta = w.meta
    if (b.size) { this.world.apply(b); this.on.edited(b, -1, null) }
    this.on.meta()
  }
  private lost(to?: number) {
    if (!this.conn || this.ended) return
    this.conn.onclose = () => {}; this.conn.close(); this.conn = null
    this.set('moving')
    // Chosen successor first, then builders, then visitors.
    const delay = to === this.pid ? 0 : to ? 1100 + Math.random() * 400 : (RANK[this.role] >= 1 ? 0 : 2000) + (document.hidden ? 1500 : 0) + Math.random() * 500
    setTimeout(() => void this.seek(false), delay)
  }
  private fromHost(d: Uint8Array) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
    if (d[0] === 0) { const m = JSON.parse(strFromU8(d.subarray(1))); if (m.t === 'moved') this.lost(m.to); else this.handle(m) }
    else if (d[0] === 3) for (let i = 0; i < d[1]; i++) { const o = 2 + i * 12, p = this.players.get(d[o]); if (p && p.pid !== this.pid) { Object.assign(p, getPose(v, o + 1)); this.sample(p) } }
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
  private sample(p: Player) { p.buf.push({ t: performance.now(), p: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, flags: p.flags } }); if (p.buf.length > 20) p.buf.shift() }

  /** Effects shared by host and clients. */
  private handle(m: any) {
    switch (m.t) {
      case 'joined': this.players.set(m.p.pid, this.mk(m.p)); return this.on.players()
      case 'left': this.players.delete(m.pid); return this.on.players()
      case 'chat': return this.on.chat(m)
      case 'held': { const p = this.players.get(m.pid); if (p) p.held = m.id; return }
      case 'avatar': { const p = this.players.get(m.pid); if (p) { p.avatar = m.avatar; this.on.act(m) } return }
      case 'env': this.env = m.env; return this.on.env()
      case 'meta': this.setMeta(m.list); return
      case 'metaall': this.meta = new Map(m.list); return this.on.meta()
      case 'game': this.game = { ...m.game, role: this.role }; this.env = m.env; for (const [pid, r] of m.roles) { const p = this.players.get(pid); if (p) p.role = r; if (pid === this.pid) { this.role = r; this.game.role = r } } this.on.env(); return this.on.players()
      case 'drop': this.drops.set(m.drop.d, m.drop); return
      case 'taken': { const d = this.drops.get(m.d); this.drops.delete(m.d); if (d && m.pid === this.pid) this.on.act({ t: 'got', id: d.id, n: d.n }); return }
      case 'ack': this.pending.delete(m.seq); if (m.no) this.on.act({ t: 'denied' }); return
      case 'pong': { const p = this.players.get(this.pid); if (p) p.ping = Math.round(performance.now() - m.at); return }
      case 'kicked': return this.end(m.why)
      default: this.on.act(m)
    }
  }
  private setMeta(list: [number, Meta | null][]) { for (const [k, v] of list) if (v) this.meta.set(k, v); else this.meta.delete(k); this.on.meta() }
  private applyBatch(b: Batch, by: number) {
    const before = batchSize(b) <= 64 ? this.world.capture(b) : null
    this.world.apply(b)
    let gone = false
    if (this.meta.size) forBatch(b, (x, y, z, s) => { const k = posKey(x, y, z); if (this.meta.has(k) && !['sign', 'text', 'button', 'lever'].includes(defOf(s).shape)) { this.meta.delete(k); gone = true } })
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
  editMeta(list: [number, Meta | null][]) { if (!this.can || !list.length) return; if (!this.hosting) this.setMeta(list); this.send({ t: 'meta', list }) }
  send(m: { t: string; [k: string]: any }) {
    if (this.hosting) this.request(this.players.get(this.pid)!, m)
    else this.conn?.send(json(m))
  }
  setHeld(id: string) { if (id !== this.held) { this.held = id; this.send({ t: 'held', id }) } }
  metaAt(x: number, y: number, z: number) { return this.meta.get(posKey(x, y, z)) }

  private hiddenFor = 0
  private stepAt = 0
  private step() {
    const n = this.tick++, now = performance.now(), me = this.players.get(this.pid)
    // If this page itself froze, silence says nothing about the others.
    if (now - this.stepAt > 1500) { if (this.conn) this.conn.heard = now; for (const r of this.remotes.values()) r.conn.heard = now }
    this.stepAt = now
    if (me) Object.assign(me, this.pose)
    if (this.hosting) {
      if (n % 45 === 0) void rpc('bb_renew', { p_game: this.gid, p_token: this.token }).then((ok) => { if (!ok && this.hosting) { this.hosting = false; this.link.onconn = null; for (const r of this.remotes.values()) r.conn.close(); this.remotes.clear(); this.set('moving'); void this.seek(false) } }).catch(() => {})
      const ps = [...this.players.values()], d = new Uint8Array(2 + ps.length * 12), v = new DataView(d.buffer)
      d[0] = 3; d[1] = ps.length
      ps.forEach((p, i) => { d[2 + i * 12] = p.pid; putPose(v, 3 + i * 12, p) })
      for (const r of [...this.remotes.values()]) {
        if (!r.conn.relayed || n % 5 === 0) r.conn.send(d, false)
        if (now - r.conn.heard > 15000) r.conn.close()
      }
      if (this.dirty && RANK[this.role] >= 1 && !this.saving && (now - this.dirty > 120000 || (now - this.lastEdit > 6000 && now - this.lastSave > 25000))) void this.save().catch(() => {})
      this.hiddenFor = document.hidden && [...this.remotes.values()].some((r) => !r.hidden && RANK[r.player!.role] >= Math.min(1, RANK[this.role])) ? this.hiddenFor + 1 : 0
      if (this.hiddenFor > 75) { this.hiddenFor = 0; void this.handover() }
    } else if (this.conn) {
      if (!this.conn.relayed || n % 5 === 0) { const d = new Uint8Array(12); d[0] = 2; putPose(new DataView(d.buffer), 1, this.pose); this.conn.send(d, false) }
      if (n % 45 === 0) this.conn.send(json({ t: 'ping', at: now, rtt: me?.ping }))
      if (now - this.conn.heard > 5500) this.lost()
    }
  }
  /** The page is closing: free the room at once, with a last save if it is small enough to send. */
  closing() {
    if (!this.hosting) return
    this.cast({ t: 'moved', to: 0 })
    const d = this.unsaved ? b64(encodeWorld(this.world, this.meta)) : ''
    if (d && d.length < 58000) api.beacon('bb_save_world', { p_game: this.gid, p_token: this.token, p_data: d, p_note: '', p_release: true })
    else api.beacon('bb_release', { p_game: this.gid, p_token: this.token })
    this.hosting = false; this.link.onconn = null
  }
  visibility() { if (!this.hosting) this.send({ t: 'vis', hidden: document.hidden }) }
  private end(why?: string) { if (this.ended) return; this.hosting = false; this.set('ended', why); this.dispose() }
  private dispose() { this.ticker.terminate(); if (this.conn) { this.conn.onclose = () => {}; this.conn.close(); this.conn = null } setTimeout(() => this.link?.close(), 500) }
  async leave() {
    if (this.ended) return
    const h = this.hosting ? this.handover(true) : Promise.resolve()
    await h
    this.state = 'ended'; this.dispose()
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pickEnv = (e: any): Partial<Env> => { const o: Partial<Env> = {}; if (typeof e?.off === 'number') o.off = e.off; if (e && 'fixed' in e) o.fixed = e.fixed === null ? null : +e.fixed; if (['clear', 'rain', 'snow'].includes(e?.weather)) o.weather = e.weather; if (typeof e?.locked === 'boolean') o.locked = e.locked; return o }
