import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TextField } from './fields'
import { fromDateKey, loadDay } from './storage'
import { useExternalPrefix } from './useExternalKey'
import { parseDateKey } from './yearLinearModel'
import type { DayPeekAnchor } from './yearWeekModel'

interface Props {
  anchor: DayPeekAnchor
  note: string
  onNoteChange?: (dateKey: string, text: string) => void
  onOpenDay?: (dateKey: string) => void
  /** 橫向年曆等支援單日建立事件的版面可傳入此回呼，顯示「＋事件」按鈕 */
  onCreateEvent?: (dateKey: string) => void
  onClose: () => void
}

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'] as const
const VIEWPORT_MARGIN = 10
const MOBILE_BREAKPOINT = 680
const MOBILE_TAB_BAR_SAFE = 68

const formatPeekDate = (dateKey: string): string => {
  const parsed = parseDateKey(dateKey)
  if (!parsed) return dateKey
  const dow = fromDateKey(dateKey).getDay()
  return `${parsed.monthIndex + 1}/${parsed.day} 週${WEEKDAY_NAMES[dow]}`
}

const extractDiarySnippet = (answers: Record<string, string>): string => {
  const entries = Object.entries(answers).filter(
    ([, val]) => typeof val === 'string' && val.trim().length > 0
  )
  if (entries.length === 0) return ''
  entries.sort(([a], [b]) => {
    const rank = (k: string): [number, number, string] => {
      const m = k.match(/^([me])(\d+)$/)
      if (!m) return [2, 0, k]
      return [m[1] === 'm' ? 0 : 1, Number(m[2]), k]
    }
    const ra = rank(a)
    const rb = rank(b)
    if (ra[0] !== rb[0]) return ra[0] - rb[0]
    if (ra[1] !== rb[1]) return ra[1] - rb[1]
    return ra[2].localeCompare(rb[2])
  })
  const normalized = entries[0][1].trim().replace(/\s+/g, ' ')
  const chars = Array.from(normalized)
  return chars.length > 40 ? `${chars.slice(0, 40).join('')}…` : normalized
}

export default function DayPeekPop({
  anchor,
  note,
  onNoteChange,
  onOpenDay,
  onCreateEvent,
  onClose,
}: Props) {
  const externalDays = useExternalPrefix('pp:day:')
  const popRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: anchor.rect.bottom + 6,
    left: anchor.rect.left,
  })

  // 只讀當日資料（loadDay 不會寫入 localStorage）
  const summary = useMemo(() => {
    void externalDays
    const day = loadDay(anchor.dateKey)
    const mitTask = day.tasks[0]
    const mitText = mitTask?.text.trim() ?? ''
    const mitCompleted = Boolean(mitTask?.completed)
    const filledTasks = day.tasks.filter((t) => t.text.trim().length > 0)
    const doneTasks = filledTasks.filter((t) => t.completed).length
    const totalTasks = filledTasks.length
    const diarySnippet = extractDiarySnippet(day.answers)
    return {
      mitText,
      mitCompleted,
      doneTasks,
      totalTasks,
      diarySnippet,
      hasBody: Boolean(mitText || diarySnippet),
    }
  }, [anchor.dateKey, externalDays])

  const isCoarsePointer = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
    []
  )

  // 依據視窗尺寸將小框安全定位在畫面內（桌機與手機皆不被切邊）
  useLayoutEffect(() => {
    const computePos = () => {
      const vw = window.innerWidth || 390
      const vh = window.innerHeight || 844
      const pop = popRef.current
      const popW = pop?.offsetWidth || Math.min(276, vw - VIEWPORT_MARGIN * 2)
      const popH = pop?.offsetHeight || 168
      const bottomSafe = vw <= MOBILE_BREAKPOINT ? MOBILE_TAB_BAR_SAFE : VIEWPORT_MARGIN

      const maxLeft = Math.max(VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN)
      const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.rect.left, maxLeft))

      const belowTop = anchor.rect.bottom + 6
      const aboveTop = anchor.rect.top - popH - 6
      const maxTop = Math.max(VIEWPORT_MARGIN, vh - bottomSafe - popH)
      let top = belowTop
      if (belowTop + popH > vh - bottomSafe && aboveTop >= VIEWPORT_MARGIN) {
        top = aboveTop
      }
      top = Math.max(VIEWPORT_MARGIN, Math.min(top, maxTop))

      setPos({ top, left })
    }

    computePos()
    window.addEventListener('resize', computePos)
    return () => window.removeEventListener('resize', computePos)
  }, [anchor, summary.hasBody, summary.mitText, summary.diarySnippet])

  // 點外面或按 Esc 關閉
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (!target) return
      if (popRef.current?.contains(target)) return
      if (target.closest('[data-date]')) return
      onClose()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const id = window.setTimeout(() => document.addEventListener('click', onDocClick), 0)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const dateLabel = formatPeekDate(anchor.dateKey)

  return createPortal(
    <div
      ref={popRef}
      className="block-pop peek-pop"
      role="region"
      aria-label={`${dateLabel} 預覽`}
      data-peek-date={anchor.dateKey}
      style={{ top: pos.top, left: pos.left }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="peek-head">
        <span className="peek-date">{dateLabel}</span>
        {summary.totalTasks > 0 && (
          <span className="peek-count" data-peek-count={`${summary.doneTasks}/${summary.totalTasks}`}>
            {summary.doneTasks}/{summary.totalTasks}
          </span>
        )}
      </div>

      <TextField
        autoFocus={!isCoarsePointer}
        className="peek-note-input"
        placeholder="這天的一句話（生日、死線、里程碑⋯）"
        value={note}
        onValue={(v) => onNoteChange?.(anchor.dateKey, v)}
        onKeyDown={(e) => e.key === 'Enter' && onClose()}
      />

      {summary.hasBody && (
        <div className="peek-summary">
          {summary.mitText && (
            <div className={`peek-mit${summary.mitCompleted ? ' done' : ''}`}>
              <span className="peek-mit-mark" aria-hidden="true">
                {summary.mitCompleted ? '✓' : '★'}
              </span>
              <span className="peek-mit-text">{summary.mitText}</span>
            </div>
          )}
          {summary.diarySnippet && <p className="peek-diary">{summary.diarySnippet}</p>}
        </div>
      )}

      <div className="pop-actions peek-actions">
        <div className="peek-actions-left">
          {onCreateEvent && (
            <button
              type="button"
              className="peek-add-ev"
              onClick={() => {
                const k = anchor.dateKey
                onClose()
                onCreateEvent(k)
              }}
            >
              ＋事件
            </button>
          )}
        </div>
        <div className="peek-actions-right">
          <button
            type="button"
            className="pop-del peek-open-day"
            onClick={() => {
              const k = anchor.dateKey
              onClose()
              onOpenDay?.(k)
            }}
          >
            打開這天 →
          </button>
          <button type="button" className="peek-done" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
