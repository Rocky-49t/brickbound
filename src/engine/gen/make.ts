import type { WorldDef } from '../world'
import { Generator as First } from '../gen1'
import { Generator } from './index'

/** The generator a world was made with. Worlds from before version 0.1.1 keep the land they had. */
export const makeGenerator = (def: WorldDef): Generator => ((def.gen?.v ?? 1) < 2 ? (new First(def) as unknown as Generator) : new Generator(def))
