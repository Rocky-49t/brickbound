import { describe, expect, test } from 'vitest'
import { appendFileSync } from 'node:fs'
import { posKey } from '../../src/engine/world'
import { len, norm, sub, type V3 } from '../../src/motion/math'
import { place } from './presetkit'
import { field } from './garage'

const log = (...a: unknown[]) => { if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n') }
type P = Awaited<ReturnType<typeof place>>
/** Sits down at (x, y, z) of the drawing and looks at a place, over and over, as the game does. */
export function gunner(q: P, x: number, y: number, z: number, pid = 1) {
  const k = q.k, p = k.s.players.get(pid); k.s.seats.set(pid, q.id(x, y, z)); const A = () => k.works.arms!
  const look = (to: V3) => { const seat = k.s.seats.get(pid), c = seat % 1 ? [0, 0, 0] : null; void c; const at = posOf(k, seat); Object.assign(p, { x: at[0], y: at[1], z: at[2] }); const o: V3 = [at[0], at[1] + 1.2, at[2]], d = sub(to, o); A().aim(p, { o, d: norm(d), n: len(d) }) }
  return { look, aim: (to: V3, sec: number) => k.go(sec, () => look(to)), click: (on: boolean) => A().press(pid, on ? 1 << 15 : 0) }
}
import { keyPos } from '../../src/engine/world'
const posOf = (k: P['k'], c: number): V3 => { const p = keyPos(c), r = k.rigs.at(p[0], p[2]); return r ? r.real(p[0] + 0.5, p[1] + 0.3, p[2] + 0.5) : [p[0] + 0.5, p[1] + 0.3, p[2] + 0.5] }

describe('aiming', () => {
  test('a cannon on a turntable follows its gunner and hits what they look at', async () => {
    const q = await place('ex_breech', { now: true, before: (k) => { field(-200)(k); k.load(-60, -60, 4) } }), k = q.k, A = k.works.arms!, g = gunner(q, 2, 2, 2); k.go(0.3)
    for (const to of [[-40, 64, -60], [30, 64, -90], [0, 64, -120], [50, 64, 20]] as V3[]) {
      k.load(to[0], to[2], 3); g.aim(to, 3.2)
      const b = [...k.works.finds.of('breech')][0]; const n = A.nose(b)!, want = A.wantOf(n, to), off = (Math.acos(Math.min(1, n.d[0] * want[0] + n.d[1] * want[1] + n.d[2] * want[2])) * 180) / Math.PI; log(to, 'off', off.toFixed(2), 'v', n.v.toFixed(1), 'at', n.p.map((v) => v.toFixed(1))); expect(off).toBeLessThan(1.5)
      let hit: V3 | null = null; k.s.log.length = 0; g.click(true); k.go(6, () => { g.look(to); const e = k.s.log.find((m: any) => m.t === 'boom'); if (e && !hit) hit = [e.x, e.y, e.z] }); g.click(false)
      log('hit', hit, 'guns', k.s.log.filter((m: any) => m.t === 'gun').length); expect(hit).toBeTruthy(); expect(len(sub(hit!, to))).toBeLessThan(11)
    }
    log('rigs', [...k.rigs].map((r) => `${r.kind}:${k.rigs.of(r).n}`))
  })
})
void posKey
