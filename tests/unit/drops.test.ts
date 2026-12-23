import { expect, test, vi } from 'vitest'
vi.mock('../../src/game/icons', () => ({}))
import * as THREE from 'three'
import { DropsView } from '../../src/game/fx'
import { land } from './land'

test('a thrown item comes to rest at the same spot at every frame rate', () => {
  const ends = [240, 60, 25, 7].map((fps) => {
    const w = land(2), r: any = { models: new THREE.Group() }, v: any = new DropsView(r, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial())
    const drops = new Map([[1, { d: 1, id: 'stone', n: 1, x: 9.5, y: 66, z: 9.5, vx: 5, vy: 2, vz: 1, by: 1, at: Date.now() } as any]])
    for (let t = 0; t < 6; t += 1 / fps) v.update(1 / fps, drops, w, { x: 99, y: 64, z: 99 }, 2, () => false, () => {})
    const e = [...v.v.values()][0]; expect(e.rest).toBe(true); return [e.d.x, e.d.y, e.d.z]
  })
  for (const e of ends) e.forEach((q: number, i: number) => expect(q).toBeCloseTo(ends[0][i], 6))
  expect(ends[0][0]).toBeGreaterThan(10.5); expect(ends[0][0]).toBeLessThan(16)
})
