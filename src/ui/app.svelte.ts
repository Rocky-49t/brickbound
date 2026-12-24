import { saysMissing } from '../backend/missing'
import { api, rpc, type Channel, type Me } from '../backend'
import { cleanAvatar, DEFAULT_AVATAR, randomAvatar, type Avatar } from '../content/avatar'
import { mergeSettings, type Settings } from '../game/settings'
import { sound } from '../game/audio'
import { guest } from '../game/seat'

export const app = $state({
  ready: false, me: null as Me | null, path: '/' as string, q: '' as string,
  settings: mergeSettings(JSON.parse(localStorage.getItem('bb-settings') ?? 'null')) as Settings,
  real: false, requests: 0, unread: 0, lobby: 0, feedback: 0, error: '', outdated: null as boolean | null,
  toasts: [] as { id: number; text: string; bad: boolean }[],
  ask: null as null | { title: string; text: string; yes: string; danger?: boolean; done: (ok: boolean) => void },
})
let tid = 0
export function notify(text: string, bad = false) { const id = ++tid; app.toasts.push({ id, text, bad }); setTimeout(() => { app.toasts = app.toasts.filter((t) => t.id !== id) }, bad ? 6000 : 3500) }
export const confirmAsk = (title: string, text: string, yes: string, danger = true) => new Promise<boolean>((done) => { app.ask = { title, text, yes, danger, done: (ok) => { app.ask = null; done(ok) } } })
/** Runs something and shows its error, if any. */
export async function attempt<T>(f: () => Promise<T>, ok?: string): Promise<T | undefined> { try { const r = await f(); if (ok) notify(ok); return r } catch (e) { notify((e as Error).message, true); sound.ui('error') } }

export const go = (p: string) => { location.hash = '#' + p }
export const linkTo = (p: string) => location.href.split('#')[0] + '#' + p
/** Pages of the site in the order they were opened. Being inside a game does not count, so "Back" never leads into one. */
const trail: string[] = []
const route = () => {
  const full = location.hash.slice(1) || '/', [p, q] = full.split('?'); app.path = p; app.q = q ?? ''
  paint()
  if (/^\/(play|test)\//.test(p) || trail[trail.length - 1] === full) return
  if (trail[trail.length - 2] === full) trail.pop(); else trail.push(full)
  if (trail.length > 60) trail.shift()
}
/** To the page before this one, or to `other` when this was the first. */
export const goBack = (other: string) => go(trail[trail.length - 2] ?? other)
addEventListener('hashchange', route); route()
export const parts = () => app.path.split('/').filter(Boolean).map(decodeURIComponent)

export function paint() {
  const s = app.settings, d = document.documentElement
  d.dataset.theme = s.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : s.theme
  // The realistic texture pack brings its own look for menus, but only inside a game.
  app.real = s.pack === 'real' && s.packUi && /^\/(play|test)\//.test(app.path)
  d.dataset.style = app.real ? 'real' : s.style
  d.toggleAttribute('data-calm', s.reducedMotion); d.toggleAttribute('data-readable', s.readable)
}
let timer = 0
export function saveSettings() {
  paint(); sound.volumes($state.snapshot(app.settings) as Settings)
  if (guest) return // changes made for the pretend player stay with it
  localStorage.setItem('bb-settings', JSON.stringify(app.settings))
  clearTimeout(timer); timer = window.setTimeout(() => { if (app.me) void rpc('bb_save_profile', { p: { settings: $state.snapshot(app.settings) } }).catch(() => {}) }, 1500)
}
export const myAvatar = (): Avatar => cleanAvatar(app.me?.avatar ?? DEFAULT_AVATAR)

let site: Channel | null = null
const heard = new Set<(m: any) => void>()
/** Listen for "something changed" pings. Returns a function that stops. */
export function onPing(f: (m: any) => void) { heard.add(f); return () => { heard.delete(f) } }
/** The ping says only that something changed; the news itself comes from the database. */
export function ping(m: { to: string | null; k: 'dm' | 'lobby' | 'friend' }) { site?.send(m) }

export async function loadMe() {
  const m = await rpc<Me>('bb_me')
  if (!m.avatar) { m.avatar = randomAvatar(); void rpc('bb_save_profile', { p: { avatar: m.avatar } }).catch(() => {}) }
  app.me = m
  if (Object.keys(m.settings ?? {}).length) app.settings = mergeSettings(m.settings)
  paint(); sound.volumes($state.snapshot(app.settings) as Settings)
  api.channel('site', (x) => { if (x.to === m.id || x.k === 'lobby') { if (x.k === 'lobby' && parts()[0] !== 'lobby') app.lobby++; if (x.k !== 'lobby') void beat(); if (x.k === 'dm') sound.ui('chat'); heard.forEach((f) => f(x)) } }).then((c) => (site = c)).catch(() => {})
  void beat()
  // The site and its database are updated separately, so notice when the database is behind.
  rpc<number>('bb_version').then((v) => (app.outdated = v < 5)).catch((e) => (app.outdated = saysMissing((e as Error).message)))
}
export async function beat() { if (!app.me || parts()[0] === 'play') return; const r = await rpc('bb_pulse').catch(() => null); if (r && app.me) { app.me.coins = r.coins; app.requests = r.requests; app.unread = r.unread; app.feedback = r.feedback ?? 0 } }
setInterval(() => { if (!document.hidden) void beat() }, 60000)
export async function signOut() { await api.signOut(); site?.close(); site = null; app.me = null; go('/') }

export const ago = (t: string | number) => { const s = (Date.now() - new Date(t).getTime()) / 1000; for (const [n, u] of [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']] as const) if (s >= n) { const k = Math.floor(s / n); return `${k} ${u}${k > 1 ? 's' : ''} ago` } return 'just now' }
export const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n))
export const day = (t: string) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
export const bytes = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB')
