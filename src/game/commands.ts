import { rpc, type Rules } from '../backend'
import { MOBS } from '../content/mobs'
import type { Rig } from '../motion/rigs'
import type { Game } from './game'
import { EFFECTS } from './survive'
import { EMOTES } from '../engine/render/figure'
import { ALL_ITEMS, itemInfo } from './items'
import { biomes } from '../engine/gen/biomes'
import { STRUCTURES } from '../engine/gen/structures'

interface Cmd { name: string; args: string; help: string; rank: 0 | 1 | 2; hints?: (g: Game, i: number, a: string[]) => string[]; /** What a hint stands for, shown beside it. */ note?: (id: string, g: Game, i: number) => string | undefined; run: (g: Game, a: string[], rest: string) => void | string | Promise<void | string> }
const names = (g: Game) => g.session.names
const called = (id: string) => itemInfo(id)?.name
const blocks = () => ALL_ITEMS.filter((i) => !i.tool).map((i) => i.id)
/** Who a command is about. `@all` means everyone here. */
const everyone = (n: string) => /^(@all|@a|@everyone|\*)$/i.test(n)
const mine = (g: Game, n: string) => /^(me|@me|@s)$/i.test(n) || n.toLowerCase() === g.session.me.name.toLowerCase()
const whom = (g: Game) => [...names(g), '@all']
/** Full name of a player here, from its beginning or the whole of it. */
const target = (g: Game, n: string) => { if (mine(g, n)) return g.session.me.name; const q = n.replace(/^@/, '').toLowerCase(), l = names(g), hit = l.find((x) => x.toLowerCase() === q) ?? (l.filter((x) => x.toLowerCase().startsWith(q)).length === 1 ? l.find((x) => x.toLowerCase().startsWith(q)) : undefined); if (!hit) throw new Error(`${n} is not here`); return hit }
const isWho = (g: Game, n: string) => { if (everyone(n) || mine(g, n)) return true; try { target(g, n); return true } catch { return false } }
/** Passes something on to another player's game. False when it is about yourself. */
const order = (g: Game, who: string | undefined, what: object) => { if (!who || mine(g, who)) return false; if (g.rank < 1) throw new Error('You can only do that to yourself'); const w = everyone(who) ? '*' : target(g, who); g.session.send({ t: 'order', who: w, ...what }); if (w !== '*') g.info(`Done for ${w}`); return true }
const need = (v: unknown, m: string) => { if (v === undefined || v === '' || Number.isNaN(v)) throw new Error(m) }
const rules = (g: Game, r: Rules) => g.setRules(r)
const onOff = (v: string | undefined, now: boolean) => { if (!v) return !now; if (/^(on|yes|true|1)$/i.test(v)) return true; if (/^(off|no|false|0)$/i.test(v)) return false; throw new Error('Use on or off') }
export const DIFFS = ['Peaceful', 'Easy', 'Normal', 'Hard']
const coord = (s: string, base: number) => (s?.startsWith('~') ? base + (+s.slice(1) || 0) : +s)
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
/** Picks from a list by key or name, from the beginning of either. */
const pickOf = <T extends { key: string; name: string }>(list: T[], q: string, what: string): T => { const k = plain(q), f = list.find((x) => plain(x.key) === k || plain(x.name) === k) ?? list.find((x) => plain(x.key).startsWith(k) || plain(x.name).startsWith(k)) ?? list.find((x) => plain(x.key).includes(k) || plain(x.name).includes(k)); if (!k || !f) throw new Error(`There is no ${what} called ${q || 'that'}`); return f }
/** A world setting for `/gamerule`: what it is now, what it can be, and how to change it. */
interface Rule { name: string; help: string; now: (g: Game) => string; opts: string[]; set: (g: Game, v: string) => Promise<unknown> | void }
const bool = (name: string, key: keyof Rules, help: string, now: (g: Game) => boolean = (g) => g.rules[key] !== false): Rule => ({ name, help, opts: ['on', 'off'], now: (g) => (now(g) ? 'on' : 'off'), set: (g, v) => rules(g, { [key]: onOff(v, now(g)) }) })
const pick = (name: string, key: keyof Rules, help: string, l: [string, unknown][], usual: unknown): Rule => ({ name, help, opts: l.map((x) => x[0]), now: (g) => l.find((x) => x[1] === (g.rules[key] ?? usual))?.[0] ?? '?', set: (g, v) => { const f = l.find((x) => x[0].startsWith(v.toLowerCase())); if (!f) throw new Error(`Choose ${l.map((x) => x[0]).join(', ')}`); return rules(g, { [key]: f[1] }) } })
const num = (name: string, key: keyof Rules, help: string, a: number, b: number, opts: string[]): Rule => ({ name, help, opts, now: (g) => String(g.rules[key] ?? 1), set: (g, v) => { const n = +v; if (!(n >= a && n <= b)) throw new Error(`Give a number from ${a} to ${b}. 1 is the usual`); return rules(g, { [key]: n }) } })
const wilds = (g: Game) => g.session.def.type === 'standard' || g.rules.mode === 'survival'
export const RULES: Rule[] = [
  bool('pvp', 'pvp', 'Players can hurt each other', (g) => g.rules.pvp ?? g.rules.mode === 'survival'),
  bool('keepinventory', 'keepInv', 'Players keep their items when they die', (g) => !!g.rules.keepInv), bool('gravestones', 'graves', 'A gravestone holds on to what someone carried when they die'),
  bool('hunger', 'hunger', 'Players get hungry'), bool('falldamage', 'falls', 'Falling hurts'), pick('difficulty', 'diff', 'How dangerous the world is', DIFFS.map((d, i) => [d.toLowerCase(), i]), 2),
  pick('combat', 'combat', 'Weapons with a cooldown, or as fast as you click', [['modern', 'modern'], ['classic', 'classic']], 'modern'), bool('swordblock', 'block', 'Swords can block'),
  bool('creatures', 'mobs', 'Animals and monsters live here'), pick('monsters', 'horde', 'How many monsters come out at night', [['few', 0], ['some', 1], ['many', 2]], 1),
  pick('defaultmode', 'mode', 'How newcomers start', [['survival', 'survival'], ['creative', 'creative']], 'creative'), bool('visitorfly', 'fly', 'Visitors can fly in creative'),
  bool('blockdamage', 'grief', 'Explosions break blocks'), bool('firespread', 'fire', 'Fire spreads and burns blocks away'), bool('fluidflow', 'flow', 'Water and lava spread'),
  bool('fallingblocks', 'physics', 'Sand and gravel fall', (g) => g.rules.physics ?? g.rules.mode === 'survival'), bool('leafdecay', 'decay', 'Leaves wither once a tree has lost its logs', (g) => g.rules.decay ?? wilds(g)),
  { name: 'growth', help: 'Grass, crops and saplings grow', opts: ['on', 'off'], now: (g) => (g.rules.growth !== 0 ? 'on' : 'off'), set: (g, v) => rules(g, { growth: onOff(v, g.rules.growth !== 0) ? 1 : 0 }) },
  { name: 'daycycle', help: 'Day turns into night', opts: ['on', 'off'], now: (g) => (g.session.env.fixed === null ? 'on' : 'off'), set: (g, v) => { g.session.send({ t: 'env', env: { fixed: onOff(v, g.session.env.fixed === null) ? null : g.hour() } }) } },
  { name: 'weathercycle', help: 'The weather changes by itself', opts: ['on', 'off'], now: (g) => (g.rules.weather ? 'off' : 'on'), set: (g, v) => rules(g, { weather: onOff(v, !g.rules.weather) ? null : g.session.env.weather }) },
  num('dayspeed', 'daySpeed', 'How fast days pass. 1 is a day of 20 minutes', 0.1, 40, ['0.5', '1', '2', '10']), num('gravity', 'gravity', 'How strongly everyone is pulled down', 0.1, 3, ['0.2', '0.5', '1', '2']),
  num('speed', 'speed', 'How fast everyone walks', 0.3, 4, ['0.5', '1', '1.5', '2']), num('jump', 'jump', 'How high everyone jumps', 0.3, 5, ['0.5', '1', '2', '3']),
  bool('vehicles', 'vehicles', 'Vehicles can be launched and driven'), bool('crashdamage', 'crashdamage', 'Crashes break blocks'), bool('freefuel', 'freefuel', 'Engines run without fuel', (g) => g.rules.freefuel ?? g.rules.mode !== 'survival'),
  pick('weapons', 'weapons', 'What cannons, guns and bombs can hurt', [['on', 'on'], ['creatures', 'creatures'], ['off', 'off']], 'on'), pick('nukes', 'nukes', 'What nuclear bombs do: everything, only the show, or nothing', [['on', 'on'], ['effects', 'effects'], ['off', 'off']], 'off'), pick('turrets', 'turrets', 'What Targeting Blocks shoot at', [['everything', 'on'], ['creatures', 'creatures'], ['off', 'off']], 'on'),
  { name: 'areakeepers', help: 'How many Area Keepers can be at work. Each keeps the land around it awake', opts: ['0', '2', '4', '8', '16'], now: (g) => String(g.rules.areakeepers ?? 4), set: (g, v) => { const n = Math.round(+v); if (!(n >= 0 && n <= 16)) throw new Error('Give a number from 0 to 16'); rules(g, { areakeepers: n }) } },
  bool('map', 'map', 'The map and the minimap can be used'), bool('mapplayers', 'mapPlayers', 'Players show on the map'), bool('buildlock', 'locked', 'Only owners can build', (g) => !!g.session.env.locked),
]
/** Other names these settings go by, some from other games. */
const AKA: Record<string, string> = { physics: 'fallingblocks', graves: 'gravestones', keepinv: 'keepinventory', fire: 'firespread', dofiretick: 'firespread', domobspawning: 'creatures', dodaylightcycle: 'daycycle', doweathercycle: 'weathercycle', mobgriefing: 'blockdamage', lock: 'buildlock', defaultgamemode: 'defaultmode', naturalregeneration: 'hunger' }
const ruleOf = (n = '') => { const k = n.toLowerCase(); return RULES.find((r) => r.name === (AKA[k] ?? k)) }
async function setRule(g: Game, r: Rule, v: string) { await r.set(g, v); await new Promise((d) => setTimeout(d, 60)); return `${r.name} is now ${r.opts.length === 2 && r.opts[0] === 'on' ? (onOff(v, false) ? 'on' : 'off') : (r.opts.find((o) => o.startsWith(v.toLowerCase())) ?? v)}` }
/** Where `/back` leads: the place left by the last big jump. */
const LEFT = new WeakMap<Game, [number, number, number]>()
const leave = (g: Game) => LEFT.set(g, [g.body.x, g.body.y, g.body.z])
const PLACES = STRUCTURES.map(([key, name]) => ({ key, name })), DEEP = new Set(['mineshafts', 'dungeons', 'geodes', 'fossils'])
const wild = (g: Game) => { const w = g.stream.generator(); if (!w) throw new Error('This world is flat. Biomes and structures are in standard worlds'); return w }
const pause = () => new Promise((r) => setTimeout(r))
/** The nearest place of a biome, looking outward ring by ring without holding up the game. */
async function nearBiome(g: Game, key: string): Promise<[number, number]> {
  const t = wild(g).terrain, X = Math.floor(g.body.x), Z = Math.floor(g.body.z), b = g.session.def.size / 2, t0 = performance.now(), at = (x: number, z: number) => t.biomeAt(x, z).key === key
  let turn = t0
  for (let r = 0; r < 24000; r += r < 1500 ? 40 : 72) {
    const n = Math.max(1, Math.ceil((6.283 * r) / (r < 1500 ? 48 : 80)))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283, x = Math.round(X + Math.cos(a) * r), z = Math.round(Z + Math.sin(a) * r)
      if (b && (Math.abs(x) > b - 8 || Math.abs(z) > b - 8)) continue
      if (at(x, z) && at(x + 9, z) && at(x - 9, z) && at(x, z + 9) && at(x, z - 9)) return [x, z]
      if ((i & 31) === 31 && performance.now() - turn > 12) { await pause(); turn = performance.now() }
    }
    if (performance.now() - t0 > 12000 || (b && r > b * 2.9)) break
  }
  throw new Error('None found within reach. It may be turned off or very rare in this world')
}
async function nearPlace(g: Game, key: string) {
  const s = wild(g).structures, x = g.body.x, z = g.body.z, off = g.session.def.gen?.structures
  if (off && (off as Record<string, boolean>)[key] === false) throw new Error('This world was made without those')
  const t0 = performance.now()
  for (let r = 0; r < 14; r++) { const l = s.list(key, x, z, r); if (l.length && (r > 0 || l.length > 1)) { const m = s.list(key, x, z, r + 1); return m[0] } if (performance.now() - t0 > 6000) break; await pause() }
  throw new Error('None found within reach')
}
const blocksAway = (g: Game, x: number, z: number) => Math.round(Math.hypot(x - g.body.x, z - g.body.z)).toLocaleString('en')
const member = async (g: Game, who: string, role: string | null) => { await rpc('bb_set_member', { p_game: g.gid, p_user: who, p_role: role }); g.session.send({ t: 'refresh' }) }

/** Vehicles in the world, by number. */
const rigs = (g: Game) => [...g.session.rigs].filter((r) => r.kind === 'craft' && !r.parent).sort((a, b) => a.id - b.id)
const KIND: Record<string, string> = { air: 'Aircraft', ship: 'Airship', land: 'Land vehicle', water: 'Boat', none: 'Vehicle' }
const rigName = (g: Game, r: Rig) => r.name || `${KIND[g.session.works.drive(r).kind]} ${r.id}`
/** The one that was asked for, or else the one you are in or closest to. */
function rigOf(g: Game, q: string): Rig {
  const l = rigs(g), b = g.body, far = (r: Rig) => { const m = r.middle(); return Math.hypot(m[0] - b.x, m[1] - b.y, m[2] - b.z) - r.radius }
  if (!l.length) throw new Error('There are no vehicles in this world')
  if (!q) { const r = l.sort((a, c) => far(a) - far(c))[0]; if (far(r) > 40) throw new Error('No vehicle is close. Give a number from /vehicle list'); return r }
  const r = l.find((x) => String(x.id) === q) ?? l.find((x) => (x.name ?? '').toLowerCase() === q.toLowerCase()) ?? l.find((x) => (x.name ?? '').toLowerCase().includes(q.toLowerCase())); if (!r) throw new Error(`There is no vehicle called ${q}`); return r
}
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const whereIs = (g: Game, r: Rig) => { const m = r.middle(), dx = m[0] - g.body.x, dz = m[2] - g.body.z, d = Math.hypot(dx, dz); return `${Math.round(m[0])}, ${Math.round(m[1])}, ${Math.round(m[2])}` + (d < 6 ? ', right here' : `, ${Math.round(d).toLocaleString('en')} blocks ${WAYS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) & 7]}`) }

export const COMMANDS: Cmd[] = [
  { name: 'help', args: '[command]', help: 'List the commands, or see how to use one', rank: 0, hints: (g) => COMMANDS.filter((c) => c.rank <= g.rank).map((c) => c.name), note: (n) => COMMANDS.find((c) => c.name === n)?.help, run: (g, a) => {
    const q = a[0]?.replace(/^\//, '').toLowerCase()
    if (q) { const c = COMMANDS.find((x) => x.name === q), r = ruleOf(q); if (!c && !r) throw new Error(`There is no command called ${a[0]}`); return c ? `/${c.name} ${c.args}\n${c.help}` : `/gamerule ${r!.name} <${r!.opts.join(' | ')}>\n${r!.help}` }
    for (const [k, t] of ['Everyone', 'Builders', 'Owners'].entries()) if (k <= g.rank) g.info(`${t}: ${COMMANDS.filter((c) => c.rank === k).map((c) => '/' + c.name).join(', ')}`)
    return 'Type /help and a command to see how it works' } },
  { name: 'spawn', args: '[player | @all]', help: 'Return to the spawn point, or send someone there', rank: 0, hints: (g) => (g.rank > 0 ? whom(g) : []), run: (g, a) => { if (!order(g, a[0], { what: 'spawn' })) { leave(g); g.toSpawn() } } },
  { name: 'msg', args: '<player> <text>', help: 'Whisper to someone here', rank: 0, hints: names, run: (g, a, r) => { need(a[1], 'Usage: /msg player text'); g.session.send({ t: 'chat', to: target(g, a[0]), text: r.slice(a[0].length).trim() }) } },
  { name: 'emote', args: '<name>', help: 'Play an emote', rank: 0, hints: () => [...EMOTES], run: (g, a) => g.emote(a[0]) },
  { name: 'who', args: '', help: 'See who is here', rank: 0, run: (g) => names(g).join(', ') },
  { name: 'waypoint', args: '<add name [x y z] | go name | share name player | show name | hide name | remove name | list>', help: 'Mark places on your own map, or share a mark', rank: 0, hints: (g, i) => (i === 0 ? ['add', 'go', 'share', 'show', 'hide', 'remove', 'list'] : i === 2 ? whom(g) : g.waypoints.map((w) => w.name)), run: (g, a) => {
    const find = (n: string) => { const w = g.waypoints.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (!w) throw new Error(`You have no waypoint called ${n}`); return w }
    if (a[0] === 'list') return g.waypoints.map((w) => `${w.name} (${w.x} ${w.y} ${w.z}${w.off ? ', hidden' : ''})`).join(', ') || 'You have no waypoints yet'
    need(a[1], 'Usage: /waypoint add name')
    if (a[0] === 'add') { const p = a.length > 4 ? [coord(a[a.length - 3], g.body.x), coord(a[a.length - 2], g.body.y), coord(a[a.length - 1], g.body.z)] : [NaN], there = !p.some(Number.isNaN), n = a.slice(1, there ? -3 : undefined).join(' '), [x, y, z] = there ? p : [g.body.x, g.body.y, g.body.z]; g.addWay(n, Math.floor(x), Math.floor(y), Math.floor(z)); return `Marked ${n}` }
    if (a[0] === 'show' || a[0] === 'hide') { const w = find(a.slice(1).join(' ')); g.setWay(w.id, { off: a[0] === 'hide' || undefined }); return `${w.name} is ${a[0] === 'hide' ? 'hidden' : 'shown'} now` }
    if (a[0] === 'remove') { const w = find(a.slice(1).join(' ')); g.removeWay(w.id); return `Removed ${w.name}` }
    if (a[0] === 'share') { const to = a[a.length - 1]; need(a[2], 'Usage: /waypoint share name player'); g.shareWay(find(a.slice(1, -1).join(' ')), [everyone(to) ? '*' : target(g, to)]); return }
    if (a[0] === 'go') { const w = find(a.slice(1).join(' ')); if (!g.jumps) throw new Error('You can only jump to waypoints in creative'); leave(g); g.goTo(w); return }
    throw new Error('Use add, go, share, show, hide, remove or list') } },
  { name: 'seed', args: '', help: 'Show the number this world grew from', rank: 1, run: (g) => (g.session.def.type === 'standard' ? `Seed: ${g.session.def.seed}` : 'This world is flat, so it has no seed') },
  { name: 'fly', args: '[player | @all] [on | off]', help: 'Start or stop flying, also in survival', rank: 0, hints: (g, i) => (i ? ['on', 'off'] : ['on', 'off', ...(g.rank > 1 ? whom(g) : [])]), run: (g, a) => { const sw = a.find((x) => /^(on|off)$/i.test(x)), who = a.find((x) => x !== sw), on = sw ? sw.toLowerCase() === 'on' : undefined; if (order(g, who, { what: 'fly', on })) return; return g.flyCommand(on) } },
  { name: 'tp', args: '<player | x y z | player to-player | @all player>', help: 'Teleport yourself or others', rank: 1, hints: (g, i) => (i ? names(g) : whom(g)), run: (g, a) => {
    const at = (n: string) => { const w = target(g, n); return [...g.session.players.values()].find((q) => q.name === w)! }
    if (a.length === 3) { const p = [coord(a[0], g.body.x), coord(a[1], g.body.y), coord(a[2], g.body.z)]; if (p.some(Number.isNaN)) throw new Error('Usage: /tp x y z'); leave(g); return g.teleport(p[0], p[1], p[2]) }
    need(a[0], 'Usage: /tp player')
    if (a.length === 4) { const p = [coord(a[1], g.body.x), coord(a[2], g.body.y), coord(a[3], g.body.z)]; if (p.some(Number.isNaN)) throw new Error('Usage: /tp player x y z'); g.session.send({ t: 'tp', who: everyone(a[0]) ? '*' : target(g, a[0]), x: p[0], y: p[1], z: p[2] }); return }
    if (a.length === 2) { const t = mine(g, a[1]) ? g.session.pose : at(a[1]); if (mine(g, a[0])) { leave(g); return g.teleport(t.x, t.y, t.z) } g.session.send({ t: 'tp', who: everyone(a[0]) ? '*' : target(g, a[0]), x: t.x, y: t.y, z: t.z }); return }
    const p = at(a[0]); leave(g); g.teleport(p.x, p.y, p.z) } },
  { name: 'back', args: '', help: 'Return to where you were before you last teleported', rank: 1, run: (g) => { const p = LEFT.get(g); if (!p) throw new Error('You have not teleported yet'); leave(g); g.teleport(...p) } },
  { name: 'top', args: '', help: 'Go up to the surface above you', rank: 1, run: (g) => { leave(g); g.visit(Math.floor(g.body.x), 300, Math.floor(g.body.z), false) } },
  { name: 'tpbiome', args: '<biome>', help: 'Teleport to the nearest place of a biome', rank: 1, hints: () => biomes.map((b) => b.key), note: (k) => biomes.find((b) => b.key === k)?.name, run: async (g, a, r) => { const b = pickOf(biomes, r, 'biome'); if (biomes[g.stream.biomeAt(Math.floor(g.body.x), Math.floor(g.body.z))]?.key === b.key && g.stream.generator()) return `You are in ${b.name} already`; g.info(`Looking for ${b.name}…`); const [x, z] = await nearBiome(g, b.key), d = blocksAway(g, x, z); leave(g); g.visit(x, 300, z, false); return `${b.name}, ${d} blocks from where you were` } },
  { name: 'tpstructure', args: '<structure>', help: 'Teleport to the nearest structure of a kind', rank: 1, hints: () => PLACES.map((p) => p.key), note: (k) => PLACES.find((b) => b.key === k)?.name, run: async (g, a, r) => { const p = pickOf(PLACES, r, 'structure'), s = await nearPlace(g, p.key), d = blocksAway(g, s.x, s.z); leave(g); g.visit(s.x, s.y, s.z, DEEP.has(p.key) || (p.key === 'sunken' || p.key === 'shipwrecks')); return `${p.name}, ${d} blocks from where you were` } },
  { name: 'locate', args: '<biome | structure>', help: 'Find the nearest biome or structure without going there', rank: 1, hints: () => [...PLACES.map((p) => p.key), ...biomes.map((b) => b.key)], note: (k) => (PLACES.find((b) => b.key === k) ?? biomes.find((b) => b.key === k))?.name, run: async (g, a, r) => { let p: { key: string; name: string } | null = null; try { p = pickOf(PLACES, r, '') } catch { /* a biome then */ } if (p) { const s = await nearPlace(g, p.key); return `${p.name}: ${s.x} ${s.y} ${s.z}, ${blocksAway(g, s.x, s.z)} blocks away` } const b = pickOf(biomes, r, 'biome or structure'), [x, z] = await nearBiome(g, b.key); return `${b.name}: ${x} ${z}, ${blocksAway(g, x, z)} blocks away` } },
  { name: 'give', args: '[player | @all] <item> [count]', help: 'Hand out items, to yourself or to someone here', rank: 1, hints: (g, i) => (i === 0 ? [...whom(g), ...ALL_ITEMS.map((x) => x.id)] : i === 1 ? ALL_ITEMS.map((x) => x.id) : i === 2 ? names(g) : []), note: called, run: (g, a) => {
    // Both "/give Sam torch 5" and "/give torch 5 Sam" work.
    let who = '', l = [...a]
    if (l[0] && !itemInfo(l[0]) && isWho(g, l[0])) who = l.shift()!
    else if (l[2]) who = l[2]
    else if (l[1] && isNaN(+l[1])) { who = l[1]; l = [l[0]] }
    need(l[0], 'Usage: /give player item count')
    const i = itemInfo(l[0]); if (!i) throw new Error(`There is no item or player called ${l[0]}`)
    const n = Math.max(1, Math.min(2304, +l[1] || i.max)), what = `${n} × ${i.name}`
    if (!who || mine(g, who)) { g.inv.give(i.id, n); return `Gave you ${what}` }
    g.session.send({ t: 'give', who: everyone(who) ? '*' : target(g, who), id: i.id, n }); return `Gave ${what} to ${everyone(who) ? 'everyone' : target(g, who)}` } },
  { name: 'clear', args: '[player | @all]', help: 'Empty an inventory', rank: 1, hints: whom, run: (g, a) => { if (order(g, a[0], { what: 'clear' })) return; g.inv.clear(); return 'Inventory cleared' } },
  { name: 'heal', args: '[player | @all]', help: 'Restore health and hunger', rank: 1, hints: whom, run: (g, a) => { if (order(g, a[0], { what: 'heal' })) return; g.survive.hp = 20; g.survive.food = 20; g.survive.sat = 10; g.survive.show(); return 'All better' } },
  { name: 'effect', args: '<effect> [seconds] [player | @all]', help: 'Give a status effect', rank: 2, hints: (g, i) => (i === 0 ? Object.keys(EFFECTS) : i === 2 ? whom(g) : []), note: (k) => EFFECTS[k as keyof typeof EFFECTS], run: (g, a) => { const k = a[0] as keyof typeof EFFECTS; if (!EFFECTS[k]) throw new Error(`Choose ${Object.keys(EFFECTS).join(', ')}`); const sec = +a[1] || 30, who = isNaN(+a[1]) ? a[1] : a[2]; if (order(g, who, { what: 'effect', id: k, sec })) return; g.survive.effect(k, sec); return EFFECTS[k] } },
  { name: 'kill', args: '[player | @all]', help: 'Return someone in survival to their bed or the spawn', rank: 2, hints: whom, run: (g, a) => { if (order(g, a[0], { what: 'kill' })) return; if (g.mode !== 'survival') throw new Error('Only players in survival can die'); g.survive.end() } },
  { name: 'size', args: '<0.1-4 | reset> [player | @all]', help: 'Grow or shrink, yourself or others in creative', rank: 0, hints: (g, i) => (i ? (g.rank > 1 ? whom(g) : []) : ['reset', '0.1', '0.25', '0.5', '0.75', '1.5', '2', '3', '4']), run: (g, a) => {
    need(a[0], 'Usage: /size 0.5')
    const v = /^(reset|normal|off)$/i.test(a[0] ?? '') ? 1 : +a[0].replace(/x$/i, ''); if (!(v >= 0.1 && v <= 4)) throw new Error('Choose a size from 0.1 to 4. 1 is the usual size')
    if (order(g, a[1], { what: 'size', v })) return
    if (g.mode !== 'creative') throw new Error('You can only change size in creative mode')
    const no = g.tiny.resize(v); if (no) throw new Error(no); return v === 1 ? 'Back to your usual size' : `You are now ${v}× your usual size` } },
  { name: 'fill', args: '<block>', help: 'Fill the editor selection', rank: 1, hints: (_, i) => (i ? [] : blocks()), note: called, run: (g, a) => { g.editor.fill(a[0]) } },
  { name: 'replace', args: '<from | all> <to>', help: 'Swap one block for another in the selection', rank: 1, hints: (_, i) => (i > 1 ? [] : i ? blocks() : ['all', ...blocks()]), note: called, run: (g, a) => { need(a[1], 'Usage: /replace from to'); g.editor.replace(a[0], a[1]) } },
  { name: 'undo', args: '[count]', help: 'Undo your last edits', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.undo() } },
  { name: 'redo', args: '[count]', help: 'Redo', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.redo() } },
  { name: 'time', args: '<0-24 | 14:30 | +2 | dawn | day | noon | dusk | night | midnight | flow | stop>', help: 'Set or freeze the time of day', rank: 2, hints: () => ['dawn', 'day', 'noon', 'dusk', 'night', 'midnight', 'flow', 'stop'], run: (g, a) => {
    if (a[0] === 'flow') return g.session.send({ t: 'env', env: { fixed: null } })
    if (a[0] === 'stop') return g.session.send({ t: 'env', env: { fixed: g.hour() } })
    const m = /^(\d{1,2}):(\d{2})$/.exec(a[0] ?? ''), h = { dawn: 6, day: 9, noon: 12, dusk: 18.2, night: 22, midnight: 0 }[a[0]] ?? (m ? +m[1] + +m[2] / 60 : /^[+-]/.test(a[0] ?? '') ? (((g.hour() + +a[0]) % 24) + 24) % 24 : a[0] ? +a[0] : NaN)
    if (!(h >= 0 && h <= 24)) throw new Error('Give an hour from 0 to 24')
    g.session.send({ t: 'env', env: g.session.env.fixed !== null ? { fixed: h } : { off: g.session.env.off + h - g.hour() } }); return `It is ${Math.floor(h) % 24}:${String(Math.floor((h % 1) * 60 + 0.01)).padStart(2, '0')} now` } },
  { name: 'weather', args: '<clear | rain | snow | auto>', help: 'Change the weather, or let it change by itself', rank: 2, hints: () => ['clear', 'rain', 'snow', 'auto'], run: async (g, a) => { if (a[0] === 'auto') { await rules(g, { weather: null }); return 'The weather now changes by itself' } if (!['clear', 'rain', 'snow'].includes(a[0])) throw new Error('Choose clear, rain, snow or auto'); g.session.send({ t: 'env', env: { weather: a[0] } }) } },
  { name: 'gamemode', args: '<survival | creative> [player | @all]', help: 'Change how you or someone else plays', rank: 1, hints: (g, i) => (i ? whom(g) : ['survival', 'creative']), run: (g, a) => { const m = ({ s: 'survival', c: 'creative', survival: 'survival', creative: 'creative' } as const)[a[0] as 's']; if (!m) throw new Error('Choose survival or creative'); if (a[1] && !mine(g, a[1])) { if (g.rank < 2) throw new Error('Only owners can change how others play'); g.session.send({ t: 'mode', who: everyone(a[1]) ? '*' : target(g, a[1]), mode: m }); return } g.setMode(m) } },
  { name: 'gamerule', args: '<rule> [value]', help: 'See or change a rule of this world, as in /gamerule pvp true', rank: 2, hints: (_, i, a) => (i === 0 ? RULES.map((r) => r.name) : i === 1 ? ruleOf(a[0])?.opts ?? [] : []), note: (k, g, i) => { if (i) return; const r = ruleOf(k); return r && `${r.now(g)} · ${r.help}` }, run: (g, a) => {
    if (!a[0]) return RULES.map((r) => `${r.name} ${r.now(g)}`).join(', ')
    const r = ruleOf(a[0]); if (!r) throw new Error(`There is no rule called ${a[0]}. Type /gamerule and a space to see them all`)
    return a[1] ? setRule(g, r, a[1]) : `${r.name} is ${r.now(g)}. ${r.help}` } },
  { name: 'difficulty', args: '<peaceful | easy | normal | hard>', help: 'How dangerous the world is', rank: 2, hints: () => DIFFS.map((d) => d.toLowerCase()), run: (g, a) => { need(a[0], 'Choose peaceful, easy, normal or hard'); return setRule(g, ruleOf('difficulty')!, a[0]) } },
  { name: 'summon', args: '<creature> [count]', help: 'Bring a creature here', rank: 1, hints: (_, i) => (i ? [] : MOBS.map((m) => m.key)), note: (k) => MOBS.find((m) => m.key === k)?.name, run: (g, a) => { const k = MOBS.find((m) => m.key === a[0]); if (!k) throw new Error(`There is no creature called ${a[0] ?? 'that'}`); const f = g.forward(); for (let i = 0; i < Math.max(1, Math.min(20, +a[1] || 1)); i++) g.session.send({ t: 'spawn', k: k.key, x: g.body.x + (f.x * 3 + (Math.random() - 0.5) * 2) * g.scale, y: g.body.y + 0.2, z: g.body.z + (f.z * 3 + (Math.random() - 0.5) * 2) * g.scale }); return `Called up ${k.name}` } },
  { name: 'clearmobs', args: '[all | hostile]', help: 'Remove creatures near players', rank: 2, hints: () => ['all', 'hostile'], run: (g, a) => { g.session.send({ t: 'clearmobs', what: a[0] === 'hostile' ? 'hostile' : 'all' }); return } },
  { name: 'clearitems', args: '', help: 'Remove everything lying on the ground', rank: 2, run: (g) => { g.session.send({ t: 'cleardrops' }) } },
  { name: 'vehicle', args: '<list | find | go | right | dock | remove> [number or name]', help: 'List and find vehicles, go to one, put it upright, turn it back into blocks, or remove it', rank: 1, hints: (g, i) => (i ? rigs(g).map((r) => r.name || String(r.id)) : ['list', 'find', 'go', 'right', 'dock', 'remove']), run: (g, a) => {
    const what = a[0] ?? 'list', q = a.slice(1).join(' '), op = (o: string, r: Rig) => g.session.send({ t: 'rig', op: o, id: r.id })
    if (what === 'list') { const l = rigs(g); if (!l.length) return 'There are no vehicles in this world'; for (const r of l.slice(0, 30)) g.info(`${r.id}: ${rigName(g, r)}, ${g.session.rigs.family(r).reduce((n, x) => n + x.count, 0).toLocaleString('en')} blocks, at ${whereIs(g, r)}${r.owner && !r.towed ? `, driven by ${g.session.players.get(r.owner)?.name ?? 'someone'}` : ''}`); return l.length > 30 ? `And ${l.length - 30} more` : undefined }
    const r = rigOf(g, q), n = rigName(g, r)
    if (what === 'find') return `${n} is at ${whereIs(g, r)}`
    if (what === 'go') { leave(g); const m = r.middle(); g.visit(Math.floor(m[0]), Math.ceil(m[1] + (r.box[4] - r.box[1]) / 2 + 1), Math.floor(m[2]), true); return }
    if (what === 'right') return op('right', r)
    if (what === 'dock') return op('dock', r)
    if (what === 'remove') { op('remove', r); return `Removed ${n}` }
    throw new Error('Use list, find, go, right, dock or remove') } },
  { name: 'extinguish', args: '', help: 'Put out every fire near players', rank: 1, run: (g) => { g.session.send({ t: 'douse' }) } },
  { name: 'setspawn', args: '', help: 'Make this the spawn point', rank: 2, run: async (g) => { await rules(g, { spawn: [g.body.x, g.body.y, g.body.z, g.yaw].map((v) => Math.round(v * 100) / 100) as [number, number, number, number] }); return 'Spawn point set' } },
  { name: 'announce', args: '<text>', help: 'Show a message to everyone', rank: 2, run: (g, _, r) => { need(r, 'Say something'); g.session.send({ t: 'chat', kind: 'announce', text: r }) } },
  { name: 'kick', args: '<player> [reason]', help: 'Remove a player for now', rank: 2, hints: names, run: (g, a, r) => { need(a[0], 'Who?'); g.session.send({ t: 'kick', who: target(g, a[0]), why: r.slice(a[0].length).trim() }) } },
  { name: 'ban', args: '<player>', help: 'Ban a player from this game', rank: 2, hints: names, run: async (g, a) => { need(a[0], 'Who?'); await member(g, a[0], 'banned'); return `${a[0]} is banned from this game` } },
  { name: 'unban', args: '<player>', help: 'Lift a ban', rank: 2, run: async (g, a) => { need(a[0], 'Who?'); await member(g, a[0], null); return `${a[0]} may join again` } },
  { name: 'role', args: '<player> <coowner | builder | visitor>', help: 'Set what a player may do', rank: 2, hints: (g, i) => (i ? ['coowner', 'builder', 'visitor'] : names(g)), run: async (g, a) => { if (!['coowner', 'builder', 'visitor'].includes(a[1])) throw new Error('Choose coowner, builder or visitor'); await member(g, a[0], a[1] === 'visitor' ? null : a[1]); return `${a[0]} is now a ${a[1]}` } },
  { name: 'lock', args: '', help: 'Stop or allow building for builders', rank: 2, run: async (g) => { const l = !g.session.env.locked; await rules(g, { locked: l }); return l ? 'Building is locked' : 'Building is open' } },
  { name: 'save', args: '[note]', help: 'Save a named version now', rank: 2, run: (g, _, r) => g.session.send({ t: 'save', note: r }) },
  { name: 'rollback', args: '[steps back]', help: 'Return to an earlier save', rank: 2, run: async (g, a) => { const v = await rpc<any[]>('bb_versions', { p_game: g.gid }), t = v[Math.max(1, +a[0] || 1)]; if (!t) throw new Error('There is no earlier version'); await rpc('bb_restore', { p_game: g.gid, p_version: t.id }); g.session.send({ t: 'reload' }) } },
]
/** An old map leads to the nearest forgotten place that is not on the player's own map yet. */
export async function oldMap(g: Game): Promise<{ name: string; x: number; y: number; z: number } | null> {
  const s = g.stream.generator()?.structures, x = g.body.x, z = g.body.z; if (!s) return null
  const off = (g.session.def.gen?.structures ?? {}) as Record<string, boolean>, keys = PLACES.filter((p) => !['villages', 'dungeons', 'camps', 'wells', 'fossils', 'graveyards', 'ruins'].includes(p.key) && off[p.key] !== false)
  let best: { name: string; x: number; y: number; z: number } | null = null, bd = Infinity
  for (const p of keys) {
    for (let r = 0; r < 4; r++) {
      const l = s.list(p.key, x, z, r).filter((q) => Math.hypot(q.x - x, q.z - z) > 90 && !g.ways.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < 40))
      if (!l.length) continue
      const d = Math.hypot(l[0].x - x, l[0].z - z); if (d < bd) { bd = d; best = { name: p.name, x: l[0].x, y: l[0].y, z: l[0].z } }
      break
    }
    await pause()
  }
  return best
}
/** How many letters have to change to get from one word to another. */
function apart(a: string, b: string) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q } return p[b.length] }
export async function runCommand(g: Game, line: string) {
  const [n, ...a] = line.slice(1).trim().split(/\s+/), k = n.toLowerCase(), c = COMMANDS.find((x) => x.name === k), r = c ? undefined : ruleOf(k), l = a.filter(Boolean)
  try {
    if (!c && !r) { const near = COMMANDS.filter((x) => x.rank <= g.rank).map((x) => [x.name.startsWith(k) && k.length > 1 ? 0 : apart(k, x.name), x.name] as const).sort((x, y) => x[0] - y[0])[0]; throw new Error(near[0] <= 2 ? `There is no command /${n}. Did you mean /${near[1]}?` : `There is no command /${n}. Type /help to see them all`) }
    if ((c?.rank ?? 2) > g.rank) throw new Error('You do not have permission to use that command')
    // Rules also work without the "gamerule" in front. On its own, a switch flips.
    const said = c ? await c.run(g, l, line.slice(1).trim().slice(n.length).trim()) : l[0] || r!.opts[0] === 'on' ? await setRule(g, r!, l[0] ?? (r!.now(g) === 'on' ? 'off' : 'on')) : `${r!.name} is ${r!.now(g)}. ${r!.help}`
    if (said) g.info(said)
  } catch (e) { g.info((e as Error).message) }
}
/** A suggestion: what it says, what it means, and what the line becomes. */
export interface Hint { show: string; note?: string; text: string }
/** Everything that could come next in the chat box: commands, their arguments, and player names. */
export function complete(g: Game, text: string): Hint[] {
  if (!text.startsWith('/')) { const w = /@?(\w+)$/.exec(text)?.[1]?.toLowerCase(); return w ? names(g).filter((x) => x.toLowerCase().startsWith(w)).map((x) => ({ show: x, text: text.slice(0, text.length - w.length) + x + ' ' })) : [] }
  const p = text.slice(1).split(/\s+/), k = p[0].toLowerCase(), last = p[p.length - 1].toLowerCase()
  if (p.length === 1) { const l = COMMANDS.filter((c) => c.rank <= g.rank), at = (c: Cmd) => (c.name.startsWith(k) ? 0 : c.name.includes(k) ? 1 : 2); return [...l.filter((c) => !at(c)), ...l.filter((c) => at(c) === 1)].map((c) => ({ show: '/' + c.name, note: c.help, text: `/${c.name} ` })) }
  const c = COMMANDS.find((x) => x.name === k), i = p.length - 2, l = !c ? ruleOf(k)?.opts ?? [] : c.rank <= g.rank ? c.hints?.(g, i, p.slice(1)) ?? [] : []
  const fit = l.map((h) => { const a = h.toLowerCase(), n = c?.note?.(h, g, i); return { h, n, at: a === last ? 3 : a.startsWith(last) ? 0 : a.includes(last) ? 1 : c?.name !== 'gamerule' && n?.toLowerCase().includes(last) ? 2 : 3 } })
  return [0, 1, 2].flatMap((o) => fit.filter((f) => f.at === o)).map((f) => ({ show: f.h, note: f.n, text: text.slice(0, text.length - last.length) + f.h + ' ' }))
}
/** How to use the command that is being typed. */
export const usage = (text: string) => { const n = /^\/(\S+)\s/.exec(text)?.[1].toLowerCase(), c = COMMANDS.find((x) => x.name === n), r = n && !c ? ruleOf(n) : undefined; return c ? [`/${c.name} ${c.args}`, c.help] : r ? [`/${r.name} <${r.opts.join(' | ')}>`, r.help] : null }
