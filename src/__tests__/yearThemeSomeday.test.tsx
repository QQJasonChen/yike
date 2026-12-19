import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import YearView from '../YearView'
import { loadYear, saveYear } from '../storage'
import { defaultSettings, emptyYear } from '../types'

let container: HTMLDivElement
let root: Root
const noop = () => {}
const setInputValue = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

beforeEach(() => {
  localStorage.clear()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: noop, removeEventListener: noop })
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks() })

it('橫向年曆右欄可寫月主題，與目前版面共用；點主題不會新增某天事件', async () => {
  saveYear('2026', emptyYear())
  await act(async () => root.render(
    <YearView year={2026} onYearChange={noop} settings={{ ...defaultSettings(), yearLayout: 'linear' }} onOpenDay={noop} />))
  const theme = container.querySelector<HTMLInputElement>('[data-sometime-month="2"] .yl-theme')!
  expect(theme).toBeTruthy()
  await act(async () => theme.click())
  await setInputValue(theme, '寫書衝刺')
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  expect(loadYear('2026').monthFocus[2]).toBe('寫書衝刺')
  expect(loadYear('2026').events ?? []).toHaveLength(0)
})

it('目前版面月份欄有某天：按＋建立無日期事件，並顯示在該月', async () => {
  saveYear('2026', { ...emptyYear(), events: [{ id: 'e1', title: '換新電腦', color: 'sage', month: 4 }] })
  await act(async () => root.render(
    <YearView year={2026} onYearChange={noop} settings={{ ...defaultSettings(), yearLayout: 'grid' }} onOpenDay={noop} />))
  const col = container.querySelector<HTMLElement>('.yr-someday[data-sometime-month="4"]')!
  expect(col.textContent).toContain('換新電腦')
  const add = container.querySelector<HTMLButtonElement>('.yr-someday[data-sometime-month="7"] .yl-sometime-add')!
  await act(async () => add.click())
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  const evs = loadYear('2026').events ?? []
  expect(evs.some(e => e.month === 7 && !e.start)).toBe(true)
})
