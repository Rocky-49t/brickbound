import * as THREE from 'three'
import { defOf, DIR6, FLUID, ROT_DIR, SOLID } from '../content/blocks'
import { keyPos, posKey } from '../engine/world'
import type { Auto } from '../motion/autopilot'
import { REST } from '../motion/drive'
import { len, spin, yawOf } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { probe } from '../motion/ties'
import { PULL } from '../weapons/barrel'
import { KEYS } from '../works/signals'
import type { Game } from './game'
import { above } from './grapple'
import { hud, toast } from './hud.svelte'
import { sound } from './audio'
import { keyName, type Action } from './settings'

/** What a seat's panel shows. */
export interface Panel {
  name: string; kind: 'land' | 'water' | 'air' | 'heli' | 'ship' | 'none'; lead: boolean; view: number
  speed: number; climb: number; height: number; heading: number
  /** How far the lever or the pedal is, −1 to 1. */
  gas: number
  /** In percent, or null where nothing runs out. */
  fuel: number | null
  /** Share of the power it wants that arrives. */
  power: number
  /** Water aboard, in percent of what fits inside. */
  wet: number
  /** How far its top is under water, and how full the ballast tanks are, in percent. Only where it has some. */
  deep: number | null; ballast: number
  /** What the autopilot is doing, or nothing. */
  auto: string
  /** Blocks lost since it was launched, in percent. */
  worn: number
}
/** What one sees around the picture of a camera. */
export interface Lookout { name: string; zoom: number; heading: number; pitch: number; /** Blocks to what is in the middle, 0 for the sky. */ far: number; /** Where a bomb let go now would fall, on the screen. */ drop: [number, number] | null; keys: string }
const LOOKS = ['From the seat', 'From behind', 'Look around']

/** The local player in a seat: takes keys to the helm, and the camera to where one sees something. */
export class Pilot {
  /** 0 from the seat, 1 behind, 2 behind and free to look around. */
  view = 0
  /** The seat I am in, 0 for none. */
  at = 0
  /** The camera I look through, 0 for none, and how closely. */
  through = 0; private lens = 1
  private lever = 0
  private mask = 0
  private zoom = 1
  private aim: [number, number] = [0, 0]
  /** Heading and height the camera has caught up with. */
  private turn = 0; private y = 0; private eased = false
  private liked = 1
  constructor(private g: Game) {}
  private get s() { return this.g.session }
  /** The vehicle my seat is on. */
  /** Where one is being carried, and how fast. */
  get going(): [number, number] { const r = this.rig ?? this.g.p.deck; return r ? [r.v[0], r.v[2]] : [0, 0] }
  get rig(): Rig | null { if (!this.at) return null; const p = keyPos(this.at), r = this.s.rigs.at(p[0], p[2]); return r ? this.s.rigs.root(r) : null }
  /** Do my keys steer? */
  get leads() { const r = this.rig; return !!r && r.kind !== 'part' && r.owner === this.s.pid && !r.towed }
  /** Whether I look at the vehicle from outside. */
  get outside() { return !!this.through || this.at > 0 && this.view > 0 && !!this.rig }

  sit(x: number, y: number, z: number) { const p = this.g.p; if (p.ride) this.g.dismount(); this.s.send({ t: 'sit', x, y, z }) }
  leave() { this.again = 0; if (this.at || this.g.p.seat) { this.s.send({ t: 'stand' }); if (!this.s.seats.has(this.s.pid)) this.heard() } }
  /** The seat to have back once the room has moved to another computer. */
  private again = 0
  moved(s: string) { if (s === 'moving') this.again = this.at; else if (s === 'live' && this.again) { this.mask = 0; this.ask(0) } }
  private ask(n: number) {
    if (!this.again || this.s.state !== 'live') return
    if (this.s.seats.get(this.s.pid) === this.again || n > 7) { this.again = 0; return this.heard() }
    const [x, y, z] = keyPos(this.again); this.s.send({ t: 'sit', x, y, z }); setTimeout(() => this.ask(n + 1), 450)
  }
  /** Something hit something. */
  crashed(m: { id: number; v: number; x: number; y: number; z: number }) {
    const b = this.g.p.body, own = this.rig, d = Math.hypot(m.x - b.x, m.y - b.y, m.z - b.z), aboard = own?.id === m.id || (this.g.p.deck && this.s.rigs.root(this.g.p.deck).id === m.id)
    sound.fx('crash', aboard ? undefined : m, Math.min(1.4, 0.3 + m.v / 22)); if (m.v > 6) this.g.parts.emit(m.x, m.y, m.z, [255, 205, 130], Math.min(26, Math.round(m.v)), 0.3, 3 + m.v * 0.12, 0.05, 1)
    this.g.shake = Math.max(this.g.shake, aboard ? Math.min(1.6, m.v / 11) : Math.min(0.7, m.v / 14) * Math.max(0, 1 - d / 30))
    if (aboard && m.v > 14) this.g.survive.landed(3 + (m.v - 13) * 0.75, 'crash')
  }
  /** The host said who sits where. */
  heard(thrown = false) {
    const k = this.s.seats.get(this.s.pid) ?? 0, P = this.g.p, was = this.at
    if (k === was || (!k && this.again)) return
    this.at = k
    if (!k) {
      const q = this.s.rigs.at(...this.cell(was)), r = q && this.s.rigs.root(q), out = thrown || (r && this.s.meta.get(was)?.cfg?.role === 'eject' && !r.still && len(r.v) > 4), v = r ? r.v : [0, 0, 0]
      this.rest(); if (P.seat) { if (out) { const a = above(this.g, was); P.seat = null; P.fit(); P.put(...a); this.g.grapple.fling([v[0], Math.max(0, v[1]) + 26 * P.S, v[2]]) } else P.rise() }
      hud.drive = null; return
    }
    const [x, y, z] = keyPos(k), f = DIR6[ROT_DIR[this.s.world.get(x, y, z) & 3]], yaw = Math.atan2(-f[0], -f[2])
    P.seat = { x, y, z, yaw }; P.rest = 0
    if (was) return
    const r = this.rig, key = (a: Action) => keyName(this.g.settings.keys[a])
    const own = this.s.rigs.at(x, z); P.yaw = yaw + (own ? yawOf(own.O) : 0); P.pitch = 0; this.lever = 0; this.zoom = 1; this.eased = false; this.aim = [P.yaw, 0]
    toast(`Press ${key('swap')} to get up${r ? `, ${key('camera')} to change the view` : ''}`)
    // Whoever drives sees the vehicle first; passengers look out of the window.
    this.view = 0; setTimeout(() => { if (this.at === this.s.seats.get(this.s.pid) && this.leads) this.look(this.liked) }, 60)
  }
  private rest() { this.peer(0); Object.assign(this.s.ctl, REST); if (this.mask) { this.mask = 0; this.s.send({ t: 'keys', m: 0 }) } this.view = 0 }
  private look(v: number) { this.view = v; this.eased = false; const P = this.g.p; if (v && P.pitch === 0) P.pitch = -0.16 }
  /** Another way to look. False when nobody sits. */
  cycle(): boolean {
    if (!this.rig) { if (!this.through) return false; this.peer(0); return true }
    // After the usual views come the cameras aboard.
    const l = this.cams(), i = l.indexOf(this.through); if (this.through ? i + 1 < l.length : this.view === 2 && l.length) { this.peer(l[i + 1]); return true } if (this.through) { this.peer(0); this.view = 2 }
    this.look((this.view + 1) % 3); if (this.leads) this.liked = this.view; toast(LOOKS[this.view]); return true }
  /** Cameras on the vehicle I sit in. */
  private cams(): number[] { const r = this.rig, l: number[] = []; if (r) for (const q of this.s.rigs.family(r)) { const c = this.s.rigs.of(q); for (const i of c.list('camera')) l.push(posKey(...c.pos(i))) } return l.sort((a, b) => a - b) }
  /** Looks through a camera, or no longer. */
  peer(k: number) {
    if (k === this.through) return; const P = this.g.p; this.through = k; this.s.send({ t: 'peer', k }); if (!k) { hud.lookout = null; return }
    this.lens = this.g.screens.zoom(k); if (this.cfg(k).free && !(this.leads && this.rig && this.s.works.drive(this.rig).kind === 'air')) { const d = this.g.screens.eye(k).d; if (Math.abs(d[1]) < 0.9) P.yaw = Math.atan2(-d[0], -d[2]); P.pitch = Math.asin(Math.max(-1, Math.min(1, d[1]))) }
  }
  private cfg(k: number) { return this.s.meta.get(k)?.cfg ?? {} }
  /** The picture's frame: a name, a heading, how far away things are, and where a bomb would go. */
  private frame() {
    const g = this.g, k = this.through; if (!k) return; if (defOf(this.s.world.get(...keyPos(k))).key !== 'camera') return this.peer(0)
    const v = g.r.camera.getWorldDirection(W), c = g.r.camera.position, l = this.cams(), i = l.indexOf(k), r = this.rig, own = this.s.rigs.at(...this.cell(k)) ?? null, h = probe(this.s.world, this.s.rigs, [c.x, c.y, c.z], [v.x, v.y, v.z], 420, (s) => !SOLID[s] && !FLUID[s], own && this.s.rigs.root(own)), key = (a: Action) => keyName(g.settings.keys[a])
    hud.lookout = { name: String(this.cfg(k).label ?? '') || (i >= 0 && l.length > 1 ? `Camera ${i + 1}` : 'Camera'), zoom: this.lens, heading: ((Math.atan2(v.x, -v.z) * 180) / Math.PI + 360) % 360, pitch: (Math.asin(Math.max(-1, Math.min(1, v.y))) * 180) / Math.PI, far: h ? h.dist : 0, drop: r ? this.falls(r) : null, keys: `${key(this.at ? 'camera' : 'swap')} to ${this.at && i + 1 < l.length ? 'go on' : 'stop'}` }
  }
  private fell = { t: 0, p: null as [number, number, number] | null }
  /** Where a bomb would land that is let go now, if there are any aboard. */
  private falls(r: Rig): [number, number] | null {
    const f = this.fell, now = performance.now()
    if (now - f.t > 60) {
      f.t = now; f.p = null; let has = false; for (const q of this.s.rigs.family(r)) if (this.s.rigs.of(q).list('hardpoint').length) has = true
      const d = this.s.works.drive(r); if (has && !d.grounded && !d.afloat) { const p = r.middle(), v = [...r.v]; for (let i = 0; i < 300; i++) { v[1] -= PULL * 0.04; const n: [number, number, number] = [p[0] + v[0] * 0.04, p[1] + v[1] * 0.04, p[2] + v[2] * 0.04], s = this.s.world.get(Math.floor(n[0]), Math.floor(n[1]), Math.floor(n[2])); if (SOLID[s] || FLUID[s]) { f.p = n; break } p[0] = n[0]; p[1] = n[1]; p[2] = n[2]; if (n[1] < 0) break } }
    }
    if (!f.p) return null; const q = this.g.onScreen(...f.p); return q ? [q[0], q[1]] : null
  }
  /** Nearer or farther. False when the wheel is free for something else. */
  wheel(d: number): boolean { if (this.through) { this.lens = Math.max(1, Math.min(8, this.lens / 1.16 ** d)); return true } if (!this.outside) return false; this.zoom = Math.max(0.45, Math.min(2.6, this.zoom * 1.12 ** d)); return true }
  /** Do clicks belong to the vehicle? */
  /** In a gunner's seat, looking closely. */
  /** How much larger than usual things look. */
  get close() { return this.through ? this.lens : 1 }
  get peers() { return !this.through && this.at > 0 && !this.leads && this.role === 'gunner' && this.g.buttons[1] && hud.screen === 'none' }
  get busy() { return this.leads || (this.at > 0 && this.role === 'gunner') }
  private cell(k: number): [number, number] { const p = keyPos(k); return [p[0], p[2]] }
  private get role() { return String(this.s.meta.get(this.at)?.cfg?.role ?? '') }

  /** What turns my view along: not the mounts that turn because I look somewhere. */
  private base(): Rig | null {
    const R = this.s.rigs; let b = R.at(...this.cell(this.at)) ?? null
    for (let q = b; q && q.at;) { const up: Rig | null = q.parent ? R.get(q.parent) ?? null : null; if (this.s.meta.get(q.at)?.cfg?.mode === 'aim') b = up; q = up }
    return b
  }
  /** Where I look from, which way, and how far away what I see is, 0 for the sky. Weapons are aimed there. */
  sight(): { o: [number, number, number]; d: [number, number, number]; n: number } | null {
    if (!this.at) return null
    const c = this.g.r.camera, v = c.getWorldDirection(W), o: [number, number, number] = [c.position.x, c.position.y, c.position.z], d: [number, number, number] = [v.x, v.y, v.z], p = keyPos(this.at), r = this.s.rigs.at(p[0], p[2]), h = probe(this.s.world, this.s.rigs, o, d, 420, (s) => !SOLID[s] && !FLUID[s], r && this.s.rigs.root(r))
    return { o, d, n: h ? h.dist : 0 }
  }

  /** Before anything moves: what the keys say. */
  update(dt: number) {
    const g = this.g, P = g.p, s = this.s, C = s.ctl
    if (!this.at) return
    if (!P.seat || g.editing || g.survive.dead) { P.seat = null; this.at = 0; this.rest(); hud.drive = null; s.send({ t: 'stand' }); return }
    if (defOf(s.world.get(P.seat.x, P.seat.y, P.seat.z)).key !== 'seat' && s.world.has(P.seat.x, P.seat.z)) { const k = s.seats.get(s.pid); if (k === this.at) { this.leave(); return } }
    const on = hud.screen === 'none' && !hud.loading, K = g.settings.keys, down = (a: Action) => on && g.keys.has(K[a]), lead = this.leads, r = this.rig
    P.seat.base = this.base()
    let m = 0
    KEYS.forEach((k, i) => { if (on && (k === 'w' ? down('forward') : k === 's' ? down('back') : k === 'a' ? down('left') : k === 'd' ? down('right') : k === 'up' ? down('jump') : k === 'down' ? down('crouch') : k === 'fire' ? g.buttons[0] : k === 'aim' ? g.buttons[1] : g.keys.has('Digit' + k))) m |= 1 << i })
    if (m !== this.mask) { this.mask = m; s.send({ t: 'keys', m }) }
    if (!lead || !r) { if (C.driver) Object.assign(C, REST); P.seat.loose = this.view === 2; return }
    const d = s.works.drive(r), kind = d.kind, w = +down('forward') - +down('back'), a = +down('right') - +down('left'), up = +down('jump') - +down('crouch'), plane = kind === 'air', heli = kind === 'heli', fly = (plane || heli) && !d.grounded && !d.afloat
    C.driver = true
    if (plane) { this.lever = Math.max(0, Math.min(1, this.lever + (w > 0 ? 0.65 : w < 0 ? -0.9 : 0) * dt)); C.gas = this.lever } else { this.lever = 0; C.gas = w }
    const auto = !!(r.cfg.auto as Auto | undefined)?.on; if (auto) { this.lever = Math.max(0, r.live.gas); C.gas = w }
    // The wheel turns a little faster back than away, like a real one that is let go.
    const k = dt * (a ? (kind === 'land' ? 3.4 : 2.6) : 5); C.steer += Math.max(-k, Math.min(k, a - C.steer))
    C.roll = plane || heli ? C.steer : 0; C.up = (plane && !auto) || kind === 'land' ? 0 : up
    C.brake = kind === 'land' ? (up ? 1 : 0) : plane && !fly ? (down('jump') || (w < 0 && !this.lever) ? 1 : 0) : 0
    P.seat.loose = this.view === 2 || fly
    if (this.view !== 2) this.aim = [P.yaw, P.pitch]
    C.aim = !auto && (plane || (heli && fly)) ? this.aim : null; if (auto && plane) C.brake = 0
  }

  /** Places the camera. False when it is up to the game. */
  camera(cam: THREE.PerspectiveCamera, dt: number): boolean {
    const P = this.g.p, q = P.seat, r = this.rig, calm = this.g.settings.reducedMotion
    if (this.through) { const e = this.g.screens.eye(this.through); cam.position.set(...e.p); if (this.cfg(this.through).free) cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ'); else cam.quaternion.set(...e.q); return true }
    if (!q || !r) return false
    const S = P.S
    if (this.view === 0) {
      const own = this.s.rigs.at(q.x, q.z) ?? r, e = own.real(q.x + 0.5, q.y + 0.36 + P.eyeY, q.z + 0.5); cam.position.set(...e)
      if (calm) cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ')
      else if (q.loose) { const f = P.forward(), u = spin(own.O, [0, 1, 0]); cam.up.set(...u); cam.lookAt(e[0] + f.x, e[1] + f.y, e[2] + f.z); cam.up.set(0, 1, 0) }
      else cam.quaternion.set(...own.O).multiply(Q.setFromEuler(E.set(P.pitch, P.yaw - yawOf(own.O), 0, 'YXZ')))
      return true
    }
    const h = yawOf(r.O), m = r.middle(), lag = q.loose || calm ? 0 : Math.atan2(Math.sin(h - this.turn), Math.cos(h - this.turn))
    if (!this.eased) { this.eased = true; this.turn = h; this.y = m[1] }
    this.turn += Math.atan2(Math.sin(h - this.turn), Math.cos(h - this.turn)) * Math.min(1, dt * 5)
    const lift = r.v[1] * dt; this.y += lift + (m[1] - this.y - lift) * Math.min(1, dt * 9); this.y = Math.max(m[1] - 1.2, Math.min(m[1] + 1.2, this.y))
    const R = Math.max(2.4, r.radius), far = (R * 1.45 + 3.2 * S) * this.zoom, yaw = P.yaw - lag, c = Math.cos(P.pitch), f: [number, number, number] = [-Math.sin(yaw) * c, Math.sin(P.pitch), -Math.cos(yaw) * c]
    const top = Math.min(r.box[4] - r.box[1], R) * 0.32 + 0.6 * S, o: [number, number, number] = [m[0], this.y + top, m[2]], back: [number, number, number] = [-f[0], -f[1], -f[2]]
    const hit = this.g.motion.aim(o, back, far + 0.4, (s) => !defOf(s).solid, r), d = Math.max(0.5, Math.min(far, (hit ? hit.dist : far + 0.4) - 0.4))
    cam.position.set(o[0] + back[0] * d, o[1] + back[1] * d, o[2] + back[2] * d); cam.rotation.set(P.pitch, yaw, 0, 'YXZ')
    return true
  }

  /** Autopilot on or off. */
  auto() {
    const r = this.rig, W = this.s.works; if (!r || !this.leads) return; const a = r.cfg.auto as Auto | undefined, kind = W.drive(r).kind; if (kind === 'none') return toast('This has nothing to drive it')
    if (a?.on) { this.lever = Math.max(0, r.live.gas); const P = this.g.p, d = W.drive(r); if (kind === 'air') { const f = spin(r.O, d.fwd); P.yaw = Math.atan2(-f[0], -f[2]); P.pitch = Math.asin(Math.max(-1, Math.min(1, f[1]))) } W.switchAuto(r, false); toast('Autopilot off') }
    else { W.switchAuto(r, true); toast('Autopilot on. ' + this.autoText(r)) }
    sound.ui('click')
  }
  private autoText(r: Rig) {
    const a = r.cfg.auto as Auto | undefined; if (!a?.on) return ''; const s = this.s.works.autos.get(r.id)?.p.snag, n = a.to?.length ?? 0
    return s === 'wall' ? 'Something is in the way' : s === 'drop' ? 'It stops here' : s === 'land' ? 'Waits for the land' : s === 'there' ? (this.s.works.drive(r).kind === 'air' ? 'Circles here' : 'It is there') : a.route && n ? `To place ${(a.i ?? 0) + 1} of ${n}` : `Course ${a.yaw ?? 0}°${a.y !== undefined ? `, height ${a.y}` : ''}`
  }
  private tick = 0
  /** The panel, and the mark that shows where a plane's nose points. */
  panel(dt: number) {
    this.frame()
    const r = this.rig
    if (!r || r.kind === 'part') { if (hud.drive) hud.drive = null; hud.nose = null; return }
    const d = this.s.works.drive(r)
    if (this.leads && d.kind === 'air') { const m = r.middle(), f = spin(r.O, d.fwd), p = this.g.onScreen(m[0] + f[0] * 220, m[1] + f[1] * 220, m[2] + f[2] * 220); hud.nose = p ? [p[0], p[1]] : null } else hud.nose = null
    if ((this.tick -= dt) > 0) return; this.tick = 0.1
    const f = spin(r.O, d.fwd), cap = d.hull.rooms.reduce((a, q) => a + q.cells.length / 3, 0), whole = Number(r.cfg.whole ?? 0), n = this.s.rigs.family(r).reduce((a, q) => a + q.count, 0), wants = [...d.wants.keys()]
    hud.drive = {
      name: r.name ?? '', kind: d.kind, lead: this.leads, view: this.view, speed: len(r.v), climb: r.v[1], height: r.middle()[1], heading: ((Math.atan2(f[0], -f[2]) * 180) / Math.PI + 360) % 360,
      gas: r.live.gas, fuel: this.s.works.fuel(r), power: wants.length + d.jets.length ? (wants.reduce((a, k) => a + d.got(k), 0) + d.jets.reduce((a, j) => a + d.got(j.k), 0)) / (wants.length + d.jets.length) : 1, wet: cap ? Math.min(100, (r.live.wet / cap) * 100) : 0, worn: whole ? Math.max(0, Math.round((1 - n / whole) * 100)) : 0,
      auto: this.autoText(r), deep: d.tanks.length ? d.deep : null, ballast: d.tanks.length ? r.live.heat * 100 : 0,
    }
  }
  /** Where the hand is on a seat's cell, for a click on it. */
  static key(h: { x: number; y: number; z: number }) { return posKey(h.x, h.y, h.z) }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler(), W = new THREE.Vector3()
