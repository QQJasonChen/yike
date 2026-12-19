import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DayPeekPop from './DayPeekPop'
import { DayPeekAnchor, rectFromElement } from './yearWeekModel'
import { toDateKey } from './storage'
import { YearEvent, colorHex } from './types'
import YearEventEditor from './YearEventEditor'
import { useYearEventState } from './useYearEventState'
import {
  MAX_YEAR_EVENTS,
  YEAR_MONTH_LABELS,
  buildYearLinearLayout,
  formatDateKey,
  formatEventDateSpan,
  isDateInRange,
  isWeekend,
  parseDateKey,
} from './yearLinearModel'

interface Props {
  year: number
  events: YearEvent[] | undefined
  onEventsChange: (updater: (prev: YearEvent[]) => YearEvent[]) => void
  notes?: Record<string, string>
  onNoteChange?: (dateKey: string, text: string) => void
  onOpenDay?: (dateKey: string) => void
}

const DAY_COLS = Array.from({ length: 31 }, (_, i) => i + 1)

export default function YearLinear({
  year,
  events,
  onEventsChange,
  notes,
  onNoteChange,
  onOpenDay,
}: Props) {
  const [peek, setPeek] = useState<DayPeekAnchor | null>(null)
  const boardRef = useRef<HTMLDivElement | null>(null)

  const dismissPeek = useCallback(() => setPeek(null), [])

  useEffect(() => {
    setPeek(null)
  }, [year])

  const {
    safeEvents,
    drag,
    touchAnchor,
    setTouchAnchor,
    anchorLabel,
    editing,
    limitNotice,
    commitDatedEvent,
    addSometime,
    updateEvent,
    removeEvent,
    openEditor,
    closeEditor,
    onCellPointerDown,
    onCellPointerEnter,
    handleCellClick,
  } = useYearEventState({
    year,
    events,
    onEventsChange,
    commitSingleClick: false,
    onEventInteractionStart: dismissPeek,
  })

  const months = useMemo(() => buildYearLinearLayout(safeEvents, year), [safeEvents, year])
  const todayKey = toDateKey(new Date())
  const todayParsed = useMemo(() => parseDateKey(todayKey), [todayKey])

  return (
    <div className="yl-root">
      <div className="yl-toolbar">
        {safeEvents.length > 0 && (
          <span className="yl-count">共 {safeEvents.length} 筆事件</span>
        )}
      </div>

      {touchAnchor && (
        <div className="yl-touch-banner" role="status">
          <span>
            <strong>{anchorLabel}</strong> →
          </span>
          <span className="yl-touch-actions">
            <button
              type="button"
              className="yl-touch-btn"
              onClick={() => {
                const a = touchAnchor
                setTouchAnchor(null)
                const cell = boardRef.current?.querySelector<HTMLElement>(`[data-date="${a}"]`) ?? null
                setPeek({ dateKey: a, rect: rectFromElement(cell) })
              }}
            >
              預覽
            </button>
            <button
              type="button"
              className="yl-touch-btn primary"
              onClick={() => {
                const a = touchAnchor
                setTouchAnchor(null)
                commitDatedEvent(a, a)
              }}
            >
              就這一天
            </button>
            <button type="button" className="yl-touch-btn" onClick={() => setTouchAnchor(null)}>
              取消
            </button>
          </span>
        </div>
      )}

      {limitNotice && (
        <div className="yl-notice" role="alert">
          今年最多可建立 {MAX_YEAR_EVENTS} 筆事件，請先刪除不需要的事件再新增。
        </div>
      )}

      <div className="yl-scroll">
        <div className="yl-board" ref={boardRef} role="grid" aria-label={`${year} 年橫向年曆`}>
          {/* 頂部日期列 */}
          <div className="yl-head-row" role="row">
            <div className="yl-corner" role="columnheader" aria-label="月份">
              月
            </div>
            <div className="yl-day-heads">
              {DAY_COLS.map((d) => (
                <div
                  key={d}
                  role="columnheader"
                  className={`yl-dhead ${d === 1 || d % 5 === 0 ? 'mark' : ''} ${
                    todayParsed?.year === year && todayParsed.day === d ? 'today-col' : ''
                  }`}
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="yl-sometime-head" role="columnheader">
              某天
            </div>
          </div>

          {/* 12 個月列 */}
          {months.map((m) => {
            const isCurMonth = todayParsed?.year === year && todayParsed.monthIndex === m.monthIndex
            const laneCount = m.lanes.length
            return (
              <div
                key={m.monthIndex}
                className={`yl-row ${isCurMonth ? 'current-month' : ''}`}
                role="row"
                data-month-row={m.monthIndex}
              >
                <div className="yl-month" role="rowheader">
                  {YEAR_MONTH_LABELS[m.monthIndex]}
                </div>

                <div
                  className="yl-days-wrap"
                  style={
                    laneCount > 0
                      ? ({ '--yl-lanes': laneCount } as React.CSSProperties)
                      : undefined
                  }
                >
                  {/* 底層：31 天格子（週末、今天、不存在日期、拖拉目標） */}
                  <div className="yl-cells">
                    {DAY_COLS.map((d) => {
                      if (d > m.daysInMonth) {
                        return (
                          <div
                            key={d}
                            className="yl-cell void"
                            role="gridcell"
                            aria-disabled="true"
                            data-void="true"
                            data-month={m.monthIndex}
                            data-day={d}
                          />
                        )
                      }
                      const dateKey = formatDateKey(year, m.monthIndex, d)
                      const weekend = isWeekend(year, m.monthIndex, d)
                      const isToday = dateKey === todayKey
                      const isSelecting = drag ? isDateInRange(dateKey, drag.anchorKey, drag.currentKey) : false
                      const isAnchor = touchAnchor === dateKey
                      return (
                        <div
                          key={d}
                          role="gridcell"
                          tabIndex={0}
                          className={`yl-cell ${weekend ? 'weekend' : ''} ${isToday ? 'today' : ''} ${
                            isSelecting ? 'selecting' : ''
                          } ${isAnchor ? 'anchor' : ''}`}
                          data-date={dateKey}
                          data-month={m.monthIndex}
                          data-day={d}
                          aria-label={`${m.monthIndex + 1}月${d}日${isToday ? '（今天）' : ''}`}
                          onPointerDown={(e) => onCellPointerDown(dateKey, e)}
                          onPointerEnter={() => onCellPointerEnter(dateKey)}
                          onClick={(e) => {
                            const el = e.currentTarget
                            handleCellClick(dateKey, () =>
                              setPeek({ dateKey, rect: rectFromElement(el) })
                            )
                          }}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setPeek({ dateKey, rect: rectFromElement(e.currentTarget) })
                            }
                          }}
                        >
                          {isToday && <span className="yl-today-dot" aria-hidden="true" />}
                        </div>
                      )
                    })}
                  </div>

                  {/* 上層：跨天橫條與單日圓點多軌層 */}
                  <div className="yl-tracks">
                    {m.lanes.map((lane, laneIdx) => (
                      <div key={laneIdx} className="yl-lane" data-lane-row={laneIdx}>
                        {lane.map((seg, segIdx) => {
                          const hex = colorHex(seg.event.color)
                          const label = seg.event.title.trim() || '未命名事件'
                          const tooltip = `${label}（${formatEventDateSpan(seg.event)}）`
                          if (seg.isSingleDay) {
                            const nextStart = lane[segIdx + 1]?.startDay ?? m.daysInMonth + 1
                            const visualEnd = Math.min(m.daysInMonth, nextStart - 1, seg.startDay + 3)
                            return (
                              <button
                                key={`${seg.event.id}-${m.monthIndex}`}
                                type="button"
                                className={`yl-single ${seg.event.done ? 'done' : ''}`}
                                style={
                                  {
                                    gridColumn: `${seg.startDay} / ${visualEnd + 1}`,
                                    '--ev-color': hex,
                                  } as React.CSSProperties
                                }
                                title={tooltip}
                                data-event-id={seg.event.id}
                                data-lane={seg.lane}
                                data-start-day={seg.startDay}
                                data-end-day={seg.endDay}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => openEditor(seg.event.id, e)}
                              >
                                <span className="yl-dot" aria-hidden="true" />
                                <span className="yl-single-text">{label}</span>
                              </button>
                            )
                          }
                          return (
                            <button
                              key={`${seg.event.id}-${m.monthIndex}`}
                              type="button"
                              className={`yl-bar ${seg.continuesLeft ? 'cont-left' : ''} ${
                                seg.continuesRight ? 'cont-right' : ''
                              } ${seg.event.done ? 'done' : ''}`}
                              style={
                                {
                                  gridColumn: `${seg.startDay} / ${seg.endDay + 1}`,
                                  '--ev-color': hex,
                                } as React.CSSProperties
                              }
                              title={tooltip}
                              data-event-id={seg.event.id}
                              data-lane={seg.lane}
                              data-start-day={seg.startDay}
                              data-end-day={seg.endDay}
                              data-cont-left={seg.continuesLeft ? 'true' : undefined}
                              data-cont-right={seg.continuesRight ? 'true' : undefined}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => openEditor(seg.event.id, e)}
                            >
                              {seg.continuesLeft && (
                                <span className="yl-cont-mark left" aria-hidden="true">
                                  ‹
                                </span>
                              )}
                              <span className="yl-bar-text">{label}</span>
                              {seg.continuesRight && (
                                <span className="yl-cont-mark right" aria-hidden="true">
                                  ›
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 最右欄：「某天」 */}
                <div
                  className="yl-sometime"
                  role="gridcell"
                  data-sometime-month={m.monthIndex}
                  onClick={() => addSometime(m.monthIndex)}
                >
                  {m.sometime.map((ev) => {
                    const hex = colorHex(ev.color)
                    const label = ev.title.trim() || '未命名事件'
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        className={`yl-sometime-chip ${ev.done ? 'done' : ''}`}
                        style={{ '--ev-color': hex } as React.CSSProperties}
                        title={`${label}（${m.monthIndex + 1} 月・某天）`}
                        data-event-id={ev.id}
                        onClick={(e) => openEditor(ev.id, e)}
                      >
                        <span className="yl-dot" aria-hidden="true" />
                        <span className="yl-sometime-text">{label}</span>
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className="yl-sometime-add"
                    title={`在 ${m.monthIndex + 1} 月「某天」新增事件`}
                    aria-label={`新增 ${m.monthIndex + 1} 月某天事件`}
                    onClick={(e) => {
                      e.stopPropagation()
                      addSometime(m.monthIndex)
                    }}
                  >
                    ＋
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {peek && (
        <DayPeekPop
          anchor={peek}
          note={notes?.[peek.dateKey] ?? ''}
          onNoteChange={onNoteChange}
          onOpenDay={onOpenDay}
          onCreateEvent={(k) => commitDatedEvent(k, k)}
          onClose={dismissPeek}
        />
      )}

      {editing && (
        <YearEventEditor
          year={year}
          event={editing}
          onUpdate={updateEvent}
          onRemove={removeEvent}
          onClose={closeEditor}
          onOpenDay={onOpenDay}
        />
      )}
    </div>
  )
}
