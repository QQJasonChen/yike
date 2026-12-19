import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YearView from '../YearView'
import { loadYear, saveDay, saveYear, toDateKey } from '../storage'
import { defaultSettings, emptyDay, emptyYear, type YearEvent } from '../types'
import { buildYearGridEvents } from '../yearLinearModel'

let container: HTMLDivElement
let root: Root
const noop = () => {}

const render = (node: ReactNode) => act(async () => root.render(node))

const setInputValue = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

const dragBetweenCells = async (startEl: HTMLElement, endEl: HTMLElement, trailingClick = true) => {
  await act(async () => {
    startEl.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  })
  await act(async () => {
    endEl.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
  })
  await act(async () => {
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    if (trailingClick) endEl.click()
  })
}

beforeEach(() => {
  localStorage.clear()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: noop, removeEventListener: noop })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

describe('目前版面（.yr-grid）跨天事件與週末標示', () => {
  it('桌面往下拖曳建立跨天事件寫進 year.events、不誤觸小筆記，並與橫向年曆共用', async () => {
    saveYear('2026', emptyYear())
    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const startCell = container.querySelector<HTMLElement>('[data-date="2026-03-05"]')!
    const endCell = container.querySelector<HTMLElement>('[data-date="2026-03-09"]')!

    await dragBetweenCells(startCell, endCell, true)

    // 不得誤開原本的小筆記 popover
    expect(container.querySelector('.yr-pop')).toBeNull()

    // 寫入 year.events 並開啟共用編輯面板
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(loadYear('2026').events).toHaveLength(1)
    expect(loadYear('2026').events![0]).toMatchObject({
      start: '2026-03-05',
      end: '2026-03-09',
    })

    // 編輯名稱與顏色
    const titleInput = dialog.querySelector<HTMLInputElement>('input.tl-edit-title')!
    await setInputValue(titleInput, '京都賞櫻')
    const terraBtn = dialog.querySelector<HTMLButtonElement>('[role="radio"][aria-label="赤陶"]')!
    await act(async () => terraBtn.click())
    await act(async () => dialog.querySelector<HTMLButtonElement>('.yl-save-btn')!.click())

    const saved = loadYear('2026').events!
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      title: '京都賞櫻',
      color: 'terra',
      start: '2026-03-05',
      end: '2026-03-09',
    })

    // 左側直條與僅第一格名稱
    const strip = container.querySelector<HTMLButtonElement>(`.yr-ev-strip[data-event-id="${saved[0].id}"]`)!
    expect(strip).not.toBeNull()
    expect(strip.dataset.startDay).toBe('5')
    expect(strip.dataset.endDay).toBe('9')
    expect(strip.dataset.lane).toBe('0')

    const labels = container.querySelectorAll<HTMLElement>(`[data-event-label="${saved[0].id}"]`)
    expect(labels).toHaveLength(1)
    expect(labels[0].closest<HTMLElement>('[data-date]')?.dataset.date).toBe('2026-03-05')
    expect(labels[0].textContent).toBe('京都賞櫻')

    // 切到橫向年曆應看到同一筆事件
    const linearTab = container.querySelectorAll<HTMLButtonElement>('.yr-mode-switch button')[1]
    await act(async () => linearTab.click())
    const linearBar = container.querySelector<HTMLElement>(`.yl-bar[data-event-id="${saved[0].id}"]`)
    expect(linearBar).not.toBeNull()
    expect(linearBar?.textContent).toContain('京都賞櫻')
  })

  it('跨月拖曳與跨月拆段：在月底畫滿、下月 1 號接續，每段僅第一格顯示名稱', async () => {
    saveYear('2026', emptyYear())
    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const aug28 = container.querySelector<HTMLElement>('[data-date="2026-08-28"]')!
    const sep04 = container.querySelector<HTMLElement>('[data-date="2026-09-04"]')!
    await dragBetweenCells(aug28, sep04)

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    const titleInput = dialog.querySelector<HTMLInputElement>('input.tl-edit-title')!
    await setInputValue(titleInput, '北海道長假')
    await act(async () => dialog.querySelector<HTMLButtonElement>('.yl-save-btn')!.click())

    const ev = loadYear('2026').events![0]
    expect(ev).toMatchObject({ start: '2026-08-28', end: '2026-09-04' })

    const strips = container.querySelectorAll<HTMLButtonElement>(`.yr-ev-strip[data-event-id="${ev.id}"]`)
    expect(strips).toHaveLength(2)

    // 8 月段：28–31，向月底延續
    expect(strips[0].closest<HTMLElement>('[data-month-col]')?.dataset.monthCol).toBe('7')
    expect(strips[0].dataset.startDay).toBe('28')
    expect(strips[0].dataset.endDay).toBe('31')
    expect(strips[0].dataset.contBottom).toBe('true')
    expect(strips[0].dataset.contTop).toBeUndefined()

    // 9 月段：1–4，從 1 號接續
    expect(strips[1].closest<HTMLElement>('[data-month-col]')?.dataset.monthCol).toBe('8')
    expect(strips[1].dataset.startDay).toBe('1')
    expect(strips[1].dataset.endDay).toBe('4')
    expect(strips[1].dataset.contTop).toBe('true')
    expect(strips[1].dataset.contBottom).toBeUndefined()

    // 兩段皆只在第一格（8/28 與 9/1）顯示名稱
    const labels = container.querySelectorAll<HTMLElement>(`[data-event-label="${ev.id}"]`)
    expect(labels).toHaveLength(2)
    expect(Array.from(labels).map((el) => el.closest<HTMLElement>('[data-date]')?.dataset.date)).toEqual([
      '2026-08-28',
      '2026-09-01',
    ])
  })

  it('同日多個事件最多顯示 3 條細條、其餘以 +N 表示，且「某天」只在月份下方', async () => {
    const events: YearEvent[] = [
      { id: 'e1', title: '事件一', color: 'gold', start: '2026-05-10', end: '2026-05-12' },
      { id: 'e2', title: '事件二', color: 'terra', start: '2026-05-10', end: '2026-05-12' },
      { id: 'e3', title: '事件三', color: 'sage', start: '2026-05-10', end: '2026-05-12' },
      { id: 'e4', title: '事件四', color: 'indigo', start: '2026-05-10', end: '2026-05-12' },
      { id: 'e5', title: '事件五', color: 'plum', start: '2026-05-10', end: '2026-05-12' },
      { id: 'sometime-may', title: '五月某天', color: 'rose', month: 4 },
    ]
    saveYear('2026', { ...emptyYear(), events })

    const model = buildYearGridEvents(events, 2026)
    expect(model[4].visibleSegments).toHaveLength(3)
    expect(model[4].byDay[10].overflowSegments).toHaveLength(2)

    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const mayCol = container.querySelector<HTMLElement>('[data-month-col="4"]')!
    expect(mayCol.querySelectorAll('.yr-ev-strip')).toHaveLength(3)
    // 「某天」不畫成日期格上的細條，只出現在月份下方的某天區
    expect(mayCol.querySelector('.yr-cell [data-event-id="sometime-may"]')).toBeNull()
    expect(mayCol.querySelector('.yr-someday [data-event-id="sometime-may"]')).not.toBeNull()
    expect(mayCol.querySelector('.yr-ev-strip[data-event-id="sometime-may"]')).toBeNull()

    const may10 = mayCol.querySelector<HTMLElement>('[data-date="2026-05-10"]')!
    const moreBtn = may10.querySelector<HTMLButtonElement>('.yr-ev-more')!
    expect(moreBtn).not.toBeNull()
    expect(moreBtn.textContent).toBe('+2')

    // 點擊 +2 展開溢出清單，點選其中一筆可開啟編輯面板
    await act(async () => moreBtn.click())
    const morePop = container.querySelector<HTMLElement>('.yr-ev-more-pop')!
    expect(morePop).not.toBeNull()
    expect(morePop.querySelectorAll('.yr-ev-more-item')).toHaveLength(2)

    const item4 = morePop.querySelector<HTMLButtonElement>('[data-event-id="e4"]')!
    await act(async () => item4.click())
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(dialog.querySelector<HTMLInputElement>('input.tl-edit-title')!.value).toBe('事件四')
  })

  it('點直條開事件編輯、點格子其他地方維持原本小筆記與打開那天行為', async () => {
    const onOpenDay = vi.fn()
    saveYear('2026', {
      ...emptyYear(),
      events: [{ id: 'ev-edit', title: '產品發表', color: 'indigo', start: '2026-06-03', end: '2026-06-06' }],
    })

    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={onOpenDay} />
    )

    // 點直條 → 開事件編輯面板，不開小筆記
    const strip = container.querySelector<HTMLButtonElement>('.yr-ev-strip[data-event-id="ev-edit"]')!
    await act(async () => strip.click())
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(dialog.querySelector<HTMLInputElement>('input.tl-edit-title')!.value).toBe('產品發表')
    expect(container.querySelector('.yr-pop')).toBeNull()

    await act(async () => dialog.querySelector<HTMLButtonElement>('.yl-save-btn')!.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    // 單點格子本身（不拖曳）→ 維持原本小筆記 popover 與打開這天
    const cell = container.querySelector<HTMLElement>('[data-date="2026-06-04"]')!
    await act(async () => {
      cell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
      cell.click()
    })

    expect(document.querySelector('[role="dialog"]')).toBeNull()
    const notePop = container.querySelector<HTMLElement>('.yr-pop')!
    expect(notePop).not.toBeNull()

    const noteInput = notePop.querySelector<HTMLInputElement>('input')!
    await setInputValue(noteInput, '重要彩排')
    expect(loadYear('2026').notes['2026-06-04']).toBe('重要彩排')

    const openDayBtn = notePop.querySelector<HTMLButtonElement>('.pop-del')!
    await act(async () => openDayBtn.click())
    expect(onOpenDay).toHaveBeenCalledWith('2026-06-04')
  })

  it('觸控模式點起始日再點結束日可建立跨天事件', async () => {
    saveYear('2026', emptyYear())
    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const startCell = container.querySelector<HTMLElement>('[data-date="2026-07-02"]')!
    const endCell = container.querySelector<HTMLElement>('[data-date="2026-07-06"]')!

    const touchDown = new Event('pointerdown', { bubbles: true })
    Object.defineProperty(touchDown, 'pointerType', { value: 'touch' })
    await act(async () => {
      startCell.dispatchEvent(touchDown)
      startCell.click()
    })

    expect(container.querySelector('.yr-touch-banner')?.textContent).toContain('7/2')
    expect(container.querySelector('.yr-pop')).toBeNull()
    expect(loadYear('2026').events ?? []).toHaveLength(0)

    await act(async () => {
      endCell.click()
    })
    expect(loadYear('2026').events).toHaveLength(1)
    expect(loadYear('2026').events![0]).toMatchObject({
      start: '2026-07-02',
      end: '2026-07-06',
    })
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('週末格子帶 weekend class、保留記錄深淺 lv 色階與今天標示', async () => {
    const today = new Date()
    const thisYear = today.getFullYear()
    const todayKey = toDateKey(today)

    saveYear('2026', emptyYear())
    // 2026-01-03 週六有 4 分記錄
    saveDay('2026-01-03', { ...emptyDay(), score: 4 })

    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const sat = container.querySelector<HTMLElement>('[data-date="2026-01-03"]')!
    const sun = container.querySelector<HTMLElement>('[data-date="2026-01-04"]')!
    const mon = container.querySelector<HTMLElement>('[data-date="2026-01-05"]')!

    expect(sat.classList.contains('weekend')).toBe(true)
    expect(sat.classList.contains('lv4')).toBe(true)
    expect(sun.classList.contains('weekend')).toBe(true)
    expect(sun.classList.contains('lv-1')).toBe(true)
    expect(mon.classList.contains('weekend')).toBe(false)

    // 不存在的日期維持 void 且沒有 data-date
    const feb30 = container.querySelector<HTMLElement>('[data-month="1"][data-day="30"]')!
    expect(feb30.classList.contains('void')).toBe(true)
    expect(feb30.dataset.date).toBeUndefined()

    // 今年視圖維持今天的 today class
    if (thisYear !== 2026) {
      await render(
        <YearView year={thisYear} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
      )
    }
    const todayCell = container.querySelector<HTMLElement>(`[data-date="${todayKey}"]`)!
    expect(todayCell.classList.contains('today')).toBe(true)
  })
})
