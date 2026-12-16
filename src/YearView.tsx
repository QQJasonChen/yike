import { useExternalPrefix } from './useExternalKey'
import { useStoredEntry } from './useStoredEntry'
import { useEffect, useMemo, useState } from 'react'
import { NameField, TextField } from './fields'
import HabitHeatmap from './HabitHeatmap'
import PeriodSummary from './PeriodSummary'
import { allDayKeys, loadDay, loadSettings, loadYear, mondayOf, saveSettings, saveYear, toDateKey } from './storage'
import { Settings, YearEntry, YearLayout } from './types'
import YearLinear from './YearLinear'

// Year at a Glance：一頁看整年（12 欄 × 31 列熱力格 + 年度目標 + 每月主題）
const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']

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
  const [layout, setLayout] = useState<YearLayout>(() => settings.yearLayout ?? loadSettings().yearLayout ?? 'grid')
  const todayKey = toDateKey(new Date())

  useEffect(() => {
    if (settings.yearLayout) setLayout(settings.yearLayout)
  }, [settings.yearLayout])

  const switchLayout = (next: YearLayout) => {
    setLayout(next)
    setEditing(null)
    if (onSettingsChange) {
      onSettingsChange({ ...settings, yearLayout: next })
    } else {
      saveSettings({ ...loadSettings(), yearLayout: next })
    }
  }

  useEffect(() => {
    setEditing(null)
  }, [year])

  // 點格子外側關閉 popover
  useEffect(() => {
    if (!editing) return
    const dismiss = (e: MouseEvent) => {
      const pop = document.querySelector('.yr-pop')
      if (pop && pop.contains(e.target as Node)) return
      setEditing(null)
    }
    // nextTick 避免與開啟 popover 的同一個 click 互相抵消
    const id = setTimeout(() => document.addEventListener('click', dismiss), 0)
    return () => {
      clearTimeout(id)
      document.removeEventListener('click', dismiss)
    }
  }, [editing])

  const setNote = (key: string, text: string) => {
    edit((prev) => {
      const notes = { ...prev.notes }
      if (text) notes[key] = text
      else delete notes[key]
      const next = { ...prev, notes }
      return next
    })
  }

  const update = (patch: Partial<YearEntry> | ((base: YearEntry) => Partial<YearEntry>)) =>
    edit((base) => ({ ...base, ...(typeof patch === 'function' ? patch(base) : patch) }))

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

  const recordedCount = dayMap.size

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
        <p className="section-sub">
          {layout === 'linear'
            ? 'Linear Year — 一眼看盡整年的日子與旅程'
            : 'One Year at a Glance — 一頁，看見一整年'}
        </p>

        {layout === 'linear' ? (
          <YearLinear
            year={year}
            events={entry.events}
            onEventsChange={(updater) => update((base) => ({ events: updater(base.events ?? []) }))}
            onOpenDay={onOpenDay}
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
        <div className="yr-scroll">
          <div className="yr-grid">
            {MONTHS.map((mName, mi) => {
              const m = mi + 1
              const daysInMonth = new Date(year, m, 0).getDate()
              return (
                <div key={m} className="yr-col">
                  <div className="yr-mhead">{mName}</div>
                  {Array.from({ length: 31 }, (_, di) => {
                    const d = di + 1
                    if (d > daysInMonth) return <div key={d} className="yr-cell void" />
                    const k = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
                    const rec = dayMap.get(k)
                    const note = entry.notes[k]
                    const lv = rec ? (rec.score ?? 0) : -1
                    return (
                      <button
                        key={d}
                        className={`yr-cell lv${lv} ${k === todayKey ? 'today' : ''} ${note ? 'noted' : ''}`}
                        title={`${m}/${d}${note ? `：${note}` : ''}${rec?.mit ? `｜${rec.mit}` : ''}`}
                        onClick={(e) =>
                          setEditing({ key: k, mi, top: (e.currentTarget as HTMLElement).offsetTop })
                        }
                      >
                        <span className="yr-d">{d}</span>
                        {note && <span className="yr-note">{note}</span>}
                      </button>
                    )
                  })}

                  {editing && editing.mi === mi && (
                    <div
                      className="block-pop yr-pop"
                      style={{
                        top: Math.max(28, editing.top - 8),
                        ...(mi < 6 ? { left: 2 } : { right: 2 }),
                      }}
                      onClick={(e) => e.stopPropagation()}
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
                  <TextField
                    className="yr-focus"
                    placeholder="主題"
                    title={`${mName}主題`}
                    value={entry.monthFocus[mi]}
                    onValue={(v) => {
                      update((base) => {
                        const monthFocus = base.monthFocus.slice()
                        monthFocus[mi] = v
                        return { monthFocus }
                      })
                    }}
                  />
                </div>
              )
            })}
          </div>
        </div>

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
