import { Rng } from '../../engine/gen/noise'
import { Model } from './assets'
import { preset } from './bench'
import { CLASSICS } from './classics'
import { CONTRAPTIONS } from './contraptions'
import { BOATS } from './boats'
import { EXAMPLES } from './examples'
import { FLYING } from './flyers'
import { DRIVING } from './vehicles'

for (const p of [...CONTRAPTIONS, ...DRIVING, ...BOATS, ...FLYING, ...CLASSICS, ...EXAMPLES]) preset(p, () => new Model(), (n) => new Rng(n))
