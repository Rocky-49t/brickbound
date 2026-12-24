import { Rng } from '../../engine/gen/noise'
import { Model } from './assets'
import { preset } from './bench'
import { CONTRAPTIONS } from './contraptions'

for (const p of [...CONTRAPTIONS]) preset(p, () => new Model(), (n) => new Rng(n))
