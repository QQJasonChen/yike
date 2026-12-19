import { createPortal } from 'react-dom'
import { ROUTINE_COLORS, YearEvent } from './types'
import {
  EVENT_COLOR_LABELS,
  MAX_YEAR_EVENT_TITLE,
  YEAR_MONTH_LABELS,
  parseDateKey,
} from './yearLinearModel'

interface Props {
  year: number
  event: YearEvent
  onUpdate: (id: string, patch: Partial<YearEvent>) => void
  onRemove: (id: string) => void
  onClose: () => void
  onOpenDay?: (dateKey: string) => void
}

export default function YearEventEditor({
  year,
  event,
  onUpdate,
  onRemove,
  onClose,
  onOpenDay,
}: Props) {
  const yearMinDate = `${String(year).padStart(4, '0')}-01-01`
  const yearMaxDate = `${String(year).padStart(4, '0')}-12-31`

  return createPortal(
    <div
      className="tl-edit-overlay"
      onClick={onClose}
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
          value={event.title}
          onChange={(e) => onUpdate(event.id, { title: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && onClose()}
        />

        <div className="yl-edit-meta">
          {event.start ? (
            <div className="yl-edit-dates">
              <label className="yl-date-field">
                <span>起始</span>
                <input
                  type="date"
                  min={yearMinDate}
                  max={yearMaxDate}
                  value={event.start}
                  onChange={(e) => {
                    const next = e.target.value
                    const parsed = parseDateKey(next)
                    if (!parsed || parsed.year !== year) return
                    const curEnd = event.end ?? event.start!
                    onUpdate(event.id, {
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
                  value={event.end ?? event.start}
                  onChange={(e) => {
                    const next = e.target.value
                    const parsed = parseDateKey(next)
                    if (!parsed || parsed.year !== year) return
                    const curStart = event.start!
                    onUpdate(event.id, {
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
                value={event.month ?? 0}
                onChange={(e) => onUpdate(event.id, { month: Number(e.target.value) })}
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
                aria-checked={event.color === c.key}
                aria-label={name}
                title={name}
                className={`tl-swatch ${event.color === c.key ? 'on' : ''}`}
                style={{ background: c.hex }}
                onClick={() => onUpdate(event.id, { color: c.key })}
              />
            )
          })}
        </div>

        <div className="yl-edit-done-row">
          <button
            type="button"
            className={`yl-done-toggle ${event.done ? 'on' : ''}`}
            onClick={() => onUpdate(event.id, { done: !event.done })}
          >
            {event.done ? '✓ 已完成' : '○ 標記完成'}
          </button>
          {event.start && onOpenDay && (
            <button
              type="button"
              className="yl-open-day"
              onClick={() => {
                const d = event.start!
                onClose()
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
            onClick={() => onRemove(event.id)}
          >
            刪除
          </button>
          <button type="button" className="yl-save-btn" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
