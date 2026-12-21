import { createClient } from '@supabase/supabase-js'
import { EMAIL_DOMAIN, SUPABASE_KEY, SUPABASE_URL } from './config'
import type { Backend } from './types'

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { realtime: { params: { eventsPerSecond: 60 } }, auth: { storageKey: 'brickbound-auth' } })
const mail = (n: string) => `${n.toLowerCase()}@${EMAIL_DOMAIN}`
const nice = (e: { message: string }) => {
  const m = e.message
  if (/invalid login/i.test(m)) return 'Wrong username or password'
  if (/already registered|duplicate/i.test(m)) return 'That username is taken'
  if (/fetch|network|load failed/i.test(m)) return 'Cannot reach the server. If this lasts, the Supabase project may be paused.'
  if (/schema cache|could not find the function/i.test(m)) return 'The database is not set up yet. Run supabase/setup.sql in the Supabase SQL editor.'
  return m
}
let jwt = ''
sb.auth.onAuthStateChange((_, s) => { jwt = s?.access_token ?? '' })
export const backend: Backend = {
  beacon(fn, args) { void fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${jwt}`, 'content-type': 'application/json' }, body: JSON.stringify(args) }).catch(() => {}) },
  async restore() { return !!(await sb.auth.getSession()).data.session },
  async signUp(name, password) { const { error } = await sb.auth.signUp({ email: mail(name), password, options: { data: { username: name } } }); if (error) throw new Error(nice(error)) },
  async signIn(name, password) { const { error } = await sb.auth.signInWithPassword({ email: mail(name), password }); if (error) throw new Error(nice(error)) },
  async signOut() { await sb.auth.signOut({ scope: 'offline' }) },
  async setPassword(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw new Error(nice(error)) },
  async rpc(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(nice(error)); return data },
  channel(name, on) {
    return new Promise((ok, no) => {
      const c = sb.channel(name, { config: { broadcast: { self: false, ack: false } } })
      c.on('broadcast', { event: 'm' }, (p) => on(p.payload))
      let done = false
      c.subscribe((s) => {
        if (s === 'SUBSCRIBED' && !done) { done = true; ok({ send: (m) => void c.send({ type: 'broadcast', event: 'm', payload: m }), close: () => void sb.removeChannel(c) }) }
        else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && !done) { done = true; void sb.removeChannel(c); no(new Error('Could not open a live connection')) }
      })
    })
  },
}
