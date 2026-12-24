import { describe, expect, it } from 'vitest'
import { CHAPTERS, pageFor, pageOf, pages, search } from '../../src/content/handbook'
import { ALL_MACHINES } from '../../src/content/machines'
import { ASSETS, assetOf } from '../../src/game/editor/assets'
import { EXAMPLES } from '../../src/game/editor/examples'
import '../../src/game/editor/presets'
import { itemInfo } from '../../src/game/items'
import { ACTIONS } from '../../src/game/settings'

/** Parts that are still being built. */
const SOON = new Set(['gun_mount', 'targeting', 'radar', 'sonar', 'camera', 'screen', 'ballast', 'jet_engine', 'belt', 'chute', 'arm', 'keeper'])
describe('the handbook', () => {
  it('has a page for each machine, each contraption and each vehicle, with something to try', () => {
    for (const m of ALL_MACHINES) if (!SOON.has(m.key)) { const p = pageFor(m.key); expect(p, m.key).toBeTruthy(); expect(p!.ex, m.key).toBeTruthy() }
    for (const a of ASSETS) if (a.group === 'Contraptions' || a.group === 'Working vehicles') { const p = pageOf(a.id); expect(p?.tips?.length, a.id).toBeGreaterThan(0); expect(p!.ex).toBe(a.id) }
    for (const e of EXAMPLES) expect(pages().some((p) => p.ex === e.id), e.id).toBe(true)
  })
  it('points only to what there is', () => {
    const ids = pages().map((p) => p.id); expect(new Set(ids).size).toBe(ids.length)
    for (const p of pages()) {
      expect(CHAPTERS).toContain(p.chapter); expect(itemInfo(p.icon), `${p.id}: ${p.icon}`).toBeTruthy(); expect(p.text.join('').length, p.id).toBeGreaterThan(20); if (p.ex) expect(assetOf(p.ex), p.ex).toBeTruthy()
      for (const s of p.see ?? []) { expect(pageOf(s), `${p.id} → ${s}`).toBeTruthy(); expect(s).not.toBe(p.id) }
      for (const k of [...p.text, ...(p.tips ?? [])].join(' ').matchAll(/\{(\w+)\}/g)) expect(k[1] in ACTIONS, k[1]).toBe(true)
    }
  })
  it('finds pages by words', () => { expect(search('piston')[0].id).toBe('piston'); expect(search('fold wheel').map((p) => p.id)).toContain('propeller_plane'); expect(search('xyzzy')).toEqual([]) })
})
