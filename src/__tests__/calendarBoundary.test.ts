import { expect, it } from 'vitest'
import { icsEscape, buildIcs } from '../icsExport'
import { isSyncDataValue } from '../storage'

it('B3 accepts bounded block identifiers and exports a single UID line', () => {
  const valid = (id: string) => isSyncDataValue('pp:day:2026-12-01', { blocks: [{ id, text:'note', start:10, end:20 }] })
  expect(valid('f01-A_b')).toBe(true)
  expect(valid('two words')).toBe(false)
  expect(valid('z'.repeat(65))).toBe(false)
  expect(icsEscape('a\rb\r\nc\nd')).toBe('a\\nb\\nc\\nd')
  expect(buildIcs([{ uidSeed:'a\r\nb\u0000c', dateKey:'2026-12-01', start:10, end:20, text:'note' }])).toContain('UID:abc@yikeday.com\r\n')
})
