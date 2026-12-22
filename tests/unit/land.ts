import { flatColumn, LEGACY, World, type WorldDef } from '../../src/engine/world'
import { Light } from '../../src/engine/light'

/** A flat world with a square of land loaded, as the first version had it: ground at 64, from 0 to 32 × `n`. */
export function land(n = 16, def: WorldDef = LEGACY) {
  const w = new World()
  w.setup(def)
  for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) w.install(x, z, flatColumn(true))
  return w
}
export function lit(w: World, n = 8) {
  const l = new Light(w, () => {}); l.step = 1
  for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) l.load(x, z)
  return l
}
