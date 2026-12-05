import { expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ edit: vi.fn(), finish: vi.fn() }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' }, registerPlugin: () => native,
}))
import { ink } from '../ink'

it('R2-B4 waits for JS acceptance and retries the same native canvas after rejection', async () => {
  native.edit.mockResolvedValueOnce({ png: 'big', drawing: 'first' }).mockResolvedValueOnce({ png: 'small', drawing: 'revised' })
  const save = vi.fn().mockResolvedValueOnce(false).mockImplementationOnce(async () => {
    expect(native.finish).not.toHaveBeenCalled()
    return true
  })
  await ink.editAndSave('existing', save)
  expect(save.mock.calls.map(([r]) => r.drawing)).toEqual(['first', 'revised'])
  expect(native.edit.mock.calls[0][0].session).toBe(native.edit.mock.calls[1][0].session)
  expect(native.finish).toHaveBeenCalledOnce()
  expect(native.finish.mock.calls[0][0].session).toBe(native.edit.mock.calls[0][0].session)
})
