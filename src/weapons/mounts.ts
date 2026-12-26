import { defOf, DIR6 } from '../content/blocks'
import { near, pull } from '../factory/stock'
import { inYard, keyPos, posKey } from '../engine/world'
import { add, clamp, cross, dot, len, mul, norm, spin, sub, unspin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Cfg, Stack } from '../net/codec'
import { F, type Player, type Session } from '../net/session'
import type { Works } from '../works/works'
import { noseAt, type Arms, type Nose } from './arms'
import { lob } from './barrel'
import { Bullets } from './bullets'
import { readShell } from './design'
import { DROPS, fitsTube, gunId, LOADS, pack, readAmmo, readGun, statsOf, unpack, type Gun, type Load, type Stats } from './guns'
import { gunLook, UNIT } from './gunlook'
import { BACK, LARGE, PIN, SHOTS, swung, SWIVEL, TILT } from './pose'

const RAD = 180 / Math.PI, R = Math.random
const isOn = (v: number | undefined) => v !== undefined && Math.abs(v) >= 0.5
const LOW = -35, HIGH = 80
interface Mount { yaw: number; tilt: number; t: number; n: number; load: Load; id: string; told: number; idle: number; busy: number; look: number; full: boolean; aimed: number }
interface Hunt { t: number; prey: Prey | null; lost: number; on: boolean; seen: boolean }
interface Prey { id: string; at: () => V3 | null; v: () => V3; size: number; r: Rig | null }

/** How far in front of its pin the barrel of a gun on a mount ends. */
const reach = (g: Gun) => (-gunLook(g).muzzle[1] - BACK) * UNIT * LARGE

/** Guns, in people's hands and on mounts, and the block that aims by itself. Only the host has one. */
export class Mounts {
  bullets: Bullets
  private list = new Map<number, Mount>()
  private hunts = new Map<number, Hunt>()
  /** Weapons that a targeting block wants to fire right now, and until when. */
  private pull = new Map<number, number>()
  private next = new Map<number, number>()
  private t = 0; private was = new Map<number, V3>(); private speeds = new Map<number, V3>(); private speedT = 0
  constructor(private s: Session, private works: Works, private arms: Arms) {
    this.bullets = new Bullets(s, arms.rounds)
    arms.points('gun_mount', (k, r) => this.nose(k, r))
  }
  clear() { this.bullets.clear(); this.list.clear(); this.hunts.clear(); this.pull.clear(); this.next.clear() }
  moved(to: Map<number, number>) { for (const m of [this.list, this.hunts] as Map<number, unknown>[]) for (const [a, b] of to) { const g = m.get(a); if (g !== undefined) { m.delete(a); m.set(b, g) } } }
  step(dt: number) {
    this.t += dt; this.bullets.step(dt); const F0 = this.works.finds
    for (const k of F0.of('targeting')) this.hunt(k, dt)
    for (const k of F0.of('gun_mount')) this.mount(k, dt)
    for (const k of this.list.keys()) if (!F0.at.has(k)) this.list.delete(k)
    for (const k of this.hunts.keys()) if (!F0.at.has(k)) this.hunts.delete(k)
    if (this.hunts.size && (this.speedT += dt) >= 0.2) { for (const p of this.s.players.values()) { const q: V3 = [p.x, p.y, p.z], w = this.was.get(p.pid); if (w) { const v = mul(sub(q, w), 1 / this.speedT); this.speeds.set(p.pid, len(v) < 90 ? v : [0, 0, 0]) } this.was.set(p.pid, q) } this.speedT = 0 }
  }
  /** Is it time to fire, says a targeting block? */
  wants(k: number) { return (this.pull.get(k) ?? 0) > this.t }
  private rig(k: number) { const p = keyPos(k); return inYard(p[0]) ? this.s.rigs.at(p[0], p[2]) ?? null : null }

  // ------------------------------------------------------------ in the hand
  /** Somebody pulled the trigger. What they carry, how quickly they fire and where they stand has to fit. */
  fire(p: Player, m: { g?: unknown; l?: unknown; o?: unknown; d?: unknown; s?: unknown; w?: unknown }) {
    const S = this.s, id = String(m.g ?? ''), g = readGun(id), o = m.o as V3, d = m.d as V3; if (!g || p.held !== id || p.flags & (F.dead | F.hidden) || this.arms.rounds.rule === 'off') return
    if (![o, d].every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) || Math.hypot(o[0] - p.x, o[1] - p.y, o[2] - p.z) > 16 || len(d) < 0.1) return
    const s = statsOf(g), now = this.t, at = this.next.get(p.pid) ?? 0; if (now < at - 0.5 - 0.4 / s.rate) return; this.next.set(p.pid, Math.max(now, at) + 1 / s.rate)
    const way = norm(d), seat = S.seats.get(p.pid), root = seat !== undefined ? this.works.root(seat) : p.rig ? S.rigs.get(p.rig) ?? null : null, from = root && S.rigs.root(root), carried = from ? from.speedAt(...o) : ([0, 0, 0] as V3)
    if (g.act === 't') return this.rocket(g, o, way, p, p.name, from, carried)
    const load = LOADS.some((q) => q[0] === m.l) ? (m.l as Load) : 's'
    this.bullets.fire(o, way, s, load, { by: p, name: p.name, from: from && seat !== undefined ? from : null, carried, seed: Number(m.s) | 0, wide: clamp(Number(m.w) || 0, 0, 12), may: S.may(p), quiet: g.extra === 's', hand: true })
  }
  private rocket(g: Gun, o: V3, way: V3, by: Player | null, name: string, from: Rig | null, carried: V3) {
    const d = readShell(g.in && 'shell:' + g.in); if (!d) return; const prey = 'hds'.includes(d.guide) ? (by ? this.arms.lockOf(by.pid) : this.arms.ahead(d, o, way, from)) : null
    this.arms.rounds.launch('shell:' + g.in, add(o, mul(way, 0.5)), add(mul(way, statsOf(g).speed), carried), { by, name, from, nose: way, led: by?.pid ?? 0, prey, shot: true })
    this.s.all({ t: 'let', x: o[0], y: o[1], z: o[2], d: 'r', s: d.size, dir: way.map((n) => Math.round(n * 100) / 100) }); this.s.sim?.mobs.noise(...o, 50, true)
  }

  // ------------------------------------------------------------ on a mount
  private get(k: number): Mount { let m = this.list.get(k); if (!m) this.list.set(k, (m = { yaw: this.works.signals!.vals.get(k + SWIVEL) ?? 0, tilt: this.works.signals!.vals.get(k + TILT) ?? 0, t: 0.3, n: -1, load: 's', id: '', told: 0, idle: 0, busy: 0, look: 0, full: false, aimed: 0 })); return m }
  private gunOf(k: number): Gun | null { return readGun(this.s.meta.get(k)?.items?.[0]?.[0]) }
  private frame(k: number): { u: V3; n: V3 } { return { u: DIR6[Math.min(5, this.s.world.get(...keyPos(k)) & 7)] as V3, n: noseAt(this.s, this.works, k) } }
  /** Where the gun on it looks, and how fast its bullets are. */
  nose(k: number, r: Rig | null): Nose | null {
    const g = this.gunOf(k); if (!g) return null; const s = statsOf(g), q = this.get(k), f = this.frame(k), p = keyPos(k), d = swung(f.n, f.u, q.yaw, q.tilt), far = Math.max(0.95, reach(g)), at: V3 = [0, 1, 2].map((i) => p[i] + 0.5 + f.u[i] * PIN + d[i] * far) as V3
    return { p: r ? r.real(...at) : at, d: r ? spin(r.O, d) : d, v: g.act === 't' ? 0 : s.speed, k, pull: DROPS }
  }
  /** Something under it turns it already. */
  private carried(k: number) { return this.arms.chainOf(k) !== null }
  private mount(k: number, dt: number) {
    const S = this.s, p = keyPos(k); if (!S.world.has(p[0], p[2])) return
    const G = this.works.signals!, m = this.get(k), r = this.rig(k), items = S.meta.get(k)?.items, e = items?.[0] ?? null, g = readGun(e?.[0]); if (m.t > 0) m.t -= dt
    if ((e?.[0] ?? '') !== m.id) { const u = unpack(e?.[2]); m.id = e?.[0] ?? ''; m.n = u.n; m.load = u.load; m.t = Math.max(m.t, 0.3); m.told = m.n }
    const ready = (on: boolean) => { if (on !== m.full || m.look < 0) { m.full = on; m.look = 0; G.give(k, on ? 100 : 0, { ready: on ? 100 : 0, empty: on ? 0 : 100 }) } }
    if (!g) { ready(false); return }
    const s = statsOf(g), v = G.vals.get(k), who = this.arms.who(k), gunner = who && S.meta.get(S.seats.get(who.pid)!)?.cfg?.role === 'gunner', goal = this.arms.goals.get(k), hot = goal && this.arms.now - goal.at < 0.6
    // It turns to where its gunner looks, or to what a targeting block has found.
    const arc = Number(S.meta.get(k)?.cfg?.arc ?? 180), f = this.frame(k), n = this.nose(k, r)!, aim = who && this.arms.rounds.aims.get(who.pid); let to: V3 | null = null
    if (hot) to = goal.p; else if (aim && performance.now() - aim.at < 2500) { to = this.arms.spot(aim, n); if (len(sub(to, n.p)) < 4) to = add(aim.o, mul(aim.d, 60)) } // something right beside the gun is not what one means
    let yaw = 0, tilt = 0
    if (arc <= 0 || this.carried(k)) { m.yaw = m.tilt = 0 } else {
      if (to) { const pin = add([p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], mul(f.u, PIN)), from = r ? r.real(...pin) : pin, d0 = sub(to, from), w = (n.v > 1 && lob(d0, n.v, DROPS)) || d0, d = norm(r ? unspin(r.O, w) : w), side = cross(f.n, f.u); yaw = Math.atan2(dot(d, side), dot(d, f.n)) * RAD; tilt = Math.asin(clamp(dot(d, f.u), -1, 1)) * RAD; m.idle = 0 } else if ((m.idle += dt) < 2) { yaw = m.yaw; tilt = m.tilt }
      if (arc < 180) yaw = clamp(yaw, -arc, arc); tilt = clamp(tilt, LOW, HIGH)
      const most = (260 / (1 + s.weight * 0.09)) * dt; let e1 = yaw - m.yaw; if (arc >= 180) e1 = ((((e1 + 180) % 360) + 360) % 360) - 180; m.yaw += clamp(e1, -most, most); if (m.yaw > 180) m.yaw -= 360; if (m.yaw < -180) m.yaw += 360; m.tilt += clamp(tilt - m.tilt, -most, most)
    }
    if (Math.abs((G.vals.get(k + SWIVEL) ?? 0) - m.yaw) > 0.4) G.show(k + SWIVEL, m.yaw); if (Math.abs((G.vals.get(k + TILT) ?? 0) - m.tilt) > 0.4) G.show(k + TILT, m.tilt)
    // It loads itself from its own box and from chests around it.
    const loaded = g.act === 't' ? !!g.in : m.n > 0
    if (!loaded) {
      if (m.busy <= 0) { if ((m.look -= dt) > 0) { ready(false); return } m.look = 0.5; const id = this.feed(k, g, s, true); if (!id) { ready(false); return } m.busy = Math.max(0.01, s.load * (s.each ? s.most * 0.6 : 1)); m.look = 0.5 }
      if ((m.busy -= dt) > 0) { ready(false); return }
      m.busy = 0; if (!this.feed(k, g, s, false)) { m.look = 0.5; return } m.t = 0.1; return
    }
    ready(true)
    const wired = v !== undefined, go = this.wants(k) || (wired && isOn(v)) || ((!wired || gunner) && this.arms.fires(k, n))
    if (!go) { if (m.n !== m.told && (m.aimed += dt) > 1.5) { m.aimed = 0; this.note(k, m) } return }
    m.aimed = 0
    for (let i = 0; i < 4 && m.t <= 0 && (g.act === 't' ? i < 1 : m.n > 0); i++) {
      m.t += 1 / s.rate; if (this.arms.rounds.rule === 'off') return
      const by = (gunner || !wired) && !this.wants(k) ? who : null, name = by?.name ?? this.works.root(k)?.by ?? '', root = r && S.rigs.root(r), at = this.nose(k, r)!, c = root ? root.speedAt(...at.p) : ([0, 0, 0] as V3)
      if (g.act === 't') { this.rocket(g, sub(at.p, mul(at.d, 0.4)), at.d, by, name, root, c); this.put(k, [gunId({ ...g, in: undefined }), 1]); m.look = 0; this.was2.set(k, g.in!); return }
      m.n--; this.bullets.fire(at.p, at.d, s, m.load, { by, name, from: root, carried: c, seed: (R() * 1e9) | 0, wide: s.aim * 1.6, may: true, quiet: g.extra === 's', back: Math.max(0, 0.95 - reach(g)) }); G.show(k + SHOTS, ((G.vals.get(k + SHOTS) ?? 0) + 1) % 1000)
    }
    if (m.t < 0) m.t = 0
  }
  private was2 = new Map<number, string>()
  private put(k: number, e: Stack) { const m = this.s.meta.get(k), items = (m?.items ?? []).slice(); while (items.length < 2) items.push(null); items[0] = e; this.s.worldMeta([[k, { ...m, items }]]); this.list.get(k)!.id = e?.[0] ?? '' }
  /** Writes down how many rounds are left in it. */
  private note(k: number, m: Mount) { m.told = m.n; const e = this.s.meta.get(k)?.items?.[0]; if (!e || e[0] !== m.id) return; const w = pack(Math.max(0, m.n), m.load); this.put(k, w ? [e[0], 1, w] : [e[0], 1]) }
  /** Looks for rounds that fit, and loads them unless it is only asked. Where nothing runs out it needs none. */
  private feed(k: number, g: Gun, s: Stats, ask: boolean): string | null {
    const S = this.s, p = keyPos(k) as V3, own = S.meta.get(k)?.items?.[1], fits = (id: string) => { if (g.act === 't') { const d = readShell(id); return !!d && fitsTube(g, d) } return readAmmo(id)?.cal === s.cal }, m = this.get(k), boxes = near(S, [p])
    let id = own && fits(own[0]) ? own[0] : null; if (!id) for (const b of boxes) { for (const e of S.sim?.stock(...b) ?? []) if (e && fits(e[0])) { id = e[0]; break } if (id) break }
    const free = this.works.free; if (!id && free) id = g.act === 't' ? 'shell:' + (this.was2.get(k) ?? (g.tube === 'w' ? 'mb.i.r.n' : 'lb.i.r.n')) : 'free'
    if (!id || ask) return id
    let n = s.most
    if (!free) {
      const want = g.act === 't' ? 1 : s.most; n = 0
      if (own && own[0] === id) { n = Math.min(want, own[1]); const items = S.meta.get(k)!.items!.slice(); items[1] = own[1] > n ? [own[0], own[1] - n] : null; S.worldMeta([[k, { ...S.meta.get(k), items }]]) }
      while (n < want) { const e = pull(S, boxes, (q) => q === id, want - n); if (!e) break; n += e[1] } if (!n) return null
    }
    if (g.act === 't') { this.put(k, [gunId({ ...g, in: id.slice(6) }), 1]); return id }
    m.load = readAmmo(id)?.load ?? 's'; m.n = n; this.note(k, m); return id
  }

  // ------------------------------------------------------------ aiming by itself
  /** What a targeting block points: what it is linked to, or else what stands beside it. */
  private guns(k: number): { arms: number[]; movers: number[] } {
    const S = this.s, l = S.meta.get(k)?.links ?? [], arms: number[] = [], movers: number[] = [], see = (q: number) => { const key = defOf(S.world.get(...keyPos(q))).key; if (key === 'gun_mount' || key === 'breech' || key === 'hardpoint' || key === 'headlight' || key === 'camera') arms.push(q); else if (key === 'hub' || key === 'hinge') movers.push(q) }
    for (const q of l) see(q); if (!l.length) { const p = keyPos(k); for (const d of DIR6) see(posKey(p[0] + d[0], p[1] + d[1], p[2] + d[2])) }
    return { arms, movers }
  }
  private hunt(k: number, dt: number) {
    const S = this.s, p = keyPos(k); if (!S.world.has(p[0], p[2])) return
    let h = this.hunts.get(k); if (!h) this.hunts.set(k, (h = { t: R() * 0.25, prey: null, lost: 0, on: false, seen: false }))
    const G = this.works.signals!, c: Cfg = S.meta.get(k)?.cfg ?? {}, v = G.vals.get(k), rule = S.game.rules.turrets ?? 'on', off = rule === 'off' || this.arms.rounds.rule === 'off' || (v !== undefined && !isOn(v)) || (c.keep === 'sig' && v === undefined)
    const say = (seen: boolean, on: boolean) => { if (seen === h.seen && on === h.on) return; h.seen = seen; h.on = on; G.give(k, on ? 100 : 0, { fire: on ? 100 : 0, seen: seen ? 100 : 0 }); G.show(k + SWIVEL, seen ? 1 : 0); G.lit(p as V3, S.world.get(...p), seen) }
    if (off) { h.prey = null; say(false, false); return }
    const w = this.guns(k), r = this.rig(k), root = r && S.rigs.root(r), eye0: V3 = [p[0] + 0.5, p[1] + 0.6, p[2] + 0.5], eye = r ? r.real(...eye0) : eye0
    // Hubs and hinges it is linked to have to be free to aim.
    for (const q of w.movers) if (S.meta.get(q)?.cfg?.mode !== 'aim') S.worldMeta([[q, { ...S.meta.get(q), cfg: { ...S.meta.get(q)?.cfg, mode: 'aim' } }]])
    const chain = w.movers.map((q) => this.arms.chainOn(q)).find((q) => q) ?? null, first = w.arms.find((q) => this.arms.nose(q)) ?? chain?.nose, n = first !== undefined ? this.arms.nose(first) : null
    const from = n?.p ?? eye, sees = (q: Prey, at: V3) => this.arms.rounds.clear2(add(eye, mul(norm(sub(at, eye)), 0.95)), at, root, q.r) || (n ? this.arms.rounds.clear2(add(n.p, mul(n.d, 0.2)), at, root, q.r) : false), range = clamp(Number(c.range) || 40, 8, 160)
    if ((h.t -= dt) <= 0) {
      h.t = 0.25; const at = h.prey?.at()
      if (h.prey && (!at || len(sub(at, eye)) > range * 1.1 || !sees(h.prey, at))) { if (!at || (h.lost += 0.25) > 0.7) h.prey = null } else h.lost = 0
      if (!h.prey) { const l = this.prey(k, c, eye, range, root, rule === 'creatures' || this.arms.rounds.rule === 'creatures').sort((a, b) => a.d - b.d); let i = 0; for (const q of l) { if (i++ > 6) break; if (sees(q.q, q.q.at()!)) { h.prey = q.q; h.lost = 0; break } } }
    }
    const at = h.prey?.at(); if (!h.prey || !at) { say(false, false); return }
    // It aims ahead of what moves, by as long as the bullet takes to get there.
    const mine = root ? root.speedAt(...from) : ([0, 0, 0] as V3), vel = sub(h.prey.v(), mine), speed = n?.v ?? 0; let to = at; if (speed > 1) for (let i = 0; i < 3; i++) to = add(at, mul(vel, Math.min(4, len(sub(to, from)) / speed)))
    const goal = { p: to, at: this.arms.now }; for (const q of [...w.movers, ...w.arms]) this.arms.goals.set(q, goal); for (const q of w.arms) for (const e of this.arms.chainOf(q)?.movers ?? []) this.arms.goals.set(e, goal)
    let any = false
    for (const q of w.arms) { const g = q === first ? n : this.arms.nose(q); if (!g) continue; const far = Math.max(1, len(sub(to, g.p))), off = Math.acos(clamp(dot(g.d, this.arms.wantOf(g, to)), -1, 1)); if (off < clamp(Math.atan((h.prey.size * 0.9) / far), 0.01, 0.3) && this.free(g, at, root, h.prey)) { this.pull.set(q, this.t + 0.12); any = true } }
    say(true, any || (!w.arms.length && !!n && Math.acos(clamp(dot(n.d, this.arms.wantOf(n, to)), -1, 1)) < 0.05))
  }
  /** Nothing of its own, and no wall, is right in front of the mouth. */
  private free(n: Nose, at: V3, root: Rig | null, q: Prey) { const d = len(sub(at, n.p)); return d < 4 || this.arms.rounds.clear2(add(n.p, mul(n.d, 0.3)), add(n.p, mul(n.d, Math.min(d, 7))), root, q.r) }
  /** Everything a targeting block may go after. */
  private prey(k: number, c: Cfg, eye: V3, range: number, root: Rig | null, only: boolean): { q: Prey; d: number }[] {
    const S = this.s, l: { q: Prey; d: number }[] = [], spare = new Set(String(c.spare ?? '').toLowerCase().split(/[,;\s]+/).filter(Boolean)), yes = (id: string, def: boolean) => (c[id] === undefined ? def : c[id] === true || c[id] === 'yes'), put = (q: Prey, f = 1) => { const a = q.at(); if (!a) return; const d = len(sub(a, eye)); if (d <= range) l.push({ q, d: d * f }) }
    if (root?.by) spare.add(root.by.toLowerCase()); for (const [pid, seat] of S.seats) if (root && this.works.root(seat) === root) spare.add(S.players.get(pid)?.name.toLowerCase() ?? '')
    const mobs = S.sim?.mobs.list, foes = yes('mobs', true), tame = yes('animals', false)
    if (mobs && (foes || tame)) for (const m of mobs.values()) if (m.def.gait !== 'none' && m.hp > 0 && !m.tame && (m.def.mood === 'hostile' || (m.angry > 0 && !!m.foe) ? foes : tame && m.kind !== 'villager')) put({ id: 'm' + m.id, at: () => (mobs.has(m.id) && m.hp > 0 ? [m.x, m.y + m.h * 0.55, m.z] : null), v: () => [m.vx, 0, m.vz], size: Math.max(0.3, m.w / 2), r: null })
    if (only) return l
    const pvp = S.sim?.pvp !== false
    if (pvp && yes('people', false)) for (const p of S.players.values()) if (!spare.has(p.name.toLowerCase()) && !(p.flags & (F.hidden | F.dead | F.editor))) put({ id: 'p' + p.pid, at: () => (S.players.get(p.pid) === p && !(p.flags & (F.hidden | F.dead | F.editor)) ? [p.x, p.y + 1.1 * p.size, p.z] : null), v: () => this.speeds.get(p.pid) ?? [0, 0, 0], size: 0.32, r: null })
    if (yes('craft', false)) for (const r of S.rigs) { if (r.parent || r === root || r.kind !== 'craft' || !S.rigs.of(r).n || !r.pilot) continue; const on = S.players.get(r.pilot)?.name.toLowerCase() ?? ''; if (spare.has(on)) continue; put({ id: 'r' + r.id, at: () => (S.rigs.get(r.id) === r && r.pilot ? r.middle() : null), v: () => r.v, size: Math.max(0.8, r.radius * 0.3), r }, 1.1) }
    if (yes('shells', false)) for (const q of this.arms.rounds.list.values()) { if (q.still || q.rock || spare.has(q.name.toLowerCase()) || (q.from && q.from === root)) continue; const to = sub(eye, q.p), v = len(q.v) || 1; if (dot(to, q.v) / (len(to) * v || 1) < 0.7) continue; const id = q.id, list = this.arms.rounds.list; put({ id: 's' + id, at: () => (list.has(id) ? q.p : null), v: () => q.v, size: 0.55 + q.d.size * 0.35, r: null }, 0.3) }
    // A falling nuclear bomb comes before everything else.
    if (yes('shells', false)) { const N = this.works.nukes; for (const f of N?.list.values() ?? []) if (f.armed && !spare.has(f.by.toLowerCase()) && !(f.from && f.from === root)) put({ ...N!.quarry(f), size: 1.1, r: null }, 0.1) }
    return l
  }
}

