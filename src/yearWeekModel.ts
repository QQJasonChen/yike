import { YearEvent } from './types'
import { parseDateKey } from './yearLinearModel'

export const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'] as const
export const MAX_WEEK_EVENT_LANES = 3

export interface DayPeekRect {
  top: number
  left: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface DayPeekAnchor {
  dateKey: string
  rect: DayPeekRect
}

export const rectFromElement = (el: HTMLElement | null): DayPeekRect => {
  if (!el || typeof el.getBoundingClientRect !== 'function') {
    return { top: 80, left: 80, right: 120, bottom: 100, width: 40, height: 20 }
  }
  const r = el.getBoundingClientRect()
  return {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  }
}

const DAY_MS = 86_400_000

export interface IsoWeekInfo {
  isoYear: number
  isoWeek: number // 1..53
}

export interface YearWeekDayCell {
  dateKey: string
  year: number
  monthIndex: number // 0..11
  day: number // 1..31
  colIndex: number // 0=週一 .. 6=週日
  inYear: boolean
  isWeekend: boolean
  isFirstOfMonth: boolean
  /** 當月 1 號且非週一，與前一天（同屬本年）之間的左側月份交界線 */
  monthBorderLeft: boolean
  /** 與上一週同欄（同屬本年）跨月時的上側月份交界線 */
  monthBorderTop: boolean
}

export interface WeekEventSegment {
  event: YearEvent
  startCol: number // 0..6
  endCol: number // 0..6
  continuesLeft: boolean
  continuesRight: boolean
  lane: number // 0-based
}

export interface YearWeekRow {
  mondayKey: string // 'YYYY-MM-DD'（這週的星期一）
  isoYear: number
  isoWeek: number
  kind: 'prev' | 'current' | 'next'
  /** 列頭顯示：W01..W53 / 前 W52 / 前 W53 / 後 W01 */
  label: string
  days: YearWeekDayCell[] // 固定 7 格（一..日）
  eventSegments: WeekEventSegment[] // 最多 MAX_WEEK_EVENT_LANES 軌的底部細彩條
}

const utcMsFromParts = (year: number, monthIndex: number, day: number): number =>
  Date.UTC(year, monthIndex, day)

const utcDowMon0 = (ms: number): number => (new Date(ms).getUTCDay() + 6) % 7

const formatUtcKey = (ms: number): string => {
  const d = new Date(ms)
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 嚴格計算某日期所屬的 ISO 週年與 ISO 週次（以 UTC 計算避開 DST） */
export const getIsoWeekInfo = (dateKey: string): IsoWeekInfo => {
  const parsed = parseDateKey(dateKey)
  if (!parsed) return { isoYear: 0, isoWeek: 1 }
  const ms = utcMsFromParts(parsed.year, parsed.monthIndex, parsed.day)
  const dow = utcDowMon0(ms)
  const monMs = ms - dow * DAY_MS
  const thuMs = monMs + 3 * DAY_MS
  const isoYear = new Date(thuMs).getUTCFullYear()
  const jan4Ms = utcMsFromParts(isoYear, 0, 4)
  const jan4MonMs = jan4Ms - utcDowMon0(jan4Ms) * DAY_MS
  const isoWeek = Math.round((monMs - jan4MonMs) / (7 * DAY_MS)) + 1
  return { isoYear, isoWeek }
}

interface RawWeekSegment {
  event: YearEvent
  startCol: number
  endCol: number
  continuesLeft: boolean
  continuesRight: boolean
}

const packWeekSegments = (segments: RawWeekSegment[], maxLanes: number): WeekEventSegment[] => {
  const sorted = [...segments].sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol
    const lenDiff = b.endCol - b.startCol - (a.endCol - a.startCol)
    if (lenDiff !== 0) return lenDiff
    return a.event.id.localeCompare(b.event.id)
  })

  const laneEnds: number[] = []
  const placed: WeekEventSegment[] = []

  for (const seg of sorted) {
    let assigned = -1
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] < seg.startCol) {
        assigned = i
        laneEnds[i] = seg.endCol
        break
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length
      laneEnds.push(seg.endCol)
    }
    if (assigned < maxLanes) {
      placed.push({ ...seg, lane: assigned })
    }
  }
  return placed
}

/** 建立整年「週次」版面資料（ISO 週，週一至週日，含跨年前置／後置週與底部事件細條） */
export const buildYearWeekRows = (
  year: number,
  events: readonly YearEvent[] | undefined = [],
  maxEventLanes = MAX_WEEK_EVENT_LANES
): YearWeekRow[] => {
  const jan1Ms = utcMsFromParts(year, 0, 1)
  const dec31Ms = utcMsFromParts(year, 11, 31)
  const firstMonMs = jan1Ms - utcDowMon0(jan1Ms) * DAY_MS

  // 先過濾出屬於本年且日期合法的有日期事件（忽略「某天」事件）
  const datedEvents: { event: YearEvent; start: string; end: string }[] = []
  for (const ev of events ?? []) {
    if (!ev.start) continue
    const endKey = ev.end ?? ev.start
    const pStart = parseDateKey(ev.start)
    const pEnd = parseDateKey(endKey)
    if (!pStart || !pEnd || pStart.year !== year || pEnd.year !== year) continue
    if (ev.start > endKey) continue
    datedEvents.push({ event: ev, start: ev.start, end: endKey })
  }

  const rows: YearWeekRow[] = []

  for (let monMs = firstMonMs; monMs <= dec31Ms; monMs += 7 * DAY_MS) {
    const mondayKey = formatUtcKey(monMs)
    const { isoYear, isoWeek } = getIsoWeekInfo(mondayKey)
    const kind: YearWeekRow['kind'] =
      isoYear < year ? 'prev' : isoYear > year ? 'next' : 'current'
    const wNum = String(isoWeek).padStart(2, '0')
    const label = kind === 'prev' ? `前 W${wNum}` : kind === 'next' ? `後 W${wNum}` : `W${wNum}`

    const days: YearWeekDayCell[] = []
    let firstInYearCol = -1
    let lastInYearCol = -1
    const colByDate = new Map<string, number>()

    for (let col = 0; col < 7; col++) {
      const cellMs = monMs + col * DAY_MS
      const d = new Date(cellMs)
      const cellYear = d.getUTCFullYear()
      const monthIndex = d.getUTCMonth()
      const day = d.getUTCDate()
      const dateKey = formatUtcKey(cellMs)
      const inYear = cellYear === year

      if (inYear) {
        if (firstInYearCol === -1) firstInYearCol = col
        lastInYearCol = col
        colByDate.set(dateKey, col)
      }

      const prevDayMs = cellMs - DAY_MS
      const prevDayYear = new Date(prevDayMs).getUTCFullYear()
      const prevWeekMs = cellMs - 7 * DAY_MS
      const prevWeekDate = new Date(prevWeekMs)
      const prevWeekInYear = prevWeekDate.getUTCFullYear() === year
      const prevWeekMonthIndex = prevWeekDate.getUTCMonth()

      days.push({
        dateKey,
        year: cellYear,
        monthIndex,
        day,
        colIndex: col,
        inYear,
        isWeekend: col === 5 || col === 6,
        isFirstOfMonth: inYear && day === 1,
        monthBorderLeft: inYear && day === 1 && col > 0 && prevDayYear === year,
        monthBorderTop: inYear && prevWeekInYear && prevWeekMonthIndex !== monthIndex,
      })
    }

    const rawSegs: RawWeekSegment[] = []
    if (firstInYearCol !== -1 && lastInYearCol !== -1) {
      const firstKey = days[firstInYearCol].dateKey
      const lastKey = days[lastInYearCol].dateKey
      for (const { event, start, end } of datedEvents) {
        if (end < firstKey || start > lastKey) continue
        const segStartKey = start > firstKey ? start : firstKey
        const segEndKey = end < lastKey ? end : lastKey
        const startCol = colByDate.get(segStartKey)
        const endCol = colByDate.get(segEndKey)
        if (startCol === undefined || endCol === undefined) continue
        rawSegs.push({
          event,
          startCol,
          endCol,
          continuesLeft: start < segStartKey,
          continuesRight: end > segEndKey,
        })
      }
    }

    rows.push({
      mondayKey,
      isoYear,
      isoWeek,
      kind,
      label,
      days,
      eventSegments: packWeekSegments(rawSegs, maxEventLanes),
    })
  }

  return rows
}
