import { B, BURN, defOf, IGNITE, SOLID } from '../content/blocks'
import { colKey, chunkKey, CS, CY, isShared, keyPos, posKey, type World } from '../engine/world'
import type { Draft } from './grid'

const R = Math.random
const NEAR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
/** Rock that keeps a fire going for ever, whatever the weather. */
const ENDLESS = new Set([B.ember >> 6, B.emberite_block >> 6])
/** So many fires burn at once before they stop jumping to new blocks. */
const MOST = 700

interface Ties {
  /** Rain falls on this spot. */
  wet: (x: number, y: number, z: number) => boolean
  /** Fire eats blocks and spreads. When it may not, it burns where it was lit and harms nothing. */
  spreads: () => boolean
  /** The cells that go when this one does: a door, a tall plant. */
  whole: (x: number, y: number, z: number) => [number, number, number][]
  prime: (x: number, y: number, z: number) => void
  hiss: (x: number, y: number, z: number) => void
}

/**
 * Fire. Odds follow the game this one looks up to: every second and a half or so a flame grows older, may eat a block it
 * touches, and may jump to something nearby that burns. How long it has been burning is only known here, not in the world.
 */
export class Blaze {
  private live = new Map<number, { t: number; age: number }>()
  private now = 0
  private wait = 0
  constructor(private g: Draft, private r: Ties) {}
  get size() { return this.live.size }
  clear() { this.live.clear() }
  /** Puts everything out. Returns how many fires there were. */
  douse() { const n = this.live.size; for (const k of [...this.live.keys()]) this.out(...keyPos(k)); return n }

  /** Fires in land that has just been loaded. */
  column(w: World, cx: number, cz: number) {
    for (let cy = 0; cy < CY; cy++) {
      const a = w.chunks.get(chunkKey(cx, cy, cz))
      if (!a || isShared(a)) continue
      for (let i = a.indexOf(B.fire); i >= 0; i = a.indexOf(B.fire, i + 1)) this.add(posKey(cx * CS + (i & 31), cy * CS + (i >> 10), cz * CS + ((i >> 5) & 31)), 3)
    }
  }
  dropped(cx: number, cz: number) { for (const k of this.live.keys()) { const [x, , z] = keyPos(k); if (colKey(x >> 5, z >> 5) === colKey(cx, cz)) this.live.delete(k) } }
  private add(k: number, age = 0) { if (!this.live.has(k)) this.live.set(k, { t: this.now + 1.5 + R() * 0.5, age }) }

  /** A block changed: a new fire starts to burn, and one next to it may have lost what it burned on. */
  touch(x: number, y: number, z: number, s: number) {
    const k = posKey(x, y, z)
    if (s === B.fire) { if (this.holds(x, y, z)) this.add(k); else this.g.set(x, y, z, 0) } else this.live.delete(k)
    if (this.live.size) for (const [i, j, l] of NEAR) if (this.live.has(posKey(x + i, y + j, z + l)) && !this.holds(x + i, y + j, z + l)) this.out(x + i, y + j, z + l)
  }
  /** Is there a floor, or something that burns, for a fire to hold on to? */
  holds(x: number, y: number, z: number) { return !!SOLID[this.g.get(x, y - 1, z)] || this.fuel(x, y, z) > 0 }
  /** How readily the blocks around an empty cell would set it alight. */
  private fuel(x: number, y: number, z: number) { let n = 0; for (const [i, j, l] of NEAR) n = Math.max(n, IGNITE[this.g.get(x + i, y + j, z + l) >> 6]); return n }
  /** Sets fire to an empty cell. */
  light(x: number, y: number, z: number, age = 0): boolean {
    const w = this.g.w, s = this.g.get(x, y, z)
    if ((s && defOf(s).shape !== 'layer') || !w.inside(x, y, z) || !w.has(x, z) || !this.holds(x, y, z)) return false
    this.g.set(x, y, z, B.fire); this.add(posKey(x, y, z), age)
    return true
  }
  private out(x: number, y: number, z: number) { this.live.delete(posKey(x, y, z)); if (this.g.get(x, y, z) === B.fire) this.g.set(x, y, z, 0) }

  step(dt: number) {
    this.now += dt
    if ((this.wait -= dt) > 0 || !this.live.size) return
    this.wait = 0.2
    let n = 0
    for (const [k, f] of [...this.live]) {
      if (f.t > this.now) continue
      f.t = this.now + 1.5 + R() * 0.5
      const [x, y, z] = keyPos(k)
      if (!this.g.w.has(x, z) || this.g.get(x, y, z) !== B.fire) { this.live.delete(k); continue }
      this.burn(x, y, z, f)
      if (++n > 160) break
    }
  }
  private burn(x: number, y: number, z: number, f: { age: number }) {
    const under = this.g.get(x, y - 1, z), endless = ENDLESS.has(under >> 6)
    if (!this.holds(x, y, z)) return this.out(x, y, z)
    if (!endless && this.r.wet(x, y, z) && R() < 0.2 + f.age * 0.03) { this.r.hiss(x, y, z); return this.out(x, y, z) }
    if (!this.r.spreads()) return
    if (R() < 1 / 3) f.age = Math.min(15, f.age + 1)
    if (!endless) {
      if (!this.fuel(x, y, z)) { if (!SOLID[under] || f.age > 3) this.out(x, y, z); return }
      if (f.age === 15 && R() < 0.25 && !IGNITE[under >> 6]) return this.out(x, y, z)
    }
    for (const [i, j, l] of NEAR) this.eat(x + i, y + j, z + l, j ? 250 : 300, f.age)
    if (this.live.size > MOST) return
    for (let i = -1; i <= 1; i++) for (let l = -1; l <= 1; l++) for (let j = -1; j <= 4; j++) {
      if (!i && !j && !l) continue
      const X = x + i, Y = y + j, Z = z + l
      if (this.g.get(X, Y, Z)) continue
      const n = this.fuel(X, Y, Z)
      if (n && R() * (j > 1 ? 100 * j : 100) <= (n + 54) / (f.age + 30) && !this.r.wet(X, Y, Z)) this.light(X, Y, Z, Math.min(15, f.age + (R() < 0.2 ? 1 : 0)))
    }
  }
  /** Burns a block away, and usually leaves fire in its place. */
  private eat(x: number, y: number, z: number, odds: number, age: number) {
    const s = this.g.get(x, y, z)
    if (R() * odds >= BURN[s >> 6] || !this.g.w.has(x, z)) return
    if (defOf(s).key === 'tnt') return this.r.prime(x, y, z)
    for (const [a, b, c] of this.r.whole(x, y, z)) this.g.set(a, b, c, 0)
    const below = this.g.get(x, y - 1, z)
    if (R() * (age + 10) < 5 && !this.r.wet(x, y, z)) this.light(x, y, z, Math.min(15, age + (R() < 0.2 ? 1 : 0)))
    else if (defOf(s).sound === 'wood' && SOLID[below] && !IGNITE[below >> 6] && defOf(below).shape === 'cube' && R() < 0.3) this.g.set(x, y, z, B.ash_layer | (R() < 0.3 ? 1 : 0))
  }
  /** Still lava throws sparks at what burns near it. */
  spark(x: number, y: number, z: number) {
    if (!this.r.spreads()) return
    const n = Math.floor(R() * 3), step = () => Math.floor(R() * 3) - 1
    for (let i = 0; i < (n || 3); i++) {
      if (n) { x += step(); y++; z += step() }
      const [a, b, c] = n ? [x, y, z] : [x + step(), y + 1, z + step()], s = this.g.get(a, b, c)
      if (!s) { if (this.fuel(a, b, c)) { this.light(a, b, c); return } } else if (n && SOLID[s]) return
    }
  }
}
