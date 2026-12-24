import { describe, expect, it } from 'vitest'
import { B } from '../../src/content/blocks'
import { place } from './presetkit'

describe('contraptions work as they are placed', () => {
  for (const turns of [0, 1]) it(`the glass door opens for a player and closes behind them, turned ${turns} times`, async () => {
    const q = await place('automatic_glass_door', { turns }); expect(q.key(3, 1, 1)).toBe('glass_pane')
    q.stand(4, 0, -3); q.k.go(1.2); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(5, 1, 1)).toBe('air'); expect(q.key(1, 1, 1)).toBe('glass_pane'); expect(q.key(8, 1, 1)).toBe('glass_pane')
    q.stand(4, 0, 30); q.k.go(3); expect(q.key(4, 1, 1)).toBe('glass_pane'); expect(q.key(1, 1, 1)).toBe('air')
  })
  it('the castle gate lowers the bridge, then lifts the portcullis, and closes again', async () => {
    const q = await place('drawbridge_gate'); q.lever(-3, 1, 4, true); q.k.go(0.5); expect(q.val(1, 7, 3)).toBe(100); q.k.go(8)
    expect(q.key(0, -1, -7)).toMatch(/planks/); expect(q.key(0, 3, -1)).toBe('air'); expect(q.key(0, 0, 1)).toBe('air'); expect(q.key(0, 4, 1)).toBe('steel_fence')
    q.lever(-3, 1, 4, false); q.k.go(9); expect(q.key(0, 3, -1)).toMatch(/planks/); expect(q.key(0, 0, 1)).toBe('steel_fence')
  })
  for (const turns of [0, 3]) it(`the secret bookshelf goes back and aside, and returns, turned ${turns} times`, async () => {
    const q = await place('secret_bookshelf', { turns }); expect(q.key(4, 1, 0)).toBe('shelf'); q.lever(7, 2, -2, true); q.k.go(4)
    expect(q.key(4, 1, 0)).toBe('air'); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(7, 1, 1)).toBe('shelf'); q.lever(7, 2, -2, false); q.k.go(4)
    expect(q.key(4, 1, 0)).toBe('shelf'); expect(q.key(7, 1, 1)).toBe('air'); expect(q.k.rigs.size).toBe(0); q.lever(7, 2, -2, true); q.k.go(4); expect(q.key(7, 1, 1)).toBe('shelf')
  })
  it('the vault opens for the right code only, and calls for help after three wrong ones', async () => {
    const q = await place('vault'); for (let i = 0; i < 3; i++) { expect(q.val(6, 6, 0)).toBe(0); q.press(5, 1, -1); q.k.go(3) } expect(q.val(6, 6, 0)).toBe(100); expect(q.key(0, 2, 0)).toBe('brass')
    q.press(8, 1, 1); q.k.go(3); expect(q.val(6, 6, 0)).toBe(0)
    q.lever(5, 2, -1, true); q.lever(7, 2, -1, true); q.press(5, 1, -1); q.k.go(7); expect(q.key(0, 2, 0)).toBe('air'); expect(q.key(-3, 2, -3)).toBe('brass')
    q.press(7, 1, -1); q.k.go(7); expect(q.key(0, 2, 0)).toBe('brass'); expect(q.key(0, 2, -2)).toBe('brass')
  })
  it('the elevator goes where it is called, and only the door in front of it opens', async () => {
    const q = await place('elevator'), open = (y: number) => !!(q.get(2, y, 0) & 4); q.k.go(0.5); expect([0, 5, 10, 15].map(open)).toEqual([true, false, false, false])
    q.press(3, 11, -1); q.k.go(4.5); expect(q.key(2, 9, 2)).toBe('walnut_planks'); expect([0, 5, 10, 15].map(open)).toEqual([false, false, true, false])
    q.press(1, 11, 2); q.k.go(4); expect(open(0)).toBe(true); q.press(3, 2, 2); q.k.go(5); expect(open(15)).toBe(true)
  })
  it('the garage opens by radio, and its plate turns', async () => {
    const q = await place('garage'); q.press(8, 1, -1); q.k.go(2.5); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(4, 5, 1)).toBe('aluminum'); q.k.go(8); expect(q.key(4, 1, 1)).toBe('aluminum')
    q.press(8, 1, 7); q.k.go(1.5); const r = [...q.k.rigs]; expect(r).toHaveLength(1); expect(r[0].t).toBeGreaterThan(20); q.k.go(5); expect(q.k.rigs.size).toBe(0)
  })
})

describe('contraptions with power', () => {
  it('the windmill turns its crusher, stops for the brake, and rings when the chest is full', async () => {
    const q = await place('working_windmill'); q.k.go(5); expect(q.out(0, 10, -4, 'moving')).toBe(100); const r = [...q.k.rigs][0]; expect(r.count).toBeGreaterThan(60)
    const n = () => (q.k.meta.get(q.id(1, 0, 0))?.items ?? []).reduce((a, e) => a + (e?.[1] ?? 0), 0); q.k.go(8); expect(n()).toBeGreaterThan(3)
    q.lever(2, 1, -2, true); q.k.go(4); const t = r.t, m = n(); q.k.go(4); expect(r.t).toBeCloseTo(t, 1); expect(n()).toBeLessThanOrEqual(m + 2)
  })
  it('the water mill makes current from the stream, saws, and lights the lamps at dusk', async () => {
    const q = await place('water_mill_and_power_station', { before: (k) => { k.s.game.rules.freefuel = false } }), water = () => { let s = ''; for (let z = -10; z < 5; z++) for (let x = 6; x < 10; x++) s += q.get(x, -1, z) + ' '; return s }, was = water()
    q.k.meta.get(q.id(0, 0, 3))!.tank![1] = 6000; q.k.meta.get(q.id(0, 1, 3))!.tank![1] = 6000; q.k.go(6); const P = q.k.works.power, net = P.net(q.id(2, 0, 0), 0)!; expect(net.give).toBeGreaterThan(20)
    const a = q.k.meta.get(q.id(0, 0, 3))!.tank![1]; q.k.go(4); expect(q.k.meta.get(q.id(0, 0, 3))!.tank![1]).toBeGreaterThan(a); expect(water()).toBe(was)
    q.lever(-3, 1, 3, true); q.k.go(8); expect((q.k.meta.get(q.id(-2, 0, 0))?.items ?? []).some((e) => e?.[0]?.includes('planks'))).toBe(true)
    expect(q.key(0, 3, -8)).toBe('lamp_off'); q.k.s.env = { ...q.k.s.env, fixed: 21 } as any; q.k.go(2); expect(q.key(0, 3, -8)).toBe('lamp')
  })
})

describe('contraptions that carry things', () => {
  it('the harbor crane turns, reaches out, lifts a container and swings it over the barge', async () => {
    const q = await place('harbor_crane'), k = q.k, a = k.launch(...q.real(10, 1, 1)); expect(k.rigs.of(a).n).toBe(36); k.go(0.5)
    const o = q.real(0, 0, 0), KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'w', 's', 'a', 'd', 'up', 'down'], hold = (l: string[], t: number) => { let s = -1; for (const p of k.works.finds.of('seat')) if (k.meta.get(p)?.cfg?.role === 'driver') s = p; k.works.signals!.press(s, l.reduce((m, x) => m | (1 << KEYS.indexOf(x)), 0)); k.go(t) }
    hold(['d'], 3.7); hold(['w'], 1.2); hold(['down'], 4); expect(k.s.ties.list).toHaveLength(1); hold(['up'], 4); expect(a.P[1] - o[1]).toBeGreaterThan(6); hold(['a'], 4); hold([], 1)
    expect(a.P[2] - o[2]).toBeLessThan(-4); expect(Math.abs(a.P[0] - o[0])).toBeLessThan(4); hold(['down'], 4); hold(['1'], 0.3); hold([], 0.5); expect(k.s.ties.list).toHaveLength(0)
  })
  it('the tram stops at the station by itself, opens its door and goes on, and the barriers close for it', async () => {
    const q = await place('railway_loop'), k = q.k, o = q.real(0, 0, 0), t = k.launch(...q.real(-18, 3, -2)); let stood = 0, open = 0, shut = 0, slow = 99; const door = () => { const c = k.rigs.of(t); return c.st.some((s, i) => i < c.n && s >> 6 === B.steel_door1 >> 6 && (s & 4) !== 0) }
    k.go(34, () => { const x = t.P[0] - o[0], z = t.P[2] - o[2], v = Math.hypot(...t.v); if (z < -9 && Math.abs(x) < 12) { if (v < 0.2) stood++; if (x < 1) slow = Math.min(slow, v) } if (door()) open++; if (z > 9 && Math.abs(x) < 2) { shut++; expect(q.key(3, 2, 8)).toBe('air') } })
    expect(stood).toBeGreaterThan(60); expect(open).toBeGreaterThan(60); expect(shut).toBeGreaterThan(5); expect(door()).toBe(false); expect(slow).toBeGreaterThan(2.5)
  }, 20000)
})
