import { useEffect, useMemo, useState } from 'react'
import DayPeekPop from './DayPeekPop'
import { loadWeek, toDateKey } from './storage'
import { YearEvent, colorHex } from './types'
import { useExternalPrefix } from './useExternalKey'
import { formatEventDateSpan } from './yearLinearModel'
import { DayPeekAnchor, WEEKDAY_HEADERS, buildYearWeekRows, rectFromElement } from './yearWeekModel'

interface Props {
  year: number
  events: YearEvent[] | undefined
  notes: Record<string, string>
  onNoteChange: (dateKey: string, text: string) => void
  dayMap: Map<string, { score: number | null; mit: string }>
  onOpenDay: (dateKey: string) => void
  onOpenWeek?: (mondayKey: string) => void
}

export default function YearWeek({
  year,
  events,
  notes,
  onNoteChange,
  dayMap,
  onOpenDay,
  onOpenWeek,
}: Props) {
  const externalWeeks = useExternalPrefix('pp:week:')
  const [peek, setPeek] = useState<DayPeekAnchor | null>(null)
  const todayKey = toDateKey(new Date())

  useEffect(() => {
    setPeek(null)
  }, [year])

  const rows = useMemo(() => buildYearWeekRows(year, events), [year, events])

  // 只讀每週意圖（loadWeek 不會寫入 localStorage）
  const intentions = useMemo(() => {
    void externalWeeks
    const map = new Map<string, string>()
    for (const row of rows) {
      const text = loadWeek(row.mondayKey).intention.trim()
      if (text) map.set(row.mondayKey, text)
    }
    return map
  }, [rows, externalWeeks])

  return (
    <div className="yw-root">
      <div className="yw-board" role="grid" aria-label={`${year} 年週次年曆`}>
        {/* 頂部欄頭 */}
        <div className="yw-head-row" role="row">
          <div className="yw-whead" role="columnheader">
            週
          </div>
          <div className="yw-day-heads">
            {WEEKDAY_HEADERS.map((label, i) => (
              <div
                key={label}
                role="columnheader"
                className={`yw-dhead${i >= 5 ? ' weekend' : ''}`}
              >
                {label}
              </div>
            ))}
          </div>
          <div className="yw-int-head" role="columnheader">
            週意圖
          </div>
        </div>

        {/* 每週一列 */}
        {rows.map((row) => {
          const isCurWeek = row.days.some((d) => d.inYear && d.dateKey === todayKey)
          const intention = intentions.get(row.mondayKey) ?? ''
          const hasEvents = row.eventSegments.length > 0
          return (
            <div
              key={row.mondayKey}
              role="row"
              className={`yw-row${isCurWeek ? ' current-week' : ''}`}
              data-week-row={row.mondayKey}
              data-week-kind={row.kind}
              data-iso-year={row.isoYear}
              data-iso-week={row.isoWeek}
            >
              <button
                type="button"
                role="rowheader"
                className={`yw-wcol${row.kind !== 'current' ? ' cross' : ''}`}
                title={`打開 ${row.label} 週頁`}
                onClick={() => onOpenWeek?.(row.mondayKey)}
              >
                {row.label}
              </button>

              <div className={`yw-days-wrap${hasEvents ? ' has-ev' : ''}`}>
                <div className="yw-cells">
                  {row.days.map((cell) => {
                    if (!cell.inYear) {
                      return (
                        <div
                          key={cell.dateKey}
                          role="gridcell"
                          aria-disabled="true"
                          data-out="true"
                          className={`yw-cell out${cell.isWeekend ? ' weekend' : ''}`}
                        />
                      )
                    }
                    const rec = dayMap.get(cell.dateKey)
                    const lv = rec ? (rec.score ?? 0) : -1
                    const note = notes[cell.dateKey]
                    const isToday = cell.dateKey === todayKey
                    const monthParity = cell.monthIndex % 2 === 0 ? 'm-odd' : 'm-even'
                    return (
                      <div
                        key={cell.dateKey}
                        role="gridcell"
                        tabIndex={0}
                        className={`yw-cell lv${lv} ${monthParity}${
                          cell.isWeekend ? ' weekend' : ''
                        }${isToday ? ' today' : ''}${note ? ' noted' : ''}${
                          cell.monthBorderLeft ? ' mb-left' : ''
                        }${cell.monthBorderTop ? ' mb-top' : ''}`}
                        data-date={cell.dateKey}
                        data-month={cell.monthIndex}
                        data-day={cell.day}
                        aria-label={`${cell.monthIndex + 1}月${cell.day}日${
                          isToday ? '（今天）' : ''
                        }`}
                        title={`${cell.monthIndex + 1}/${cell.day}${note ? `：${note}` : ''}${
                          rec?.mit ? `｜${rec.mit}` : ''
                        }`}
                        onClick={(e) =>
                          setPeek({
                            dateKey: cell.dateKey,
                            rect: rectFromElement(e.currentTarget),
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setPeek({
                              dateKey: cell.dateKey,
                              rect: rectFromElement(e.currentTarget),
                            })
                          }
                        }}
                      >
                        <div className="yw-cell-top">
                          {cell.isFirstOfMonth && (
                            <span className="yw-mbadge">{cell.monthIndex + 1}月</span>
                          )}
                          <span className="yw-d">{cell.day}</span>
                          {note && <span className="yw-note-dot" aria-hidden="true" />}
                        </div>
                        {note && <span className="yw-note">{note}</span>}
                      </div>
                    )
                  })}
                </div>

                {hasEvents && (
                  <div className="yw-ev-layer" aria-hidden="true">
                    {row.eventSegments.map((seg) => (
                      <div
                        key={`${seg.event.id}-${seg.lane}`}
                        className={`yw-ev-bar${seg.continuesLeft ? ' cont-left' : ''}${
                          seg.continuesRight ? ' cont-right' : ''
                        }${seg.event.done ? ' done' : ''}`}
                        style={
                          {
                            gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
                            gridRow: seg.lane + 1,
                            '--ev-color': colorHex(seg.event.color),
                          } as React.CSSProperties
                        }
                        data-event-id={seg.event.id}
                        data-start-col={seg.startCol}
                        data-end-col={seg.endCol}
                        data-lane={seg.lane}
                        title={`${seg.event.title.trim() || '未命名事件'}（${formatEventDateSpan(
                          seg.event
                        )}）`}
                      />
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                role="gridcell"
                className={`yw-int${intention ? ' filled' : ''}`}
                title={intention || undefined}
                aria-label={
                  intention ? `${row.label} 週意圖：${intention}` : `打開 ${row.label} 週頁`
                }
                onClick={() => onOpenWeek?.(row.mondayKey)}
              >
                {intention && <span className="yw-int-text">{intention}</span>}
              </button>
            </div>
          )
        })}
      </div>

      {peek && (
        <DayPeekPop
          anchor={peek}
          note={notes[peek.dateKey] ?? ''}
          onNoteChange={onNoteChange}
          onOpenDay={onOpenDay}
          onClose={() => setPeek(null)}
        />
      )}
    </div>
  )
}
