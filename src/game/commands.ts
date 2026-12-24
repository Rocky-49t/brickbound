import { rpc, type Rules } from '../backend'
import { MOBS } from '../content/mobs'
import type { Game } from './game'
import { EFFECTS } from './survive'
import { EMOTES } from '../engine/render/figure'
import { ALL_ITEMS, itemInfo } from './items'
import { biomes } from '../engine/gen/biomes'
import { STRUCTURES } from '../engine/gen/structures'

interface Cmd { name: string; args: string; help: string; rank: 0 | 1 | 2; hints?: (g: Game, i: number) => string[]; run: (g: Game, a: string[], rest: string) => void | string | Promise<void | string> }
const names = (g: Game) => g.session.names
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
const SWITCH = () => ['on', 'off']
/** A world setting that is simply on or off. */
const toggle = (name: string, key: keyof Rules, what: string, fallback = true): Cmd => ({ name, args: '[on | off]', help: `Turn ${what} on or off`, rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], (g.rules[key] as boolean | undefined) ?? fallback); await rules(g, { [key]: v }); return `${what[0].toUpperCase() + what.slice(1)} ${/s$/.test(what) && !/ss$/.test(what) ? 'are' : 'is'} now ${v ? 'on' : 'off'}` } })
export const DIFFS = ['Peaceful', 'Easy', 'Normal', 'Hard']
const coord = (s: string, base: number) => (s?.startsWith('~') ? base + (+s.slice(1) || 0) : +s)
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
/** Picks from a list by key or name, from the beginning of either. */
const pickOf = <T extends { key: string; name: string }>(list: T[], q: string, what: string): T => { const k = plain(q), f = list.find((x) => plain(x.key) === k || plain(x.name) === k) ?? list.find((x) => plain(x.key).startsWith(k) || plain(x.name).startsWith(k)) ?? list.find((x) => plain(x.key).includes(k) || plain(x.name).includes(k)); if (!k || !f) throw new Error(`There is no ${what} called ${q || 'that'}`); return f }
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

export const COMMANDS: Cmd[] = [
  { name: 'help', args: '', help: 'List the commands you can use', rank: 0, run: (g) => { for (const c of COMMANDS.filter((c) => c.rank <= g.rank)) g.info(`/${c.name} ${c.args} · ${c.help}`) } },
  { name: 'spawn', args: '[player | @all]', help: 'Return to the spawn point, or send someone there', rank: 0, hints: (g) => (g.rank > 0 ? whom(g) : []), run: (g, a) => { if (!order(g, a[0], { what: 'spawn' })) g.toSpawn() } },
  { name: 'msg', args: '<player> <text>', help: 'Whisper to someone here', rank: 0, hints: names, run: (g, a, r) => { need(a[1], 'Usage: /msg player text'); g.session.send({ t: 'chat', to: target(g, a[0]), text: r.slice(a[0].length).trim() }) } },
  { name: 'emote', args: '<name>', help: 'Play an emote', rank: 0, hints: () => [...EMOTES], run: (g, a) => g.emote(a[0]) },
  { name: 'who', args: '', help: 'See who is here', rank: 0, run: (g) => names(g).join(', ') },
  { name: 'waypoint', args: '<add name | share name player | remove name | list>', help: 'Mark this place on your map, or share a mark', rank: 0, hints: (g, i) => (i === 0 ? ['add', 'share', 'remove', 'list'] : i === 2 ? names(g) : g.waypoints.map((w) => w.name)), run: (g, a) => {
    const find = (n: string) => { const w = g.waypoints.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (!w) throw new Error(`You have no waypoint called ${n}`); return w }
    if (a[0] === 'list') return g.waypoints.map((w) => `${w.name} (${w.x} ${w.y} ${w.z})`).join(', ') || 'You have no waypoints yet'
    need(a[1], 'Usage: /waypoint add name')
    if (a[0] === 'add') { const n = a.slice(1).join(' '); g.addWay(n, Math.floor(g.body.x), Math.floor(g.body.y), Math.floor(g.body.z)); return `Marked ${n}` }
    if (a[0] === 'remove') { const w = find(a.slice(1).join(' ')); g.removeWay(w.id); return `Removed ${w.name}` }
    if (a[0] === 'share') { const to = a[a.length - 1]; need(a[2], 'Usage: /waypoint share name player'); g.shareWay(find(a.slice(1, -1).join(' ')), to); return }
    throw new Error('Use add, share, remove or list') } },
  { name: 'seed', args: '', help: 'Show the number this world grew from', rank: 1, run: (g) => (g.session.def.type === 'standard' ? `Seed: ${g.session.def.seed}` : 'This world is flat, so it has no seed') },
  { name: 'fly', args: '[player | @all] [on | off]', help: 'Start or stop flying, also in survival', rank: 0, hints: (g, i) => (i ? ['on', 'off'] : ['on', 'off', ...(g.rank > 1 ? whom(g) : [])]), run: (g, a) => { const sw = a.find((x) => /^(on|off)$/i.test(x)), who = a.find((x) => x !== sw), on = sw ? sw.toLowerCase() === 'on' : undefined; if (order(g, who, { what: 'fly', on })) return; return g.flyCommand(on) } },
  { name: 'tp', args: '<player | x y z | player to-player | @all player>', help: 'Teleport yourself or others', rank: 1, hints: (g, i) => (i ? names(g) : whom(g)), run: (g, a) => {
    const at = (n: string) => { const w = target(g, n); return [...g.session.players.values()].find((q) => q.name === w)! }
    if (a.length === 3) { const p = [coord(a[0], g.body.x), coord(a[1], g.body.y), coord(a[2], g.body.z)]; if (p.some(Number.isNaN)) throw new Error('Usage: /tp x y z'); return g.teleport(p[0], p[1], p[2]) }
    need(a[0], 'Usage: /tp player')
    if (a.length === 4) { const p = [coord(a[1], g.body.x), coord(a[2], g.body.y), coord(a[3], g.body.z)]; if (p.some(Number.isNaN)) throw new Error('Usage: /tp player x y z'); g.session.send({ t: 'tp', who: everyone(a[0]) ? '*' : target(g, a[0]), x: p[0], y: p[1], z: p[2] }); return }
    if (a.length === 2) { const t = mine(g, a[1]) ? g.session.pose : at(a[1]); if (mine(g, a[0])) return g.teleport(t.x, t.y, t.z); g.session.send({ t: 'tp', who: everyone(a[0]) ? '*' : target(g, a[0]), x: t.x, y: t.y, z: t.z }); return }
    const p = at(a[0]); g.teleport(p.x, p.y, p.z) } },
  { name: 'tpbiome', args: '<biome>', help: 'Teleport to the nearest place of a biome', rank: 1, hints: () => biomes.map((b) => b.key), run: async (g, a, r) => { const b = pickOf(biomes, r, 'biome'); if (biomes[g.stream.biomeAt(Math.floor(g.body.x), Math.floor(g.body.z))]?.key === b.key && g.stream.generator()) return `You are in ${b.name} already`; g.info(`Looking for ${b.name}…`); const [x, z] = await nearBiome(g, b.key), d = blocksAway(g, x, z); g.visit(x, 300, z, false); return `${b.name}, ${d} blocks from where you were` } },
  { name: 'tpstructure', args: '<structure>', help: 'Teleport to the nearest structure of a kind', rank: 1, hints: () => PLACES.map((p) => p.key), run: async (g, a, r) => { const p = pickOf(PLACES, r, 'structure'), s = await nearPlace(g, p.key), d = blocksAway(g, s.x, s.z); g.visit(s.x, s.y, s.z, DEEP.has(p.key) || (p.key === 'sunken' || p.key === 'shipwrecks')); return `${p.name}, ${d} blocks from where you were` } },
  { name: 'locate', args: '<biome | structure>', help: 'Find the nearest biome or structure without going there', rank: 1, hints: () => [...PLACES.map((p) => p.key), ...biomes.map((b) => b.key)], run: async (g, a, r) => { let p: { key: string; name: string } | null = null; try { p = pickOf(PLACES, r, '') } catch { /* a biome then */ } if (p) { const s = await nearPlace(g, p.key); return `${p.name}: ${s.x} ${s.y} ${s.z}, ${blocksAway(g, s.x, s.z)} blocks away` } const b = pickOf(biomes, r, 'biome or structure'), [x, z] = await nearBiome(g, b.key); return `${b.name}: ${x} ${z}, ${blocksAway(g, x, z)} blocks away` } },
  { name: 'give', args: '[player | @all] <item> [count]', help: 'Hand out items, to yourself or to someone here', rank: 1, hints: (g, i) => (i === 0 ? [...whom(g), ...ALL_ITEMS.map((x) => x.id)] : i === 1 ? ALL_ITEMS.map((x) => x.id) : i === 2 ? names(g) : []), run: (g, a) => {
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
  { name: 'effect', args: '<effect> [seconds] [player | @all]', help: 'Give a status effect', rank: 2, hints: (g, i) => (i === 0 ? Object.keys(EFFECTS) : i === 2 ? whom(g) : []), run: (g, a) => { const k = a[0] as keyof typeof EFFECTS; if (!EFFECTS[k]) throw new Error(`Choose ${Object.keys(EFFECTS).join(', ')}`); const sec = +a[1] || 30, who = isNaN(+a[1]) ? a[1] : a[2]; if (order(g, who, { what: 'effect', id: k, sec })) return; g.survive.effect(k, sec); return EFFECTS[k] } },
  { name: 'kill', args: '[player | @all]', help: 'Return someone in survival to their bed or the spawn', rank: 2, hints: whom, run: (g, a) => { if (order(g, a[0], { what: 'kill' })) return; if (g.mode !== 'survival') throw new Error('Only players in survival can die'); g.survive.end() } },
  { name: 'size', args: '<0.1-4 | reset> [player | @all]', help: 'Grow or shrink, yourself or others in creative', rank: 0, hints: (g, i) => (i ? (g.rank > 1 ? whom(g) : []) : ['reset', '0.1', '0.25', '0.5', '0.75', '1.5', '2', '3', '4']), run: (g, a) => {
    need(a[0], 'Usage: /size 0.5')
    const v = /^(reset|normal|off)$/i.test(a[0] ?? '') ? 1 : +a[0].replace(/x$/i, ''); if (!(v >= 0.1 && v <= 4)) throw new Error('Choose a size from 0.1 to 4. 1 is the usual size')
    if (order(g, a[1], { what: 'size', v })) return
    if (g.mode !== 'creative') throw new Error('You can only change size in creative mode')
    const no = g.tiny.resize(v); if (no) throw new Error(no); return v === 1 ? 'Back to your usual size' : `You are now ${v}× your usual size` } },
  { name: 'fill', args: '<block>', help: 'Fill the editor selection', rank: 1, hints: blocks, run: (g, a) => { g.editor.fill(a[0]) } },
  { name: 'replace', args: '<from | all> <to>', help: 'Swap one block for another in the selection', rank: 1, hints: () => ['all', ...blocks()], run: (g, a) => { need(a[1], 'Usage: /replace from to'); g.editor.replace(a[0], a[1]) } },
  { name: 'undo', args: '[count]', help: 'Undo your last edits', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.undo() } },
  { name: 'redo', args: '[count]', help: 'Redo', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.redo() } },
  { name: 'time', args: '<0-24 | day | noon | dusk | night | flow | stop>', help: 'Set or freeze the time of day', rank: 2, hints: () => ['day', 'noon', 'dusk', 'night', 'flow', 'stop'], run: (g, a) => {
    if (a[0] === 'flow') return g.session.send({ t: 'env', env: { fixed: null } })
    if (a[0] === 'stop') return g.session.send({ t: 'env', env: { fixed: g.hour() } })
    const h = { day: 9, noon: 12, dusk: 18.2, night: 22 }[a[0]] ?? +a[0]
    if (!(h >= 0 && h <= 24)) throw new Error('Give an hour from 0 to 24')
    g.session.send({ t: 'env', env: g.session.env.fixed !== null ? { fixed: h } : { off: g.session.env.off + h - g.hour() } }); return `Time set to ${h}` } },
  { name: 'weather', args: '<clear | rain | snow | auto>', help: 'Change the weather, or let it change by itself', rank: 2, hints: () => ['clear', 'rain', 'snow', 'auto'], run: async (g, a) => { if (a[0] === 'auto') { await rules(g, { weather: null }); return 'The weather now changes by itself' } if (!['clear', 'rain', 'snow'].includes(a[0])) throw new Error('Choose clear, rain, snow or auto'); g.session.send({ t: 'env', env: { weather: a[0] } }) } },
  { name: 'gamemode', args: '<survival | creative> [player | @all]', help: 'Change how you or someone else plays', rank: 1, hints: (g, i) => (i ? whom(g) : ['survival', 'creative']), run: (g, a) => { const m = ({ s: 'survival', c: 'creative', survival: 'survival', creative: 'creative' } as const)[a[0] as 's']; if (!m) throw new Error('Choose survival or creative'); if (a[1] && !mine(g, a[1])) { if (g.rank < 2) throw new Error('Only owners can change how others play'); g.session.send({ t: 'mode', who: everyone(a[1]) ? '*' : target(g, a[1]), mode: m }); return } g.setMode(m) } },
  { name: 'defaultmode', args: '<survival | creative>', help: 'Set how newcomers start', rank: 2, hints: () => ['survival', 'creative'], run: async (g, a) => { if (a[0] !== 'survival' && a[0] !== 'creative') throw new Error('Choose survival or creative'); await rules(g, { mode: a[0] }); return `Newcomers now start in ${a[0]}` } },
  { name: 'difficulty', args: '<peaceful | easy | normal | hard>', help: 'How dangerous the world is', rank: 2, hints: () => DIFFS.map((d) => d.toLowerCase()), run: async (g, a) => { const d = DIFFS.findIndex((x) => x.toLowerCase().startsWith((a[0] ?? '?').toLowerCase())); if (d < 0) throw new Error('Choose peaceful, easy, normal or hard'); await rules(g, { diff: d as 0 }); return `Difficulty is now ${DIFFS[d].toLowerCase()}` } },
  { name: 'combat', args: '<modern | classic>', help: 'Weapons with a cooldown, or as fast as you click', rank: 2, hints: () => ['modern', 'classic'], run: async (g, a) => { if (a[0] !== 'modern' && a[0] !== 'classic') throw new Error('Choose modern or classic'); await rules(g, { combat: a[0] }); return `Combat is now ${a[0]}` } },
  toggle('hunger', 'hunger', 'hunger'), toggle('keepinventory', 'keepInv', 'keeping items after dying', false),
  { name: 'pvp', args: '[on | off]', help: 'Let players hurt each other or not', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.pvp ?? g.rules.mode === 'survival'); await rules(g, { pvp: v }); return v ? 'Players can now hurt each other' : 'Players can no longer hurt each other' } },
  toggle('creatures', 'mobs', 'creatures'), toggle('falldamage', 'falls', 'fall damage'), toggle('blockdamage', 'grief', 'explosions breaking blocks'),
  { name: 'fluidflow', args: '[on | off]', help: 'Let water and lava spread or stay put', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.flow !== false); await rules(g, { flow: v }); return v ? 'Water and lava now spread' : 'Water and lava now stay where they are put' } },
  { name: 'growth', args: '[on | off]', help: 'Let grass, crops and saplings grow', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.growth !== 0); await rules(g, { growth: v ? 1 : 0 }); return v ? 'Plants and grass now grow' : 'Plants and grass no longer grow' } },
  { name: 'leafdecay', args: '[on | off]', help: 'Let leaves wither once a tree has lost its logs', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.decay ?? (g.session.def.type === 'standard' || g.rules.mode === 'survival')); await rules(g, { decay: v }); return v ? 'Leaves now wither without a tree' : 'Leaves now stay for good' } },
  toggle('swordblock', 'block', 'blocking with swords'),
  { name: 'physics', args: '[on | off]', help: 'Let sand and gravel fall or stay put', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.physics ?? g.rules.mode === 'survival'); await rules(g, { physics: v }); return v ? 'Sand and gravel now fall' : 'Sand and gravel now stay where they are put' } },
  { name: 'map', args: '[on | off]', help: 'Allow the map in this world', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.map !== false); await rules(g, { map: v }); return v ? 'The map is now on' : 'The map is now off' } },
  { name: 'mapplayers', args: '[on | off]', help: 'Show players on the map', rank: 2, hints: SWITCH, run: async (g, a) => { const v = onOff(a[0], g.rules.mapPlayers !== false); await rules(g, { mapPlayers: v }); return v ? 'Players now show on the map' : 'Players no longer show on the map' } },
  { name: 'dayspeed', args: '<0.1-40>', help: 'How fast days pass (1 is a 20-minute day)', rank: 2, hints: () => ['0.5', '1', '2', '10'], run: async (g, a) => { const v = +a[0]; if (!(v >= 0.1 && v <= 40)) throw new Error('Use 0.1 to 40. To freeze time, use /time stop'); await rules(g, { daySpeed: v }); return `A whole day now takes ${Math.round((20 / v) * 10) / 10} minutes` } },
  { name: 'summon', args: '<creature> [count]', help: 'Bring a creature here', rank: 1, hints: (_, i) => (i ? [] : MOBS.map((m) => m.key)), run: (g, a) => { const k = MOBS.find((m) => m.key === a[0]); if (!k) throw new Error(`There is no creature called ${a[0] ?? 'that'}`); const f = g.forward(); for (let i = 0; i < Math.max(1, Math.min(20, +a[1] || 1)); i++) g.session.send({ t: 'spawn', k: k.key, x: g.body.x + f.x * 3 + (Math.random() - 0.5) * 2, y: g.body.y + 0.2, z: g.body.z + f.z * 3 + (Math.random() - 0.5) * 2 }); return `Called up ${k.name}` } },
  { name: 'clearmobs', args: '[all | hostile]', help: 'Remove creatures near players', rank: 2, hints: () => ['all', 'hostile'], run: (g, a) => { g.session.send({ t: 'clearmobs', what: a[0] === 'hostile' ? 'hostile' : 'all' }); return 'Creatures cleared' } },
  { name: 'setspawn', args: '', help: 'Make this the spawn point', rank: 2, run: async (g) => { await rules(g, { spawn: [g.body.x, g.body.y, g.body.z, g.yaw].map((v) => Math.round(v * 100) / 100) as [number, number, number, number] }); return 'Spawn point set' } },
  { name: 'gravity', args: '<0.1-3>', help: 'Change gravity (1 is normal)', rank: 2, run: async (g, a) => { const v = +a[0]; if (!(v >= 0.1 && v <= 3)) throw new Error('Use 0.1 to 3'); await rules(g, { gravity: v }); return `Gravity is now ${v}` } },
  { name: 'speed', args: '<0.3-4>', help: 'Change walking speed (1 is normal)', rank: 2, run: async (g, a) => { const v = +a[0]; if (!(v >= 0.3 && v <= 4)) throw new Error('Use 0.3 to 4'); await rules(g, { speed: v }); return `Speed is now ${v}` } },
  { name: 'announce', args: '<text>', help: 'Show a message to everyone', rank: 2, run: (g, _, r) => { need(r, 'Say something'); g.session.send({ t: 'chat', kind: 'announce', text: r }) } },
  { name: 'kick', args: '<player> [reason]', help: 'Remove a player for now', rank: 2, hints: names, run: (g, a, r) => { need(a[0], 'Who?'); g.session.send({ t: 'kick', who: a[0], why: r.slice(a[0].length).trim() }) } },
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
export async function runCommand(g: Game, line: string) {
  const [n, ...a] = line.slice(1).trim().split(/\s+/), c = COMMANDS.find((x) => x.name === n.toLowerCase())
  try {
    if (!c) throw new Error(`Unknown command /${n}. Try /help`)
    if (c.rank > g.rank) throw new Error('You do not have permission to use that command')
    const r = await c.run(g, a.filter(Boolean), line.slice(1).trim().slice(n.length).trim())
    if (r) g.info(r)
  } catch (e) { g.info((e as Error).message) }
}
/** Tab-completion for the chat box: commands, their arguments, and player names. */
export function complete(g: Game, text: string): string[] {
  if (!text.startsWith('/')) { const w = /@?(\w+)$/.exec(text)?.[1]?.toLowerCase(); return w ? names(g).filter((x) => x.toLowerCase().startsWith(w)).map((x) => text.slice(0, text.length - w.length) + x + ' ') : [] }
  const p = text.slice(1).split(/\s+/)
  if (p.length === 1) return COMMANDS.filter((c) => c.rank <= g.rank && c.name.startsWith(p[0].toLowerCase())).map((c) => '/' + c.name + ' ')
  const c = COMMANDS.find((x) => x.name === p[0]), last = p[p.length - 1].toLowerCase()
  return (c?.hints?.(g, p.length - 2) ?? []).filter((h) => h.toLowerCase().includes(last) && h.toLowerCase() !== last).sort((x, y) => +y.startsWith(last) - +x.startsWith(last)).slice(0, 8).map((h) => text.slice(0, text.length - last.length) + h + ' ')
}
