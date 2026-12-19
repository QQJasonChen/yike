import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ cancel: vi.fn(), widget: vi.fn(), erase: vi.fn() }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false }, registerPlugin: () => ({}) }))
vi.mock('../ai', () => ({ OPENAI_KEY_HELP_URL: 'https://platform.openai.com/api-keys', verifyKeyAndPickModel: vi.fn() }))
vi.mock('../idb', async () => ({
  ...(await vi.importActual<typeof import('../idb')>('../idb')),
  idbAvailable: () => true, deleteOwnerArchives: h.erase,
}))
vi.mock('../cloud', async () => ({
  ...(await vi.importActual<typeof import('../cloud')>('../cloud')),
  cloudEnabled: () => true, currentEmail: vi.fn().mockResolvedValue('qa@example.com'),
  currentUserId: vi.fn().mockResolvedValue('synthetic-owner'),
  deleteAccount: vi.fn().mockResolvedValue('synthetic-owner'),
  startAutoSync: vi.fn().mockResolvedValue(undefined), stopAutoSync: vi.fn(),
}))
vi.mock('../notify', () => ({ cancelAllNotifications: h.cancel, notify: { available: () => false } }))
vi.mock('../widgetSync', async () => ({
  ...(await vi.importActual<typeof import('../widgetSync')>('../widgetSync')),
  clearWidgetSnapshot: h.widget,
}))
vi.mock('../focusLock', () => ({ focusLock: { available: () => false } }))
vi.mock('../IapPanel', () => ({ default: () => null }))

import SettingsPanel from '../SettingsPanel'
import { defaultSettings } from '../types'
import { getDataOwner, setDataOwner } from '../storage'

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  localStorage.clear()
  h.cancel.mockReset().mockResolvedValue(undefined)
  h.widget.mockReset().mockResolvedValue(undefined)
  h.erase.mockReset().mockRejectedValue(new Error('idb blocked'))
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks() })

it('刪帳時封存區清理失敗，仍會清掉通知與 Widget', async () => {
  setDataOwner('synthetic-owner')
  vi.spyOn(window, 'prompt').mockReturnValue('qa@example.com')
  await act(async () => root.render(<SettingsPanel settings={defaultSettings()} onSettingsChange={() => {}} onClose={() => {}} />))
  const del = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === '永久刪除帳號')!
  await act(async () => del.click())
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  expect(h.erase).toHaveBeenCalled()
  expect(getDataOwner()).toBeNull()
  expect(h.cancel).toHaveBeenCalled()
  expect(h.widget).toHaveBeenCalled()
  expect(container.textContent).toContain('裝置封存區暫時無法清理')
})
