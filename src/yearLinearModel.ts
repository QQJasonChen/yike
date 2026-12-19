import { ROUTINE_COLORS, YearEvent } from './types'

export const YEAR_MONTH_LABELS = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
] as const

export const MAX_YEAR_EVENTS = 500
export const MAX_YEAR_EVENT_TITLE = 200
export const MAX_GRID_EVENT_LANES = 3

export const EVENT_COLOR_LABELS: Record<string, string> = {
  gold: '暖金',
  terra: '赤陶',
  sage: '鼠尾草',
  indigo: '靛藍',
  plum: '梅紫',
  slate: '岩灰',
  rose: '薔薇',
  teal: '青碧',
}

export const DEFAULT_EVENT_COLOR = ROUTINE_COLORS[0].key

export interface ParsedDate {
  year: number
  monthIndex: number // 0-11
  day: number // 1-31
}

export interface EventSegment {
  event: YearEvent
  monthIndex: number // 0-11
  startDay: number // 1-31
  endDay: number // 1-31
  continuesLeft: boolean
  continuesRight: boolean
  isSingleDay: boolean
}

export interface PlacedSegment extends EventSegment {
  lane: number // 0-based
}

export interface MonthLinearLayout {
  monthIndex: number
  daysInMonth: number
  segments: PlacedSegment[]
  lanes: PlacedSegment[][]
  sometime: YearEvent[]
}

export interface DayGridEvents {
  /** 該天佔用的可見直條槽位數（0..MAX_GRID_EVENT_LANES），用於格子左側留白 */
  visibleSlots: number
  /** 該天作為此月段起點（startDay === day）的可見事件段（按 lane 排序） */
  startingSegments: PlacedSegment[]
  /** 該天被摺疊（lane >= MAX_GRID_EVENT_LANES）的事件段 */
  overflowSegments: PlacedSegment[]
}

export interface MonthGridEvents {
  monthIndex: number
  daysInMonth: number
  /** lane < MAX_GRID_EVENT_LANES 的連續直條段 */
  visibleSegments: PlacedSegment[]
  /** 1-indexed（key = day 1..daysInMonth）每天的呈現資訊 */
  byDay: Record<number, DayGridEvents>
}

/** 該年該月有幾天（monthIndex: 0-11） */
export const daysInMonth = (year: number, monthIndex: number): number => {
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) {
    return 0
  }
  return new Date(year, monthIndex + 1, 0).getDate()
}

/** 驗證是否為真實存在的公曆日期（會擋掉 2/30、4/31、非閏年 2/29） */
export const isValidCalendarDay = (year: number, monthIndex: number, day: number): boolean => {
  if (!Number.isInteger(year) || year < 1 || year > 9999) return false
  if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) return false
  if (!Number.isInteger(day) || day < 1) return false
  return day <= daysInMonth(year, monthIndex)
}

export const formatDateKey = (year: number, monthIndex: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** 嚴格解析 YYYY-MM-DD；不存在的日期回傳 null */
export const parseDateKey = (key: string): ParsedDate | null => {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const year = Number(m[1])
  const monthIndex = Number(m[2]) - 1
  const day = Number(m[3])
  if (!isValidCalendarDay(year, monthIndex, day)) return null
  return { year, monthIndex, day }
}

/** 週六或週日 */
export const isWeekend = (year: number, monthIndex: number, day: number): boolean => {
  if (!isValidCalendarDay(year, monthIndex, day)) return false
  const dow = new Date(year, monthIndex, day).getDay()
  return dow === 0 || dow === 6
}

/** 確保起訖順序為 [較早, 較晚] */
export const normalizeDateRange = (a: string, b: string): [string, string] => (a <= b ? [a, b] : [b, a])

/** dateKey 是否落在 [a, b]（含頭尾，a/b 順序不限） */
export const isDateInRange = (dateKey: string, a: string, b: string): boolean => {
  const [lo, hi] = normalizeDateRange(a, b)
  return dateKey >= lo && dateKey <= hi
}

let eventSeq = 0
export const newYearEventId = (): string => {
  try {
    return crypto.randomUUID()
  } catch {
    return `ye-${Date.now().toString(36)}-${++eventSeq}-${Math.random().toString(36).slice(2, 7)}`
  }
}

/** 建立有日期的事件；若任一日期不存在或不在該年內，回傳 null */
export const createDatedEvent = (
  year: number,
  startKey: string,
  endKey: string,
  opts: { title?: string; color?: string; id?: string } = {}
): YearEvent | null => {
  const pStart = parseDateKey(startKey)
  const pEnd = parseDateKey(endKey)
  if (!pStart || !pEnd || pStart.year !== year || pEnd.year !== year) return null
  const [start, end] = normalizeDateRange(startKey, endKey)
  return {
    id: opts.id ?? newYearEventId(),
    title: (opts.title ?? '').slice(0, MAX_YEAR_EVENT_TITLE),
    color: opts.color ?? DEFAULT_EVENT_COLOR,
    start,
    end,
  }
}

/** 建立「某天」事件；monthIndex 必須為 0-11 整數 */
export const createSometimeEvent = (
  monthIndex: number,
  opts: { title?: string; color?: string; id?: string } = {}
): YearEvent | null => {
  if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) return null
  return {
    id: opts.id ?? newYearEventId(),
    title: (opts.title ?? '').slice(0, MAX_YEAR_EVENT_TITLE),
    color: opts.color ?? DEFAULT_EVENT_COLOR,
    month: monthIndex,
  }
}

/** 將單筆有日期的事件依月份拆段（跨月在月底斷開、下月 1 號續接） */
export const splitEventByMonth = (event: YearEvent, year: number): EventSegment[] => {
  if (!event.start) return []
  const start = parseDateKey(event.start)
  const end = parseDateKey(event.end ?? event.start)
  if (!start || !end || start.year !== year || end.year !== year) return []
  if (event.start > (event.end ?? event.start)) return []

  const isSingleDay = start.monthIndex === end.monthIndex && start.day === end.day
  const segments: EventSegment[] = []

  for (let m = start.monthIndex; m <= end.monthIndex; m++) {
    const dim = daysInMonth(year, m)
    const segStart = m === start.monthIndex ? start.day : 1
    const segEnd = m === end.monthIndex ? end.day : dim
    segments.push({
      event,
      monthIndex: m,
      startDay: segStart,
      endDay: segEnd,
      continuesLeft: m > start.monthIndex,
      continuesRight: m < end.monthIndex,
      isSingleDay,
    })
  }
  return segments
}

/** 單月內重疊事件自動分配到不同軌道（greedy interval packing，不重疊可共用軌道） */
export const layoutMonthTracks = (segments: EventSegment[]): PlacedSegment[] => {
  const sorted = [...segments].sort((a, b) => {
    if (a.startDay !== b.startDay) return a.startDay - b.startDay
    const lenDiff = b.endDay - b.startDay - (a.endDay - a.startDay)
    if (lenDiff !== 0) return lenDiff
    return a.event.id.localeCompare(b.event.id)
  })

  const laneEnds: number[] = []
  const placed: PlacedSegment[] = []

  for (const seg of sorted) {
    let assigned = -1
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] < seg.startDay) {
        assigned = i
        laneEnds[i] = seg.endDay
        break
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length
      laneEnds.push(seg.endDay)
    }
    placed.push({ ...seg, lane: assigned })
  }
  return placed
}

/** 建立整年 12 個月的橫向年曆排版資料 */
export const buildYearLinearLayout = (events: readonly YearEvent[] | undefined, year: number): MonthLinearLayout[] => {
  const list = events ?? []
  const monthSegments: EventSegment[][] = Array.from({ length: 12 }, () => [])
  const monthSometime: YearEvent[][] = Array.from({ length: 12 }, () => [])

  for (const ev of list) {
    if (ev.start) {
      for (const seg of splitEventByMonth(ev, year)) {
        monthSegments[seg.monthIndex].push(seg)
      }
    } else if (typeof ev.month === 'number' && Number.isInteger(ev.month) && ev.month >= 0 && ev.month <= 11) {
      monthSometime[ev.month].push(ev)
    }
  }

  return Array.from({ length: 12 }, (_, monthIndex) => {
    const placed = layoutMonthTracks(monthSegments[monthIndex])
    const laneCount = placed.reduce((max, s) => Math.max(max, s.lane + 1), 0)
    const lanes: PlacedSegment[][] = Array.from({ length: laneCount }, () => [])
    for (const seg of placed) lanes[seg.lane].push(seg)
    for (const lane of lanes) lane.sort((a, b) => a.startDay - b.startDay)

    return {
      monthIndex,
      daysInMonth: daysInMonth(year, monthIndex),
      segments: placed,
      lanes,
      sometime: monthSometime[monthIndex],
    }
  })
}

/** 建立目前版面（12 欄 × 31 天）的事件直條排版資料（忽略「某天」事件，最多顯示 maxLanes 條，其餘計入 overflow） */
export const buildYearGridEvents = (
  events: readonly YearEvent[] | undefined,
  year: number,
  maxLanes = MAX_GRID_EVENT_LANES
): MonthGridEvents[] => {
  const linear = buildYearLinearLayout(events, year)
  return linear.map((m) => {
    const visibleSegments = m.segments.filter((seg) => seg.lane < maxLanes)
    const byDay: Record<number, DayGridEvents> = {}
    for (let d = 1; d <= m.daysInMonth; d++) {
      byDay[d] = { visibleSlots: 0, startingSegments: [], overflowSegments: [] }
    }
    for (const seg of m.segments) {
      if (seg.lane < maxLanes) {
        if (byDay[seg.startDay]) {
          byDay[seg.startDay].startingSegments.push(seg)
        }
        for (let d = seg.startDay; d <= seg.endDay; d++) {
          if (byDay[d] && seg.lane + 1 > byDay[d].visibleSlots) {
            byDay[d].visibleSlots = seg.lane + 1
          }
        }
      } else {
        for (let d = seg.startDay; d <= seg.endDay; d++) {
          if (byDay[d]) {
            byDay[d].overflowSegments.push(seg)
          }
        }
      }
    }
    for (let d = 1; d <= m.daysInMonth; d++) {
      byDay[d].startingSegments.sort((a, b) => a.lane - b.lane)
      byDay[d].overflowSegments.sort((a, b) => a.lane - b.lane)
    }
    return {
      monthIndex: m.monthIndex,
      daysInMonth: m.daysInMonth,
      visibleSegments,
      byDay,
    }
  })
}

/** 格式化事件的日期說明（tooltip 與編輯面板用） */
export const formatEventDateSpan = (event: YearEvent): string => {
  if (event.start) {
    const s = parseDateKey(event.start)
    const e = parseDateKey(event.end ?? event.start)
    if (s && e) {
      const sLabel = `${s.monthIndex + 1}/${s.day}`
      const eLabel = `${e.monthIndex + 1}/${e.day}`
      return sLabel === eLabel ? sLabel : `${sLabel} – ${eLabel}`
    }
  }
  if (typeof event.month === 'number' && event.month >= 0 && event.month <= 11) {
    return `${event.month + 1} 月・某天`
  }
  return ''
}
