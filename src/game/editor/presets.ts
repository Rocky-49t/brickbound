import { Rng } from '../../engine/gen/noise'
import { Model } from './assets'
import { preset } from './bench'
import { CONTRAPTIONS } from './contraptions'
import { DRIVING } from './vehicles'

for (const p of [...CONTRAPTIONS, ...DRIVING]) preset(p, () => new Model(), (n) => new Rng(n))
