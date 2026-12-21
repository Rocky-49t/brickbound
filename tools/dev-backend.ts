// `npm run dev:local`: a stand-in for Supabase inside the dev server, running the real SQL.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { makeDb } from './pg.ts'

const body = (q: IncomingMessage) => new Promise<any>((ok) => { let s = ''; q.on('data', (d) => (s += d)); q.on('end', () => ok(s ? JSON.parse(s) : {})) })
export function devBackend(): Plugin {
  return {
    name: 'brickbound-dev-backend',
    async configureServer(server) {
      const d = await makeDb(process.env.DB_DIR)
      const listeners = new Map<ServerResponse, Set<string>>()
      server.middlewares.use('/__dev', (async (req: IncomingMessage, res: ServerResponse) => {
        const send = (code: number, v: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v ?? null)) }
        try {
          const url = new URL(req.url!, 'http://x')
          if (url.pathname === '/listen') {
            res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write(':ok\n\n')
            listeners.set(res, new Set([url.searchParams.get('c')!])); req.on('close', () => listeners.delete(res)); return
          }
          const b = await body(req), uid = (req.headers['x-uid'] as string) || null
          if (url.pathname === '/cast') { for (const [r, s] of listeners) if (s.has(b.c)) r.write(`data: ${JSON.stringify(b.m)}\n\n`); return send(200, {}) }
          if (url.pathname === '/signup') return send(200, { id: await d.signUp(b.name, b.password) })
          if (url.pathname === '/signin') { const id = await d.signIn(b.name, b.password); return id ? send(200, { id }) : send(400, { message: 'Invalid login credentials' }) }
          if (url.pathname === '/password') { await d.db.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1`, [uid, b.password]); return send(200, {}) }
          if (url.pathname === '/sql') { await d.db.exec(b.sql); return send(200, {}) }
          if (url.pathname.startsWith('/rpc/')) return send(200, await d.call(uid, url.pathname.slice(5), b))
          send(404, {})
        } catch (e) { send(400, { message: (e as Error).message }) }
      }) as any)
    },
  }
}
