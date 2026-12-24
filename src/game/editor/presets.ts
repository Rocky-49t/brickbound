import { Rng } from '../../engine/gen/noise'
import { Model } from './assets'
import { preset } from './bench'
import { CONTRAPTIONS } from './contraptions'
import { BOATS } from './boats'
import { DRIVING } from './vehicles'

for (const p of [...CONTRAPTIONS, ...DRIVING, ...BOATS]) preset(p, () => new Model(), (n) => new Rng(n))
