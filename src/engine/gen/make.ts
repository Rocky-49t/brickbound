import { Generator as First } from '../gen1'
import { inSquares, readSquares } from '../kept'
import type { WorldDef } from '../world'
import { Generator } from './index'
import { lodes } from './lodes'

/** Does this land need to know where people had been before version 0.2? */
export const early = (def: WorldDef) => def.type === 'standard' && (def.gen?.v ?? 1) < 4
/** The generator a world was made with. Worlds from before version 0.1.1 keep the land they had. `kept` lists the columns of an older world that stay as they were; without it, all of them do. */
export function makeGenerator(def: WorldDef, kept?: string): Generator {
  const old = early(def), g = (def.gen?.v ?? 1) < 2 ? (new First(def) as unknown as Generator) : new Generator(def); if (old && kept === undefined) return g
  const stay = readSquares(kept), column = g.column.bind(g)
  g.column = (cx, cz) => { const c = column(cx, cz); if (!old || !inSquares(stay, cx, cz)) lodes(def, cx, cz, c, !old); return c }
  return g
}
