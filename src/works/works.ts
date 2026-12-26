import { B, blocks, chestTwin, defOf, DIR6, FLUID, SOLID, variantOf } from '../content/blocks'
import { BatchBuilder, inYard, keyPos, posKey, type Batch } from '../engine/world'
import { Drive, LIFT, REST, type Ctl } from '../motion/drive'
import { waterAt } from '../motion/hull'
import { floorAt } from '../motion/land'
import { Arms } from '../weapons/arms'
import { Nukes } from '../weapons/nukes'
import { follow } from '../motion/rails'
import { moverAxis, MOVERS, spunOn } from '../motion/groups'
import { clamp, dot, spin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Meta } from '../net/codec'
import { hourOf, type Session } from '../net/session'
import { ON } from '../content/machines'
import { Keepers } from '../factory/keep'
import { Finds } from './finds'
import { Scopes } from './scopes'
import { Movers, trackOf } from './movers'
import { Drafts } from './plans'
import { BURNS, CHARGE, GULP, NEEDS, Power, SMALL, stream, TANK, type Host, type PNet } from './power'
import { Shop } from './shop'
import { Hands } from '../factory/arm'
import { Belts } from '../factory/belts'
import { HELM, Signals } from './signals'
import { Autopilot, type Auto } from '../motion/autopilot'

/** Numbers told next to a block's own value: what it is busy with, and whether somebody turns it by hand. */
/** The front wheels of something that is towed turn to where the one ahead of it goes. */
const follows = (d: Drive, by: Rig, fwd: V3) => { const f = spin(by.O, fwd), m = by.middle(), o = d.r.middle(), r = spin(d.r.O, d.side); return clamp((f[0] * r[0] + f[2] * r[2]) * ((m[0] - o[0]) * f[0] + (m[2] - o[2]) * f[2] < 0 ? -1.6 : 1.6), -1, 1) }
export const BUSY = 0.625, HAND = 0.75
/** Blocks that spring back once pressed. */
const PRESSED = new Uint8Array(1024); for (const b of blocks) if (b.shape === 'button') PRESSED[b.id] = 1
const POWERED = ['steam_engine', 'combustion_engine', 'motor', 'crank', 'generator', 'battery', 'solar_panel', 'hub', 'wheel', 'crusher', 'press', 'saw', 'mixer', 'refinery', 'centrifuge', 'reactor', 'drill_head', 'pump', 'winch', 'burner', 'jet_engine', 'radar', 'sonar', 'belt', 'arm']

/**
 * Everything in a world that works by itself. Everyone knows where machines stand, who drives what and who gets how much power;
 * only the host has signals, movers and the machines that make things.
 */
export class Works {
  finds: Finds
  keepers: Keepers
  power: Power
  drives = new Map<number, Drive>()
  /** What the host said about machines. On the host itself the signals keep the list. */
  heard = new Map<number, number>()
  signals: Signals | null = null
  movers: Movers | null = null
  shop: Shop | null = null
  arms: Arms | null = null
  nukes: Nukes | null = null
  hands: Hands | null = null
  drafts: Drafts
  /** Radars and sonars. */
  scopes: Scopes
  belts: Belts
  private mine = new Set<number>()
  private near: number[] = []
  private nearT = 0; private powerT = 0
  private mills = new Map<number, { at: number; v: number }>()
  /** Where to look from, for things that only matter close by. */
  eye: () => V3 = () => [0, 0, 0]
  constructor(private s: Session) {
    this.drafts = new Drafts(s, () => this.finds); this.scopes = new Scopes(this, s); this.belts = new Belts(this, s); this.keepers = new Keepers(this, s)
    this.finds = new Finds(() => s.world)
    const me = this
    const host: Host = {
      get world() { return s.world }, get meta() { return s.meta }, get rigs() { return s.rigs },
      sig: (k) => me.val(k), free: () => me.free,
      get store() { return s.hosting ? (k: number, m: Meta | null) => s.worldMeta([[k, m]]) : undefined },
      want: (k, key) => me.want(k, key), cranked: (k) => (me.val(k + HAND) ?? 0) > 0, mill: (k) => me.mill(k), day: () => me.day(),
      coal: (k, n) => me.coal(k, n),
    }
    this.power = new Power(host)
  }
  /** Is fuel endless here? */
  get free() { const r = this.s.game?.rules; return r?.freefuel ?? r?.mode !== 'survival' }
  /** The signal at a machine, −100 to 100, or nothing if none leads there. */
  val(k: number): number | undefined { return this.signals ? this.signals.vals.get(k) : this.heard.get(k) }

  // ------------------------------------------------------------ taking part
  /** This computer looks after the world now. */
  start() {
    const old = this.heard
    this.signals = new Signals(this.s); this.movers = new Movers(this.s); this.shop = new Shop(this.s, this); this.arms = new Arms(this.s, this); this.nukes = new Nukes(this.s, this); this.hands = new Hands(this.s, this); this.arms.marks = (r, at) => this.scopes.marks(r, at); const g = this.signals, m = this.movers
    this.finds.seen.push((k, id) => { if (PRESSED[id]) this.pressed(k) })
    g.onValue = (k, key, v) => { if (MOVERS.has(key)) m.value(k, key, v); this.shop?.value(k, key, v) }
    g.aboard = (id, at) => { const r = this.s.rigs.get(id); return !r ? 0 : r.live.wet < 0.01 ? 0 : this.drives.get(id)?.hull.waterAt(at[0], at[1], at[2]) ?? r.live.wet }; g.fill = (x, y, z) => this.fill(x, y, z)
    const said = new Map<number, string>()
    m.say = (k, o) => { const t = Object.values(o).join(); if (said.get(k) === t) return; said.set(k, t); g.give(k, o.end ?? 0, o) }
    m.drive = (k) => { const v = g.vals.get(k); if (v !== undefined) return null; const t = this.power.turn(k); if (Math.abs(t) > 0.01) return t; const w = this.mill(k); return w > 0 ? clamp(0.12 + w / 300, 0, 0.35) : 0 }
    m.own = (k) => this.isOwn(k)
    this.load(); void old
  }
  /** Does the side a machine points to touch water? */
  wet(k: number) { const e = Scopes.eye(this.s, k, 0.9); return FLUID[this.s.world.get(Math.floor(e.p[0]), Math.floor(e.p[1]), Math.floor(e.p[2]))] === 1 }
  /** Which camera each player looks through. */
  private peers = new Map<number, number>()
  peer(pid: number, k: unknown) {
    const G = this.signals, old = this.peers.get(pid), n = typeof k === 'number' && this.finds.is(k, 'camera') ? k : 0; if (!G || old === n) return; if (n) this.peers.set(pid, n); else this.peers.delete(pid)
    for (const q of [old, n]) if (q) G.give(q, [...this.peers.values()].includes(q) ? 100 : 0)
  }
  /** Buttons that are in, and when they pop out again, wherever they have been carried by then. */
  private pops: { k: number; t: number; v?: number[] }[] = []
  press(k: number, v?: number[]) { this.pops.push({ k, t: 2.5, v }) }
  private pressed(k: number) { const n = this.pops.findIndex((p) => p.k === k && !p.v), on = (this.s.world.get(...keyPos(k)) & 8) !== 0; if (on && n < 0) this.press(k); else if (!on && n >= 0) this.pops.splice(n, 1) }
  private pop(dt: number) {
    for (const p of [...this.pops]) {
      if ((p.t -= dt) > 0) continue
      this.pops.splice(this.pops.indexOf(p), 1); const at = keyPos(p.k), s = this.s.world.get(...at)
      if (p.v) this.s.tap(...at, p.v, true); else if (PRESSED[s >> 6] && s & 8) { const b = new BatchBuilder(this.s.world); b.set(...at, s & ~8); this.s.worldEdit(b.build(this.s.world)) }
    }
  }
  stop() { this.pops = []; if (this.signals) this.heard = new Map(this.signals.vals); this.signals = null; this.movers = null; this.shop = null; this.arms = null; this.nukes = null; this.hands = null }
  /** After the world was read. */
  load() { this.finds.load(); this.keepers.clear(); this.drafts.clear(); this.scopes.clear(); this.pops = []; if (this.signals) for (const [k, id] of this.finds.at) if (PRESSED[id]) this.pressed(k); this.s.ties.clear(); this.power.clear(); this.drives.clear(); this.mine.clear(); this.mills.clear(); this.near = []; this.nearT = 0; this.movers?.load(); this.signals?.load(); this.shop?.load(); this.arms?.load(); this.nukes?.load(); this.hands?.load(); this.poses.clear(); this.belts.load() }
  change(b: Batch) { this.finds.change(b); this.arms?.harm.change(b); this.belts.change(); this.power.change(b); this.signals?.change(b); this.mills.clear() }
  meta(list: [number, Meta | null][]) {
    this.signals?.meta(list)
    for (const [k] of list) if (this.finds.at.has(k)) {
      const p = keyPos(k), key = defOf(this.s.world.get(...p)).key
      if (this.movers && MOVERS.has(key)) this.movers.value(k, key, this.signals!.vals.get(k))
      if (key === 'gearbox') this.power.touch(k)
    }
  }
  /** Blocks are about to go somewhere else with everything they are. */
  moved(to: Map<number, number>) { this.belts.moved(to); this.signals?.moved(to); this.going = to }
  private going: Map<number, number> | null = null
  arrived() { const to = this.going; this.going = null; this.signals?.arrived(); if (to) { for (const p of this.pops) if (p.v) p.k = to.get(p.k) ?? p.k; this.s.ties.moved(to); this.movers?.moved(to); this.shop?.moved(to); this.arms?.moved(to); this.nukes?.moved(to); this.hands?.moved(to); for (const k of to.keys()) this.poses.delete(k); let any = false; for (const [p, k] of this.s.seats) { const n = to.get(k); if (n) { this.s.seats.set(p, n); any = true } } if (any) this.s.tellSeats() } }
  hear(l: (number | null)[]) { for (let i = 0; i < l.length; i += 2) { const k = l[i]!, v = l[i + 1]; if (v === null || !Number.isFinite(v)) this.heard.delete(k); else this.heard.set(k, v) } }
  /** Everything a newcomer needs to know. */
  all(): number[] { const l: number[] = []; for (const [k, v] of this.signals?.vals ?? []) l.push(k, v); return l }

  // ------------------------------------------------------------ vehicles
  drive(r: Rig): Drive {
    let d = this.drives.get(r.id); if (d && d.r === r) return d
    d = new Drive(r, this.s.world, this.s.rigs, (k) => this.s.meta.get(k)?.cfg, (q, p, axis) => spunOn(this.s.world, this.s.meta, this.s.rigs, q, p, axis))
    d.got = (k) => this.got(k); d.sig = (k) => { const v = this.val(k); return v === undefined ? undefined : v / 100 }
    this.drives.set(r.id, d); return d
  }
  /** What of its power a machine on a vehicle gets. A burner only needs something to burn. */
  private got(k: number): number { if (this.finds.is(k, 'jet_engine')) return this.power.fueled(k, 'jet_engine', undefined) ? 1 : 0; if (!this.finds.is(k, 'burner')) return this.power.share(k); const v = this.val(k); return (v === undefined || Math.abs(v) >= 0.5) && (this.free || (this.s.meta.get(k)?.fire ?? 0) > 0) ? 1 : 0 }
  private cranks = new Map<number, number>()
  /** Somebody turns a crank, for as long as they keep saying so. */
  hand(k: number, on: boolean) { if (!this.signals || defOf(this.s.world.get(...keyPos(k))).key !== 'crank') return; if (on) { this.cranks.set(k, 0.9); this.signals.show(k + HAND, 100) } else if (this.cranks.delete(k)) this.signals.hide(k + HAND) }
  /** Is a real place inside something that keeps the water out? */
  dry(x: number, y: number, z: number): boolean { return !!this.within(x, y, z) }
  /** The vehicle whose hull keeps the water out of a place. */
  within(x: number, y: number, z: number): Drive | null {
    for (const r of this.s.rigs) { if (r.parent || r.kind === 'part') continue; const m = r.middle(); if (Math.hypot(m[0] - x, m[1] - y, m[2] - z) > r.radius) continue; const d = this.drives.get(r.id); if (d?.hull.dry(...r.local(x, y, z))) return d }
    return null
  }
  /** Whoever sits right beside a crank turns it while the vehicle is told to go: oars, pedals and the like. */
  private crew(d: Drive) {
    for (const e of d.engines) { if (!this.finds.is(e.k, 'crank') || (this.cranks.get(e.k) ?? 0) > 0.4) continue; const a = keyPos(e.k); for (const k of this.s.seats.values()) { const b = keyPos(k); if (Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2 && Math.abs(a[2] - b[2]) < 2) { this.hand(e.k, true); break } } }
  }
  /** What is left to burn on a vehicle, in percent, or null where nothing runs out. */
  fuel(r: Rig): number | null {
    if (this.free) return null
    const d = this.drives.get(r.id); if (!d || !(d.engines.length + d.jets.length)) return null
    let have = 0, all = 0, bat = 0, cells = 0, oil = false, steam = 0, fire = 0, motor = false; if (d.jets.length) oil = true
    for (const e of d.engines) { const key = defOf(this.s.world.get(...keyPos(e.k))).key; if (key === 'combustion_engine') oil = true; else if (key === 'steam_engine') { steam++; if ((this.s.meta.get(e.k)?.fire ?? 0) > 0) fire++ } else if (key === 'motor') motor = true }
    for (const q of this.s.rigs.family(r)) { const c = this.s.rigs.of(q); for (const i of c.list('tank')) { const t = this.s.meta.get(posKey(...c.pos(i)))?.tank; all += TANK; if (t?.[0] === 'fuel') have += t[1] } for (const i of c.list('battery')) { bat += (this.s.meta.get(posKey(...c.pos(i)))?.tank?.[1] ?? 0) / CHARGE; cells++ } }
    const l: number[] = []; if (oil) l.push(all ? (have / all) * 100 : 0); if (steam) l.push((fire / steam) * 100); if (motor && cells) l.push((bat / cells) * 100)
    return l.length ? Math.min(...l) : null
  }
  /** How hard an engine works, 0–1, or −1 while it stands still. Aboard a vehicle it idles as long as somebody drives. */
  effort(k: number, key: string): number {
    if (key === 'jet_engine') { const r = this.root(k), j = r && this.drives.get(r.id)?.jets.find((q) => q.k === k); return j && j.burn > 0.02 ? j.burn : -1 }
    const v = this.val(k); if ((v !== undefined && Math.abs(v) < 0.5) || !this.power.fueled(k, key, this.s.meta.get(k))) return -1
    const l = this.power.load.get(k) ?? 0, r = this.root(k); return l > 0.01 || (r && r.kind !== 'part' ? r.live.driver : Math.abs(this.power.turn(k)) > 0.03) ? l : -1
  }
  /** The vehicle a machine is on. */
  root(k: number): Rig | null { const p = keyPos(k), r = this.s.rigs.at(p[0], p[2]); return r ? this.s.rigs.root(r) : null }
  /** Is this hub a wheel or a propeller of a vehicle? */
  isOwn(k: number): boolean { const r = this.root(k); if (!r || r.kind === 'part') return false; const d = this.drives.get(r.id); return !!d && (d.props.some((p) => p.k === k) || d.wheels.some((w) => w.k === k)) }
  /** Where the claw of each arm is, in the grid of its block, and what it points at. */
  poses = new Map<number, { p: V3; see: V3 | null }>()
  pose(k: number, p: V3, see: V3 | null) { this.poses.set(k, { p, see }); const f = (v: V3) => v.map((n) => Math.round(n * 100) / 100); this.s.cast({ t: 'arm', k, p: f(p), ...(see ? { see: f(see) } : {}) }) }
  /** Called every frame, before anything moves. */
  update(dt: number) {
    const S = this.s, R = S.rigs, e = this.eye()
    for (const id of this.drives.keys()) if (!R.get(id) || R.get(id)!.parent) { this.drives.delete(id); this.mine.delete(id) }
    if ((this.nearT -= dt) <= 0) {
      this.nearT = 0.7; this.near = []
      for (const key of POWERED) for (const k of this.finds.of(key)) { if (S.hosting) this.near.push(k); else { const p = keyPos(k), q = R.real(p[0], p[1], p[2]); if (Math.hypot(q[0] - e[0], q[2] - e[2]) < 140) this.near.push(k) } }
      this.power.gather(this.near)
    }
    for (const r of R) {
      if (r.parent || r.kind === 'part' || !R.of(r).n) continue
      const m = r.middle(), own = S.mine(r); if (!own && !S.hosting && Math.hypot(m[0] - e[0], m[2] - e[2]) > 260 + r.radius) continue
      const d = this.drive(r), L = r.live, sea = (x: number, z: number) => waterAt(S.world, x, z, m[1], Math.ceil(r.radius) + 3, Math.ceil(r.radius) + 3); d.scan(); d.towed = !!r.towed && !!R.get(r.towed)?.live.driver; d.gale = S.env.weather === 'clear' ? 1 : 1.4
      if (own && !this.mine.has(r.id)) { this.mine.add(r.id); d.hull.fill(L.wet, r, sea); d.take(L.heat) } else if (!own) this.mine.delete(r.id)
      if (own) {
        const by = r.towed ? R.get(r.towed) : undefined; d.ctl = by ? { ...REST, steer: follows(d, by, this.drives.get(by.id)?.fwd ?? [0, 0, -1]), brake: by.live.driver ? Math.max(0, by.live.brake) : 1 } : r.owner === S.pid && r.owner ? S.ctl : { ...REST }
        const A = r.cfg.auto as Auto | undefined; if (A?.on && !by) d.ctl = this.steers(r, d, A, dt); else this.autos.delete(r.id)
        // Signals at the helm steer it, with or without somebody in it. One that is off leaves it to the driver.
        const h = d.helm; if (h) { const c0 = d.ctl.driver, at = (q: string) => { const v = this.val(h.k + HELM[q]); return v === 0 && c0 ? undefined : v }, g = at('gas'), st = at('steer'), li = at('lift'), br = at('brake'); if (g !== undefined || st !== undefined || li !== undefined || br !== undefined) { const c = d.ctl; d.ctl = { ...c, driver: c.driver || g !== undefined, gas: g !== undefined ? g / 100 : c.gas, steer: st !== undefined ? st / 100 : c.steer, up: li !== undefined ? li / 100 : c.up, brake: br !== undefined ? Math.max(0, br / 100) : c.driver ? c.brake : 0 } } }
        const c = d.ctl; L.gas = c.gas; L.steer = c.steer; L.up = c.up; L.brake = c.brake; L.driver = c.driver; L.roll = d.cmd[1]; L.pitch = d.cmd[0]; L.yaw = d.cmd[2]; L.heat = d.heat; L.wet = d.hull.water
      } else { d.ctl = { gas: L.gas, steer: L.steer, up: L.up, roll: 0, brake: L.brake, aim: null, driver: L.driver }; d.heat = L.heat; if (Math.abs(d.hull.water - L.wet) > 0.4) d.hull.fill(L.wet, r, sea) }
      if (S.hosting && d.helm) this.told(r, d.helm.k)
      d.demand(); if (this.signals && L.driver && d.wants.size) this.crew(d)
      if (!own || r.still >= 1.5) this.guess(d, dt, Math.hypot(m[0] - e[0], m[1] - e[1], m[2] - e[2]) < 90)
      if (d.jets.length) { if (!own) for (const j of d.jets) j.burn += clamp(j.want * this.got(j.k) - j.burn, -dt * 1.6, dt); if (this.signals) for (const j of d.jets) { if (!this.free && j.burn > 0.01) this.power.sip(j.k, (j.burn * dt) / GULP); const p = keyPos(j.k); this.signals.lit(p, S.world.get(...p), j.burn > (S.world.get(...p) & ON.dir ? 0.03 : 0.08)) } }
      if (this.signals) for (const t of d.tanks) { const s = d.sig(t.k), v = Math.round((s !== undefined ? clamp(s, 0, 1) : L.heat) * 100); if (this.signals.out(t.k) !== v) this.signals.give(t.k, v) }
      this.shopOf(d)
    }
    this.powerT += dt; if (this.powerT >= 0.05) { this.power.step(Math.min(0.25, this.powerT)); this.powerT = 0 }
    if (S.dust.length) { for (const z of S.dust) z.age += dt; if (S.dust[0].age >= S.dust[0].life) S.dust = S.dust.filter((z) => z.age < z.life) }
    S.ties.update(dt); S.loose.step(dt, S.drops, S.world); this.belts.step(dt); if (S.hosting) this.keepers.step(dt)
    if (this.signals) { for (const [k, t] of this.cranks) if (t <= dt) this.hand(k, false); else this.cranks.set(k, t - dt); this.pop(dt); this.signals.step(dt); this.shop!.step(dt); this.drafts.step(dt); this.hubs(dt); this.arms!.step(Math.min(dt, 0.25)); this.nukes!.step(Math.min(dt, 0.25)); this.hands!.step(Math.min(dt, 0.25)); this.scopes.step(dt); this.movers!.step(Math.min(dt, 0.1)) }
  }
  // ------------------------------------------------------------ autopilots
  autos = new Map<number, { p: Autopilot; steer: boolean; up: boolean; gas: boolean }>(); private autoSig = new Map<number, boolean>()
  /** Changes what an autopilot is told, and lets everybody know. */
  setAuto(r: Rig, a: Auto) { r.cfg = { ...r.cfg, auto: a }; this.s.send({ t: 'rig', op: 'cfg', id: r.id, cfg: { auto: a } }) }
  /** Switches it on or off. Without a route it keeps the course, the height and the speed of this moment. */
  switchAuto(r: Rig, on: boolean, o: Auto = {}) {
    const d = this.drive(r), a = { ...(r.cfg.auto as Auto | undefined), ...o }; d.scan(); if (!on) return this.setAuto(r, { ...a, on: false })
    if (a.route && !a.to?.length) a.route = false; if (a.route && !a.loop && (a.i ?? 0) >= a.to!.length - 1) a.i = 0; this.setAuto(r, Autopilot.now(d, a))
  }
  /** What the autopilot does, and what the driver's keys change about it. */
  private steers(r: Rig, d: Drive, a: Auto, dt: number): Ctl {
    let q = this.autos.get(r.id); if (!q) this.autos.set(r.id, (q = { p: new Autopilot(d, this.s.world, this.s.rigs, r.live.gas), steer: false, up: false, gas: false }))
    const u = d.ctl, c = q.p.step(a, dt, (i) => this.setAuto(r, { ...(r.cfg.auto as Auto), i })); if (!u.driver) return c
    if (d.kind === 'land' && u.brake > 0.5) { this.setAuto(r, { ...a, on: false }); return u }
    // While a key is held, the driver has it. What they let go of is what it keeps from then on.
    const steer = Math.abs(u.steer) > 0.08, up = Math.abs(u.up) > 0.05, gas = Math.abs(u.gas) > 0.05, head = Autopilot.heading(d), n: Auto = {}
    if (steer) { if (c.aim) c.aim = [-(head + u.steer * 0.8), c.aim[1]]; else c.steer = u.steer } else if (q.steer && !a.route) n.yaw = Math.round((head * 180) / Math.PI + 360) % 360
    if (up) { if (c.aim) c.aim = [c.aim[0], u.up * 0.28]; else c.up = u.up } else if (q.up) n.y = Math.round(r.middle()[1])
    if (gas) a.v = clamp((a.v ?? d.speed) + u.gas * 9 * dt, d.kind === 'air' ? 12 : 0, 45); else if (q.gas) n.v = Math.round(a.v ?? 0)
    q.steer = steer; q.up = up; q.gas = gas; if (Object.keys(n).length) this.setAuto(r, { ...a, ...n }); return c
  }
  /** The host: a signal at the helm switches it on and off. */
  private told(r: Rig, k: number) {
    const v = this.val(k + HELM.auto), on = v === undefined ? undefined : Math.abs(v) >= 0.5, was = this.autoSig.get(k); if (on === was) return
    if (on === undefined) this.autoSig.delete(k); else this.autoSig.set(k, on); if (on || was) this.switchAuto(r, !!on)
  }
  private hubT = 0
  /** Hubs that something makes turn are taken off the grid: wheels and propellers, windmills, and whatever hangs on a shaft. */
  private hubs(dt: number) {
    if ((this.hubT += dt) < 0.4) return; this.hubT = 0
    const M = this.movers!
    for (const k of this.finds.of('hub')) {
      if (M.moves(k)) continue
      const p = keyPos(k); if (!this.s.world.has(p[0], p[2]) || trackOf('hub', this.s.meta.get(k)?.cfg ?? {}).mode !== 'spin') continue
      const r = this.root(k), own = r ? this.isOwn(k) : false
      if (own ? r!.live.driver : Math.abs(M.drive(k) ?? 0) > 0.01) M.start(k)
    }
  }
  /** What a vehicle that somebody else moves looks like: wheels roll, flaps follow the stick. */
  private guess(d: Drive, dt: number, near: boolean) {
    const r = d.r, L = r.live, up = spin(r.O, [0, 1, 0]); d.speed = dot(r.v, spin(r.O, d.fwd))
    for (const f of d.flaps) { const s = d.sig(f.k), w = s ?? clamp(f.pitch * L.pitch + f.roll * L.roll + f.yaw * L.yaw, -1, 1); f.d += clamp(w - f.d, -dt * 5, dt * 5) }
    for (const w of d.wheels) {
      if (w.rail) { w.roll += (d.speed * dt) / w.R; if (near) { const s = follow(this.s.world, w.r.real(...w.p), w.line ?? null); w.line = s?.line ?? null; w.on = !!s; if (s) { const f = spin(r.O, d.fwd), g = f[0] * s.t[0] + f[2] * s.t[2] < 0 ? -1 : 1; w.angle = Math.atan2((f[2] * s.t[0] - f[0] * s.t[2]) * g, (f[0] * s.t[0] + f[2] * s.t[2]) * g) } } continue }
      const lim = Math.min(0.62, Math.atan((Math.max(2, d.size[2]) * 0.7 * 9) / Math.max(4, d.speed * d.speed)) + 0.015), want = L.steer * w.steers * (w.track ? 0 : lim); w.angle += clamp(want - w.angle, -dt * 2.6, dt * 2.6); w.roll += (d.speed * dt) / w.R
      if (near && up[1] > 0.35) { const at = w.r.real(...w.p), h = floorAt(this.s.world, at[0], at[1] + 0.4, at[2], w.R + 1.6), S0 = (0.2 + 0.14 * w.R) * (0.6 + clamp(Number(w.cfg.soft ?? 1), 0, 2) * 0.4), dist = h ? at[1] - h[0] - w.R : S0 + LIFT; w.on = dist < S0 + LIFT; w.ground = h ? h[1] : 0; w.drop += (clamp(dist, -0.6, S0 + LIFT) - w.drop) * Math.min(1, dt * 14) }
    }
    if (near) d.grounded = d.wheels.some((w) => w.on)
    const l = d.hull.total ? d.hull.level : -1e9; void l
  }
  /** Cells that a vehicle's machines want power for, besides its wheels and propellers. */
  private shopOf(d: Drive) { void d }

  // ------------------------------------------------------------ power
  private want(k: number, key: string): number {
    if (key === 'wheel' || key === 'hub' || key === 'rail_truck') { const r = this.root(k), d = r && this.drives.get(r.id); return d?.wants.get(k) ?? 0 }
    if (key === 'belt') return this.belts.loaded(k) ? NEEDS.belt : NEEDS.belt / 5
    const b = this.val(k + BUSY); return b ? (NEEDS[key] ?? 0) * Math.min(1, b / 100) : 0
  }
  private day() { const h = hourOf(this.s.env), s = Math.max(0, Math.sin(((h - 6) / 12.6) * Math.PI)); return Math.min(1, s * 1.5) * (this.s.env.weather === 'clear' ? 1 : 0.35) }
  /** Units a windmill or a water wheel gives. Larger ones give more, and those that stand high up in the open. */
  mill(k: number): number {
    if (this.signals?.stopped(k)) return 0 // held by its brake
    const now = performance.now(), had = this.mills.get(k); if (had && now - had.at < 3000) return had.v
    const p = keyPos(k), w = this.s.world, s = w.get(...p); let v = 0
    const r = this.root(k), role = this.s.meta.get(k)?.cfg?.role
    if (defOf(s).key === 'hub' && (!r || r.kind === 'part') && role !== 'aim' && trackOf('hub', this.s.meta.get(k)?.cfg ?? {}).mode === 'spin') {
      const axis = moverAxis(s), on = this.s.rigs.at(p[0], p[2]) ?? null, b = spunOn(w, this.s.meta, this.s.rigs, on, p, axis)
      if (b && b.cells.length > 2) {
        let wet = 0
        const mid = this.s.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5), R = Math.ceil(b.radius) + 1
        // Looked at in rings around the axle, so that it does not matter how the wheel stands right now.
        const n = axis.findIndex((q) => q !== 0), a = (n + 1) % 3, c = (n + 2) % 3, X = Math.floor(mid[0] + axis[0]), Y = Math.floor(mid[1] + axis[1]), Z = Math.floor(mid[2] + axis[2])
        if (n !== 1) for (let t = 0; t < Math.min(4, b.wide); t++) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { if (Math.hypot(i, j) > b.radius + 0.7) continue; const q: V3 = [X, Y, Z]; q[n] += Math.sign(axis[n]) * t; q[a] += i; q[c] += j; wet += stream(w, ...q) }
        if (wet > 0.3) v = Math.min(80, wet * b.radius * 1.1)
        else if (b.blades >= 3) {
          let open = 0; for (const t of [1, 2, 3, 4, 5, 6]) { const q: V3 = [Math.floor(mid[0] + axis[0] * (t + 1)), Math.floor(mid[1] + axis[1] * (t + 1)), Math.floor(mid[2] + axis[2] * (t + 1))]; if (!SOLID[w.get(...q)]) open++ }
          v = open >= 4 ? Math.min(80, b.blades * b.radius * 0.36 * clamp(0.8 + (mid[1] - 64) / 80, 0.7, 1.4)) : 0
        }
      }
    }
    this.mills.set(k, { at: now + Math.random() * 500, v }); return v
  }
  /** One piece of coal for a steam engine, from beside it or from anywhere on a small vehicle. */
  coal(k: number, _n?: PNet): string | null {
    const S = this.s, r = this.root(k), spots: V3[] = [], [x, y, z] = keyPos(k)
    for (const [i, j, l] of DIR6) spots.push([x + i, y + j, z + l])
    if (r) { let n = 0; const fam = S.rigs.family(r); for (const q of fam) n += S.rigs.of(q).n; if (n <= SMALL) for (const q of fam) { const c = S.rigs.of(q); for (let i = 0; i < c.n; i++) { const key = defOf(c.st[i]).key; if (key === 'chest' || key === 'chest2' || key === 'barrel') spots.push(c.pos(i)) } } }
    for (const p of spots) { const l = S.sim?.stock(...p); if (!l) continue; for (let i = 0; i < l.length; i++) { const e = l[i]; if (e && BURNS[e[0]]) { const id = e[0], q = l.slice(); q[i] = e[1] > 1 ? [e[0], e[1] - 1] : null; S.sim!.restock(...p, q); return id } } }
    return null
  }
  /** How full a container, a tank or a battery is, in percent. */
  fill(x: number, y: number, z: number): number {
    const s = this.s.world.get(x, y, z), key = defOf(s).key, m = this.s.meta.get(posKey(x, y, z))
    if (key === 'tank') return ((m?.tank?.[1] ?? 0) / TANK) * 100
    if (key === 'battery') return this.free ? 100 : ((m?.tank?.[1] ?? 0) / CHARGE) * 100
    if (m?.items) { const t = chestTwin(this.s.world.get, x, y, z), l = [...m.items, ...(t ? this.s.meta.get(posKey(...t))?.items ?? [] : [])]; return l.length ? (l.reduce((a, e) => a + (e ? Math.min(1, e[1] / 64) : 0), 0) / l.length) * 100 : 0 }
    return 0
  }
}
export { B, inYard, variantOf }
