import { describe, expect, it } from 'vitest'
import { B, stateOf } from '../../src/content/blocks'
import { moveBody, raycast, type Body } from '../../src/engine/physics'
import { BatchBuilder, type World } from '../../src/engine/world'
import { land } from './land'
const mk = (fn: (b: BatchBuilder) => void) => { const w = land(), b = new BatchBuilder(); fn(b); w.apply(b.build(w)); return w }
const body = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, w: 1.2, h: 3.6, ground: false })
const run = (w: World, b: Body, vx: number, n: number, sneak = false) => { for (let i = 0; i < n; i++) { b.vx = vx; b.vy -= 64 / 60; moveBody(w, b, 1 / 60, 1.05, sneak) } }
describe('physics', () => {
  it('lands on the ground', () => { const w = mk(() => {}), b = body(100, 70, 100); run(w, b, 0, 90); expect(b.y).toBeCloseTo(64, 3); expect(b.ground).toBe(true) })
  it('stops at a wall and steps onto one block', () => {
    const w = mk((b) => { for (let z = 95; z < 105; z++) { b.set(105, 64, z, B.stone); for (let y = 64; y < 67; y++) b.set(110, y, z, B.stone) } })
    const b = body(100, 64, 100); run(w, b, 9, 30); expect(b.y).toBeCloseTo(65, 2)
    run(w, b, 9, 120); expect(b.x).toBeCloseTo(109.4, 2); expect(b.y).toBeCloseTo(64, 2)
  })
  it('walks up a slope staircase and back down without falling', () => {
    const w = mk((b) => { for (let i = 0; i < 8; i++) for (let z = 95; z < 105; z++) for (let y = 0; y <= i; y++) b.set(105 + i, 64 + y, z, y === i ? stateOf(B.stone_slope >> 6, 3) : B.stone) })
    const b = body(100, 64, 100); run(w, b, 8.6, 85); expect(b.y).toBeGreaterThan(69)
    let air = 0; for (let i = 0; i < 80; i++) { run(w, b, -8.6, 1); if (!b.ground) air++ } expect(air).toBeLessThan(3); expect(b.y).toBeCloseTo(64, 1)
  })
  it('does not fall off edges while crouching', () => { const w = mk((b) => { for (let x = 95; x < 105; x++) for (let z = 95; z < 105; z++) b.set(x, 70, z, B.stone) }); const b = body(100, 71, 100); run(w, b, 0, 5); run(w, b, 4, 200, true); expect(b.y).toBeCloseTo(71, 3); expect(b.x).toBeGreaterThan(104.5) })
  it('raycasts real shapes', () => {
    const w = mk((b) => { b.set(110, 65, 100, B.stone_slab); b.set(115, 65, 100, B.stone) })
    expect(raycast(w, 100, 65.25, 100.5, 1, 0, 0, 40)).toMatchObject({ x: 110, dir: 1, dist: 10 })
    expect(raycast(w, 100, 65.75, 100.5, 1, 0, 0, 40)).toMatchObject({ x: 115, dir: 1 })
    expect(raycast(w, 100.5, 80, 100.5, 0, -1, 0, 40)).toMatchObject({ y: 63, dir: 2 })
  })
})
