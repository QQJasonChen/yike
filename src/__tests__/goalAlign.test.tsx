import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: () => ({}),
}))
vi.mock('../ink', () => ({ ink: { available: async () => false } }))
vi.mock('../notify', () => ({
  notifyAvailable: () => false,
  syncBlockReminders: vi.fn(),
  notify: { setDailyReminder: vi.fn() },
}))
vi.mock('../Timeline', () => ({ default: () => null }))
vi.mock('../InkCanvas', () => ({ default: () => null }))
vi.mock('../MiniCal', () => ({ default: () => null }))

import DayView from '../DayView'
import GoalAlign, { type GoalAlignTab } from '../GoalAlign'
import ScheduleView from '../ScheduleView'
import {
  mondayOf,
  saveDay,
  saveMonth,
  saveQuarter,
  saveWeek,
  saveYear,
} from '../storage'
import {
  defaultSettings,
  emptyDay,
  emptyMonth,
  emptyQuarter,
  emptyTask,
  emptyWeek,
  emptyYear,
} from '../types'
import { clearUnsavedDrafts } from '../useStoredEntry'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DATE = '2026-12-06' // 2026 Q4, 12 月, ISO W49（週一 2026-11-30）
const MONDAY = mondayOf(DATE)
const noop = () => {}

let host: HTMLDivElement
let root: Root

const render = async (node: ReactNode) => {
  await act(async () => {
    root.render(node)
  })
}

const colEl = (tab: GoalAlignTab): HTMLButtonElement => {
  const el = host.querySelector<HTMLButtonElement>(`[data-col="${tab}"]`)
  if (!el) throw new Error(`找不到欄位 data-col="${tab}"`)
  return el
}

beforeEach(() => {
  localStorage.clear()
  clearUnsavedDrafts()
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: noop,
    removeEventListener: noop,
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  clearUnsavedDrafts()
  vi.restoreAllMocks()
})

describe('GoalAlign 目標對齊總覽', () => {
  it('有資料時五欄都渲染出正確文字、勾選狀態與完成數，且不寫入 storage', async () => {
    const year = emptyYear()
    year.goals = [
      { text: '打造一刻手帳核心體驗', done: true },
      { text: '完成年度寫作計畫', done: false },
      { text: '   ', done: false },
    ]
    year.monthFocus[11] = '收尾與年度復盤'
    saveYear('2026', year)

    const quarter = emptyQuarter()
    quarter.priorities[0] = { text: '推出目標對齊視圖', done: true }
    quarter.priorities[2] = { text: '穩定雲端同步品質', done: true }
    quarter.priorities[4] = { text: '整理使用者回饋', done: false }
    quarter.highlights = '完成兩場深度用戶訪談'
    saveQuarter('2026-Q4', quarter)

    const month = emptyMonth()
    month.priorities[0] = { text: '完成時程頁五欄總覽', done: true }
    month.priorities[1] = { text: '優化手機版捲動體驗', done: false }
    month.highlights = '發布 12 月手帳更新'
    saveMonth('2026-12', month)

    const week = emptyWeek()
    week.intention = '每天先完成最重要的事'
    week.tasks[0] = { text: '設計五欄卡片層次', done: true }
    week.tasks[1] = { text: '補齊對齊小字測試', done: true }
    week.tasks[2] = { text: '檢查 390px 行動版', done: false }
    week.tasks[5] = { text: '第 6 格次要任務不應顯示', done: false }
    week.review.wins = '連續五天先做最重要任務'
    saveWeek(MONDAY, week)

    const day = emptyDay()
    day.tasks[0] = { ...emptyTask(), text: '實作 GoalAlign 元件', completed: true }
    day.tasks[1] = { ...emptyTask(), text: '驗證 lint 與 build', completed: false }
    day.tasks[3] = { ...emptyTask(), text: '第 4 格額外任務不應顯示', completed: false }
    saveDay(DATE, day)

    const keysBefore = Object.keys(localStorage).sort()
    await render(<GoalAlign todayKey={DATE} />)
    expect(Object.keys(localStorage).sort()).toEqual(keysBefore)

    // 年欄
    const yearCol = colEl('year')
    expect(yearCol.textContent).toContain('2026')
    expect(yearCol.textContent).toContain('本月主題')
    expect(yearCol.textContent).toContain('收尾與年度復盤')
    expect(yearCol.textContent).toContain('打造一刻手帳核心體驗')
    expect(yearCol.textContent).toContain('完成年度寫作計畫')
    expect(yearCol.textContent).toContain('完成 1/2')
    expect(yearCol.querySelectorAll('.ga-item')).toHaveLength(2)
    expect(yearCol.querySelectorAll('.ga-item.is-done')).toHaveLength(1)

    // 季欄
    const quarterCol = colEl('quarter')
    expect(quarterCol.textContent).toContain("2026'Q4")
    expect(quarterCol.textContent).toContain('推出目標對齊視圖')
    expect(quarterCol.textContent).toContain('穩定雲端同步品質')
    expect(quarterCol.textContent).toContain('整理使用者回饋')
    expect(quarterCol.textContent).toContain('完成兩場深度用戶訪談')
    expect(quarterCol.textContent).toContain('完成 2/3')
    expect(quarterCol.querySelectorAll('.ga-item')).toHaveLength(3)

    // 月欄
    const monthCol = colEl('month')
    expect(monthCol.textContent).toContain('2026・12 月')
    expect(monthCol.textContent).toContain('完成時程頁五欄總覽')
    expect(monthCol.textContent).toContain('優化手機版捲動體驗')
    expect(monthCol.textContent).toContain('發布 12 月手帳更新')
    expect(monthCol.textContent).toContain('完成 1/2')

    // 週欄
    const weekCol = colEl('week')
    expect(weekCol.textContent).toContain("2026'W49")
    expect(weekCol.textContent).toContain('專注方向')
    expect(weekCol.textContent).toContain('每天先完成最重要的事')
    expect(weekCol.textContent).toContain('設計五欄卡片層次')
    expect(weekCol.textContent).toContain('補齊對齊小字測試')
    expect(weekCol.textContent).toContain('檢查 390px 行動版')
    expect(weekCol.textContent).not.toContain('第 6 格次要任務不應顯示')
    expect(weekCol.textContent).toContain('連續五天先做最重要任務')
    expect(weekCol.textContent).toContain('完成 2/3')

    // 今天欄
    const dayCol = colEl('day')
    expect(dayCol.textContent).toContain('今天')
    expect(dayCol.textContent).toContain('實作 GoalAlign 元件')
    expect(dayCol.textContent).toContain('驗證 lint 與 build')
    expect(dayCol.textContent).not.toContain('第 4 格額外任務不應顯示')
    expect(dayCol.textContent).toContain('完成 1/2')
    expect(dayCol.querySelector('.ga-item.is-primary')?.textContent).toContain('實作 GoalAlign 元件')
    expect(dayCol.classList.contains('is-current')).toBe(true)
  })

  it('全空時顯示引導文字且不崩潰', async () => {
    await render(<GoalAlign todayKey={DATE} />)

    expect(colEl('year').textContent).toContain('到「年」寫下今年目標與本月主題')
    expect(colEl('quarter').textContent).toContain('到「季」寫下本季優先事項')
    expect(colEl('month').textContent).toContain('到「月」寫下本月優先事項')
    expect(colEl('week').textContent).toContain('到「週」寫下本週專注方向與任務')
    expect(colEl('day').textContent).toContain('到「今天」寫下最重要任務')
    expect(host.querySelectorAll('.ga-card')).toHaveLength(5)
  })

  it('點擊「季」欄（以及各欄）會呼叫跳頁 callback 帶對應分頁', async () => {
    const onNavigate = vi.fn<(tab: GoalAlignTab) => void>()
    await render(<GoalAlign todayKey={DATE} onNavigate={onNavigate} />)

    await act(async () => {
      colEl('quarter').click()
    })
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith('quarter')

    for (const tab of ['year', 'month', 'week', 'day'] as const) {
      await act(async () => {
        colEl(tab).click()
      })
      expect(onNavigate).toHaveBeenLastCalledWith(tab)
    }
  })

  it('ScheduleView 最上方渲染目標對齊並轉發跳頁 callback', async () => {
    const onNavigate = vi.fn<(tab: GoalAlignTab) => void>()
    await render(<ScheduleView onNavigate={onNavigate} />)

    const section = host.querySelector('.ga-section')
    const schedTabs = host.querySelector('.sched-tabs')
    expect(section).not.toBeNull()
    expect(schedTabs).not.toBeNull()
    expect(
      section!.compareDocumentPosition(schedTabs!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    await act(async () => {
      colEl('quarter').click()
    })
    expect(onNavigate).toHaveBeenCalledWith('quarter')
  })
})

describe('DayView 最重要任務旁的本週對齊小字', () => {
  const renderDay = () =>
    render(
      <DayView
        dateKey={DATE}
        onDateChange={noop}
        timer={null}
        onStartFocus={noop}
        settings={defaultSettings()}
        onSettingsChange={noop}
      />
    )

  it('本週有 intention 時顯示「對齊：本週 <intention>」', async () => {
    const week = emptyWeek()
    week.intention = '把核心流程打磨到順手'
    week.tasks[0] = { text: '第一個未完成任務不應蓋過 intention', done: false }
    saveWeek(MONDAY, week)

    await renderDay()
    const align = host.querySelector('.mit-align')
    expect(align).not.toBeNull()
    expect(align!.textContent).toBe('對齊：本週 把核心流程打磨到順手')
  })

  it('本週沒有 intention 時退回第一個未完成的最重要任務', async () => {
    const week = emptyWeek()
    week.intention = '   '
    week.tasks[0] = { text: '已完成的任務應跳過', done: true }
    week.tasks[1] = { text: '完成目標對齊設計與實作', done: false }
    week.tasks[2] = { text: '第二個未完成任務', done: false }
    saveWeek(MONDAY, week)

    await renderDay()
    const align = host.querySelector('.mit-align')
    expect(align).not.toBeNull()
    expect(align!.textContent).toBe('對齊：本週 完成目標對齊設計與實作')
  })

  it('沒有 intention 且前 5 格皆無未完成任務時不顯示對齊小字', async () => {
    // 情況 1：完全空白的週
    await renderDay()
    expect(host.querySelector('.mit-align')).toBeNull()
    expect(host.textContent).not.toContain('對齊：本週')

    // 情況 2：前 5 格都已完成，只有第 6 格（次要任務）未完成 → 不顯示
    const week = emptyWeek()
    week.tasks[0] = { text: '已完成一', done: true }
    week.tasks[5] = { text: '次要任務不應被當作最重要任務', done: false }
    saveWeek(MONDAY, week)

    await act(async () => root.unmount())
    root = createRoot(host)
    await renderDay()
    expect(host.querySelector('.mit-align')).toBeNull()
    expect(host.textContent).not.toContain('對齊：本週')
  })
})
