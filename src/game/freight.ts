import * as THREE from 'three'
import type { Renderer } from '../engine/render/renderer'
import { DIR6 } from '../content/blocks'
import { keyPos } from '../engine/world'
import { DECK } from '../factory/belts'
import { about, add, NOTURN, qmul, spin, type Quat, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { itemMesh } from './fx'
import { Many } from './gadgets'
import { Limbs } from './limbs'
import type { Game } from './game'

const FAR = 44, MOST = 320, Y: V3 = [0, 1, 0], FLAT = about([1, 0, 0], -Math.PI / 2)
/** Which way +z is turned to look along each of DIR6. */
const TURN: Quat[] = DIR6.map((d) => about(Y, Math.atan2(d[0], d[2]))), LEAN = [NOTURN, about([1, 0, 0], -Math.PI / 4), about([1, 0, 0], Math.PI / 4)]
interface Model { parts: { many: Many; at: V3; k: number }[]; flat: boolean; size: number }
/** Draws what lies on belts, many of a kind at once, and the ribs that show how a belt runs. */
export class Freight {
  private group = new THREE.Group(); private models = new Map<string, Model | null>()
  private near: { k: number; r: Rig | null }[] = []; private t = 0
  private limbs: Limbs
  private block: THREE.RawShaderMaterial; private model: THREE.RawShaderMaterial
  constructor(private g: Game, private r: Renderer) {
    this.block = r.itemMaterial(false, false, false, false, true); this.model = r.modelMaterial(false, true); r.models.add(this.group); this.limbs = new Limbs(g, this)
  }
  /** Builds every model anew, after the texture pack changed. */
  redo() { for (const m of this.models.values()) for (const p of m?.parts ?? []) p.many.dispose(); this.models.clear() }
  private of(id: string): Model | null {
    let m = this.models.get(id); if (m !== undefined) return m
    if (this.models.size > 80) this.redo()
    const o = itemMesh(id, this.block, this.model); if (!o) { this.models.set(id, null); return null }
    o.updateMatrixWorld(true); m = { parts: [], flat: !!o.userData.flat || !!o.userData.gun, size: o.userData.gun ? 0.8 : o.userData.flat ? 0.46 : 0.3 }
    o.traverse((q) => { const s = q as THREE.Mesh; if (!s.isMesh) return; const e = s.matrixWorld.elements, g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(s.geometry.attributes)) g.setAttribute(n, a); g.setIndex(s.geometry.index); g.drawRange = { ...s.geometry.drawRange }; m!.parts.push({ many: new Many(g, s.material as THREE.Material, this.group, true), at: [e[12], e[13], e[14]], k: Math.hypot(e[0], e[1], e[2]) }) })
    this.models.set(id, m); return m
  }
  /** Is it a flat picture rather than a block? */
  flat(id: string) { return !!this.of(id)?.flat }
  /** Draws one more thing before the frame is done. */
  show(id: string, p: V3, q: Quat, size: number, lit: [number, number]) { for (const e of this.of(id)?.parts ?? []) e.many.put(add(p, spin(q, [e.at[0] * size, e.at[1] * size, e.at[2] * size])), q, e.k * size, e.k * size, e.k * size, lit[0], lit[1]) }
  update(dt: number) { this.limbs.update(dt); this.belts(dt); for (const m of this.models.values()) for (const p of m?.parts ?? []) p.many.done() }
  private belts(dt: number) {
    const g = this.g, W = g.session.works, B = W.belts, R = g.session.rigs, cam = g.r.camera.position
    if ((this.t -= dt) <= 0) {
      this.t = 0.4; this.near = []
      const l: { k: number; r: Rig | null; d: number }[] = []
      for (const key of ['belt', 'chute']) for (const k of W.finds.of(key)) { const p = keyPos(k), r = R.at(p[0], p[2]) ?? null, q = r ? r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) : [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], d = Math.hypot(q[0] - cam.x, q[1] - cam.y, q[2] - cam.z); if (d < FAR) l.push({ k, r, d }) }
      this.near = l.sort((a, b) => a.d - b.d).slice(0, 500)
    }
    if (!this.near.length) return
    let n = 0
    for (const { k, r } of this.near) {
      const way = B.route(k); if (!way) continue
      const p = keyPos(k), view = r && g.r.bodies.views.get(r.id); if (r && !view?.group.visible) continue
      const lit: [number, number] = view ? [view.light.x, view.light.y] : g.lightAt(p[0] + 0.5, p[1] + 0.9, p[2] + 0.5), rq = r ? r.O : NOTURN, d = DIR6[way.d], real = (q: V3): V3 => (r ? r.real(...q) : q)
      if (way.belt) {
        // Ribs with a point in the middle: they show which way it runs even while it stands still.
        let roll = B.rolls.get(k); if (roll === undefined) roll = B.rolls.get(way.next) ?? 0; roll = (roll + B.pace(k, way) * dt) % 1; B.rolls.set(k, roll)
        const q = qmul(rq, qmul(TURN[way.d], LEAN[way.form])), long = way.form ? 1.4142 : 1
        for (const o of [0, 0.5]) { const t = (roll + o) % 1, h = way.form === 1 ? t : way.form === 2 ? 1 - t : 0; g.gadgets.show('rib', real([p[0] + 0.5 + d[0] * (t - 0.5), p[1] + DECK + h + 0.004, p[2] + 0.5 + d[2] * (t - 0.5)]), q, lit, 1, 1, long) }
      } else continue
      const l = B.cells.get(k); if (!l) continue
      for (const c of l) {
        if (n++ > MOST) break
        const m = this.of(c.id); if (!m) continue
        const at = B.at(k, c), turn = c.n * 2.4, q0 = m.flat ? qmul(about(Y, turn), FLAT) : about(Y, (c.n % 4) * 0.12 - 0.2), q = qmul(rq, way.form ? qmul(qmul(TURN[way.d], LEAN[way.form]), q0) : q0)
        // A larger pile shows as two or three of them.
        for (let i = 0, many = c.c > 15 ? 3 : c.c > 1 ? 2 : 1; i < many; i++) {
          const o: V3 = [i ? Math.cos(turn + i * 2) * 0.09 : 0, m.flat ? 0.035 + i * 0.05 : m.size * (0.5 + i * 0.62) + 0.01, i ? Math.sin(turn + i * 2) * 0.09 : 0], b = real(add(at, o))
          for (const e of m.parts) { const s = m.size * (i ? 0.92 : 1), v = spin(q, [e.at[0] * s, e.at[1] * s, e.at[2] * s]); e.many.put(add(b, v), q, e.k * s, e.k * s, e.k * s, lit[0], lit[1]) }
        }
      }
    }
  }
}
