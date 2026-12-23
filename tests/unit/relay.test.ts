import { afterEach, expect, test, vi } from 'vitest'
vi.mock('../../src/backend', () => ({ api: {} }))
import { patience, RelayConn } from '../../src/net/transport'

afterEach(() => vi.useRealTimers())
test('the relay survives lost, repeated and shuffled messages', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const wire: [RelayConn, any][] = []
  const link = (to: () => RelayConn) => ({ relays: new Map(), post: (_: string, k: string, v: any) => { if (k !== 'data' || r() < 0.3) return; wire.push([to(), v]); if (r() < 0.2) wire.push([to(), v]) } }) as any
  const a: RelayConn = new RelayConn('b', link(() => b), 'x'), b: RelayConn = new RelayConn('a', link(() => a), 'x'), got: number[] = [], sizes: number[] = []
  b.push({ n: 0, d: 'AAk=', c: 'old' })
  b.onmsg = (d) => { got.push(d[0]); sizes.push(d.length) }
  for (let i = 0; i < 60; i++) { const d = new Uint8Array(i === 7 ? 400_000 : 3); d[0] = i; a.send(d) }
  for (let t = 0; t < 400; t++) { vi.advanceTimersByTime(400); wire.sort(() => r() - 0.5); for (const [c, v] of wire.splice(0)) c.push(v) }
  expect(got).toEqual(Array.from({ length: 60 }, (_, i) => i)); expect(sizes[7]).toBe(400_000)
  expect((a as any).out.size).toBe(0); a.close(); b.close()
})

test('a timeout does not count time in which the page was frozen', () => {
  let now = 0, tick = () => {}
  vi.stubGlobal('performance', { now: () => now }); vi.stubGlobal('setInterval', (f: () => void) => { tick = f; return 1 }); vi.stubGlobal('clearInterval', () => { tick = () => {} })
  const over = vi.fn(), step = (ms: number) => { now += ms; tick() }
  patience(3000, over)
  step(100); step(20_000); step(100); expect(over).not.toHaveBeenCalled()
  for (let i = 0; i < 18; i++) step(100)
  expect(over).toHaveBeenCalledTimes(1); step(5000); expect(over).toHaveBeenCalledTimes(1)
  const stop = patience(1000, over); stop(); step(5000); expect(over).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()
})
