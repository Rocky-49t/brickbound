import { rpc } from '../backend'
import type { Game } from './game'
import { EMOTES } from '../engine/render/figure'
import { ALL_ITEMS, itemInfo } from './items'

interface Cmd { name: string; args: string; help: string; rank: 0 | 1 | 2; hints?: (g: Game, i: number) => string[]; run: (g: Game, a: string[], rest: string) => void | string | Promise<void | string> }
const names = (g: Game) => g.session.names
const blocks = () => ALL_ITEMS.filter((i) => !i.tool).map((i) => i.id)
const need = (v: unknown, m: string) => { if (v === undefined || v === '' || Number.isNaN(v)) throw new Error(m) }
const rules = async (g: Game, r: object) => { await rpc('bb_update_game', { p_game: g.gid, p: { rules: r } }); g.session.send({ t: 'refresh' }) }
const coord = (s: string, base: number) => (s?.startsWith('~') ? base + (+s.slice(1) || 0) : +s)
const member = async (g: Game, who: string, role: string | null) => { await rpc('bb_set_member', { p_game: g.gid, p_user: who, p_role: role }); g.session.send({ t: 'refresh' }) }

export const COMMANDS: Cmd[] = [
  { name: 'help', args: '', help: 'List the commands you can use', rank: 0, run: (g) => { for (const c of COMMANDS.filter((c) => c.rank <= g.rank)) g.info(`/${c.name} ${c.args} · ${c.help}`) } },
  { name: 'spawn', args: '', help: 'Return to the spawn point', rank: 0, run: (g) => g.toSpawn() },
  { name: 'msg', args: '<player> <text>', help: 'Whisper to someone here', rank: 0, hints: names, run: (g, a, r) => { need(a[1], 'Usage: /msg player text'); g.session.send({ t: 'chat', to: a[0], text: r.slice(a[0].length).trim() }) } },
  { name: 'emote', args: '<name>', help: 'Play an emote', rank: 0, hints: () => [...EMOTES], run: (g, a) => g.emote(a[0]) },
  { name: 'who', args: '', help: 'See who is here', rank: 0, run: (g) => names(g).join(', ') },
  { name: 'fly', args: '', help: 'Start or stop flying', rank: 0, run: (g) => g.toggleFly() },
  { name: 'tp', args: '<player | x y z> [to player]', help: 'Teleport', rank: 1, hints: names, run: (g, a) => {
    const at = (n: string) => { const p = [...g.session.players.values()].find((q) => q.name.toLowerCase() === n.toLowerCase()); if (!p) throw new Error(`${n} is not here`); return p }
    if (a.length === 3) { const p = [coord(a[0], g.body.x), coord(a[1], g.body.y), coord(a[2], g.body.z)]; if (p.some(Number.isNaN)) throw new Error('Usage: /tp x y z'); return g.teleport(p[0], p[1], p[2]) }
    need(a[0], 'Usage: /tp player')
    if (a.length === 2) { const t = a[1] === 'me' ? g.session.pose : at(a[1]); g.session.send({ t: 'tp', who: a[0], x: t.x, y: t.y, z: t.z }); return }
    const p = at(a[0]); g.teleport(p.x, p.y, p.z) } },
  { name: 'give', args: '<item> [count] [player]', help: 'Get items', rank: 1, hints: (g, i) => (i === 0 ? ALL_ITEMS.map((x) => x.id) : i === 2 ? names(g) : []), run: (g, a) => { const i = itemInfo(a[0]); if (!i) throw new Error(`No item called ${a[0]}`); const n = Math.max(1, Math.min(2304, +a[1] || i.max)); if (a[2]) g.session.send({ t: 'give', who: a[2], id: i.id, n }); else g.inv.give(i.id, n); return `Gave ${n} × ${i.name}` } },
  { name: 'clear', args: '', help: 'Empty your inventory', rank: 1, run: (g) => { g.inv.clear(); return 'Inventory cleared' } },
  { name: 'fill', args: '<block>', help: 'Fill the editor selection', rank: 1, hints: blocks, run: (g, a) => { g.editor.fill(a[0]) } },
  { name: 'replace', args: '<from> <to>', help: 'Swap one block for another in the selection', rank: 1, hints: blocks, run: (g, a) => { need(a[1], 'Usage: /replace from to'); g.editor.replace(a[0], a[1]) } },
  { name: 'undo', args: '[count]', help: 'Undo your last edits', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.undo() } },
  { name: 'redo', args: '[count]', help: 'Redo', rank: 1, run: (g, a) => { for (let i = 0; i < Math.min(50, +a[0] || 1); i++) g.redo() } },
  { name: 'time', args: '<0-24 | day | noon | dusk | night | flow | stop>', help: 'Set or freeze the time of day', rank: 2, hints: () => ['day', 'noon', 'dusk', 'night', 'flow', 'stop'], run: (g, a) => {
    if (a[0] === 'flow') return g.session.send({ t: 'env', env: { fixed: null } })
    if (a[0] === 'stop') return g.session.send({ t: 'env', env: { fixed: g.hour() } })
    const h = { day: 9, noon: 12, dusk: 18.2, night: 22 }[a[0]] ?? +a[0]
    if (!(h >= 0 && h <= 24)) throw new Error('Give an hour from 0 to 24')
    g.session.send({ t: 'env', env: g.session.env.fixed !== null ? { fixed: h } : { off: g.session.env.off + h - g.hour() } }); return `Time set to ${h}` } },
  { name: 'weather', args: '<clear | rain | snow>', help: 'Change the weather', rank: 2, hints: () => ['clear', 'rain', 'snow'], run: (g, a) => { if (!['clear', 'rain', 'snow'].includes(a[0])) throw new Error('Choose clear, rain or snow'); g.session.send({ t: 'env', env: { weather: a[0] } }) } },
  { name: 'setspawn', args: '', help: 'Make this the spawn point', rank: 2, run: async (g) => { await rules(g, { spawn: [g.body.x, g.body.y, g.body.z, g.yaw].map((v) => Math.round(v * 100) / 100) }); return 'Spawn point set' } },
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
