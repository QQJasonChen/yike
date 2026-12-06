import { useEffect, useMemo, useRef } from 'react'
import { useExternalPrefix } from './useExternalKey'
import {
  addDays,
  fromDateKey,
  isoWeekOf,
  loadDay,
  loadMonth,
  loadQuarter,
  loadWeek,
  loadYear,
  mondayOf,
  monthOf,
  quarterOf,
  toDateKey,
} from './storage'

export type GoalAlignTab = 'year' | 'quarter' | 'month' | 'week' | 'day'

interface Props {
  /** 基準日期（YYYY-MM-DD），預設為今天 */
  todayKey?: string
  /** 點擊任一欄時呼叫，切到對應當期分頁 */
  onNavigate?: (tab: GoalAlignTab) => void
}

interface GoalItem {
  text: string
  done: boolean
  primary?: boolean
}

interface AlignColumn {
  tab: GoalAlignTab
  tier: string
  badge: string
  title: string
  sub: string
  focusLabel?: string
  focusText: string
  items: GoalItem[]
  doneCount: number
  totalCount: number
  highlight: string
  emptyHint: string
  isCurrent: boolean
}

const Q_CN = ['第一季', '第二季', '第三季', '第四季']
const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六']

export default function GoalAlign({ todayKey, onNavigate }: Props) {
  const externalKeys = useExternalPrefix('pp:')
  const baseDateKey = todayKey ?? toDateKey(new Date())

  const columns = useMemo<AlignColumn[]>(() => {
    void externalKeys // 雲端同步或跨分頁寫入時重新讀取各層當期資料
    const d = fromDateKey(baseDateKey)
    const yearNum = d.getFullYear()
    const yearKey = String(yearNum)
    const monthIdx = d.getMonth()
    const monthNum = monthIdx + 1
    const monthKey = monthOf(baseDateKey)
    const quarterKey = quarterOf(baseDateKey)
    const qNum = Number(quarterKey.split('-Q')[1])
    const mondayKey = mondayOf(baseDateKey)
    const weekNum = isoWeekOf(d)
    const mon = fromDateKey(mondayKey)
    const sun = fromDateKey(addDays(mondayKey, 6))
    const weekRange = `${mon.getMonth() + 1}/${mon.getDate()}–${sun.getMonth() + 1}/${sun.getDate()}`

    const yearEntry = loadYear(yearKey)
    const quarterEntry = loadQuarter(quarterKey)
    const monthEntry = loadMonth(monthKey)
    const weekEntry = loadWeek(mondayKey)
    const dayEntry = loadDay(baseDateKey)

    const yearItems: GoalItem[] = (yearEntry.goals ?? [])
      .filter((g) => g.text?.trim())
      .map((g) => ({ text: g.text.trim(), done: Boolean(g.done) }))

    const quarterItems: GoalItem[] = (quarterEntry.priorities ?? [])
      .slice(0, 6)
      .filter((p) => p.text?.trim())
      .map((p) => ({ text: p.text.trim(), done: Boolean(p.done) }))

    const monthItems: GoalItem[] = (monthEntry.priorities ?? [])
      .filter((p) => p.text?.trim())
      .map((p) => ({ text: p.text.trim(), done: Boolean(p.done) }))

    const weekItems: GoalItem[] = (weekEntry.tasks ?? [])
      .slice(0, 5)
      .filter((t) => t.text?.trim())
      .map((t) => ({ text: t.text.trim(), done: Boolean(t.done) }))

    const dayItems: GoalItem[] = (dayEntry.tasks ?? [])
      .slice(0, 3)
      .map((t, idx) => ({
        text: t.text?.trim() ?? '',
        done: Boolean(t.completed),
        primary: idx === 0,
      }))
      .filter((t) => t.text)

    const countDone = (list: GoalItem[]) => list.filter((item) => item.done).length

    return [
      {
        tab: 'year',
        tier: '年',
        badge: '今年',
        title: yearKey,
        sub: '年度目標',
        focusLabel: '本月主題',
        focusText: yearEntry.monthFocus?.[monthIdx]?.trim() ?? '',
        items: yearItems,
        doneCount: countDone(yearItems),
        totalCount: yearItems.length,
        highlight: '',
        emptyHint: '到「年」寫下今年目標與本月主題',
        isCurrent: false,
      },
      {
        tab: 'quarter',
        tier: '季',
        badge: '本季',
        title: `${yearKey}'Q${qNum}`,
        sub: Q_CN[qNum - 1] ?? `第 ${qNum} 季`,
        focusText: '',
        items: quarterItems,
        doneCount: countDone(quarterItems),
        totalCount: quarterItems.length,
        highlight: quarterEntry.highlights?.trim() ?? '',
        emptyHint: '到「季」寫下本季優先事項',
        isCurrent: false,
      },
      {
        tab: 'month',
        tier: '月',
        badge: '本月',
        title: `${yearKey}・${monthNum} 月`,
        sub: '本月重心',
        focusText: '',
        items: monthItems,
        doneCount: countDone(monthItems),
        totalCount: monthItems.length,
        highlight: monthEntry.highlights?.trim() ?? '',
        emptyHint: '到「月」寫下本月優先事項',
        isCurrent: false,
      },
      {
        tab: 'week',
        tier: '週',
        badge: '本週',
        title: `${yearKey}'W${weekNum}`,
        sub: weekRange,
        focusLabel: '專注方向',
        focusText: weekEntry.intention?.trim() ?? '',
        items: weekItems,
        doneCount: countDone(weekItems),
        totalCount: weekItems.length,
        highlight: weekEntry.review?.wins?.trim() ?? '',
        emptyHint: '到「週」寫下本週專注方向與任務',
        isCurrent: false,
      },
      {
        tab: 'day',
        tier: '日',
        badge: '今天',
        title: '今天',
        sub: `${monthNum} 月 ${d.getDate()} 日（${WEEKDAYS_CN[d.getDay()]}）`,
        focusText: '',
        items: dayItems,
        doneCount: countDone(dayItems),
        totalCount: dayItems.length,
        highlight: '',
        emptyHint: '到「今天」寫下最重要任務',
        isCurrent: true,
      },
    ]
  }, [baseDateKey, externalKeys])

  // 手機橫向捲動時，一打開就停在「今天」那張（不然要滑 4 次才看得到）；桌面五欄並排不受影響
  const gridRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const grid = gridRef.current
    const cur = grid?.querySelector<HTMLElement>('.ga-card.is-current')
    if (!grid || !cur || grid.scrollWidth <= grid.clientWidth) return
    grid.scrollLeft += cur.getBoundingClientRect().left - grid.getBoundingClientRect().left
  }, [todayKey])

  return (
    <section className="ga-section" aria-label="目標對齊總覽">
      <div className="ga-head">
        <div className="ga-head-main">
          <span className="ga-eyebrow">目標對齊</span>
          <span className="ga-sub">年・季・月・週・日，一眼確認今天對齊的方向</span>
        </div>
        <span className="ga-tip" aria-hidden="true">
          <span className="ga-tip-desktop">點擊卡片前往編輯</span>
          <span className="ga-tip-mobile">左右滑動・點擊前往</span>
        </span>
      </div>

      <div className="ga-grid" ref={gridRef}>
        {columns.map((col) => {
          const hasContent =
            Boolean(col.focusText) || col.items.length > 0 || Boolean(col.highlight)
          const pct =
            col.totalCount > 0 ? Math.round((col.doneCount / col.totalCount) * 100) : 0
          const allDone = col.totalCount > 0 && col.doneCount === col.totalCount

          return (
            <button
              key={col.tab}
              type="button"
              data-col={col.tab}
              className={`ga-card${col.isCurrent ? ' is-current' : ''}${hasContent ? '' : ' is-empty'}`}
              onClick={() => onNavigate?.(col.tab)}
              aria-label={`前往「${col.tab === 'day' ? '今天' : col.tier}」：${col.title}`}
            >
              <div className="ga-card-top">
                <span className="ga-badge">{col.badge}</span>
                <span className="ga-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>

              <div className="ga-card-title-row">
                <span className="ga-card-title">{col.title}</span>
                <span className="ga-card-sub">{col.sub}</span>
              </div>

              {!hasContent ? (
                <div className="ga-empty-box">
                  <p className="ga-empty-text">{col.emptyHint}</p>
                </div>
              ) : (
                <>
                  {col.focusText && (
                    <div className="ga-focus">
                      <span className="ga-focus-label">{col.focusLabel}</span>
                      <p className="ga-focus-text">{col.focusText}</p>
                    </div>
                  )}

                  <div className="ga-block ga-goals">
                    <div className="ga-block-label">目標</div>
                    {col.items.length > 0 ? (
                      <ul className="ga-list">
                        {col.items.map((item, idx) => (
                          <li
                            key={`${idx}-${item.text}`}
                            className={`ga-item${item.done ? ' is-done' : ''}${item.primary ? ' is-primary' : ''}`}
                          >
                            <span className="ga-check" aria-hidden="true">
                              {item.done ? '✓' : item.primary ? '★' : '○'}
                            </span>
                            <span className="ga-item-text">{item.text}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ga-empty-inline">{col.emptyHint}</p>
                    )}
                  </div>

                  <div className="ga-block ga-outcome">
                    <div className="ga-outcome-head">
                      <span className="ga-block-label">成果</span>
                      {col.totalCount > 0 && (
                        <span className={`ga-count${allDone ? ' is-all-done' : ''}`}>
                          完成 {col.doneCount}/{col.totalCount}
                        </span>
                      )}
                    </div>
                    {col.totalCount > 0 && (
                      <div className="ga-progress" aria-hidden="true">
                        <span
                          className={`ga-progress-fill${allDone ? ' is-all-done' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                    {col.highlight ? (
                      <p className="ga-highlight">{col.highlight}</p>
                    ) : (
                      col.totalCount === 0 && <p className="ga-outcome-empty">尚無成果紀錄</p>
                    )}
                  </div>
                </>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
