// 手寫便箋 JS 橋接：對應原生 InkPlugin（iPad PencilKit）。
// 非 iPad / 非原生一律 no-op，桌機/手機零影響。
import { Capacitor, registerPlugin } from '@capacitor/core'

interface InkNative {
  available(): Promise<{ available: boolean }>
  finish(opts: { session: string }): Promise<void>
  edit(opts: { drawing?: string; session: string }): Promise<{ png?: string; drawing?: string; cancelled?: boolean }>
}

const native = registerPlugin<InkNative>('Ink')

let cached: boolean | null = null

export const ink = {
  /** 只有 iPad 原生 app 有手寫；其他一律 false */
  async available(): Promise<boolean> {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios') return false
    if (cached !== null) return cached
    try {
      cached = (await native.available()).available
    } catch {
      cached = false
    }
    return cached
  },

  async editAndSave(
    drawing: string | undefined,
    save: (ink: { png: string; drawing: string }) => Promise<boolean>,
  ): Promise<void> {
    const session = crypto.randomUUID()
    for (;;) {
      const result = await native.edit({ drawing, session })
      if (result.cancelled) return
      let accepted = false
      if (result.png && result.drawing) {
        try { accepted = await save({ png: result.png, drawing: result.drawing }) }
        catch { /* Reattach to the same canvas so the user can revise or cancel. */ }
      }
      if (accepted) {
        await native.finish({ session })
        return
      }
      drawing = undefined
    }
  },
}
