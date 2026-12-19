import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
const fixture = await readFile(new URL('./fixtures/journal-resource-limits-schema.sql', import.meta.url), 'utf8')
for (const name of ['20260903000000_journal_stale_write_guard.sql', '20260903010000_journal_cas.sql']) {
  test(`B7 restores exact frozen migration ${name}`, async () => {
    const section = fixture.split(`-- From frozen bd7f260: ${name}\n`)[1]
    assert.ok(section)
    const sql = section.split('\n\n-- From frozen ')[0].replace(/\n+$/, '\n')
    assert.equal(await readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8'), sql)
  })
}
