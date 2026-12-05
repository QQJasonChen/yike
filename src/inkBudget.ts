import type { DayEntry } from './types'

type Ink = NonNullable<DayEntry['ink']>
const exceedsBudget = (day: DayEntry) => new TextEncoder().encode(JSON.stringify(day)).length > 400 * 1024
const incompatible = Symbol('incompatible editor')
const tooLarge = Symbol('day exceeds ink budget')

async function smallerPreview(png: string, scale: number): Promise<string> {
  const img = new Image()
  img.src = `data:image/png;base64,${png}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('無法縮小手寫預覽')
  context.drawImage(img, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/png')
  if (!url.startsWith('data:image/png;base64,') || !url.split(',')[1]) throw new Error('無法產生手寫預覽')
  return url.split(',')[1]
}

// The edit callback gets the latest date (including unsaved text) at each
// attempt. A rejected candidate never reaches storage or replaces old ink.
export async function saveBudgetedInk(
  key: string, ink: Ink | null, edit: (change: (day: DayEntry) => DayEntry) => boolean,
  resize = smallerPreview,
): Promise<boolean> {
  if (!ink?.png || !ink.drawing) return false
  for (const scale of [1, 0.5, 0.25]) {
    let candidate = ink
    if (scale < 1) {
      try { candidate = { ...ink, png: await resize(ink.png, scale) } }
      catch { return false }
    }
    try {
      return edit(day => {
        // Recheck the latest stored format in case another device changed it.
        const old = key === 'note' ? day.ink : day.inkAnswers?.[key.slice(2)]
        if (old && old.fmt !== ink.fmt) throw incompatible
        const next = { ...day }
        if (key === 'note') next.ink = candidate
        else {
          next.inkAnswers = { ...day.inkAnswers }
          next.inkAnswers[key.slice(2)] = candidate
        }
        if (exceedsBudget(next)) throw tooLarge
        return next
      })
    } catch (e) {
      if (e === incompatible) return false
      if (e !== tooLarge) throw e
    }
  }
  return false
}

export function removeInk(day: DayEntry, key: string): DayEntry {
  if (key === 'note') return { ...day, ink: undefined }
  const answers = { ...day.inkAnswers }
  delete answers[key.slice(2)]
  return { ...day, inkAnswers: answers }
}
