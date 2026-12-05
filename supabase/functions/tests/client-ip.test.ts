import { clientIp } from '../_shared/clientIp.ts'

Deno.test('A3 rate-limit identity uses only a single gateway address', () => {
  for (const [gateway, expected] of [['192.0.2.3', '192.0.2.3'], ['2001:0db8::1', '2001:db8::1'], ['', 'unknown'], ['bad', 'unknown'], ['192.0.2.1, 192.0.2.2', 'unknown']]) {
    const headers = new Headers({ 'cf-connecting-ip': gateway, 'x-forwarded-for': '192.0.2.99' })
    if (clientIp(headers) !== expected) throw new Error('gateway address mismatch')
  }
})
