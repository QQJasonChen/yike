import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
try {
  await db.exec('create role anon; create role authenticated; create role service_role;')
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const name of (await readdir(dir)).filter(n => n.includes('rate_limit')).sort()) {
    await db.exec(await readFile(new URL(name, dir), 'utf8'))
  }
  const bucket = 'act:ip:192.0.2.1'
  const admit = async () => (await db.query('select public.rate_limit_bump($1, 2000, 3600, 40) as ok', [bucket])).rows[0].ok
  assert.equal(await admit(), true)
  await db.query('update public.rate_limits set count=1000 where bucket=$1', [bucket])
  assert.equal(await admit(), true)
  await db.query('select public.rate_limit_bump($1,40,3600)', [bucket + ':unverified'])
  await db.query('update public.rate_limits set count=40 where bucket=$1', [bucket + ':unverified'])
  assert.equal(await admit(), false)
  console.log('PASS classroom admission after 1000 legitimate attempts, closed after 40 unverified purchases')
} finally { await db.close() }
