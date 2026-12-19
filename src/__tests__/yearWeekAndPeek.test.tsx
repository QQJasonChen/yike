import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YearLinear from '../YearLinear'
import YearView from '../YearView'
import {
  allDayKeys,
  inspectImport,
  isSyncDataValue,
  loadSettings,
  loadYear,
  saveDay,
  saveWeek,
  saveYear,
} from '../storage'
import { defaultSettings, emptyDay, emptyWeek, emptyYear, type YearEvent } from '../types'
import { buildYearWeekRows, getIsoWeekInfo } from '../yearWeekModel'

let container: HTMLDivElement
let root: Root
const noop = () => {}

const render = (node: ReactNode) => act(async () => root.render(node))

const setInputValue = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

const clickCellLikeDesktop = async (cell: HTMLElement) => {
  await act(async () => {
    cell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    cell.click()
  })
}

beforeEach(() => {
  localStorage.clear()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: noop,
    removeEventListener: noop,
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

describe('週次版面資料模型與 ISO 週次計算', () => {
  it('2026 年列數為 53 週（W01–W53），W01 起始日為 2025-12-29，W53 起始日為 2026-12-28', () => {
    const rows = buildYearWeekRows(2026, [])
    expect(rows).toHaveLength(53)

    expect(rows[0].label).toBe('W01')
    expect(rows[0].kind).toBe('current')
    expect(rows[0].isoYear).toBe(2026)
    expect(rows[0].isoWeek).toBe(1)
    expect(rows[0].mondayKey).toBe('2025-12-29')
    // 前 3 天（2025/12/29–31）非本年，後 4 天（2026/1/1–4）屬本年
    expect(rows[0].days.map((d) => d.inYear)).toEqual([false, false, false, true, true, true, true])
    expect(rows[0].days[3]).toMatchObject({ dateKey: '2026-01-01', isFirstOfMonth: true })

    const last = rows[rows.length - 1]
    expect(last.label).toBe('W53')
    expect(last.kind).toBe('current')
    expect(last.mondayKey).toBe('2026-12-28')
    expect(last.days.map((d) => d.inYear)).toEqual([true, true, true, true, false, false, false])

    // 本年每一天剛好出現一次（365 天）
    const inYearDays = rows.flatMap((r) => r.days.filter((d) => d.inYear))
    expect(inYearDays).toHaveLength(365)
    expect(inYearDays[0].dateKey).toBe('2026-01-01')
    expect(inYearDays[inYearDays.length - 1].dateKey).toBe('2026-12-31')
  })

  it('跨年前置週標示正確（2027 標前 W53、2022 標前 W52），跨年後置週（2025）標後 W01', () => {
    // 2027-01-01 是週五，屬於 2026 ISO W53
    const rows2027 = buildYearWeekRows(2027, [])
    expect(rows2027[0].kind).toBe('prev')
    expect(rows2027[0].label).toBe('前 W53')
    expect(rows2027[0].mondayKey).toBe('2026-12-28')
    expect(rows2027[0].days.map((d) => d.inYear)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ])
    expect(rows2027[1].label).toBe('W01')
    expect(rows2027[1].mondayKey).toBe('2027-01-04')

    // 2022-01-01 是週六，屬於 2021 ISO W52
    const rows2022 = buildYearWeekRows(2022, [])
    expect(rows2022[0].kind).toBe('prev')
    expect(rows2022[0].label).toBe('前 W52')
    expect(rows2022[0].mondayKey).toBe('2021-12-27')
    expect(rows2022[1].label).toBe('W01')
    expect(rows2022[1].mondayKey).toBe('2022-01-03')

    // 2025-12-31 是週三，屬於 2026 ISO W01
    const rows2025 = buildYearWeekRows(2025, [])
    const last2025 = rows2025[rows2025.length - 1]
    expect(last2025.kind).toBe('next')
    expect(last2025.label).toBe('後 W01')
    expect(last2025.mondayKey).toBe('2025-12-29')
    expect(last2025.days.map((d) => d.inYear)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ])

    expect(getIsoWeekInfo('2026-01-01')).toEqual({ isoYear: 2026, isoWeek: 1 })
    expect(getIsoWeekInfo('2027-01-01')).toEqual({ isoYear: 2026, isoWeek: 53 })
  })

  it('storage 驗證接受 yearLayout = "week" 並拒絕不合法值', () => {
    const valid = { ...defaultSettings(), yearLayout: 'week' as const }
    expect(isSyncDataValue('pp:settings', valid)).toBe(true)
    const backup = JSON.stringify({
      app: 'inkday-planner',
      version: 1,
      data: { 'pp:settings': valid },
    })
    expect(() => inspectImport(backup)).not.toThrow()

    expect(isSyncDataValue('pp:settings', { ...defaultSettings(), yearLayout: 'monthly' })).toBe(
      false
    )
  })
})

describe('週次版面 UI 互動與顯示', () => {
  it('切換鈕有三個並記住「週次」選擇；顯示週末欄頭／格子、月份小標、週意圖、事件細條，點週次與週意圖呼叫 onOpenWeek', async () => {
    const onOpenWeek = vi.fn()
    saveYear('2026', {
      ...emptyYear(),
      events: [
        {
          id: 'wk-ev',
          title: '京都旅行',
          color: 'indigo',
          start: '2026-01-28',
          end: '2026-02-02',
        },
      ],
    })
    saveDay('2026-01-28', { ...emptyDay(), score: 4 })
    // W05 的週一是 2026-01-26
    saveWeek('2026-01-26', { ...emptyWeek(), intention: '把年頁週次版面做完' })

    await render(
      <YearView
        year={2026}
        onYearChange={noop}
        settings={defaultSettings()}
        onOpenDay={noop}
        onOpenWeek={onOpenWeek}
      />
    )

    const tabs = container.querySelectorAll<HTMLButtonElement>('.yr-mode-switch button')
    expect(Array.from(tabs).map((b) => b.textContent)).toEqual(['目前版面', '橫向年曆', '週次'])

    await act(async () => tabs[2].click())
    expect(loadSettings().yearLayout).toBe('week')
    expect(tabs[2].getAttribute('aria-selected')).toBe('true')

    // 2026 年共 53 列
    const weekRows = container.querySelectorAll<HTMLElement>('.yw-row')
    expect(weekRows).toHaveLength(53)
    expect(weekRows[0].dataset.weekRow).toBe('2025-12-29')
    expect(weekRows[0].querySelector('.yw-wcol')?.textContent).toBe('W01')

    // 週六、週日欄頭都帶 weekend class
    const dheads = container.querySelectorAll<HTMLElement>('.yw-dhead')
    expect(Array.from(dheads).map((h) => h.textContent)).toEqual([
      '一',
      '二',
      '三',
      '四',
      '五',
      '六',
      '日',
    ])
    expect(dheads[4].classList.contains('weekend')).toBe(false)
    expect(dheads[5].classList.contains('weekend')).toBe(true)
    expect(dheads[6].classList.contains('weekend')).toBe(true)

    // 週末格子（2026-01-31 週六、2026-02-01 週日）帶 weekend class；2/1 有「2月」小標
    const sat = container.querySelector<HTMLElement>('[data-date="2026-01-31"]')!
    const feb1 = container.querySelector<HTMLElement>('[data-date="2026-02-01"]')!
    expect(sat.classList.contains('weekend')).toBe(true)
    expect(feb1.classList.contains('weekend')).toBe(true)
    expect(feb1.querySelector('.yw-mbadge')?.textContent).toBe('2月')

    // 有記錄日保留 lv4 深淺
    const jan28 = container.querySelector<HTMLElement>('[data-date="2026-01-28"]')!
    expect(jan28.classList.contains('lv4')).toBe(true)

    // 跨週事件在 W05（1/28–2/1，col 2..6）與 W06（2/2，col 0..0）皆畫出細彩條
    const evBars = container.querySelectorAll<HTMLElement>('.yw-ev-bar[data-event-id="wk-ev"]')
    expect(evBars).toHaveLength(2)
    expect(evBars[0].dataset.startCol).toBe('2')
    expect(evBars[0].dataset.endCol).toBe('6')
    expect(evBars[1].dataset.startCol).toBe('0')
    expect(evBars[1].dataset.endCol).toBe('0')

    // 點 W05 週次與週意圖皆呼叫 onOpenWeek('2026-01-26')
    const w05Row = container.querySelector<HTMLElement>('[data-week-row="2026-01-26"]')!
    const w05Btn = w05Row.querySelector<HTMLButtonElement>('.yw-wcol')!
    expect(w05Btn.textContent).toBe('W05')
    await act(async () => w05Btn.click())
    expect(onOpenWeek).toHaveBeenCalledWith('2026-01-26')

    const w05Int = w05Row.querySelector<HTMLButtonElement>('.yw-int')!
    expect(w05Int.textContent).toContain('把年頁週次版面做完')
    onOpenWeek.mockClear()
    await act(async () => w05Int.click())
    expect(onOpenWeek).toHaveBeenCalledWith('2026-01-26')
  })

  it('2027 年週次版面第一列標示「前 W53」且點擊呼叫 2026-12-28', async () => {
    const onOpenWeek = vi.fn()
    await render(
      <YearView
        year={2027}
        onYearChange={noop}
        settings={{ ...defaultSettings(), yearLayout: 'week' }}
        onOpenDay={noop}
        onOpenWeek={onOpenWeek}
      />
    )
    const firstRow = container.querySelector<HTMLElement>('.yw-row')!
    const wBtn = firstRow.querySelector<HTMLButtonElement>('.yw-wcol')!
    expect(wBtn.textContent).toBe('前 W53')
    expect(firstRow.querySelectorAll('.yw-cell.out')).toHaveLength(4)
    await act(async () => wBtn.click())
    expect(onOpenWeek).toHaveBeenCalledWith('2026-12-28')
  })
})

describe('三種版面共用預覽小框（DayPeekPop）與橫向年曆單擊／拖曳行為', () => {
  it('三種版面點格子皆顯示預覽小框，內容含 MIT／完成數／日記前 40 字，且「打開這天 →」呼叫 onOpenDay', async () => {
    const onOpenDay = vi.fn()
    const longDiary =
      '今天在咖啡廳把整個年度週次版面的規格想清楚了，也整理完所有邊界案例與手機排版細節，心情特別踏實。'
    const day = emptyDay()
    day.tasks[0] = { ...day.tasks[0], text: '完成週次版面實作', completed: true }
    day.tasks[1] = { ...day.tasks[1], text: '補齊 vitest 測試', completed: false }
    day.answers = { m0: longDiary }
    saveDay('2026-04-15', day)
    saveYear('2026', { ...emptyYear(), notes: { '2026-04-15': '里程碑日' } })

    await render(
      <YearView
        year={2026}
        onYearChange={noop}
        settings={defaultSettings()}
        onOpenDay={onOpenDay}
      />
    )

    const verifyPeekOnCurrentLayout = async (expectedHasAddEvent: boolean) => {
      onOpenDay.mockClear()
      const cell = container.querySelector<HTMLElement>('[data-date="2026-04-15"]')!
      await clickCellLikeDesktop(cell)

      const pop = document.querySelector<HTMLElement>('.peek-pop')!
      expect(pop).not.toBeNull()
      expect(pop.querySelector('.peek-date')?.textContent).toContain('4/15')
      expect(pop.querySelector<HTMLInputElement>('input')?.value).toBe('里程碑日')

      // MIT 已完成加 done class（刪除線）
      const mit = pop.querySelector<HTMLElement>('.peek-mit')!
      expect(mit.textContent).toContain('完成週次版面實作')
      expect(mit.classList.contains('done')).toBe(true)

      // 待辦完成數 1/2
      expect(pop.querySelector('.peek-count')?.textContent).toBe('1/2')

      // 日記取前 40 字加省略號
      const diaryText = pop.querySelector('.peek-diary')?.textContent ?? ''
      expect(diaryText.endsWith('…')).toBe(true)
      expect(Array.from(diaryText.slice(0, -1))).toHaveLength(40)

      // 橫向年曆才顯示「＋事件」按鈕
      const addEvBtn = pop.querySelector<HTMLButtonElement>('.peek-add-ev')
      if (expectedHasAddEvent) expect(addEvBtn).not.toBeNull()
      else expect(addEvBtn).toBeNull()

      // 「打開這天 →」呼叫 onOpenDay
      const openBtn = pop.querySelector<HTMLButtonElement>('.peek-open-day')!
      await act(async () => openBtn.click())
      expect(onOpenDay).toHaveBeenCalledWith('2026-04-15')
      expect(document.querySelector('.peek-pop')).toBeNull()
    }

    // 1. 目前版面
    await verifyPeekOnCurrentLayout(false)

    // 2. 橫向年曆
    const tabs = container.querySelectorAll<HTMLButtonElement>('.yr-mode-switch button')
    await act(async () => tabs[1].click())
    await verifyPeekOnCurrentLayout(true)

    // 3. 週次版面
    await act(async () => tabs[2].click())
    await verifyPeekOnCurrentLayout(false)
  })

  it('橫向年曆單擊不再新增事件，改開預覽小框；點「＋事件」才建立單日事件；拖曳跨多格仍建立事件', async () => {
    let store: YearEvent[] = []
    const handleChange = (updater: (prev: YearEvent[]) => YearEvent[]) => {
      store = updater(store)
    }
    const rerender = () =>
      render(<YearLinear year={2026} events={store} onEventsChange={handleChange} />)

    await rerender()

    // 單擊 2026-05-10：不建立事件、開預覽小框
    const may10 = container.querySelector<HTMLElement>('[data-date="2026-05-10"]')!
    await clickCellLikeDesktop(may10)

    expect(store).toHaveLength(0)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    const peek = document.querySelector<HTMLElement>('.peek-pop')!
    expect(peek).not.toBeNull()

    // 點「＋事件」建立單日事件並開啟事件編輯器
    const addBtn = peek.querySelector<HTMLButtonElement>('.peek-add-ev')!
    await act(async () => addBtn.click())
    await rerender()

    expect(store).toHaveLength(1)
    expect(store[0]).toMatchObject({ start: '2026-05-10', end: '2026-05-10' })
    const editor = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(editor).not.toBeNull()
    await setInputValue(editor.querySelector<HTMLInputElement>('input.tl-edit-title')!, '發表會')
    await rerender()
    await act(async () => editor.querySelector<HTMLButtonElement>('.yl-save-btn')!.click())
    await rerender()

    // 拖曳 2026-06-01 → 2026-06-04 仍建立跨天事件
    const startCell = container.querySelector<HTMLElement>('[data-date="2026-06-01"]')!
    const endCell = container.querySelector<HTMLElement>('[data-date="2026-06-04"]')!
    await act(async () => {
      startCell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      endCell.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
    })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
      endCell.click()
    })
    await rerender()

    expect(store).toHaveLength(2)
    expect(store[1]).toMatchObject({ start: '2026-06-01', end: '2026-06-04' })
    expect(document.querySelector('.peek-pop')).toBeNull()
  })

  it('預覽沒有紀錄的日子不會在 localStorage 建立空日紀錄，且不顯示空狀態說明文字；按 Esc 可關閉', async () => {
    saveYear('2026', emptyYear())
    await render(
      <YearView
        year={2026}
        onYearChange={noop}
        settings={{ ...defaultSettings(), yearLayout: 'week' }}
        onOpenDay={noop}
      />
    )

    expect(allDayKeys()).toEqual([])
    expect(localStorage.getItem('pp:day:2026-09-12')).toBeNull()

    const cell = container.querySelector<HTMLElement>('[data-date="2026-09-12"]')!
    await clickCellLikeDesktop(cell)

    const pop = document.querySelector<HTMLElement>('.peek-pop')!
    expect(pop).not.toBeNull()
    // 沒有日資料時不渲染摘要區與待辦完成數
    expect(pop.querySelector('.peek-summary')).toBeNull()
    expect(pop.querySelector('.peek-count')).toBeNull()
    expect(pop.querySelector('input')).not.toBeNull()
    expect(pop.querySelector('.peek-open-day')).not.toBeNull()

    // 確認預覽沒有建立空的日紀錄（也沒有建立空的週紀錄）
    expect(localStorage.getItem('pp:day:2026-09-12')).toBeNull()
    expect(allDayKeys()).toEqual([])
    expect(localStorage.getItem('pp:week:2026-09-07')).toBeNull()

    // 按 Esc 關閉預覽框
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(document.querySelector('.peek-pop')).toBeNull()

    // 再次開啟預覽框，編輯一句話會寫進 year.notes（不建 day entry），點外側可關閉
    await clickCellLikeDesktop(cell)
    const pop2 = document.querySelector<HTMLElement>('.peek-pop')!
    await setInputValue(pop2.querySelector<HTMLInputElement>('input')!, '中秋連假')
    expect(loadYear('2026').notes['2026-09-12']).toBe('中秋連假')
    expect(localStorage.getItem('pp:day:2026-09-12')).toBeNull()

    // 等 nextTick 讓外側點擊監聽掛上，點標題關閉
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
      container.querySelector<HTMLElement>('.section-title')!.click()
    })
    expect(document.querySelector('.peek-pop')).toBeNull()
  })
})
