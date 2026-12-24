import { describe, expect, it } from 'vitest'
import { B, defOf, noseState, pinState, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { TICK } from '../../src/works/signals'
import { kit } from './rigkit'

const Y = 64 // the first free height of the flat world
const lamp = (k: Awaited<ReturnType<typeof kit>>, x: number, y: number, z: number) => k.key(x, y, z) === 'lamp'

describe('signals', () => {
  it('a lever lights a lamp through a cable, around a corner and up a wall', async () => {
    const k = await kit(); const f = (d: number) => 1 << d
    k.build((put) => {
      put(0, Y, 0, S('lever', 2))
      for (let x = 1; x <= 5; x++) put(x, Y, 0, S('cable_red', f(3)))
      put(5, Y, 1, S('cable_red', f(3))); put(5, Y, 2, S('cable_red', f(3) | f(4))) // to a wall
      for (let y = Y; y <= Y + 3; y++) put(5, y, 3, B.stone)
      put(5, Y + 1, 2, S('cable_red', f(4))); put(5, Y + 2, 2, S('cable_red', f(4)))
      put(4, Y + 2, 2, B.lamp_off); put(3, Y, 1, B.lamp_off) // beside the run of the cable
      put(8, Y, 0, B.lamp_off)
    })
    k.go(0.2)
    expect(lamp(k, 4, Y + 2, 2)).toBe(false)
    k.build((put) => put(0, Y, 0, S('lever', 2 | 8))); k.go(0.2)
    expect(lamp(k, 4, Y + 2, 2)).toBe(true)
    expect(lamp(k, 8, Y, 0)).toBe(false)
    k.build((put) => put(0, Y, 0, S('lever', 2))); k.go(0.2)
    expect(lamp(k, 4, Y + 2, 2)).toBe(false)
    // Cut in the middle: nothing arrives any more.
    k.build((put) => put(3, Y, 0, 0)); k.build((put) => put(0, Y, 0, S('lever', 2 | 8))); k.go(0.2)
    expect(lamp(k, 4, Y + 2, 2)).toBe(false)
  })
  it('colors do not mix, and a bundle carries them all', async () => {
    const k = await kit()
    k.build((put) => {
      put(0, Y, 0, S('lever', 2 | 8)); put(0, Y, 2, S('lever', 2))
      put(1, Y, 0, S('cable_red', 8)); put(1, Y, 1, 0); put(1, Y, 2, S('cable_blue', 8))
      put(2, Y, 0, S('cable_red', 8)); put(2, Y, 2, S('cable_blue', 8))
      for (let z = 0; z <= 2; z++) put(3, Y, z, B.cable_bundle)
      for (let x = 4; x <= 6; x++) put(x, Y, 1, B.cable_bundle)
      put(7, Y, 1, S('cable_blue', 8)); put(8, Y, 1, B.lamp_off)
      put(6, Y, 2, S('cable_red', 8)); put(6, Y, 3, B.lamp_off)
    })
    k.go(0.3)
    expect(lamp(k, 6, Y, 3)).toBe(true); expect(lamp(k, 8, Y, 1)).toBe(false)
    k.build((put) => { put(0, Y, 2, S('lever', 2 | 8)); put(0, Y, 0, S('lever', 2)) }); k.go(0.3)
    expect(lamp(k, 6, Y, 3)).toBe(false); expect(lamp(k, 8, Y, 1)).toBe(true)
  })
  it('logic blocks decide, wait, remember and calculate', async () => {
    const k = await kit(), at = (x: number, z: number) => posKey(x, Y, z)
    // Two levers behind the block, one on its left and one at its back; the answer comes out at its nose, towards −z.
    const nose = noseState(2, 5)
    k.build((put) => { put(0, Y, 1, S('lever', 2)); put(-1, Y, 0, S('lever', 2)); put(0, Y, 0, S('logic', nose)); put(0, Y, -1, S('cable_red', 8)); put(0, Y, -2, B.lamp_off) })
    // Levers right beside it do not touch it: they need a cable or a link.
    k.setMeta([[at(0, 1), { links: [at(0, 0)] }], [at(-1, 0), { links: [at(0, 0)] }]]); k.go(0.1)
    const set = (a: boolean, b: boolean) => { k.build((put) => { put(0, Y, 1, S('lever', a ? 10 : 2)); put(-1, Y, 0, S('lever', b ? 10 : 2)) }); k.go(0.25) }
    const fn = (cfg: object) => { k.s.worldMeta([[at(0, 0), { cfg }]]); k.go(0.1) }
    set(true, false); expect(lamp(k, 0, Y, -2)).toBe(false); set(true, true); expect(lamp(k, 0, Y, -2)).toBe(true)
    fn({ fn: 'or' }); set(false, true); expect(lamp(k, 0, Y, -2)).toBe(true); set(false, false); expect(lamp(k, 0, Y, -2)).toBe(false)
    fn({ fn: 'xor' }); set(true, true); expect(lamp(k, 0, Y, -2)).toBe(false); set(true, false); expect(lamp(k, 0, Y, -2)).toBe(true)
    fn({ fn: 'not' }); expect(lamp(k, 0, Y, -2)).toBe(false); set(false, false); expect(lamp(k, 0, Y, -2)).toBe(true)
    fn({ fn: 'toggle' }); set(true, false); set(false, false); expect(lamp(k, 0, Y, -2)).toBe(true); set(true, false); set(false, false); expect(lamp(k, 0, Y, -2)).toBe(false)
    fn({ fn: 'delay', t: 0.5 }); set(true, false); expect(lamp(k, 0, Y, -2)).toBe(false); k.go(0.5); expect(lamp(k, 0, Y, -2)).toBe(true)
    fn({ fn: 'timer', t: 0.3 }); let n = 0, was = lamp(k, 0, Y, -2); k.go(3, () => { const l = lamp(k, 0, Y, -2); if (l !== was) n++; was = l }); expect(n).toBeGreaterThan(7); expect(n).toBeLessThan(12)
    fn({ fn: 'count', n: 2 }); set(false, false); set(true, false); set(false, false); expect(lamp(k, 0, Y, -2)).toBe(false); set(true, false); expect(lamp(k, 0, Y, -2)).toBe(true)
    fn({ fn: 'scale', n: 30 }); expect(k.works.val(at(0, 0))).toBe(30)
  })
  it('a loop of logic blocks blinks and never hangs', async () => {
    const k = await kit(), a = posKey(0, Y, 0)
    k.build((put) => put(0, Y, 0, S('logic', noseState(2, 5)))); k.setMeta([[a, { cfg: { fn: 'not' }, links: [a] }]])
    let n = 0, was: number | undefined; k.go(1, () => { const v = k.works.val(a); if (v !== was) n++; was = v })
    expect(n).toBeGreaterThan(0.6 / TICK / 2); expect(n).toBeLessThan(25)
  })
  it('a sensor sees players come and go, and a radio passes it on', async () => {
    const k = await kit(), s = posKey(0, Y, 0), t = posKey(1, Y, 0), r = posKey(40, Y, 0), l = posKey(41, Y, 0)
    k.build((put) => { put(0, Y, 0, S('sensor', 2)); put(1, Y, 0, S('radio', 2)); put(40, Y, 0, S('radio', 2)); put(41, Y, 0, B.lamp_off) })
    k.setMeta([[s, { cfg: { what: 'player', range: 5 }, links: [t] }], [t, { cfg: { ch: 'gate' } }], [r, { cfg: { ch: 'gate', mode: 'receive' }, links: [l] }]])
    Object.assign(k.who, { x: 20, y: Y, z: 0, flags: 0 }); k.go(0.6); expect(lamp(k, 41, Y, 0)).toBe(false)
    k.who.x = 3; k.go(1.2); expect(lamp(k, 41, Y, 0)).toBe(true)
    k.who.x = 20; k.go(1.2); expect(lamp(k, 41, Y, 0)).toBe(false)
  })
  it('a seat throws whoever sits there out: at its own key, or when a signal comes on', async () => {
    const k = await kit(), s = posKey(0, Y, 0), l = posKey(4, Y, 0), sits = () => k.s.seats.get(k.who.pid) === s, sit = () => { Object.assign(k.who, { x: 0.5, y: Y + 1, z: 0.5, flags: 0 }); k.fleet.sit(k.who, 0, Y, 0); k.go(0.2) }
    k.build((put) => { put(0, Y, 0, S('seat', 2)); put(4, Y, 0, S('lever', 2 | 8)) }); k.setMeta([[s, { cfg: { role: 'eject', own: '5' } }], [l, { links: [s] }]]); k.go(0.3)
    sit(); expect(sits()).toBe(true) // the lever was on before
    k.s.works.signals!.press(s, 1 << 3); k.go(0.2); expect(sits()).toBe(true)
    k.build((put) => put(4, Y, 0, S('lever', 2))); k.s.works.signals!.press(s, 0); k.go(0.2); k.s.works.signals!.press(s, 1 << 4); k.go(0.2); expect(sits()).toBe(false)
    sit(); expect(sits()).toBe(true); k.build((put) => put(4, Y, 0, S('lever', 2 | 8))); k.go(0.2); expect(sits()).toBe(false)
  })
})

describe('movers', () => {
  const lever = (k: Awaited<ReturnType<typeof kit>>, on: boolean) => k.build((put) => put(0, Y, 0, S('lever', on ? 10 : 2)))
  it('a piston pushes a glued wall out and pulls it back', async () => {
    const k = await kit(), p = posKey(5, Y, 0)
    k.build((put) => { put(0, Y, 0, S('lever', 2)); put(5, Y, 0, S('piston', 0)); for (let y = Y; y < Y + 3; y++) for (let z = -1; z <= 1; z++) put(6, y, z, B.oak_planks) })
    k.setMeta([[posKey(0, Y, 0), { links: [p] }], [p, { cfg: { to: 3 } }]]); k.go(0.2)
    lever(k, true); k.go(0.3); expect(k.rigs.size).toBe(1); expect(k.key(6, Y + 1, 0)).toBe('air')
    k.go(1.5); expect(k.rigs.size).toBe(0)
    for (let y = Y; y < Y + 3; y++) for (let z = -1; z <= 1; z++) { expect(k.key(9, y, z)).toBe('oak_planks'); expect(k.key(6, y, z)).toBe('air') }
    lever(k, false); k.go(2); expect(k.rigs.size).toBe(0); expect(k.key(6, Y + 2, 1)).toBe('oak_planks'); expect(k.key(9, Y + 2, 1)).toBe('air')
  })
  it('a slider stops in front of a wall, says so and goes on when it is gone', async () => {
    const k = await kit(), p = posKey(5, Y, 0)
    k.build((put) => { put(0, Y, 0, S('lever', 2)); put(5, Y, 0, S('slider', 2)); put(5, Y + 1, 0, B.brick); put(6, Y + 1, 0, B.brick); put(6, Y + 5, 0, B.stone); put(2, Y, 5, B.lamp_off) })
    k.setMeta([[posKey(0, Y, 0), { links: [p] }], [p, { cfg: { to: 6 }, links: [posKey(2, Y, 5)], ends: [['stuck', '']] }]])
    k.go(0.2); lever(k, true); k.go(3)
    const r = [...k.rigs][0]; expect(r.t).toBeGreaterThan(2.5); expect(r.t).toBeLessThan(3.05); expect(k.key(2, Y, 5)).toBe('lamp')
    k.build((put) => put(6, Y + 5, 0, 0)); k.go(3); expect(k.rigs.size).toBe(0); expect(k.key(6, Y + 7, 0)).toBe('brick')
  })
  it('a hinge folds a bridge down by a quarter turn and up again', async () => {
    const k = await kit(), h = posKey(5, Y + 3, 0)
    // The bridge stands upright on the hinge and falls towards +x.
    k.build((put) => { put(0, Y, 0, S('lever', 2)); put(5, Y + 3, 0, S('hinge', pinState(2, 2))); for (let y = Y + 4; y < Y + 9; y++) put(5, y, 0, S('oak_log', 0)) })
    k.setMeta([[posKey(0, Y, 0), { links: [h] }], [h, { cfg: { to: -90 } }]]); k.go(0.2); lever(k, true); k.go(2.5)
    expect(k.rigs.size).toBe(0); for (let x = 6; x < 11; x++) { expect(k.key(x, Y + 3, 0)).toBe('oak_log'); expect(k.w.get(x, Y + 3, 0) & 63).toBe(1) }
    lever(k, false); k.go(2.5); expect(k.rigs.size).toBe(0); expect(k.w.get(5, Y + 8, 0)).toBe(S('oak_log', 0)); expect(k.key(10, Y + 3, 0)).toBe('air')
  })
  it('stops for a player instead of squeezing them', async () => {
    const k = await kit(), p = posKey(5, Y, 0)
    k.build((put) => { put(0, Y, 0, S('lever', 2)); put(5, Y, 0, S('piston', 0)); for (let y = Y; y < Y + 2; y++) put(6, y, 0, B.stone); for (let y = Y; y < Y + 3; y++) put(10, y, 0, B.stone) })
    k.setMeta([[posKey(0, Y, 0), { links: [p] }], [p, { cfg: { to: 3 } }]]); Object.assign(k.who, { x: 9.5, y: Y, z: 0.5, flags: 0 }); k.go(0.2); lever(k, true); k.go(2)
    expect(k.rigs.size).toBe(1); expect([...k.rigs][0].t).toBeLessThan(2.4)
    k.who.z = 9; k.go(2); expect(k.rigs.size).toBe(0); expect(k.key(9, Y, 0)).toBe('stone')
  })
  it('a mover on a mover: the arm goes along when the tower turns', async () => {
    const k = await kit(), hub = posKey(0, Y + 1, 5), sl = posKey(3, Y + 2, 5)
    k.build((put) => { put(0, Y, 0, S('lever', 2)); put(0, Y, 5, B.stone); put(0, Y + 1, 5, S('hub', 2)); for (let x = 0; x <= 2; x++) put(x, Y + 2, 5, B.steel); put(3, Y + 2, 5, S('slider', 0)); put(4, Y + 2, 5, B.gold) })
    k.setMeta([[posKey(0, Y, 0), { links: [hub] }], [hub, { cfg: { mode: 'on', to: 90 } }], [sl, { cfg: { to: 3 } }]]); k.go(0.2); lever(k, true); k.go(0.6)
    const r = [...k.rigs].find((q) => q.kind === 'part')!; expect(r.count || k.rigs.of(r).n).toBe(5)
    k.go(2.5); expect(k.rigs.size).toBe(0); expect(k.key(0, Y + 2, 1)).toBe('gold'); expect(k.key(0, Y + 2, 2)).toBe('slider'); expect(k.w.get(0, Y + 2, 2) & 7).toBe(5)
    expect(defOf(k.w.get(0, Y + 2, 5)).key).toBe('steel')
  })
})
