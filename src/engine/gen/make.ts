import { Generator as First } from '../gen1'
import { inSquares, readSquares } from '../kept'
import type { WorldDef } from '../world'
import { Generator } from './index'
import { lodes, uranium } from './lodes'

/** Does this land need to know where people had been before it got newer ores? */
export const early = (def: WorldDef) => def.type === 'standard' && (def.gen?.v ?? 1) < 5
/** The two lists in what is kept of an older world: columns without the ores of version 0.2, and columns without uranium. A world that is new enough for the first has nothing there. */
export const keeps = (kept = ''): [string, string] => { const [a, b] = kept.split('|'); return [a, b ?? a] }
/** Has it been settled which land stays as it was? */
export const settled = (kept: string | undefined) => !!kept?.includes('|')
/** Settles it. `now` lists what has been touched so far. */
export const settle = (def: WorldDef, kept: string | undefined, now: string) => ((def.gen?.v ?? 1) < 4 ? kept ?? now : '') + '|' + now
/** The generator a world was made with. Worlds from before version 0.1.1 keep the land they had. `kept` lists the columns of an older world that stay as they were; without it, all of them do. */
export function makeGenerator(def: WorldDef, kept?: string): Generator {
  const v = def.gen?.v ?? 1, old = early(def), g = v < 2 ? (new First(def) as unknown as Generator) : new Generator(def); if (old && v < 4 && kept === undefined) return g
  const [a, b] = keeps(kept), stay = readSquares(a), hold = readSquares(b), column = g.column.bind(g)
  g.column = (cx, cz) => { const c = column(cx, cz); if (v >= 4 || !inSquares(stay, cx, cz)) lodes(def, cx, cz, c, v >= 4); if (!old || (kept !== undefined && !inSquares(hold, cx, cz))) uranium(def, cx, cz, c); return c }
  return g
}
