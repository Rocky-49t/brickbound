import { MISSING, saysMissing } from './missing'
import type { Backend } from './types'
// Talks to tools/dev-backend.ts. Sessions are per tab, so two tabs can be two players.
const uid = () => sessionStorage.getItem('dev-uid') ?? ''
async function post(path: string, b: unknown) {
  const r = await fetch('/__dev' + path, { method: 'POST', headers: { 'x-uid': uid() }, body: JSON.stringify(b ?? {}) }), v = await r.json()
  if (!r.ok) throw new Error(/duplicate/.test(v.message) ? 'That username is taken' : /credentials/.test(v.message) ? 'Wrong username or password' : saysMissing(v.message) ? MISSING : v.message) // in the same words as the real one
  return v
}
export const backend: Backend = {
  restore: async () => !!uid(),
  signUp: async (name, password) => sessionStorage.setItem('dev-uid', (await post('/signup', { name, password })).id),
  signIn: async (name, password) => sessionStorage.setItem('dev-uid', (await post('/signin', { name, password })).id),
  signOut: async () => sessionStorage.removeItem('dev-uid'),
  setPassword: async (password) => void (await post('/password', { password })),
  rpc: (fn, args) => post('/rpc/' + fn, args),
  beacon: (fn, args) => void fetch('/__dev/rpc/' + fn, { method: 'POST', keepalive: true, headers: { 'x-uid': uid() }, body: JSON.stringify(args) }).catch(() => {}),
  channel(name, on) {
    const me = Math.random().toString(36), es = new EventSource('/__dev/listen?c=' + encodeURIComponent(name))
    es.onmessage = (e) => { const m = JSON.parse(e.data); if (m.me !== me) for (const v of m.vs) on(v) }
    // Whatever piles up while a request is on its way goes out together in the next one.
    let wait: unknown[] = [], busy = false
    const pump = async () => { if (busy) return; busy = true; while (wait.length) { const vs = wait; wait = []; await post('/cast', { c: name, m: { me, vs } }).catch(() => {}) } busy = false }
    return new Promise((ok) => { es.onopen = () => ok({ send: (v) => { wait.push(v); void pump() }, close: () => es.close() }) })
  },
}
