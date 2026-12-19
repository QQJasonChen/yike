import { useExternalPrefix } from './useExternalKey'
import { changedFields, rebaseItems, useStoredEntry } from './useStoredEntry'
import { useEffect, useMemo, useRef, useState } from 'react'
import MiniCal from './MiniCal'
import TaskRow from './TaskRow'
import Timeline from './Timeline'
import { TimerState } from './FocusTimer'
import { quoteForDate } from './quotes'
import { TextArea, TextField } from './fields'
import { dayToMarkdown } from './exportMd'
import { spanToCells } from './Gantt'
import { removeInk, saveBudgetedInk } from './inkBudget'
import { ink } from './ink'
import InkCanvas from './InkCanvas'
import { addDays, fromDateKey, getDataOwner, loadDay, loadWeek, mondayOf, saveDay, toDateKey } from './storage'
import { notifyAvailable, syncBlockReminders } from './notify'
import { treeTier } from './plantCells'
import { TIER_NAME } from './plantGlyphs'
import { DayEntry, Settings, Task, newTaskId } from './types'

const fmtMin = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

const WEEKDAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']

/** ISO 週數＋週內日序（週一 .1 → 週日 .7），例：W24.7 */
const weekDecimal = (d: Date): string => {
  const dow = (d.getDay() + 6) % 7 // Mon=0..Sun=6
  const monday = new Date(d)
  monday.setDate(d.getDate() - dow)
  const jan4 = new Date(monday.getFullYear(), 0, 4)
  const jan4Mon = new Date(jan4)
  jan4Mon.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7))
  // 用「天數四捨五入」避免日光節約時間的 1 小時誤差
  let week = Math.round((monday.getTime() - jan4Mon.getTime()) / 86400000) / 7 + 1
  if (week < 1) week = 52
  return `W${week}.${dow + 1}`
}
const MOODS = ['😖', '🙁', '😐', '🙂', '😄']

interface Props {
  dateKey: string
  onDateChange: (key: string) => void
  timer: TimerState | null
  onStartFocus: (taskIndex: number, taskText: string, taskId?: string) => void
  settings: Settings
  onSettingsChange: (s: Settings) => void
  /** 計時器完成一個時段時，由 App 呼叫塗圈 */
  /** 計時中按 ✕ 放棄時，由 App 呼叫記枯樹 */
  /** widget「✏️ 寫下」進來時遞增；用來聚焦最重要任務輸入框 */
  focusMitSignal?: number
}

export default function DayView({
  dateKey,
  onDateChange,
  timer,
  onStartFocus,
  settings,
  onSettingsChange,
  focusMitSignal,
}: Props) {
  const externalDays = useExternalPrefix('pp:day:')
  const externalWeeks = useExternalPrefix('pp:week:')
  const { entry, edit: editEntry, reload } = useStoredEntry<DayEntry>(`pp:day:${dateKey}`, () => loadDay(dateKey), (value) => saveDay(dateKey, value))
  const [copied, setCopied] = useState(false)
  const [inkNative, setInkNative] = useState(false) // iPad 原生 PencilKit
  const [inkTarget, setInkTarget] = useState<{ key: string; date: string; owner: string | null } | null>(null)
  useEffect(() => {
    ink.available().then(setInkNative)
  }, [])
  // 今天的週計畫：本週甘特裡有排到「今天」的任務（每日提醒該推進什麼）
  // 以及最重要任務的對齊提示：優先取本週 intention，否則取本週前 5 項第一個未完成任務
  const { todayPlanTasks, weekAlignment } = useMemo(() => {
    void externalWeeks // External writes invalidate this storage-derived cache.
    const we = loadWeek(mondayOf(dateKey))
    const wd = (fromDateKey(dateKey).getDay() + 6) % 7 // 一=0 … 日=6
    const plan = we.tasks
      .filter((t) => t.text.trim() && (t.cells ?? spanToCells(t.span)).includes(wd))
      .map((t) => t.text.trim())
    const intention = we.intention?.trim()
    const firstPendingTop = (we.tasks ?? [])
      .slice(0, 5)
      .find((t) => !t.done && t.text?.trim())
      ?.text.trim()
    return {
      todayPlanTasks: plan,
      weekAlignment: intention || firstPendingTop || null,
    }
  }, [dateKey, externalWeeks])
  const [rolloverDone, setRolloverDone] = useState(false)
  // 今日時間軸：手機預設收起（桌機永遠展開、不顯示切換鈕）
  const [showTimeline, setShowTimeline] = useState(
    () => !(typeof window !== 'undefined' && window.matchMedia('(max-width: 560px)').matches)
  )
  const [addingHabit, setAddingHabit] = useState(false)
  const [newHabit, setNewHabit] = useState('')

  const addHabit = () => {
    const name = newHabit.trim()
    if (name && !settings.habits.includes(name) && settings.habits.length < 8)
      onSettingsChange({ ...settings, habits: [...settings.habits, name] })
    setNewHabit('')
    setAddingHabit(false)
  }
  const todayKey = toDateKey(new Date())

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(
        dayToMarkdown(dateKey, entry, settings.morningQs, settings.eveningQs)
      )
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      alert('複製失敗，請改用「回顧」頁的匯出 JSON')
    }
  }

  // 昨日未完成任務 → 一鍵帶入今天
  const yesterdayUnfinished = useMemo(() => {
    if (dateKey !== todayKey) return []
    const prev = loadDay(addDays(dateKey, -1))
    const todayTexts = new Set(entry.tasks.map((t) => t.text.trim()).filter(Boolean))
    return prev.tasks.filter((t) => t.text.trim() && !t.completed && !todayTexts.has(t.text.trim()))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey, todayKey, rolloverDone, externalDays])

  const rollover = () => {
    editEntry((prev) => {
      const tasks = prev.tasks.slice()
      let qi = 0
      for (let i = 0; i < tasks.length && qi < yesterdayUnfinished.length; i++) {
        if (!tasks[i].text.trim()) {
          const src = yesterdayUnfinished[qi++]
          // 昨天沒做完的搬過來＝今天的一件新事，要有自己的 id（不能沿用昨天那顆）
          tasks[i] = { id: newTaskId(), text: src.text, target: src.target, done: 0, actual: null, completed: false }
        }
      }
      const next = { ...prev, tasks }
      return next
    })
    setRolloverDone(true)
  }
  const isToday = dateKey === todayKey

  // 時間塊提醒：只看「要提醒」的塊，避免無關編輯一直重排
  const notifySig = useMemo(
    () =>
      entry.blocks
        .filter((b) => b.notify)
        .map((b) => `${b.id}:${b.start}:${b.notifyLead ?? 0}:${b.text}`)
        .join('|'),
    [entry.blocks]
  )
  useEffect(() => {
    const toNotify = entry.blocks.filter((b) => b.notify)
    if (notifyAvailable()) {
      // iOS：排本地通知，關 app 也會在（開始時間 − 提前分鐘）響
      void syncBlockReminders(
        dateKey,
        toNotify.map((b) => ({ id: b.id, start: b.start, text: b.text, lead: b.notifyLead ?? 0 }))
      )
      return
    }
    // web：只有「今天」且 app 開著時，到點用瀏覽器通知提醒
    if (dateKey !== todayKey || toNotify.length === 0) return
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {})
    }
    const now = new Date()
    const nowMs = now.getHours() * 3600000 + now.getMinutes() * 60000 + now.getSeconds() * 1000
    const timers: number[] = []
    for (const b of toNotify) {
      const lead = b.notifyLead ?? 0
      const msUntil = (b.start - lead) * 60000 - nowMs
      if (msUntil <= 0) continue
      timers.push(
        window.setTimeout(() => {
          try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              const body =
                lead > 0
                  ? `${lead} 分後：${b.text || fmtMin(b.start)}`
                  : `${fmtMin(b.start)} ${b.text || '時間到了'}`
              new Notification('一刻手帳', { body })
            }
          } catch {
            /* 通知失敗：略過 */
          }
        }, msUntil)
      )
    }
    return () => timers.forEach((t) => clearTimeout(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey, todayKey, notifySig])

  const dropRef = useRef<((x: number, y: number, text: string, taskIndex: number) => boolean) | null>(null)
  const taskListRef = useRef<HTMLDivElement>(null)

  const focusNextTask = (currentIndex: number) => {
    const inputs = taskListRef.current?.querySelectorAll<HTMLInputElement>('input.task-name')
    inputs?.[currentIndex + 1]?.focus()
  }

  // widget 在桌面改了今天的資料（打勾/塗格）→ 若正看該日就重載，避免畫面與 storage 脫節
  useEffect(() => {
    const onExternal = (e: Event) => {
      const date = (e as CustomEvent<{ date: string }>).detail?.date
      if (date === dateKey) reload()
    }
    window.addEventListener('yike:external-day-change', onExternal)
    return () => window.removeEventListener('yike:external-day-change', onExternal)
  }, [dateKey, reload])

  // widget「✏️ 寫下」進來：聚焦最重要任務輸入框（App 已切到今天）
  useEffect(() => {
    if (!focusMitSignal) return
    const t = setTimeout(() => {
      const input = taskListRef.current?.querySelector<HTMLInputElement>('input.task-name')
      input?.focus()
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 250)
    return () => clearTimeout(t)
  }, [focusMitSignal])

  // 任何修改即時存檔（零儲存按鈕）
  const update = (patch: Partial<DayEntry> | ((base: DayEntry) => Partial<DayEntry>)) =>
    editEntry((base) => ({ ...base, ...(typeof patch === 'function' ? patch(base) : patch) }))

  type InkData = { png: string; drawing: string; fmt?: 'pk' | 'web' }
  const currentInk = (key: string): InkData | undefined =>
    key === 'note' ? entry.ink : entry.inkAnswers?.[key.slice(2)]
  const inkOwner = getDataOwner()
  const deleteInk = (key: string) => editEntry(day => removeInk(day, key))
  const writeInk = async (key: string, data: InkData | null) => {
    if (!data) {
      window.alert('畫布沒有筆跡，原稿已保留。要刪除請回到手帳，按「移除手寫」。')
      return false
    }
    const saved = await saveBudgetedInk(key, data, change =>
      getDataOwner() === inkOwner && editEntry(change))
    if (!saved && !inkNative) window.alert(`${dateKey} 的手寫未存入。請確認仍在同一天與同一帳號；若整天內容超過 400 KiB，請減少筆畫後再試。原紀錄仍保留。`)
    return saved
  }
  const openInkFor = async (key: string) => {
    let cur = currentInk(key)
    if (cur && cur.fmt !== (inkNative ? 'pk' : 'web')) {
      if (!window.confirm('這張手寫使用另一種格式，原稿可在手帳預覽。要另存一張新手寫嗎？')) return
      key = 'q:copy:' + crypto.randomUUID()
      cur = undefined
    }
    if (inkNative) {
      // iPad 原生 PencilKit
      try {
        await ink.editAndSave(cur?.drawing, r => writeInk(key, { ...r, fmt: 'pk' }))
      } catch {
        window.alert('無法連接手寫編輯器，請重新開啟手寫。')
      }
    } else {
      // 手機/桌機/iPad-Safari：web 畫布
      setInkTarget({ key, owner: inkOwner, date: dateKey })
    }
  }

  const updateTask = (i: number, t: Task) => {
    const patch = changedFields(entry.tasks[i], t)
    update((base) => {
      const tasks = base.tasks.slice()
      tasks[i] = { ...tasks[i], ...patch }
      return { tasks }
    })
  }

  const setAnswer = (id: string, v: string) =>
    update((base) => ({ answers: { ...base.answers, [id]: v } }))

  const MORNING_PLACEHOLDERS: Record<number, string> = {
    0: '今天想感謝的人事物⋯',
    1: '用現在式宣告：例「我是一個說到做到的人」「我是冷靜出手的創作者」',
    2: '一個小實驗：例「最難的事排第一段專注」「先錄影再回訊息」',
  }


  // Focus Timer 完成／放棄的記錄已移到 src/focusSession.ts，由 App 直接寫進
  // 「這段計時所屬的那一天」。原本掛在這裡的 callback 在使用者切到週/月分頁時
  // 根本不存在（DayView 沒 mount）——鈴響了、慶祝了，一格都沒記到。

  const d = new Date(
    Number(dateKey.slice(0, 4)),
    Number(dateKey.slice(5, 7)) - 1,
    Number(dateKey.slice(8, 10))
  )
  const quote = quoteForDate(dateKey)

  const sectionLabel = (i: number) =>
    i === 0 ? (
      <div className="label-mit-wrap" key={`l${i}`}>
        <div className="label">
          <span className="star">★</span> 最重要任務
          <span className="hint">最不舒服、最常拖延的那一件</span>
        </div>
        {weekAlignment && (
          <div className="mit-align">
            <span className="mit-align-dot" aria-hidden="true" />
            <span className="mit-align-text">對齊：本週 {weekAlignment}</span>
          </div>
        )}
      </div>
    ) : i === 1 ? (
      <div className="label" key={`l${i}`}>
        次要任務 <span className="hint">完成它們會讓今天更好</span>
      </div>
    ) : i === 3 ? (
      <div className="label" key={`l${i}`}>
        額外任務 <span className="hint">先做完上面的再說</span>
      </div>
    ) : null

  return (
    <div className="page">
      <div className="page-inner">
        <div className="day-head">
          <div className="day-title">
            <span className="day-weekday">{WEEKDAYS_EN[d.getDay()]}</span>
            <span className="day-date">
              {d.getMonth() + 1} 月 {d.getDate()} 日 {d.getFullYear()}
              <span className="week-no">・{weekDecimal(d)}</span>
              {(() => {
                const n = entry.tasks.reduce((s, t) => s + t.done, 0)
                if (n === 0) return null
                return settings.focusStyle === 'tree' ? (
                  <span className="week-no day-trees" title={`這天種了 ${n} 棵樹`}>
                    ・
                    <svg className="day-tree-ico" viewBox="0 0 16 16" fill="#2e7d3f" aria-hidden="true">
                      <rect x="7.2" y="12.6" width="1.6" height="2.4" rx=".4" />
                      <path d="M8 7.8 L11.8 13 L4.2 13 Z" fillOpacity=".72" />
                      <path d="M8 4.8 L11 9.2 L5 9.2 Z" fillOpacity=".82" />
                      <path d="M8 2.2 L10.2 6 L5.8 6 Z" fillOpacity=".92" />
                    </svg>
                    {n}
                  </span>
                ) : (
                  <span className="week-no" title={`這天完成 ${n} 段專注`}>・{n}⊙</span>
                )
              })()}
            </span>
          </div>
          <div className="day-nav">
            <button
              className="today-btn"
              onClick={copyMarkdown}
              title="複製這一天的 Markdown，可直接貼到 Heptabase / Notion"
            >
              {copied ? '✓ 已複製' : '⧉ MD'}
            </button>
            <button onClick={() => onDateChange(addDays(dateKey, -1))} title="前一天">
              ‹
            </button>
            {!isToday && (
              <button className="today-btn" onClick={() => onDateChange(todayKey)}>
                回到今天
              </button>
            )}
            <button onClick={() => onDateChange(addDays(dateKey, 1))} title="後一天">
              ›
            </button>
          </div>
        </div>

        <div className="quote">
          「{quote.text}」<span className="author">— {quote.author}</span>
        </div>

        {todayPlanTasks.length > 0 && (
          <div className="today-plan">
            <span className="tp-label">📌 今天的週計畫</span>
            {todayPlanTasks.map((t, i) => (
              <span key={i} className="tp-chip">
                {t}
              </span>
            ))}
          </div>
        )}

        <div className="day-grid">
          <div>
            {settings.morningQs.map((q, i) => (
              <span key={`m${i}`}>
                <div className="label" style={i === 0 ? { marginTop: 0 } : undefined}>
                  {q}
                </div>
                <ReflectField
                  text={entry.answers[`m${i}`] ?? ''}
                  onText={(v) => setAnswer(`m${i}`, v)}
                  placeholder={MORNING_PLACEHOLDERS[i] ?? ''}
                  ink={entry.inkAnswers?.[`m${i}`]}
                  onEdit={() => openInkFor(`q:m${i}`)}
                  onClearInk={() => deleteInk(`q:m${i}`)}
                />
              </span>
            ))}

            {settings.showRollover && !rolloverDone && yesterdayUnfinished.length > 0 && (
              <div className="rollover">
                <span>
                  昨天有 <b>{yesterdayUnfinished.length}</b> 件未完成：
                  {yesterdayUnfinished.map((t) => t.text).join('、').slice(0, 40)}
                </span>
                <span>
                  <button className="rollover-btn" onClick={rollover}>
                    帶入今天 →
                  </button>
                  <button className="rollover-dismiss" onClick={() => setRolloverDone(true)} title="忽略">
                    ✕
                  </button>
                </span>
              </div>
            )}

            <div ref={taskListRef}>
            {entry.tasks.map((t, i) => (
              <span key={i}>
                {sectionLabel(i)}
                <TaskRow
                  index={i}
                  task={t}
                  onChange={(nt) => updateTask(i, nt)}
                  isRunning={
                    timer?.phase === 'focus' &&
                    isToday &&
                    // id 優先：同名任務時用 index 會讓兩列都亮起「正在計時」
                    (timer.taskId && t.id ? timer.taskId === t.id : timer.taskIndex === i)
                  }
                  focusStyle={settings.focusStyle}
                  focusMinutes={settings.focusMinutes}
                  isPast={dateKey < todayKey}
                  onStartFocus={() => onStartFocus(i, t.text, t.id)}
                  onEnterKey={() => focusNextTask(i)}
                  onDropToTimeline={(x, y) => {
                    const landed = dropRef.current?.(x, y, t.text, i)
                    if (!landed && t.text.trim()) {
                      // 沒掉在時間軸上（手機時間軸在下方搆不到）→ 自動排進下一個空檔
                      const now = new Date()
                      const nowMin = now.getHours() * 60 + now.getMinutes()
                      const dur = Math.min(120, 30 * Math.max(1, (t.target ?? 1) - t.done))
                      let start = Math.max(6 * 60, Math.ceil(nowMin / 30) * 30)
                      const blocks = entry.blocks
                      const overlaps = (s0: number, e0: number) =>
                        blocks.some((b) => s0 < b.end && e0 > b.start)
                      while (start + dur <= 23 * 60 && overlaps(start, start + dur)) start += 30
                      if (start + dur > 23 * 60) start = Math.max(6 * 60, 23 * 60 - dur)
                      update((base) => ({
                        blocks: [
                          ...base.blocks,
                          {
                            id: `a${Date.now().toString(36)}`,
                            start,
                            end: start + dur,
                            text: t.text,
                            taskIndex: i,
                          },
                        ],
                      }))
                    }
                  }}
                />
                {i === 0 && isToday && t.text.trim() && !t.completed && !timer && (
                  <div className="mit-focus-row">
                    <button
                      className={`mit-focus ${settings.focusStyle === 'tree' ? 'water' : ''}`}
                      onClick={() => onStartFocus(0, t.text, t.id)}
                      title={settings.focusStyle === 'tree' ? '開始澆水（一段專注）' : '開始專注（番茄鐘）'}
                      aria-label="開始專注"
                    >
                      {settings.focusStyle === 'tree' ? (
                        // 水滴：專注 = 替今天的樹澆一段水
                        <svg className="mit-tomato" viewBox="0 0 32 32" aria-hidden="true">
                          <path
                            d="M16 4 C16 4 8 15 8 21 a8 8 0 0 0 16 0 C24 15 16 4 16 4 Z"
                            fill="#4d81a3"
                          />
                          <path
                            d="M16 8 C16 8 11 15.5 11 20"
                            stroke="#fff"
                            strokeWidth="2"
                            strokeLinecap="round"
                            fill="none"
                            opacity="0.45"
                          />
                        </svg>
                      ) : (
                        <svg className="mit-tomato" viewBox="0 0 32 32" aria-hidden="true">
                          {/* 葉冠 */}
                          <path
                            d="M16 4 L17.3 7.2 L20.8 7.5 L18.1 9.7 L18.9 13 L16 11.2 L13.1 13 L13.9 9.7 L11.2 7.5 L14.7 7.2 Z"
                            fill="#6aa345"
                          />
                          <rect x="15.2" y="2.4" width="1.6" height="3.4" rx="0.8" fill="#4a7a30" />
                          {/* 果身 */}
                          <ellipse cx="16" cy="19.5" rx="10.5" ry="9.6" fill="#e2503a" />
                          <path
                            d="M16 10.2c4.6 0 8.4 3.5 9.3 8-2.6.9-6 1.4-9.3 1.4s-6.7-.5-9.3-1.4c.9-4.5 4.7-8 9.3-8z"
                            fill="#ec6347"
                          />
                          {/* 反光 */}
                          <ellipse cx="11.6" cy="16" rx="2.6" ry="1.7" fill="#fff" opacity="0.5" />
                        </svg>
                      )}
                    </button>
                    <select
                      className="mit-len"
                      value={[25, 50, 120].includes(settings.focusMinutes) ? settings.focusMinutes : 'custom'}
                      title="一段專注的長度——種樹模式下越久種出的樹越大棵"
                      onChange={(e) => {
                        if (e.target.value === 'custom') {
                          const n = Number(prompt('自訂專注分鐘數（1–240）', String(settings.focusMinutes)))
                          if (n >= 1 && n <= 240) onSettingsChange({ ...settings, focusMinutes: Math.round(n) })
                        } else {
                          onSettingsChange({ ...settings, focusMinutes: Number(e.target.value) })
                        }
                      }}
                    >
                      {[25, 50, 120].map((m) => (
                        <option key={m} value={m}>
                          {m} 分{settings.focusStyle === 'tree' ? ` · ${TIER_NAME[treeTier(m)]}` : ''}
                        </option>
                      ))}
                      {![25, 50, 120].includes(settings.focusMinutes) && (
                        <option value={settings.focusMinutes}>
                          {settings.focusMinutes} 分
                          {settings.focusStyle === 'tree' ? ` · ${TIER_NAME[treeTier(settings.focusMinutes)]}` : ''}（自訂）
                        </option>
                      )}
                      <option value="custom">自訂…</option>
                    </select>
                    <span className="mit-focus-sub">
                      {settings.focusStyle === 'tree'
                        ? `澆一段水，結束長一棵樹${t.target ? `・目標 ${t.target} 棵` : ''}`
                        : `結束自動刻一筆${t.target ? `・目標 ${t.target}` : ''}`}
                    </span>
                  </div>
                )}
              </span>
            ))}
            </div>

            {settings.eveningQs.map((q, i) => (
              <span key={`e${i}`}>
                <div className="label">{q}</div>
                <ReflectField
                  text={entry.answers[`e${i}`] ?? ''}
                  onText={(v) => setAnswer(`e${i}`, v)}
                  placeholder={i === 0 ? '今天最棒的時刻⋯' : ''}
                  ink={entry.inkAnswers?.[`e${i}`]}
                  onEdit={() => openInkFor(`q:e${i}`)}
                  onClearInk={() => deleteInk(`q:e${i}`)}
                />
              </span>
            ))}

            <div className="ink-note">
              <div className="label">
                手寫便箋{' '}
                <span className="hint">
                  {inkNative ? '用 Apple Pencil 在這寫字、塗鴉' : '手指／滑鼠／觸控筆都能寫'}
                </span>
              </div>
              <button className="ink-pad" onClick={() => openInkFor('note')}>
                {entry.ink?.png ? (
                  <img src={`data:image/png;base64,${entry.ink.png}`} alt="手寫便箋" />
                ) : (
                  <span className="ink-empty">✍️ 點一下開始手寫</span>
                )}
              </button>
              {entry.ink && <button className="link-btn" onClick={() => confirm('移除這張手寫便箋？') && deleteInk('note')}>移除手寫</button>}
              {Object.entries(entry.inkAnswers ?? {}).filter(([id]) => id.startsWith('copy:')).map(([id, drawing]) =>
                drawing && <div key={id}>
                  <button className="ink-pad" onClick={() => openInkFor('q:' + id)}>
                    <img src={`data:image/png;base64,${drawing.png}`} alt="另存的手寫" />
                  </button>
                  <button className="link-btn" onClick={() => confirm('移除這張另存的手寫？') && deleteInk('q:' + id)}>移除手寫</button>
                </div>
              )}
            </div>

            <div className="eval-bar">
              <div className="eval-row habits-row">
                <span className="eval-label">習慣</span>
                {settings.habits.map((h) => (
                  <button
                    key={h}
                    className={`habit-chip ${entry.habitsDone[h] ? 'on' : ''}`}
                    onClick={() =>
                      update((base) => ({ habitsDone: { ...base.habitsDone, [h]: !base.habitsDone[h] } }))
                    }
                  >
                    {entry.habitsDone[h] ? '✓ ' : ''}
                    {h}
                  </button>
                ))}
                {addingHabit ? (
                  <TextField
                    autoFocus
                    className="habit-add-input"
                    placeholder="習慣名稱，Enter 確認"
                    value={newHabit}
                    onValue={setNewHabit}
                    onKeyDown={(e) => e.key === 'Enter' && addHabit()}
                    onBlur={addHabit}
                  />
                ) : (
                  settings.habits.length < 8 && (
                    <button className="habit-chip ghost" onClick={() => setAddingHabit(true)}>
                      ＋ 新增
                    </button>
                  )
                )}
              </div>
              <div className="eval-row">
                <div className="eval-group" title="今日心情">
                  <span className="eval-label">心情</span>
                  {MOODS.map((m, i) => (
                    <button
                      key={i}
                      className={`mood-btn ${entry.mood === i + 1 ? 'on' : ''}`}
                      onClick={() => update((base) => ({ mood: base.mood === i + 1 ? null : i + 1 }))}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="eval-group" title="今天的生產力／滿意度 1-5 分">
                  <span className="eval-label">生產力</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      className={`score-btn ${entry.score === n ? 'on celebrate' : ''}`}
                      onClick={() => update((base) => ({ score: base.score === n ? null : n }))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="day-side">
            <MiniCal
              year={d.getFullYear()}
              month={d.getMonth() + 1}
              selectedDay={dateKey}
              onPick={onDateChange}
            />
            <button
              className="wk-grid-toggle day-tl-toggle"
              onClick={() => setShowTimeline((v) => !v)}
            >
              <span className="g-caret">{showTimeline ? '▾' : '▸'}</span>
              今日時間軸
              <span className="hint">{showTimeline ? '' : '點開排時間'}</span>
            </button>
            {showTimeline && (
              <Timeline
                blocks={entry.blocks}
                isToday={isToday}
                routines={settings.routines}
                onChange={(blocks) => update((base) => ({ blocks: rebaseItems(base.blocks, entry.blocks, blocks) }))}
                onRoutinesChange={(routines) => onSettingsChange({ ...settings, routines })}
                dropRef={dropRef}
              />
            )}
          </div>
        </div>
      </div>

      {inkTarget && inkTarget.date === dateKey && inkTarget.owner === inkOwner && (
        <InkCanvas
          initial={currentInk(inkTarget.key)?.fmt === 'web' ? currentInk(inkTarget.key)!.drawing : undefined}
          onCancel={() => setInkTarget(null)}
          onSave={async (png, drawing) => {
            const saved = await writeInk(inkTarget.key, png ? { png, drawing, fmt: 'web' } : null)
            if (saved) setInkTarget(null)
          }}
        />
      )}
    </div>
  )
}

// 反思欄位：可切「打字 / 手寫」
function ReflectField({
  text,
  onText,
  placeholder,
  ink,
  onEdit,
  onClearInk,
}: {
  text: string
  onText: (v: string) => void
  placeholder?: string
  ink?: { png: string }
  onEdit: () => void
  onClearInk: () => void
}) {
  return (
    <>
      <div className="reflect-row">
        <TextArea
          className="reflect-area"
          rows={1}
          value={text}
          onValue={onText}
          placeholder={placeholder}
        />
        <button
          className="reflect-mode"
          title={ink?.png ? '編輯手寫' : '加上手寫'}
          onClick={onEdit}
        >
          ✍️
        </button>
      </div>
      {ink?.png && (
        <div className="reflect-ink">
          <button className="ink-pad mini" onClick={onEdit} title="點一下編輯手寫">
            <img src={`data:image/png;base64,${ink.png}`} alt="手寫" />
          </button>
          <button
            className="reflect-mode"
            title="移除這題手寫"
            onClick={() => confirm('移除這題的手寫？（打字內容會保留）') && onClearInk()}
          >
            🗑
          </button>
        </div>
      )}
    </>
  )
}
