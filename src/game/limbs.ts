import { keyPos } from '../engine/world'
import { REST, HAND } from '../factory/arm'
import { useOf } from '../factory/uses'
import { about, add, cross, dot, len, mul, norm, NOTURN, qmul, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { gunId, readGun } from '../weapons/guns'
import { BUSY } from '../works/works'
import { sound } from './audio'
import type { Freight } from './freight'
import { basis, upTo } from './gadgets'
import type { Game } from './game'

const SEEN = 60, Y: V3 = [0, 1, 0], SHOULDER = 0.68
interface Limb { /** Around, out and up from the shoulder. */ yaw: number; far: number; up: number; see: number; kick: number; goal: V3 | null }
/** Draws mechanical arms: a turning base, two segments that slide out as far as they have to, and whatever they hold. */
export class Limbs {
  private near: { k: number; r: Rig | null; d: number }[] = []; private t = 0; private clock = 0
  private list = new Map<number, Limb>()
  constructor(private g: Game, private f: Freight) {}
  update(dt: number) {
    const g = this.g, W = g.session.works, R = g.session.rigs, cam = g.r.camera.position; this.clock += dt
    if ((this.t -= dt) <= 0) {
      this.t = 0.5; this.near = []
      for (const k of W.finds.of('arm')) { const p = keyPos(k), r = R.at(p[0], p[2]) ?? null, q = R.real(p[0] + 0.5, p[1] + 1, p[2] + 0.5), d = Math.hypot(q[0] - cam.x, q[1] - cam.y, q[2] - cam.z); if (d < SEEN) this.near.push({ k, r, d }) }
      for (const k of this.list.keys()) if (!this.near.some((n) => n.k === k)) this.list.delete(k)
    }
    for (const { k, r, d } of this.near) this.one(k, r, d, dt)
  }
  private one(k: number, r: Rig | null, away: number, dt: number) {
    const g = this.g, W = g.session.works, p = keyPos(k), view = r && g.r.bodies.views.get(r.id); if (r && !view?.group.visible) return
    const items = g.session.meta.get(k)?.items, id = items?.[0]?.[0] ?? '', load = id ? '' : items?.slice(1, HAND).find((e) => e)?.[0] ?? '', use = useOf(id), pose = W.poses.get(k), to = pose?.p ?? REST(p), S: V3 = [p[0] + 0.5, p[1] + SHOULDER, p[2] + 0.5]
    const lit: [number, number] = view ? [view.light.x, view.light.y] : g.lightAt(p[0] + 0.5, p[1] + 1.2, p[2] + 0.5), rq = r ? r.O : NOTURN, real = (q: V3): V3 => (r ? r.real(...q) : q), G = g.gadgets
    // It swings around its base rather than through it.
    const o = sub(to, S), goal = [Math.atan2(o[0], o[2]), Math.max(0.35, Math.hypot(o[0], o[2])), o[1]]; let e = this.list.get(k); if (!e) this.list.set(k, (e = { yaw: goal[0], far: goal[1], up: goal[2], see: 0, kick: 0, goal: null }))
    if (pose && e.goal !== pose.p) { if (e.goal && away < 22 && !(use === 'gun' || use === 'bow')) sound.fx('servo', this.at(real(S)), 0.5); if (use === 'gun') e.kick = 1; e.goal = pose.p }
    const share = Math.max(0.15, W.power.share(k)), m = 1 - Math.exp(-dt * 9 * share); let a = goal[0] - e.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); e.yaw += a * m; e.far += (goal[1] - e.far) * m; e.up += (goal[2] - e.up) * m; e.kick *= Math.exp(-dt * 12)
    const flat: V3 = [Math.sin(e.yaw), 0, Math.cos(e.yaw)], side = cross(flat, Y); let tip = add(S, [flat[0] * e.far, e.up, flat[2] * e.far])
    // The hand points down at what it works on, or straight at what it shoots.
    const aims = !!pose?.see; e.see += ((aims ? 1 : 0) - e.see) * m; const out = norm(sub(tip, S)), down = norm(add(mul(out, 0.55), [0, e.up > 1.6 ? 0.8 : -0.9, 0])), line = aims ? norm(sub(pose!.see!, tip)) : out, h = norm(add(mul(down, 1 - e.see), mul(line, e.see)))
    const there = Math.abs(a) < 0.08 && Math.abs(goal[1] - e.far) < 0.12; if (there && !aims && id && (W.val(k + BUSY) ?? 0) > 0) tip = add(tip, mul(h, Math.sin(this.clock * 15) * 0.07)); if (e.kick > 0.02) tip = add(tip, mul(h, -e.kick * 0.1))
    const hand = id ? 0.62 : load ? 0.52 : 0.4, wrist = add(tip, mul(h, -hand)), v = sub(wrist, S), d = Math.max(0.05, len(v)), L = Math.max(1, d * 0.5 + 0.14), n = mul(v, 1 / d); let up = cross(side, n); if (dot(up, Y) < 0) up = mul(up, -1); up = Math.abs(n[1]) > 0.97 ? mul(flat, -1) : norm(up)
    const elbow = add(add(S, mul(v, 0.5)), mul(up, Math.sqrt(Math.max(0, L * L - d * d * 0.25)))), turned = qmul(rq, about(Y, e.yaw))
    G.show('turret', real([S[0], p[1] + 7 / 16, S[2]]), turned, lit)
    for (const [A, B, w] of [[S, elbow, 1], [elbow, wrist, 0.8]] as [V3, V3, number][]) { const dir = norm(sub(B, A)), q = qmul(rq, basis(side, dir, cross(dir, side))); G.show('sleeve', real(A), q, lit, w, 1, w); G.show('bar', real(A), q, lit, w * 0.95, L, w * 0.95) }
    G.show('knuckle', real(S), turned, lit); G.show('knuckle', real(elbow), turned, lit, 0.85); G.show('knuckle', real(wrist), turned, lit, 0.6)
    const q = qmul(rq, upTo(h)); G.show(id ? 'grip' : 'fingers', real(wrist), qmul(rq, basis(side, h, cross(h, side))), lit)
    if (!id && !load) return
    if (use === 'gun') { const gun = readGun(id)!, top = norm(cross(side, h)), T = dot(top, Y) < 0 ? mul(top, -1) : top; G.show(gunId({ ...gun, name: undefined }), real(add(wrist, mul(h, 0.12))), qmul(rq, basis(cross(h, T), T, h)), lit); return }
    // Tools are held by the handle, which is at the lower left of their picture.
    if (id && use !== 'food') this.f.show(id, real(add(wrist, mul(h, 0.42))), qmul(qmul(rq, basis(cross(h, side), h, mul(side, -1))), about([0, 0, 1], Math.PI / 4)), 0.8, lit)
    else this.f.show(load || id, real(add(wrist, mul(h, 0.34))), this.f.flat(load || id) ? qmul(rq, about(Y, e.yaw)) : q, this.f.flat(load || id) ? 0.5 : 0.32, lit)
  }
  private at(p: V3) { return { x: p[0], y: p[1], z: p[2] } }
}
