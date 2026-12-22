import { fuelOf, itemInfo, SMELT } from '../game/items'
import type { Meta, Slots } from '../net/codec'

export const COOK = 10
/** Runs a furnace for a while. Slots are what is smelted, the fuel, and the result. Returns whether items changed. */
export function smelt(m: Meta, dt: number): boolean {
  const it: Slots = (m.items ??= [null, null, null])
  let moved = false
  while (dt > 0) {
    const a = it[0], out = a && SMELT[a[0]], o = it[2], room = !!out && (!o || (o[0] === out && o[1] < (itemInfo(out)?.max ?? 64)))
    if (!(m.fire! > 0)) {
      const f = it[1], heat = f ? fuelOf(f[0]) : 0
      if (!room || !heat) { m.fire = 0; m.cook = Math.max(0, (m.cook ?? 0) - dt * 2); return moved }
      m.fire = m.heat = heat
      it[1] = f![0] === 'lava_bucket' ? ['bucket', 1] : f![1] > 1 ? [f![0], f![1] - 1] : null
      moved = true
    }
    const s = Math.min(dt, m.fire!, room ? COOK - (m.cook ?? 0) : dt)
    m.fire! -= s; dt -= s
    if (room) { m.cook = (m.cook ?? 0) + s; if (m.cook >= COOK - 1e-6) { m.cook = 0; it[2] = [out!, (o?.[1] ?? 0) + 1]; it[0] = a![1] > 1 ? [a![0], a![1] - 1] : null; moved = true } } else m.cook = 0
    if (s <= 0) break
  }
  return moved
}
export const burning = (m: Meta | undefined) => (m?.fire ?? 0) > 0
/** Is there anything for it to do? */
export const idle = (m: Meta) => !(m.fire! > 0) && !(m.cook! > 0) && !(m.items?.[0] && m.items?.[1])
