import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toDateKey } from './storage'
import { ROUTINE_COLORS, YearEvent, colorHex } from './types'
import {
  DEFAULT_EVENT_COLOR,
  EVENT_COLOR_LABELS,
  MAX_YEAR_EVENTS,
  MAX_YEAR_EVENT_TITLE,
  YEAR_MONTH_LABELS,
  buildYearLinearLayout,
  createDatedEvent,
  createSometimeEvent,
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
  onOpenDay?: (dateKey: string) => void
}

interface DragSelection {
  anchorKey: string
  currentKey: string
  moved: boolean
}

const DAY_COLS = Array.from({ length: 31 }, (_, i) => i + 1)

export default function YearLinear({ year, events, onEventsChange, onOpenDay }: Props) {
  const safeEvents = useMemo(() => events ?? [], [events])
  const months = useMemo(() => buildYearLinearLayout(safeEvents, year), [safeEvents, year])
  const todayKey = toDateKey(new Date())
  const todayParsed = useMemo(() => parseDateKey(todayKey), [todayKey])

  const [drag, setDrag] = useState<DragSelection | null>(null)
  const [touchAnchor, setTouchAnchor] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [limitNotice, setLimitNotice] = useState(false)

  const dragRef = useRef<DragSelection | null>(null)
  dragRef.current = drag
  const suppressClickRef = useRef(false)
  const lastPointerTypeRef = useRef<string>('mouse')
  const justCreatedIdRef = useRef<string | null>(null)
  const lastColorRef = useRef<string>(DEFAULT_EVENT_COLOR)

  useEffect(() => {
    setDrag(null)
    setTouchAnchor(null)
    setEditingId(null)
    setLimitNotice(false)
    justCreatedIdRef.current = null
  }, [year])

  const editing = useMemo(
    () => (editingId ? safeEvents.find((e) => e.id === editingId) ?? null : null),
    [editingId, safeEvents]
  )

  const closeEditor = useCallback(() => {
    if (editingId && justCreatedIdRef.current === editingId) {
      const target = safeEvents.find((e) => e.id === editingId)
      if (target && !target.title.trim()) {
        onEventsChange((prev) => prev.filter((e) => e.id !== editingId))
      }
    }
    justCreatedIdRef.current = null
    setEditingId(null)
  }, [editingId, onEventsChange, safeEvents])

  // Escape 關閉編輯面板或取消觸控起點
  useEffect(() => {
    if (!editingId && !touchAnchor) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (editingId) closeEditor()
      else if (touchAnchor) setTouchAnchor(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editingId, touchAnchor, closeEditor])

  const commitDatedEvent = useCallback(
    (startKey: string, endKey: string) => {
      if (safeEvents.length >= MAX_YEAR_EVENTS) {
        setLimitNotice(true)
        return
      }
      const created = createDatedEvent(year, startKey, endKey, { color: lastColorRef.current })
      if (!created) return
      setLimitNotice(false)
      onEventsChange((prev) => (prev.length >= MAX_YEAR_EVENTS ? prev : [...prev, created]))
      justCreatedIdRef.current = created.id
      setEditingId(created.id)
    },
    [onEventsChange, safeEvents.length, year]
  )

  const addSometime = useCallback(
    (monthIndex: number) => {
      if (safeEvents.length >= MAX_YEAR_EVENTS) {
        setLimitNotice(true)
        return
      }
      const created = createSometimeEvent(monthIndex, { color: lastColorRef.current })
      if (!created) return
      setLimitNotice(false)
      setTouchAnchor(null)
      onEventsChange((prev) => (prev.length >= MAX_YEAR_EVENTS ? prev : [...prev, created]))
      justCreatedIdRef.current = created.id
      setEditingId(created.id)
    },
    [onEventsChange, safeEvents.length]
  )

  const updateEvent = useCallback(
    (id: string, patch: Partial<YearEvent>) => {
      if (patch.color) lastColorRef.current = patch.color
      onEventsChange((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)))
    },
    [onEventsChange]
  )

  const removeEvent = useCallback(
    (id: string) => {
      onEventsChange((prev) => prev.filter((e) => e.id !== id))
      if (justCreatedIdRef.current === id) justCreatedIdRef.current = null
      setEditingId(null)
    },
    [onEventsChange]
  )

  // 拖拉建立：支援同一月或跨月拖曳
  useEffect(() => {
    if (!drag) return
    const onMove = (e: PointerEvent) => {
      if (typeof document.elementFromPoint !== 'function') return
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-date]')
      const dateKey = hit?.dataset.date
      if (!dateKey) return
      setDrag((cur) => {
        if (!cur || cur.currentKey === dateKey) return cur
        return { ...cur, currentKey: dateKey, moved: cur.moved || dateKey !== cur.anchorKey }
      })
    }
    const onUp = () => {
      const cur = dragRef.current
      setDrag(null)
      if (!cur) return
      suppressClickRef.current = true
      commitDatedEvent(cur.anchorKey, cur.currentKey)
      // 若瀏覽器沒有補發 click（例如放開在別的格子），於下一個微任務解除鎖定
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }
    const onCancel = () => {
      setDrag(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [drag, commitDatedEvent])

  const onCellPointerDown = (dateKey: string, e: React.PointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = e.pointerType || 'mouse'
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // 觸控保留左右滑動捲動，改用「點起始日 → 點結束日」
    if (e.pointerType === 'touch') return
    e.preventDefault()
    setTouchAnchor(null)
    setDrag({ anchorKey: dateKey, currentKey: dateKey, moved: false })
  }

  const onCellPointerEnter = (dateKey: string) => {
    if (!dragRef.current) return
    setDrag((cur) => {
      if (!cur || cur.currentKey === dateKey) return cur
      return { ...cur, currentKey: dateKey, moved: cur.moved || dateKey !== cur.anchorKey }
    })
  }

  const onCellClick = (dateKey: string) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    if (touchAnchor) {
      const anchor = touchAnchor
      setTouchAnchor(null)
      commitDatedEvent(anchor, dateKey)
      return
    }
    if (lastPointerTypeRef.current === 'touch') {
      setTouchAnchor(dateKey)
      return
    }
    // 鍵盤或直接點擊（未經 pointerdown）：建立單日事件
    commitDatedEvent(dateKey, dateKey)
  }

  const openEditor = (id: string, e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation()
    setTouchAnchor(null)
    justCreatedIdRef.current = null
    setEditingId(id)
  }

  const anchorLabel = useMemo(() => {
    if (!touchAnchor) return ''
    const p = parseDateKey(touchAnchor)
    return p ? `${p.monthIndex + 1}/${p.day}` : ''
  }, [touchAnchor])

  const yearMinDate = `${String(year).padStart(4, '0')}-01-01`
  const yearMaxDate = `${String(year).padStart(4, '0')}-12-31`

  return (
    <div className="yl-root">
      <div className="yl-toolbar">
        <span className="yl-hint">
          拖拉格子建立跨天事件（手機點起始日再點結束日）・點事件編輯・右欄「某天」記未定日期的事
        </span>
        {safeEvents.length > 0 && (
          <span className="yl-count">共 {safeEvents.length} 筆事件</span>
        )}
      </div>

      {touchAnchor && (
        <div className="yl-touch-banner" role="status">
          <span>
            已選起始日 <strong>{anchorLabel}</strong> — 再點結束日建立跨天事件
          </span>
          <span className="yl-touch-actions">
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
        <div className="yl-board" role="grid" aria-label={`${year} 年橫向年曆`}>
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
                          tabIndex={-1}
                          className={`yl-cell ${weekend ? 'weekend' : ''} ${isToday ? 'today' : ''} ${
                            isSelecting ? 'selecting' : ''
                          } ${isAnchor ? 'anchor' : ''}`}
                          data-date={dateKey}
                          data-month={m.monthIndex}
                          data-day={d}
                          aria-label={`${m.monthIndex + 1}月${d}日${isToday ? '（今天）' : ''}`}
                          onPointerDown={(e) => onCellPointerDown(dateKey, e)}
                          onPointerEnter={() => onCellPointerEnter(dateKey)}
                          onClick={() => onCellClick(dateKey)}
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

      {/* 事件編輯小面板 */}
      {editing &&
        createPortal(
          <div
            className="tl-edit-overlay"
            onClick={closeEditor}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              className="tl-edit-card yl-edit-card"
              role="dialog"
              aria-modal="true"
              aria-label="編輯年曆事件"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <input
                className="tl-edit-title"
                autoFocus
                maxLength={MAX_YEAR_EVENT_TITLE}
                placeholder="事件名稱（例：京都旅行、專題上線⋯）"
                value={editing.title}
                onChange={(e) => updateEvent(editing.id, { title: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && closeEditor()}
              />

              <div className="yl-edit-meta">
                {editing.start ? (
                  <div className="yl-edit-dates">
                    <label className="yl-date-field">
                      <span>起始</span>
                      <input
                        type="date"
                        min={yearMinDate}
                        max={yearMaxDate}
                        value={editing.start}
                        onChange={(e) => {
                          const next = e.target.value
                          const parsed = parseDateKey(next)
                          if (!parsed || parsed.year !== year) return
                          const curEnd = editing.end ?? editing.start!
                          updateEvent(editing.id, {
                            start: next,
                            end: next > curEnd ? next : curEnd,
                          })
                        }}
                      />
                    </label>
                    <span className="yl-date-sep">–</span>
                    <label className="yl-date-field">
                      <span>結束</span>
                      <input
                        type="date"
                        min={yearMinDate}
                        max={yearMaxDate}
                        value={editing.end ?? editing.start}
                        onChange={(e) => {
                          const next = e.target.value
                          const parsed = parseDateKey(next)
                          if (!parsed || parsed.year !== year) return
                          const curStart = editing.start!
                          updateEvent(editing.id, {
                            start: next < curStart ? next : curStart,
                            end: next,
                          })
                        }}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="yl-edit-sometime-row">
                    <span className="yl-edit-badge">未定日期</span>
                    <select
                      aria-label="選擇月份"
                      value={editing.month ?? 0}
                      onChange={(e) => updateEvent(editing.id, { month: Number(e.target.value) })}
                    >
                      {YEAR_MONTH_LABELS.map((label, idx) => (
                        <option key={idx} value={idx}>
                          {label}・某天
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="pop-swatches" role="radiogroup" aria-label="選擇顏色">
                {ROUTINE_COLORS.map((c) => {
                  const name = EVENT_COLOR_LABELS[c.key] ?? c.key
                  return (
                    <button
                      key={c.key}
                      type="button"
                      role="radio"
                      aria-checked={editing.color === c.key}
                      aria-label={name}
                      title={name}
                      className={`tl-swatch ${editing.color === c.key ? 'on' : ''}`}
                      style={{ background: c.hex }}
                      onClick={() => updateEvent(editing.id, { color: c.key })}
                    />
                  )
                })}
              </div>

              <div className="yl-edit-done-row">
                <button
                  type="button"
                  className={`yl-done-toggle ${editing.done ? 'on' : ''}`}
                  onClick={() => updateEvent(editing.id, { done: !editing.done })}
                >
                  {editing.done ? '✓ 已完成' : '○ 標記完成'}
                </button>
                {editing.start && onOpenDay && (
                  <button
                    type="button"
                    className="yl-open-day"
                    onClick={() => {
                      const d = editing.start!
                      closeEditor()
                      onOpenDay(d)
                    }}
                  >
                    打開起始日 →
                  </button>
                )}
              </div>

              <div className="pop-actions yl-edit-actions">
                <button
                  type="button"
                  className="pop-del"
                  onClick={() => removeEvent(editing.id)}
                >
                  刪除
                </button>
                <button type="button" className="yl-save-btn" onClick={closeEditor}>
                  完成
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
