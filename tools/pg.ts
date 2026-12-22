// An in-memory Postgres that looks enough like Supabase to run the real setup script.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

/** Set BB_SQL to another setup script to try the site against an older database. */
export async function makeDb(dir?: string) {
  const db = await PGlite.create({ dataDir: dir, extensions: { pgcrypto } })
  await db.exec(`
    do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_user_meta_data jsonb);
    create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;`)
  await db.exec(readFileSync(process.env.BB_SQL || new URL('../supabase/setup.sql', import.meta.url), 'utf8'))
  let chain: Promise<unknown> = Promise.resolve()
  const call = (uid: string | null, fn: string, args: Record<string, unknown> = {}): Promise<any> => {
    const run = async () => {
      if (!/^bb_\w+$/.test(fn)) throw new Error('No such function')
      const keys = Object.keys(args).filter((k) => args[k] !== undefined)
      return db.transaction(async (tx) => {
        await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? ''])
        await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
        const r = await tx.query<{ v: unknown }>(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`, keys.map((k) => args[k]))
        return r.rows[0]?.v
      })
    }
    const p = chain.then(run, run)
    chain = p.catch(() => {})
    return p as Promise<any>
  }
  const signUp = async (name: string, password = 'password1') => (await db.query<{ id: string }>(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3) returning id`, [name.toLowerCase() + '@x', password, { username: name }])).rows[0].id
  const signIn = async (name: string, password: string) => (await db.query<{ id: string }>(`select id from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)`, [name.toLowerCase() + '@x', password])).rows[0]?.id ?? null
  return { db, call, signUp, signIn }
}
