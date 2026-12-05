import { clientIp } from '../_shared/clientIp.ts'

Deno.test('C1 gateway takes precedence, then the last proxy, then one logged unknown', () => {
  const cases = [
    ['192.0.2.3', '192.0.2.4', '192.0.2.3'],
    ['', '192.0.2.2, 2001:0db8::1', '2001:db8::1'],
    ['', '192.0.2.2, invalid', 'unknown'],
    ['', '', 'unknown'],
  ]
  const warn = console.warn
  const lines: unknown[][] = []
  console.warn = (...args) => { lines.push(args) }
  try {
    for (const [cf, chain, expected] of cases) {
      const actual = clientIp(new Headers({ 'cf-connecting-ip': cf, 'x-forwarded-for': chain }))
      if (actual !== expected) throw new Error(`expected ${expected}, received ${actual}`)
    }
    if (lines.length !== 2) throw new Error('one anonymous diagnostic per unknown request')
  } finally { console.warn = warn }
})
