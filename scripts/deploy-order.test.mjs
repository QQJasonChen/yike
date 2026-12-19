import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
test('C3 release notes and PR include the three deployment and rollback stages', () => {
  for (const path of ['docs/DEPLOY-ORDER.md', '.github/pull_request_template.md']) {
    const doc = readFileSync(new URL('../' + path, import.meta.url), 'utf8')
    assert.match(doc, /1\. .*migrations.*回退[^\n]+\n2\. .*edge functions.*回退[^\n]+\n3\. .*前端.*回退[^\n]+/i)
  }
})
