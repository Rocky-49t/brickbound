import { FLUID, SOLID } from '../content/blocks'
import { norm, type V3 } from '../motion/math'
import { probe } from '../motion/ties'
import { fromCannon, isMine, readShell } from '../weapons/design'
import { ammoId, fitsTube, gunId, gunKind, pack, readAmmo, readGun, SPREAD, statsOf, unpack, type Gun, type Load, type Stats } from '../weapons/guns'
import { sound } from './audio'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { OFF, SLOTS } from './inventory'

const R = Math.random, RAD = 180 / Math.PI
/** Shells one can throw by hand. */
export const throwable = (id: string | undefined) => { const d = readShell(id); return !!d && d.size === 0 && d.drive === 'n' && !isMine(d) }

/** Shooting with what one holds: aiming, firing, how it kicks, and loading it again. */
export class Shooting {
  /** How far the gun is up at the eye, 0 to 1, and whether it should be. */
  up = 0; aiming = false
  /** What the hand shows: how hard it was just kicked back, and how far loading has come, or −1. */
  kicked = 0; load = -1
  private cool = 0; private busy: { t: number; span: number; id: string } | null = null
  private heat = 0; private back: [number, number] = [0, 0]; private rest = 0; private was = false; private click = 0; private id = ''; private quiet = 0; private aimT = 0; private led = 0
  constructor(private g: Game) {}
  /** The gun in hand. */
  get gun(): { d: Gun; s: Stats; slot: number; id: string } | null { const h = this.g.inv.held, d = readGun(h?.id); return d ? { d, s: statsOf(d), slot: this.g.inv.selected, id: h!.id } : null }
  /** Whether others see it held up. */
  get shown() { return this.aiming || this.quiet > 0 }
  /** How much slower one walks with it. */
  get pace() { const q = this.gun; return q ? q.s.pace * (this.up > 0.5 ? 0.62 : 1) : 1 }
  /** How much closer things look, and how much slower the mouse turns. */
  get zoom() { const q = this.gun; return q && !this.g.pilot.outside ? 1 + (q.s.zoom - 1) * this.eased : 1 }
  get scoped() { const q = this.gun; return !!q && q.s.zoom >= 4 && this.up > 0.86 }
  private get eased() { return this.up * this.up * (3 - 2 * this.up) }
  /** Rounds of the right kind in the bag. */
  private spare(q: { d: Gun; s: Stats }): { id: string; n: number } | null {
    const I = this.g.inv; for (let i = 0; i <= OFF; i++) { if (i >= SLOTS && i !== OFF) continue; const e = I.slots[i]; if (!e) continue; const d = q.d.act === 't' ? readShell(e.id) : null; if (d ? fitsTube(q.d, d) : readAmmo(e.id)?.cal === q.s.cal) return { id: e.id, n: I.count(e.id) } }
    return null
  }
  private mark(slot: number, n: number, load: Load) { const e = this.g.inv.slots[slot]; if (!e) return; const w = pack(n, load); if (w) e.w = w; else delete e.w; this.g.touched() }
  private get free() { return this.g.session.works.free }

  /** Raises it to the eye. */
  sight() { if (this.gun) this.aiming = true }
  reload() {
    const q = this.gun; if (!q || this.busy) return
    const h = unpack(this.g.inv.slots[q.slot]!.w), a = this.spare(q); if (q.d.act === 't' ? !!q.d.in : h.n >= q.s.most && (!a || readAmmo(a.id)!.load === h.load)) return
    if (!a && !this.free) { if (this.cool <= 0) { this.cool = 0.35; sound.fx('dry'); toast(q.d.act === 't' ? 'You have no rocket that fits' : `You have no ${NEED[q.s.cal!]} left`) } return }
    this.busy = { t: 0, span: q.s.load, id: q.id }; sound.fx('magout')
  }
  private loaded(q: { d: Gun; s: Stats; slot: number }) {
    const I = this.g.inv, a = this.spare(q), h = unpack(I.slots[q.slot]!.w)
    if (q.d.act === 't') { const id = a?.id ?? 'shell:' + (q.d.tube === 'w' ? 'mb.i.r.n' : 'lb.i.r.n'); if (a && !this.free) I.pay(a.id, 1); I.slots[q.slot] = { id: gunId({ ...q.d, in: id.slice(6) }), n: 1 }; I.changed(); return }
    const load = a ? readAmmo(a.id)!.load : h.n ? h.load : 's'; let n = h.n
    // Rounds of another kind come out first.
    if (n && load !== h.load) { if (!this.free) { const left = I.give(ammoId(q.s.cal!, h.load), n); if (left) this.g.throwItem(ammoId(q.s.cal!, h.load), left) } n = 0 }
    const want = q.s.each ? 1 : q.s.most - n, got = this.free ? want : Math.min(want, a?.n ?? 0); if (!this.free && got) I.pay(a!.id, got); this.mark(q.slot, n + got, load)
  }

  update(dt: number, on: boolean, fire: boolean, aim: boolean) {
    const g = this.g, P = g.p, q = this.gun; this.click = on && fire && !this.was ? 0.3 : Math.max(0, this.click - dt); this.cool = Math.max(0, this.cool - dt); this.kicked *= Math.exp(-dt * 13); this.heat = Math.max(0, this.heat - dt * (this.rest > 0.12 ? 3.2 : 0.4)); this.rest += dt; this.quiet = Math.max(0, this.quiet - dt)
    // What the kick did comes back by half once it is quiet.
    if (this.rest > 0.07) for (const i of [0, 1]) { const d = this.back[i] * Math.min(1, dt * 7); this.back[i] -= d; if (i) P.yaw -= d; else P.pitch = Math.max(-1.55, P.pitch - d) }
    if (!q || q.id !== this.id) { const same = q && this.id && readGun(this.id) && gunId({ ...q.d, in: undefined }) === gunId({ ...readGun(this.id)!, in: undefined }); this.id = q?.id ?? ''; if (!same) { this.busy = null; this.cool = Math.max(this.cool, 0.25); this.heat = this.click = 0; this.aiming = this.aiming && !!q && aim } }
    if (!aim || !on) this.aiming = false
    const raise = this.aiming && !this.busy ? 1 : 0; this.up += Math.max(-dt * 6, Math.min(dt / (q?.s.raise ?? 0.2), raise - this.up)); if (!q) this.up = 0
    this.load = this.busy ? this.busy.t / this.busy.span : -1
    if (!q) { this.was = fire; if (hud.gun) hud.gun = null; return }
    if (g.pilot.busy) { this.was = fire; if (hud.gun) hud.gun = null; return }
    if (this.busy) {
      const b = this.busy, h = unpack(g.inv.slots[q.slot]!.w); b.t += dt
      if (on && fire && !this.was && q.s.each && h.n) this.busy = null // a shot is worth more than another round
      else if (b.t >= b.span) { this.busy = null; this.loaded(q); sound.fx(q.s.each ? 'round' : 'magin'); const n = unpack(g.inv.slots[g.inv.selected]?.w).n; if (q.s.each && n < q.s.most && (this.free || this.spare(q))) this.busy = { t: 0, span: q.s.load, id: q.id }; else if (q.s.each || q.d.act === 'h') sound.fx('bolt'); this.cool = Math.max(this.cool, 0.12) }
    } else if (on && ((fire && q.s.auto) || this.click > 0) && this.cool <= 0) { this.click = 0; this.shoot(q) }
    this.was = fire
    // Whoever holds something that seeks looks for a target, and guides what follows the eye.
    const guide = readShell(q.d.in && 'shell:' + q.d.in)?.guide ?? 'n'; if (guide === 'a') this.led = 0; if (((guide !== 'n' && this.up > 0.4) || this.led > 0) && !g.pilot.busy && (this.aimT -= dt) <= 0) { this.aimT = 0.1; const s = this.line(), f = (n: number) => Math.round(n * 1000) / 1000; g.session.send({ t: 'aim', o: s.o.map(f), d: s.d.map(f), n: Math.round(s.n) }) } if (this.led > 0) this.led -= dt
    this.show(q)
  }
  /** Where one looks: from which place, which way, and how far away what is there is. */
  private line(): { o: V3; d: V3; n: number } {
    const g = this.g, c = g.r.camera, m = c.matrixWorld.elements, P = g.p, own = P.seat ? g.session.rigs.at(P.seat.x, P.seat.z) : null, from: V3 = [c.position.x, c.position.y, c.position.z], first = !g.view && !g.pilot.outside, d: V3 = first ? norm([-m[8], -m[9], -m[10]]) : [P.forward().x, P.forward().y, P.forward().z], eye: V3 = first ? from : [P.body.x, P.eye, P.body.z]
    const h = probe(g.session.world, g.session.rigs, eye, d, 300, (s) => !SOLID[s] && !FLUID[s], own && g.session.rigs.root(own)); return { o: eye, d, n: h ? h.dist : 0 }
  }
  /** How far a shot may stray right now, in degrees. */
  spread(q: { d: Gun; s: Stats }): number {
    const P = this.g.p, v = Math.min(1.6, P.speed / P.S / 4.5), air = !P.body.ground && !P.flying && !P.seat && !P.wet, still = P.crouch ? (q.d.extra === 'l' ? 0.4 : 0.72) : 1, k = this.eased
    return (q.s.hip * (1 - k) + q.s.aim * k) * (1 + v * (k > 0.5 ? 1.6 : 0.75)) * (air ? 2.4 : 1) * still + this.heat * (q.s.auto ? 0.16 : 0.1) * (k > 0.5 ? 0.6 : 1) * still
  }
  private shoot(q: { d: Gun; s: Stats; slot: number; id: string }) {
    const g = this.g, h = unpack(g.inv.slots[q.slot]!.w), rocket = q.d.act === 't'
    if (g.rules.weapons === 'off') { this.cool = 0.4; sound.fx('dry'); return toast('Weapons are turned off in this world') }
    if (rocket ? !q.d.in : !h.n) { if (this.free || this.spare(q)) return this.reload(); this.cool = 0.35; sound.fx('dry'); return this.reload() }
    const l = this.line(), P = g.p, f = (n: number) => Math.round(n * 10000) / 10000, w = Math.round(this.spread(q) * 100) / 100, seed = (R() * 2 ** 30) | 0, steady = (P.crouch ? (q.d.extra === 'l' ? 0.45 : 0.8) : 1) * (1 - 0.2 * this.eased)
    g.session.send({ t: 'fire', g: q.id, l: h.load, o: l.o.map(f), d: l.d.map(f), s: seed, w }); this.cool = 1 / q.s.rate; this.rest = 0; this.quiet = 1.2
    if (rocket) { g.inv.slots[q.slot] = { id: gunId({ ...q.d, in: undefined }), n: 1 }; g.inv.changed(); this.led = 9 } else { this.mark(q.slot, h.n - 1, h.load); g.arms.shot({ x: l.o[0], y: l.o[1], z: l.o[2], d: l.d, c: q.s.cal!, l: h.load, n: q.s.shots, w: q.s.shots > 1 ? Math.max(SPREAD, w) : w, v: q.s.speed, s: seed, q: q.d.extra === 's' }, g.hand.muzzle(), true) }
    const kick = (q.s.kick * steady) / RAD, up = kick * (0.8 + R() * 0.4), side = kick * (R() - 0.5) * 0.7; P.pitch = Math.min(1.55, P.pitch + up); P.yaw += side; this.back[0] += up * 0.5; this.back[1] += side * 0.5
    this.heat = Math.min(8, this.heat + 1); this.kicked = Math.min(1.6, this.kicked * 0.5 + 0.35 + q.s.kick * 0.22); if (!g.settings.reducedMotion) g.shake = Math.max(g.shake, Math.min(0.7, 0.1 + q.s.kick * 0.13))
    if (q.d.act === 'h' || q.d.act === 's') setTimeout(() => { if (this.g.inv.held?.id === q.id) sound.fx('bolt') }, 260)
  }
  private told = ''
  private show(q: { d: Gun; s: Stats; slot: number }) {
    const u = unpack(this.g.inv.slots[q.slot]?.w), a = this.spare(q), wide = q.s.shots > 1 ? Math.max(SPREAD, this.spread(q)) : this.spread(q), tan = Math.tan(this.g.r.camera.fov / 2 / RAD), gap = Math.round((Math.tan(wide / RAD) / tan) * innerHeight * 0.5)
    const v = { n: q.d.act === 't' ? (q.d.in ? 1 : 0) : u.n, most: q.s.most, left: this.free ? -1 : a?.n ?? 0, load: u.n ? u.load : a && q.d.act !== 't' ? readAmmo(a.id)!.load : 's', busy: Math.round(Math.max(0, this.load) * 50) / 50, gap: Math.min(200, gap), aim: this.up > 0.6, scope: this.scoped ? q.s.zoom : 0, name: q.d.name || gunKind(q.d), item: q.d.act === 't' ? (q.d.in ? 'shell:' + q.d.in : '') : ammoId(q.s.cal!, u.n ? u.load : 's') }, t = JSON.stringify(v)
    if (t !== this.told || !hud.gun) { this.told = t; hud.gun = v }
  }
  /** Throws a light shell as one throws a stone. */
  lob(slot: number): boolean {
    const g = this.g, e = g.inv.slots[slot], d = readShell(e?.id); if (!e || !d || !throwable(e.id) || !fromCannon(d)) return false; if (g.rules.weapons === 'off') { toast('Weapons are turned off in this world'); return true }
    const f = g.p.forward(), b = g.p.body, r = (n: number) => Math.round(n * 100) / 100; g.session.send({ t: 'lob', id: e.id, o: [b.x + f.x * 0.5, g.p.eye - 0.1 + f.y * 0.5, b.z + f.z * 0.5].map(r), v: [f.x * 19 + b.vx, f.y * 19 + 3.5, f.z * 19 + b.vz].map(r) }); if (g.mode === 'survival') g.inv.use(slot); sound.fx('throw'); g.swing(); return true
  }
}
const NEED = ['light rounds', 'medium rounds', 'heavy rounds', 'buckshot']
