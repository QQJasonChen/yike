import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { YearEvent } from './types'
import {
  DEFAULT_EVENT_COLOR,
  MAX_YEAR_EVENTS,
  createDatedEvent,
  createSometimeEvent,
  parseDateKey,
} from './yearLinearModel'

export interface DragSelection {
  anchorKey: string
  currentKey: string
  moved: boolean
}

interface Options {
  year: number
  events: YearEvent[] | undefined
  onEventsChange: (updater: (prev: YearEvent[]) => YearEvent[]) => void
  /**
   * 預設 false：僅拖曳跨兩格以上才建立事件；單擊交給 onFallbackClick（開日預覽小框）。
   * 若顯式傳 true 才會在單擊時直接建立單日事件。
   */
  commitSingleClick?: boolean
  /** 拖曳開始、觸控選起點或開啟編輯器時的回呼（例如關閉既有的預覽小框） */
  onEventInteractionStart?: () => void
}

export function useYearEventState({
  year,
  events,
  onEventsChange,
  commitSingleClick = false,
  onEventInteractionStart,
}: Options) {
  const safeEvents = useMemo(() => events ?? [], [events])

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
  const interactionStartRef = useRef(onEventInteractionStart)
  interactionStartRef.current = onEventInteractionStart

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
      interactionStartRef.current?.()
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
      interactionStartRef.current?.()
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
        const moved = cur.moved || dateKey !== cur.anchorKey
        if (moved && !cur.moved) interactionStartRef.current?.()
        return { ...cur, currentKey: dateKey, moved }
      })
    }
    const onUp = () => {
      const cur = dragRef.current
      setDrag(null)
      if (!cur) return
      if (commitSingleClick) {
        suppressClickRef.current = true
        commitDatedEvent(cur.anchorKey, cur.currentKey)
        // 若瀏覽器沒有補發 click（例如放開在別的格子），於下一個微任務解除鎖定
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
      } else if (cur.moved) {
        // 目前版面：只有真的拖曳過其他日子才抑制 click，避免誤開小筆記
        suppressClickRef.current = true
        if (cur.currentKey !== cur.anchorKey) {
          commitDatedEvent(cur.anchorKey, cur.currentKey)
        }
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
      }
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
  }, [drag, commitDatedEvent, commitSingleClick])

  const onCellPointerDown = useCallback((dateKey: string, e: React.PointerEvent<HTMLElement>) => {
    lastPointerTypeRef.current = e.pointerType || 'mouse'
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // 觸控保留捲動，改用「點起始日 → 點結束日」
    if (e.pointerType === 'touch') return
    e.preventDefault()
    setTouchAnchor(null)
    setDrag({ anchorKey: dateKey, currentKey: dateKey, moved: false })
  }, [])

  const onCellPointerEnter = useCallback((dateKey: string) => {
    if (!dragRef.current) return
    setDrag((cur) => {
      if (!cur || cur.currentKey === dateKey) return cur
      const moved = cur.moved || dateKey !== cur.anchorKey
      if (moved && !cur.moved) interactionStartRef.current?.()
      return { ...cur, currentKey: dateKey, moved }
    })
  }, [])

  const handleCellClick = useCallback(
    (dateKey: string, onFallbackClick?: () => void) => {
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
        interactionStartRef.current?.()
        setTouchAnchor(dateKey)
        return
      }
      if (commitSingleClick) {
        commitDatedEvent(dateKey, dateKey)
      } else {
        onFallbackClick?.()
      }
    },
    [touchAnchor, commitDatedEvent, commitSingleClick]
  )

  const openEditor = useCallback((id: string, e?: React.MouseEvent | React.PointerEvent) => {
    e?.stopPropagation()
    setTouchAnchor(null)
    justCreatedIdRef.current = null
    interactionStartRef.current?.()
    setEditingId(id)
  }, [])

  const anchorLabel = useMemo(() => {
    if (!touchAnchor) return ''
    const p = parseDateKey(touchAnchor)
    return p ? `${p.monthIndex + 1}/${p.day}` : ''
  }, [touchAnchor])

  const resetEventUi = useCallback(() => {
    setDrag(null)
    setTouchAnchor(null)
    setEditingId(null)
    setLimitNotice(false)
    justCreatedIdRef.current = null
  }, [])

  return {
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
    resetEventUi,
  }
}
