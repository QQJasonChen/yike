// SQL behavior on an in-memory PostgreSQL instance; synthetic owner only.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const pg = new PGlite()
try {
  await pg.exec(`create schema auth; create role authenticated; create role anon;
    create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select null::uuid$$;
    insert into auth.users values ('00000000-0000-4000-8000-000000000001');`)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(dir)).filter(f => /agent_token/.test(f)).sort()) {
    await pg.exec(await readFile(new URL(file, dir), 'utf8'))
  }
  const insert = (hash, label = '') => pg.query('insert into agent_tokens(user_id,token_hash,label) select id,$1,$2 from auth.users', [hash,label])
  const hash = i => i.toString(16).padStart(64,'0')
  await assert.rejects(insert('invalid'), { code:'23514' })
  await assert.rejects(insert(hash(0), '界'.repeat(86)), { code:'23514' })
  for (let i=0; i<20; i++) await insert(hash(i))
  await assert.rejects(insert(hash(20)), { code:'23514' })
  await pg.query('update agent_tokens set revoked_at=now() where token_hash=$1',[hash(1)])
  await insert(hash(20))
  await assert.rejects(pg.query('update agent_tokens set revoked_at=null where token_hash=$1',[hash(1)]), { code:'23514' })
  // F2: a row cannot be born revoked, and create→revoke cycles keep at most 20 revoked rows.
  await assert.rejects(pg.query("insert into agent_tokens(user_id,token_hash,label,revoked_at) select id,$1,'',now() from auth.users", [hash(99)]), { code:'23514' })
  for (let i=100; i<160; i++) {
    await pg.query("update agent_tokens set revoked_at=now() where id=(select id from agent_tokens where revoked_at is null order by created_at,id limit 1)")
    await insert(hash(i))
  }
  const { rows: [c] } = await pg.query('select count(*)::int as n, count(*) filter (where revoked_at is null)::int as live from agent_tokens')
  assert.equal(c.live, 20); assert.ok(c.n <= 40, `total rows ${c.n}`)
  console.log('PASS token format, label bytes, active token cap, revoke and reactivate, revoked-row cap')
} finally { await pg.close() }
