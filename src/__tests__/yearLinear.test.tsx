import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YearLinear from '../YearLinear'
import YearView from '../YearView'
import { inspectImport, isSyncDataValue, loadSettings, loadYear, saveYear } from '../storage'
import { defaultSettings, emptyYear, type YearEvent } from '../types'
import {
  buildYearLinearLayout,
  createDatedEvent,
  layoutMonthTracks,
  splitEventByMonth,
} from '../yearLinearModel'

let container: HTMLDivElement
let root: Root
const noop = () => {}

const render = (node: ReactNode) => act(async () => root.render(node))

const setInputValue = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

const makeBackupJson = (yearKey: string, payload: unknown) =>
  JSON.stringify({
    app: 'inkday-planner',
    version: 1,
    data: { [yearKey]: payload },
  })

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

describe('(a) 跨月事件拆段', () => {
  it('將 8/20–9/10 拆成兩段，起訖日與延續標記正確', () => {
    const ev: YearEvent = {
      id: 'trip-1',
      title: '北海道長假',
      color: 'indigo',
      start: '2026-08-20',
      end: '2026-09-10',
    }
    const segs = splitEventByMonth(ev, 2026)
    expect(segs).toHaveLength(2)
    expect(segs[0]).toMatchObject({
      monthIndex: 7,
      startDay: 20,
      endDay: 31,
      continuesLeft: false,
      continuesRight: true,
      isSingleDay: false,
    })
    expect(segs[1]).toMatchObject({
      monthIndex: 8,
      startDay: 1,
      endDay: 10,
      continuesLeft: true,
      continuesRight: false,
      isSingleDay: false,
    })
  })

  it('跨三個月事件正確處理平年與閏年 2 月月底', () => {
    const ev2026: YearEvent = { id: 'q1', title: '專案衝刺', color: 'gold', start: '2026-01-25', end: '2026-03-05' }
    const segs2026 = splitEventByMonth(ev2026, 2026)
    expect(segs2026.map((s) => [s.monthIndex, s.startDay, s.endDay, s.continuesLeft, s.continuesRight])).toEqual([
      [0, 25, 31, false, true],
      [1, 1, 28, true, true],
      [2, 1, 5, true, false],
    ])

    const ev2024: YearEvent = { id: 'q1-leap', title: '閏年衝刺', color: 'sage', start: '2024-01-28', end: '2024-03-02' }
    const segs2024 = splitEventByMonth(ev2024, 2024)
    expect(segs2024[1]).toMatchObject({ monthIndex: 1, startDay: 1, endDay: 29, continuesLeft: true, continuesRight: true })
  })

  it('元件渲染跨月事件時在 8 月與 9 月各畫出一段並標示延續', async () => {
    const events: YearEvent[] = [
      { id: 'trip-ui', title: '京都賞楓', color: 'terra', start: '2026-08-20', end: '2026-09-10' },
    ]
    await render(<YearLinear year={2026} events={events} onEventsChange={noop} />)
    const bars = container.querySelectorAll<HTMLButtonElement>('[data-event-id="trip-ui"]')
    expect(bars).toHaveLength(2)
    expect(bars[0].closest('[data-month-row]')?.getAttribute('data-month-row')).toBe('7')
    expect(bars[0].dataset.startDay).toBe('20')
    expect(bars[0].dataset.endDay).toBe('31')
    expect(bars[0].dataset.contRight).toBe('true')
    expect(bars[0].dataset.contLeft).toBeUndefined()

    expect(bars[1].closest('[data-month-row]')?.getAttribute('data-month-row')).toBe('8')
    expect(bars[1].dataset.startDay).toBe('1')
    expect(bars[1].dataset.endDay).toBe('10')
    expect(bars[1].dataset.contLeft).toBe('true')
    expect(bars[1].dataset.contRight).toBeUndefined()
  })
})

describe('(b) 重疊事件多軌排版', () => {
  it('重疊事件分到不同軌道，不重疊事件可共用同一軌', () => {
    const events: YearEvent[] = [
      { id: 'a', title: '長事件', color: 'gold', start: '2026-05-05', end: '2026-05-10' },
      { id: 'b', title: '部分重疊', color: 'sage', start: '2026-05-08', end: '2026-05-12' },
      { id: 'c', title: '單日重疊', color: 'rose', start: '2026-05-09', end: '2026-05-09' },
      { id: 'd', title: '端點相接重疊', color: 'plum', start: '2026-05-10', end: '2026-05-11' },
      { id: 'e', title: '隔天不重疊', color: 'teal', start: '2026-05-13', end: '2026-05-16' },
    ]
    const segs = events.flatMap((ev) => splitEventByMonth(ev, 2026))
    const placed = layoutMonthTracks(segs)
    const laneOf = (id: string) => placed.find((p) => p.event.id === id)!.lane

    expect(laneOf('a')).toBe(0)
    expect(laneOf('b')).toBe(1)
    expect(laneOf('c')).toBe(2)
    // d 的起日 10 與 a 的迄日 10 重疊、與 b(8-12) 重疊，且 c(9-9) 已結束 → 可用軌道 2
    expect(laneOf('d')).not.toBe(laneOf('a'))
    expect(laneOf('d')).not.toBe(laneOf('b'))
    expect(laneOf('d')).toBe(2)
    // e(13-16) 與 a(5-10) 不重疊 → 共用軌道 0
    expect(laneOf('e')).toBe(0)
  })

  it('元件將重疊事件渲染在不同軌道列，單日事件畫成圓點加名稱', async () => {
    const events: YearEvent[] = [
      { id: 'ov1', title: '會議週', color: 'indigo', start: '2026-04-10', end: '2026-04-15' },
      { id: 'ov2', title: '交稿日', color: 'terra', start: '2026-04-12', end: '2026-04-12' },
    ]
    await render(<YearLinear year={2026} events={events} onEventsChange={noop} />)
    const aprRow = container.querySelector('[data-month-row="3"]')!
    const lanes = aprRow.querySelectorAll('.yl-lane')
    expect(lanes).toHaveLength(2)

    const bar = aprRow.querySelector<HTMLElement>('[data-event-id="ov1"]')!
    const single = aprRow.querySelector<HTMLElement>('[data-event-id="ov2"]')!
    expect(bar.dataset.lane).toBe('0')
    expect(single.dataset.lane).toBe('1')
    expect(single.classList.contains('yl-single')).toBe(true)
    expect(single.querySelector('.yl-dot')).not.toBeNull()
    expect(single.textContent).toContain('交稿日')
  })
})

describe('(c) 不存在的日期不能建立事件（以及有效日期與某天互動）', () => {
  it('createDatedEvent 拒絕 2/30、非閏年 2/29、4/31 與跨年日期', () => {
    expect(createDatedEvent(2026, '2026-02-30', '2026-02-30')).toBeNull()
    expect(createDatedEvent(2026, '2026-02-29', '2026-03-01')).toBeNull()
    expect(createDatedEvent(2026, '2026-04-31', '2026-04-31')).toBeNull()
    expect(createDatedEvent(2026, '2025-12-31', '2026-01-02')).toBeNull()
    // 閏年 2024/2/29 應允許
    const leap = createDatedEvent(2024, '2024-02-29', '2024-02-29', { title: '閏日' })
    expect(leap).not.toBeNull()
    expect(leap?.start).toBe('2024-02-29')
  })

  it('元件中 2/30 與 4/31 標為不可點斜線格，點擊不會建立事件', async () => {
    const onEventsChange = vi.fn()
    await render(<YearLinear year={2026} events={[]} onEventsChange={onEventsChange} />)

    const feb30 = container.querySelector<HTMLElement>('[data-month="1"][data-day="30"]')!
    const apr31 = container.querySelector<HTMLElement>('[data-month="3"][data-day="31"]')!
    expect(feb30.classList.contains('void')).toBe(true)
    expect(feb30.getAttribute('aria-disabled')).toBe('true')
    expect(feb30.dataset.date).toBeUndefined()
    expect(apr31.classList.contains('void')).toBe(true)

    await act(async () => {
      feb30.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      feb30.click()
      apr31.click()
    })
    expect(onEventsChange).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('在有效格子拖拉可跨月建立事件、編輯名稱與顏色，點「某天」可建立未定日期事件', async () => {
    let store: YearEvent[] = []
    const handleChange = (updater: (prev: YearEvent[]) => YearEvent[]) => {
      store = updater(store)
    }
    const rerender = () =>
      render(<YearLinear year={2026} events={store} onEventsChange={handleChange} />)

    await rerender()
    const startCell = container.querySelector<HTMLElement>('[data-date="2026-08-20"]')!
    const endCell = container.querySelector<HTMLElement>('[data-date="2026-09-10"]')!

    await act(async () => {
      startCell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      endCell.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
    })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    })
    await rerender()

    expect(store).toHaveLength(1)
    expect(store[0].start).toBe('2026-08-20')
    expect(store[0].end).toBe('2026-09-10')

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    const input = dialog.querySelector<HTMLInputElement>('input.tl-edit-title')!
    await setInputValue(input, '環島旅行')
    await rerender()
    const sageBtn = document.querySelector<HTMLButtonElement>('[role="radio"][aria-label="鼠尾草"]')!
    await act(async () => sageBtn.click())
    await rerender()

    expect(store[0].title).toBe('環島旅行')
    expect(store[0].color).toBe('sage')

    // 關閉編輯器並測試「某天」新增
    await act(async () => document.querySelector<HTMLButtonElement>('.yl-save-btn')!.click())
    await rerender()
    const addMarSometime = container.querySelector<HTMLButtonElement>('[aria-label="新增 3 月某天事件"]')!
    await act(async () => addMarSometime.click())
    await rerender()
    expect(store).toHaveLength(2)
    expect(store[1].month).toBe(2)
    expect(store[1].start).toBeUndefined()

    // 點「刪除」移除事件
    await act(async () => document.querySelector<HTMLButtonElement>('.pop-del')!.click())
    await rerender()
    expect(store).toHaveLength(1)
  })

  it('觸控模式點起始日再點結束日可建立跨天事件，不干擾左右滑動', async () => {
    let store: YearEvent[] = []
    const handleChange = (updater: (prev: YearEvent[]) => YearEvent[]) => {
      store = updater(store)
    }
    const rerender = () =>
      render(<YearLinear year={2026} events={store} onEventsChange={handleChange} />)

    await rerender()
    const startCell = container.querySelector<HTMLElement>('[data-date="2026-07-02"]')!
    const endCell = container.querySelector<HTMLElement>('[data-date="2026-07-06"]')!

    const touchDown = new Event('pointerdown', { bubbles: true })
    Object.defineProperty(touchDown, 'pointerType', { value: 'touch' })
    await act(async () => {
      startCell.dispatchEvent(touchDown)
      startCell.click()
    })
    expect(container.querySelector('.yl-touch-banner')?.textContent).toContain('7/2')
    expect(store).toHaveLength(0)

    await act(async () => {
      endCell.click()
    })
    await rerender()
    expect(store).toHaveLength(1)
    expect(store[0].start).toBe('2026-07-02')
    expect(store[0].end).toBe('2026-07-06')
  })
})

describe('(d) 舊年資料沒有 events 時正常渲染', () => {
  it('缺少 events 欄位的舊資料能通過驗證、載入並正常切換渲染橫向年曆', async () => {
    const legacy = {
      goals: [{ text: '讀 24 本書', done: false }],
      monthFocus: Array.from({ length: 12 }, (_, i) => (i === 0 ? '重整步調' : '')),
      notes: { '2026-01-15': '開工日' },
    }
    expect(isSyncDataValue('pp:year:2026', legacy)).toBe(true)
    localStorage.setItem('pp:year:2026', JSON.stringify(legacy))

    const loaded = loadYear('2026')
    expect(loaded.events).toBeUndefined()
    expect(buildYearLinearLayout(loaded.events, 2026)).toHaveLength(12)

    await render(
      <YearView
        year={2026}
        onYearChange={noop}
        settings={defaultSettings()}
        onOpenDay={noop}
      />
    )
    // 切到橫向年曆
    const linearTab = container.querySelectorAll<HTMLButtonElement>('.yr-mode-switch button')[1]
    await act(async () => linearTab.click())

    expect(container.querySelectorAll('[data-month-row]')).toHaveLength(12)
    expect(container.querySelectorAll('.yl-dhead')).toHaveLength(31)
    expect(container.querySelectorAll('[data-sometime-month]')).toHaveLength(12)
  })
})

describe('(e) storage 年資料 events 驗證', () => {
  const baseYear = (events: unknown) => ({ ...emptyYear(), events })
  const validEvent = (overrides: Record<string, unknown> = {}) => ({
    id: 'ev-1',
    title: '年度計畫',
    color: 'gold',
    start: '2026-06-01',
    end: '2026-06-05',
    ...overrides,
  })

  it('接受合法事件（含 200 字標題、某天事件、剛好 500 筆）', () => {
    const exactly500 = Array.from({ length: 500 }, (_, i) =>
      i % 2 === 0
        ? validEvent({ id: `e${i}`, title: '字'.repeat(200), done: i % 4 === 0 })
        : { id: `s${i}`, title: '某天想去', color: 'sage', month: i % 12 }
    )
    expect(isSyncDataValue('pp:year:2026', baseYear(exactly500))).toBe(true)
    expect(() => inspectImport(makeBackupJson('pp:year:2026', baseYear(exactly500)))).not.toThrow()
  })

  it('拒絕 start > end', () => {
    const payload = baseYear([validEvent({ start: '2026-08-15', end: '2026-08-10' })])
    expect(isSyncDataValue('pp:year:2026', payload)).toBe(false)
    expect(() => inspectImport(makeBackupJson('pp:year:2026', payload))).toThrow()
  })

  it('拒絕日期跨到別年或不存在的日期', () => {
    const crossStart = baseYear([validEvent({ start: '2025-12-30', end: '2026-01-03' })])
    const crossEnd = baseYear([validEvent({ start: '2026-12-28', end: '2027-01-02' })])
    const impossible = baseYear([validEvent({ start: '2026-02-30', end: '2026-02-30' })])
    for (const bad of [crossStart, crossEnd, impossible]) {
      expect(isSyncDataValue('pp:year:2026', bad)).toBe(false)
      expect(() => inspectImport(makeBackupJson('pp:year:2026', bad))).toThrow()
    }
  })

  it('拒絕 title 超過 200 字', () => {
    const payload = baseYear([validEvent({ title: '長'.repeat(201) })])
    expect(isSyncDataValue('pp:year:2026', payload)).toBe(false)
    expect(() => inspectImport(makeBackupJson('pp:year:2026', payload))).toThrow()
  })

  it('拒絕陣列超過 500 筆', () => {
    const tooMany = Array.from({ length: 501 }, (_, i) => validEvent({ id: `e${i}` }))
    const payload = baseYear(tooMany)
    expect(isSyncDataValue('pp:year:2026', payload)).toBe(false)
    expect(() => inspectImport(makeBackupJson('pp:year:2026', payload))).toThrow()
  })

  it('拒絕不合法的 month、空 id、非字串 color、或僅有 end 無 start', () => {
    const bads = [
      baseYear([{ id: 'm1', title: 'x', color: 'gold', month: -1 }]),
      baseYear([{ id: 'm2', title: 'x', color: 'gold', month: 12 }]),
      baseYear([{ id: 'm3', title: 'x', color: 'gold', month: 1.5 }]),
      baseYear([validEvent({ id: '' })]),
      baseYear([validEvent({ color: 123 })]),
      baseYear([{ id: 'no-start', title: 'x', color: 'gold', end: '2026-05-01' }]),
    ]
    for (const bad of bads) {
      expect(isSyncDataValue('pp:year:2026', bad)).toBe(false)
    }
  })
})

describe('(f) 版面切換鈕會記住選擇且不影響原版面資料', () => {
  it('預設是目前版面，切換成橫向年曆後重新掛載仍保持橫向年曆，且不新增其他 storage key', async () => {
    saveYear('2026', emptyYear())
    await render(
      <YearView year={2026} onYearChange={noop} settings={defaultSettings()} onOpenDay={noop} />
    )

    const tabs = () => container.querySelectorAll<HTMLButtonElement>('.yr-mode-switch button')
    expect(tabs()[0].textContent).toBe('目前版面')
    expect(tabs()[1].textContent).toBe('橫向年曆')
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector('.yr-grid')).not.toBeNull()
    expect(container.querySelector('.yl-board')).toBeNull()

    await act(async () => tabs()[1].click())
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector('.yl-board')).not.toBeNull()
    expect(container.querySelector('.yr-grid')).toBeNull()
    expect(loadSettings().yearLayout).toBe('linear')

    // 確認沒有另外開奇怪的 storage key（偏好存在既有的 pp:settings）
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
    expect(keys.every((k) => k.startsWith('pp:') || k.startsWith('ppl:'))).toBe(true)
    expect(keys).toContain('pp:settings')

    // 重新掛載後仍記住選擇
    await act(async () => root.unmount())
    root = createRoot(container)
    await render(
      <YearView year={2026} onYearChange={noop} settings={loadSettings()} onOpenDay={noop} />
    )
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector('.yl-board')).not.toBeNull()

    // 切回目前版面也記住
    await act(async () => tabs()[0].click())
    expect(loadSettings().yearLayout).toBe('grid')
    expect(container.querySelector('.yr-grid')).not.toBeNull()
  })
})
