import type { DayEntry } from '../types'
import { expect, it, vi } from 'vitest'
import { emptyDay } from '../types'
import { saveBudgetedInk } from '../inkBudget'

it.each(['pk','web'] as const)('A5 checks the whole day and retries only the %s preview', async fmt => {
  let day: DayEntry = { ...emptyDay(), answers: { q: '墨'.repeat(100_000) } }
  const save = vi.fn((change: (entry: typeof day) => typeof day) => { day = change(day); return true })
  const resize = vi.fn(async () => 'small')
  const ink = { png: 'p'.repeat(120_000), drawing: 'editable', fmt }
  expect(await saveBudgetedInk('note', ink, save, resize)).toBe(true)
  expect(resize).toHaveBeenCalled()
  expect(day.ink).toEqual({ ...ink, png: 'small' })
  const before = JSON.stringify(day)
  expect(await saveBudgetedInk('q:q', { ...ink, drawing:'x'.repeat(420_000) }, save, resize)).toBe(false)
  expect(JSON.stringify(day)).toBe(before)
})

it('A5 an empty editor result cannot erase oversized historical ink', async () => {
  let day: DayEntry = { ...emptyDay(), ink: { png: 'x'.repeat(520 * 1024), drawing: 'legacy' } }
  const original = day
  const save = (change: (entry: DayEntry) => DayEntry) => { day = change(day); return true }
  expect(await saveBudgetedInk('note', null, save)).toBe(false)
  expect(day).toBe(original)
})

it.each(['pk', 'web'] as const)('R2-A4 keeps %s original on empty or incompatible save', async fmt => {
  const original = { png: 'preview', drawing: 'original', fmt }
  let day: DayEntry = { ...emptyDay(), ink: original }
  const edit = (change: (entry: DayEntry) => DayEntry) => { day = change(day); return true }
  expect(await saveBudgetedInk('note', null, edit)).toBe(false)
  const other = { png: 'copy', drawing: 'new', fmt: fmt === 'pk' ? 'web' as const : 'pk' as const }
  expect(await saveBudgetedInk('note', other, edit)).toBe(false)
  expect(await saveBudgetedInk('q:copy:fixture', other, edit)).toBe(true)
  expect(day.ink).toEqual(original)
  expect(day.inkAnswers?.['copy:fixture']).toEqual(other)
})
