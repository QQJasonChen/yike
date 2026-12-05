import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const pg = new PGlite()
try {
  await pg.exec('create schema auth; create role anon; create role authenticated; create role service_role; create table auth.users(id uuid primary key)')
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(dir)).filter(f => /ai_usage/.test(f)).sort())
    await pg.exec(await readFile(new URL(file, dir), 'utf8'))
  await pg.exec('insert into auth.users select gen_random_uuid() from generate_series(1,2); insert into ai_usage(user_id) select id from auth.users')
  await pg.exec('delete from auth.users where id=(select id from auth.users limit 1)')
  assert.deepEqual((await pg.query('select user_id from ai_usage')).rows,
    (await pg.query('select id as user_id from auth.users')).rows)
  console.log('PASS B8 account deletion removes only its AI usage')
} finally { await pg.close() }
