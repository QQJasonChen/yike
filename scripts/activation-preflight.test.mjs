import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('C2 preflight explicitly receives the request-wide activation budget', () => {
  const handler = readFileSync(new URL('../supabase/functions/activate/index.ts', import.meta.url), 'utf8')
  assert.match(handler, /await activationUpstream\(`[^\n]*\/license_activation_available`, \{[^]*?\}, budget\)/)
})
