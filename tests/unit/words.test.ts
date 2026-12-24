import { describe, expect, it } from 'vitest'
import { emojify, emojiHints, GROUPS, loadEmoji, searchEmoji, setTone, toned } from '../../src/content/emoji'
import { complete, runCommand, RULES, usage } from '../../src/game/commands'

/** Just enough of a game to run commands against. */
function game(rank = 2) {
  const said: string[] = [], sent: any[] = [], rules: Record<string, unknown> = { mode: 'survival' }
  const g: any = { rank, rules, said, sent, mode: 'survival', body: { x: 1, y: 70, z: 2 }, waypoints: [], hour: () => 12, info: (t: string) => said.push(t), setRules: async (r: object) => { Object.assign(rules, r) }, teleport: (...p: number[]) => { [g.body.x, g.body.y, g.body.z] = p }, session: { names: ['Ada', 'Bo'], me: { name: 'Ada' }, env: { fixed: null, off: 0, weather: 'clear' }, def: { type: 'standard' }, players: new Map(), pose: { x: 0, y: 0, z: 0 }, send: (m: any) => sent.push(m) } }
  return g
}
const run = async (g: any, line: string) => { await runCommand(g, line); return g.said.at(-1) as string }

describe('commands', () => {
  it('changes world rules through /gamerule, under every name they go by', async () => {
    const g = game()
    expect(await run(g, '/gamerule pvp false')).toBe('pvp is now off'); expect(g.rules.pvp).toBe(false)
    expect(await run(g, '/gamerule doFireTick off')).toBe('firespread is now off'); expect(g.rules.fire).toBe(false)
    expect(await run(g, '/gamerule monsters many')).toBe('monsters is now many'); expect(g.rules.horde).toBe(2)
    expect(await run(g, '/gamerule gravity 9')).toMatch(/0\.1 to 3/); expect(g.rules.gravity).toBeUndefined()
    expect(await run(g, '/gamerule daycycle off')).toBe('daycycle is now off'); expect(g.sent.at(-1)).toEqual({ t: 'env', env: { fixed: 12 } })
    expect(await run(g, '/gamerule pvp')).toMatch(/^pvp is off/); expect(await run(g, '/gamerule')).toMatch(/gravestones on/)
  })
  it('still knows the rules without the word in front, and flips switches', async () => {
    const g = game()
    expect(await run(g, '/hunger')).toBe('hunger is now off'); expect(await run(g, '/hunger')).toBe('hunger is now on'); expect(await run(g, '/dayspeed 2')).toBe('dayspeed is now 2')
  })
  it('keeps rules to owners, and points out a slip of the finger', async () => {
    const g = game(1)
    expect(await run(g, '/pvp off')).toMatch(/permission/); expect(await run(g, '/gamerule pvp off')).toMatch(/permission/); expect(g.rules.pvp).toBeUndefined()
    expect(await run(g, '/tpbiom desert')).toMatch(/Did you mean \/tpbiome/)
  })
  it('offers every choice there is, with what it means', () => {
    const g = game(), biomes = complete(g, '/tpbiome ')
    expect(biomes.length).toBeGreaterThan(35); expect(biomes.find((h) => h.show === 'desert')).toMatchObject({ note: 'Desert', text: '/tpbiome desert ' })
    expect(complete(g, '/gamerule ').length).toBe(RULES.length); expect(complete(g, '/gamerule pvp ').map((h) => h.show)).toEqual(['on', 'off'])
    expect(complete(g, '/give ').length).toBeGreaterThan(500); expect(complete(g, '/ti')[0].text).toBe('/time '); expect(usage('/tp ')?.[0]).toMatch(/^\/tp /)
    expect(complete(game(0), '/gamer').length).toBe(0)
  })
  it('goes back to where a jump began', async () => {
    const g = game(); await run(g, '/tp 100 80 100'); expect(g.body.x).toBe(100); await run(g, '/back'); expect(g.body).toMatchObject({ x: 1, y: 70, z: 2 }); await run(g, '/back'); expect(g.body.x).toBe(100)
  })
})
describe('emoji', () => {
  it('knows the whole set, by name, by word and in skin tones', async () => {
    expect(emojify('hi :smile:')).toBe('hi 😄')
    await loadEmoji()
    expect(GROUPS.length).toBe(9); expect(GROUPS.reduce((n, g) => n + g.list.length, 0)).toBeGreaterThan(1850)
    expect(emojify(':shaking_face: :otter: :flag_us: :nothing_like_it:')).toBe('🫨 🦦 🇺🇸 :nothing_like_it:')
    expect(emojify(':wave_tone3:')).toBe('👋🏽'); expect(toned('✌️', 5)).toBe('✌🏿'); expect(toned('🐶', 5)).toBe('🐶')
    expect(searchEmoji('pizza')[0].c).toBe('🍕'); expect(emojiHints('so :hedge').map((h) => h[1])).toContain('🦔')
    setTone(1); expect(emojify(':wave:')).toBe('👋🏻'); setTone(0)
  })
})
