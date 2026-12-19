import { useExternalPrefix } from './useExternalKey'
import { useStoredEntry } from './useStoredEntry'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NameField, TextField } from './fields'
import HabitHeatmap from './HabitHeatmap'
import PeriodSummary from './PeriodSummary'
import { allDayKeys, loadDay, loadSettings, loadYear, mondayOf, saveSettings, saveYear, toDateKey } from './storage'
import { Settings, YearEntry, YearEvent, YearLayout, colorHex } from './types'
import YearEventEditor from './YearEventEditor'
import YearLinear from './YearLinear'
import { useYearEventState } from './useYearEventState'
import {
  MAX_YEAR_EVENTS,
  YEAR_MONTH_LABELS,
  buildYearGridEvents,
  formatDateKey,
  formatEventDateSpan,
  isDateInRange,
  isWeekend,
  parseDateKey,
} from './yearLinearModel'

// Year at a Glance：一頁看整年（12 欄 × 31 列熱力格 + 年度目標 + 每月主題）

interface Props {
  year: number
  onYearChange: (y: number) => void
  settings: Settings
  onSettingsChange?: (s: Settings) => void
  onOpenDay: (dateKey: string) => void
}

export default function YearView({ year, onYearChange, settings, onSettingsChange, onOpenDay }: Props) {
  const externalDays = useExternalPrefix('pp:day:')
  const { entry: entry, edit } = useStoredEntry<YearEntry>(`pp:year:${year}`, () => loadYear(String(year)), (value) => saveYear(String(year), value))
  const [editing, setEditing] = useState<{ key: string; mi: number; top: number } | null>(null)
  const [overflowPop, setOverflowPop] = useState<{
    key: string
    mi: number
    top: number
    events: YearEvent[]
  } | null>(null)
  const [layout, setLayout] = useState<YearLayout>(() => settings.yearLayout ?? loadSettings().yearLayout ?? 'grid')
  const gridRef = useRef<HTMLDivElement | null>(null)
  const todayKey = toDateKey(new Date())

  const update = useCallback(
    (patch: Partial<YearEntry> | ((base: YearEntry) => Partial<YearEntry>)) =>
      edit((base) => ({ ...base, ...(typeof patch === 'function' ? patch(base) : patch) })),
    [edit]
  )

  const handleEventsChange = useCallback(
    (updater: (prev: YearEvent[]) => YearEvent[]) => {
      update((base) => ({ events: updater(base.events ?? []) }))
    },
    [update]
  )

  const handleMonthFocus = useCallback(
    (mi: number, v: string) => {
      update((base) => {
        const monthFocus = base.monthFocus.slice()
        monthFocus[mi] = v
        return { monthFocus }
      })
    },
    [update]
  )

  const dismissGridPopovers = useCallback(() => {
    setEditing(null)
    setOverflowPop(null)
  }, [])

  const gridEvents = useYearEventState({
    year,
    events: entry.events,
    onEventsChange: handleEventsChange,
    commitSingleClick: false,
    onEventInteractionStart: dismissGridPopovers,
  })

  useEffect(() => {
    if (settings.yearLayout) setLayout(settings.yearLayout)
  }, [settings.yearLayout])

  const switchLayout = (next: YearLayout) => {
    setLayout(next)
    dismissGridPopovers()
    gridEvents.resetEventUi()
    if (onSettingsChange) {
      onSettingsChange({ ...settings, yearLayout: next })
    } else {
      saveSettings({ ...loadSettings(), yearLayout: next })
    }
  }

  useEffect(() => {
    dismissGridPopovers()
  }, [year, dismissGridPopovers])

  // 點格子外側關閉小筆記或溢出清單 popover
  useEffect(() => {
    if (!editing && !overflowPop) return
    const dismiss = (e: MouseEvent) => {
      const target = e.target as Node
      const pop = document.querySelector('.yr-pop')
      if (pop && pop.contains(target)) return
      const morePop = document.querySelector('.yr-ev-more-pop')
      if (morePop && morePop.contains(target)) return
      dismissGridPopovers()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissGridPopovers()
    }
    // nextTick 避免與開啟 popover 的同一個 click 互相抵消
    const id = setTimeout(() => document.addEventListener('click', dismiss), 0)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(id)
      document.removeEventListener('click', dismiss)
      window.removeEventListener('keydown', onKey)
    }
  }, [editing, overflowPop, dismissGridPopovers])

  const setNote = (key: string, text: string) => {
    edit((prev) => {
      const notes = { ...prev.notes }
      if (text) notes[key] = text
      else delete notes[key]
      const next = { ...prev, notes }
      return next
    })
  }

  // 該年每一天的評分與 MIT（熱力格用）
  const dayMap = useMemo(() => {
    void externalDays // External writes invalidate this storage-derived cache.
    const map = new Map<string, { score: number | null; mit: string }>()
    for (const k of allDayKeys()) {
      if (!k.startsWith(`${year}-`)) continue
      const d = loadDay(k)
      map.set(k, { score: d.score, mit: d.tasks[0]?.text ?? '' })
    }
    return map
  }, [year, externalDays])

  const gridMonths = useMemo(() => buildYearGridEvents(entry.events, year), [entry.events, year])

  const recordedCount = dayMap.size

  const openNoteForKey = (dateKey: string) => {
    const parsed = parseDateKey(dateKey)
    if (!parsed) return
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-date="${dateKey}"]`)
    setOverflowPop(null)
    setEditing({ key: dateKey, mi: parsed.monthIndex, top: cell?.offsetTop ?? 0 })
  }

  return (
    <div className="page">
      <div className={`page-inner ${layout === 'linear' ? 'yr-linear-page' : ''}`}>
        <div className="day-head">
          <div className="yr-mode-switch" role="tablist" aria-label="年頁版面">
            <button
              type="button"
              role="tab"
              aria-selected={layout === 'grid'}
              className={layout === 'grid' ? 'on' : ''}
              onClick={() => switchLayout('grid')}
            >
              目前版面
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={layout === 'linear'}
              className={layout === 'linear' ? 'on' : ''}
              onClick={() => switchLayout('linear')}
            >
              橫向年曆
            </button>
          </div>
          <div className="day-nav">
            <button onClick={() => onYearChange(year - 1)} title="前一年">
              ‹
            </button>
            <button onClick={() => onYearChange(year + 1)} title="後一年">
              ›
            </button>
          </div>
        </div>

        <h2 className="section-title">{year}</h2>
        <p className="section-sub">One Year at a Glance — 一頁，看見一整年</p>

        {layout === 'linear' ? (
          <YearLinear
            year={year}
            events={entry.events}
            onEventsChange={handleEventsChange}
            onOpenDay={onOpenDay}
            monthFocus={entry.monthFocus}
            onMonthFocusChange={handleMonthFocus}
          />
        ) : (
          <>

        <div className="label">年度目標</div>
        {entry.goals.map((g, i) => (
          <div key={i} className={`week-task-row ${g.done ? 'done' : ''}`}>
            <span className="task-num">{i + 1}.</span>
            <NameField
              value={g.text}
              placeholder={i === 0 ? '今年就算只完成這一件，也值得了' : ''}
              onValue={(v) => {
                update((base) => {
                  const goals = base.goals.slice()
                  goals[i] = { ...goals[i], text: v }
                  return { goals }
                })
              }}
            />
            <button
              className={`week-check ${g.done ? 'on' : ''}`}
              onClick={() => {
                update((base) => {
                  const goals = base.goals.slice()
                  goals[i] = { ...goals[i], done: !goals[i].done }
                  return { goals }
                })
              }}
            >
              ✓
            </button>
            {entry.goals.length > 1 && (
              <button
                className="goal-del"
                title="移除這個目標"
                onClick={() => {
                  if (g.text.trim() && !confirm(`移除目標「${g.text.trim()}」？（甘特上的這條也會一起移除）`)) return
                  update((base) => ({ goals: base.goals.filter((_, j) => j !== i) }))
                }}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        <div className="data-actions" style={{ marginTop: 6 }}>
          <button
            className="rollover-btn"
            onClick={() => update((base) => ({ goals: [...base.goals, { text: '', done: false }] }))}
          >
            ＋ 新增目標
          </button>
        </div>

        <div className="label">
          整年一覽{' '}
          <span className="hint">
            {recordedCount} 天有記錄・顏色＝生產力分數・點格子寫一句話或跳入那天
          </span>
        </div>

        {gridEvents.touchAnchor && (
          <div className="yl-touch-banner yr-touch-banner" role="status">
            <span>
              <strong>{gridEvents.anchorLabel}</strong> →
            </span>
            <span className="yl-touch-actions">
              <button
                type="button"
                className="yl-touch-btn"
                onClick={() => {
                  const a = gridEvents.touchAnchor!
                  gridEvents.setTouchAnchor(null)
                  openNoteForKey(a)
                }}
              >
                小筆記
              </button>
              <button
                type="button"
                className="yl-touch-btn primary"
                onClick={() => {
                  const a = gridEvents.touchAnchor!
                  gridEvents.setTouchAnchor(null)
                  gridEvents.commitDatedEvent(a, a)
                }}
              >
                就這一天
              </button>
              <button
                type="button"
                className="yl-touch-btn"
                onClick={() => gridEvents.setTouchAnchor(null)}
              >
                取消
              </button>
            </span>
          </div>
        )}

        {gridEvents.limitNotice && (
          <div className="yl-notice" role="alert">
            今年最多可建立 {MAX_YEAR_EVENTS} 筆事件，請先刪除不需要的事件再新增。
          </div>
        )}

        <div className="yr-scroll">
          <div className="yr-grid" ref={gridRef}>
            {YEAR_MONTH_LABELS.map((mName, mi) => {
              const m = mi + 1
              const monthGrid = gridMonths[mi]
              const daysInMonth = monthGrid.daysInMonth
              return (
                <div key={m} className="yr-col" data-month-col={mi}>
                  <div className="yr-mhead">{mName}</div>
                  <div className="yr-days">
                    <div className="yr-cells">
                      {Array.from({ length: 31 }, (_, di) => {
                        const d = di + 1
                        if (d > daysInMonth) {
                          return (
                            <div
                              key={d}
                              className="yr-cell void"
                              aria-disabled="true"
                              data-void="true"
                              data-month={mi}
                              data-day={d}
                            />
                          )
                        }
                        const k = formatDateKey(year, mi, d)
                        const rec = dayMap.get(k)
                        const note = entry.notes[k]
                        const lv = rec ? (rec.score ?? 0) : -1
                        const weekend = isWeekend(year, mi, d)
                        const isSelecting = gridEvents.drag
                          ? isDateInRange(k, gridEvents.drag.anchorKey, gridEvents.drag.currentKey)
                          : false
                        const isAnchor = gridEvents.touchAnchor === k
                        const dayEv = monthGrid.byDay[d]
                        const slots = dayEv?.visibleSlots ?? 0
                        const starting = dayEv?.startingSegments ?? []
                        const overflow = dayEv?.overflowSegments ?? []

                        return (
                          <div
                            key={d}
                            role="button"
                            tabIndex={0}
                            className={`yr-cell lv${lv}${weekend ? ' weekend' : ''}${
                              k === todayKey ? ' today' : ''
                            }${note ? ' noted' : ''}${isSelecting ? ' selecting' : ''}${
                              isAnchor ? ' anchor' : ''
                            }`}
                            style={
                              slots > 0
                                ? ({ '--yr-ev-slots': slots } as React.CSSProperties)
                                : undefined
                            }
                            data-date={k}
                            data-month={mi}
                            data-day={d}
                            title={`${m}/${d}${note ? `：${note}` : ''}${rec?.mit ? `｜${rec.mit}` : ''}`}
                            onPointerDown={(e) => gridEvents.onCellPointerDown(k, e)}
                            onPointerEnter={() => gridEvents.onCellPointerEnter(k)}
                            onClick={(e) => {
                              const top = (e.currentTarget as HTMLElement).offsetTop
                              gridEvents.handleCellClick(k, () => {
                                setOverflowPop(null)
                                setEditing({ key: k, mi, top })
                              })
                            }}
                            onKeyDown={(e) => {
                              if (e.target !== e.currentTarget) return
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                const top = (e.currentTarget as HTMLElement).offsetTop
                                setOverflowPop(null)
                                setEditing({ key: k, mi, top })
                              }
                            }}
                          >
                            <span className="yr-d">{d}</span>
                            {starting.map((seg) => {
                              const hex = colorHex(seg.event.color)
                              const label = seg.event.title.trim() || '未命名事件'
                              return (
                                <button
                                  key={`lbl-${seg.event.id}`}
                                  type="button"
                                  className={`yr-ev-label ${seg.event.done ? 'done' : ''}`}
                                  style={{ '--ev-color': hex } as React.CSSProperties}
                                  title={`${label}（${formatEventDateSpan(seg.event)}）`}
                                  data-event-label={seg.event.id}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => gridEvents.openEditor(seg.event.id, e)}
                                >
                                  {label}
                                </button>
                              )
                            })}
                            {note && <span className="yr-note">{note}</span>}
                            {overflow.length > 0 && (
                              <button
                                type="button"
                                className="yr-ev-more"
                                title={overflow
                                  .map((s) => s.event.title.trim() || '未命名事件')
                                  .join('、')}
                                aria-label={`還有 ${overflow.length} 筆事件`}
                                data-overflow-count={overflow.length}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  if (overflow.length === 1) {
                                    gridEvents.openEditor(overflow[0].event.id, e)
                                    return
                                  }
                                  const cell = (e.currentTarget as HTMLElement).closest<HTMLElement>('.yr-cell')
                                  setEditing(null)
                                  setOverflowPop({
                                    key: k,
                                    mi,
                                    top: cell?.offsetTop ?? 0,
                                    events: overflow.map((s) => s.event),
                                  })
                                }}
                              >
                                +{overflow.length}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* 左側連續彩色細直條層（最多 3 條並排，跨月直達月底／1 號接續） */}
                    {monthGrid.visibleSegments.length > 0 && (
                      <div className="yr-ev-layer">
                        {monthGrid.visibleSegments.map((seg) => {
                          const hex = colorHex(seg.event.color)
                          const label = seg.event.title.trim() || '未命名事件'
                          const tooltip = `${label}（${formatEventDateSpan(seg.event)}）`
                          return (
                            <button
                              key={`${seg.event.id}-${mi}`}
                              type="button"
                              className={`yr-ev-strip${seg.continuesLeft ? ' cont-top' : ''}${
                                seg.continuesRight ? ' cont-bottom' : ''
                              }${seg.isSingleDay ? ' single' : ''}${seg.event.done ? ' done' : ''}`}
                              style={
                                {
                                  gridRow: `${seg.startDay} / ${seg.endDay + 1}`,
                                  '--ev-color': hex,
                                  '--ev-lane': seg.lane,
                                } as React.CSSProperties
                              }
                              title={tooltip}
                              aria-label={tooltip}
                              data-event-id={seg.event.id}
                              data-lane={seg.lane}
                              data-start-day={seg.startDay}
                              data-end-day={seg.endDay}
                              data-cont-top={seg.continuesLeft ? 'true' : undefined}
                              data-cont-bottom={seg.continuesRight ? 'true' : undefined}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => gridEvents.openEditor(seg.event.id, e)}
                            />
                          )
                        })}
                      </div>
                    )}

                    {editing && editing.mi === mi && (
                      <div
                        className="block-pop yr-pop"
                        style={{
                          top: Math.max(0, editing.top - 8),
                          ...(mi < 6 ? { left: 2 } : { right: 2 }),
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <TextField
                          autoFocus
                          placeholder="這天的一句話（生日、死線、里程碑⋯）"
                          value={entry.notes[editing.key] ?? ''}
                          onValue={(v) => setNote(editing.key, v)}
                          onKeyDown={(e) => e.key === 'Enter' && setEditing(null)}
                        />
                        <div className="pop-actions">
                          <span className="pop-time">
                            {Number(editing.key.slice(5, 7))}/{Number(editing.key.slice(8, 10))}
                          </span>
                          <span>
                            <button className="pop-del" onClick={() => onOpenDay(editing.key)}>
                              打開這天 →
                            </button>
                            {'　'}
                            <button onClick={() => setEditing(null)}>完成</button>
                          </span>
                        </div>
                      </div>
                    )}

                    {overflowPop && overflowPop.mi === mi && (
                      <div
                        className="block-pop yr-ev-more-pop"
                        style={{
                          top: Math.max(0, overflowPop.top - 4),
                          ...(mi < 6 ? { left: 2 } : { right: 2 }),
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        {overflowPop.events.map((ev) => {
                          const hex = colorHex(ev.color)
                          const label = ev.title.trim() || '未命名事件'
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className={`yr-ev-more-item ${ev.done ? 'done' : ''}`}
                              style={{ '--ev-color': hex } as React.CSSProperties}
                              data-event-id={ev.id}
                              onClick={(e) => {
                                setOverflowPop(null)
                                gridEvents.openEditor(ev.id, e)
                              }}
                            >
                              <span className="yl-dot" aria-hidden="true" />
                              <span className="yr-ev-more-title">{label}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  <TextField
                    className="yr-focus"
                    placeholder="主題"
                    title={`${mName}主題`}
                    value={entry.monthFocus[mi]}
                    onValue={(v) => handleMonthFocus(mi, v)}
                  />
                  <div className="yr-someday" data-sometime-month={mi}>
                    {gridEvents.safeEvents
                      .filter((ev) => !ev.start && ev.month === mi)
                      .map((ev) => {
                        const label = ev.title.trim() || '未命名事件'
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className={`yl-sometime-chip ${ev.done ? 'done' : ''}`}
                            style={{ '--ev-color': colorHex(ev.color) } as React.CSSProperties}
                            title={`${label}（${mName}・某天）`}
                            data-event-id={ev.id}
                            onClick={(e) => gridEvents.openEditor(ev.id, e)}
                          >
                            <span className="yl-dot" aria-hidden="true" />
                            <span className="yl-sometime-text">{label}</span>
                          </button>
                        )
                      })}
                    <button
                      type="button"
                      className="yl-sometime-add"
                      title={`在 ${mName}「某天」新增事件`}
                      aria-label={`新增 ${mName}某天事件`}
                      onClick={() => gridEvents.addSometime(mi)}
                    >
                      ＋
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {gridEvents.editing && (
          <YearEventEditor
            year={year}
            event={gridEvents.editing}
            onUpdate={gridEvents.updateEvent}
            onRemove={gridEvents.removeEvent}
            onClose={gridEvents.closeEditor}
            onOpenDay={onOpenDay}
          />
        )}

        {settings.habits.length > 0 && (
          <>
            <div className="label" style={{ marginTop: 22 }}>
              習慣熱力圖 <span className="hint">整年・一格一天・愈深愈完整</span>
            </div>
            <HabitHeatmap endMonday={mondayOf(`${year}-12-31`)} weeks={53} habits={settings.habits} />
          </>
        )}

        <div className="yr-legend">
          <span>無記錄</span>
          <i className="yr-swatch lv-1" />
          <i className="yr-swatch lv0" />
          <i className="yr-swatch lv1" />
          <i className="yr-swatch lv2" />
          <i className="yr-swatch lv3" />
          <i className="yr-swatch lv4" />
          <i className="yr-swatch lv5" />
          <span>5 分</span>
        </div>

        <PeriodSummary
          showGrove={settings.focusStyle === 'tree'}
          title="本年總結"
          periodLabel={`${year} 年`}
          dayKeys={Array.from({ length: 12 }, (_, mi) => {
            const m = mi + 1
            const dim = new Date(year, m, 0).getDate()
            return Array.from(
              { length: dim },
              (_, di) => `${year}-${String(m).padStart(2, '0')}-${String(di + 1).padStart(2, '0')}`
            )
          }).flat()}
        />
          </>
        )}
      </div>
    </div>
  )
}
