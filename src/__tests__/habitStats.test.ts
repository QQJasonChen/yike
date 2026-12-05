import { beforeEach, describe, expect, it } from 'vitest'
import { addDays, habitStats, saveDay } from '../storage'
import { emptyDay } from '../types'

describe('habitStats', () => {
  const TODAY = '2026-12-05'

  beforeEach(() => {
    localStorage.clear()
  })

  it('計算累積完成次數', () => {
    // 建立 5 天的記錄，其中 3 天完成了「運動」
    for (let i = 0; i < 5; i++) {
      const day = emptyDay()
      if (i === 1 || i === 2 || i === 4) {
        day.habitsDone['運動'] = true
      }
      saveDay(addDays(TODAY, -5 + i), day)
    }

    const stats = habitStats('運動', TODAY)
    expect(stats.totalCount).toBe(3)
  })

  it('計算目前連續天數（從今天開始）', () => {
    // 今天和昨天都完成，前天沒有
    const day1 = emptyDay()
    day1.habitsDone['閱讀'] = true
    saveDay(addDays(TODAY, -2), day1)

    const day2 = emptyDay()
    day2.habitsDone['閱讀'] = true
    saveDay(addDays(TODAY, -1), day2)

    const day3 = emptyDay()
    day3.habitsDone['閱讀'] = true
    saveDay(TODAY, day3)

    const stats = habitStats('閱讀', TODAY)
    expect(stats.currentStreak).toBe(3)
  })

  it('計算目前連續天數（今天未完成，從昨天開始）', () => {
    // 昨天和前天都完成，今天未完成
    const day1 = emptyDay()
    day1.habitsDone['冥想'] = true
    saveDay(addDays(TODAY, -2), day1)

    const day2 = emptyDay()
    day2.habitsDone['冥想'] = true
    saveDay(addDays(TODAY, -1), day2)

    const day3 = emptyDay()
    day3.habitsDone['冥想'] = false
    saveDay(TODAY, day3)

    const stats = habitStats('冥想', TODAY)
    expect(stats.currentStreak).toBe(2)
  })

  it('計算最佳連續天數', () => {
    // 建立間斷的記錄：連續3天、中斷、連續5天、中斷、連續2天
    const pattern = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1]
    for (let i = 0; i < pattern.length; i++) {
      const day = emptyDay()
      day.habitsDone['寫作'] = pattern[i] === 1
      saveDay(addDays(TODAY, -pattern.length + i), day)
    }

    const stats = habitStats('寫作', TODAY)
    expect(stats.bestStreak).toBe(5)
  })

  it('沒有任何記錄時返回全部為 0', () => {
    const stats = habitStats('不存在的習慣', TODAY)
    expect(stats.totalCount).toBe(0)
    expect(stats.currentStreak).toBe(0)
    expect(stats.bestStreak).toBe(0)
  })

  it('只有今天一天記錄', () => {
    const day = emptyDay()
    day.habitsDone['早起'] = true
    saveDay(TODAY, day)

    const stats = habitStats('早起', TODAY)
    expect(stats.totalCount).toBe(1)
    expect(stats.currentStreak).toBe(1)
    expect(stats.bestStreak).toBe(1)
  })

  it('連續記錄中斷後重新開始', () => {
    // 5天前到3天前：連續3天
    // 2天前：中斷
    // 昨天和今天：連續2天（目前連續）
    const day1 = emptyDay()
    day1.habitsDone['健身'] = true
    saveDay(addDays(TODAY, -5), day1)

    const day2 = emptyDay()
    day2.habitsDone['健身'] = true
    saveDay(addDays(TODAY, -4), day2)

    const day3 = emptyDay()
    day3.habitsDone['健身'] = true
    saveDay(addDays(TODAY, -3), day3)

    // 2天前中斷
    const day4 = emptyDay()
    day4.habitsDone['健身'] = false
    saveDay(addDays(TODAY, -2), day4)

    // 昨天和今天重新開始
    const day5 = emptyDay()
    day5.habitsDone['健身'] = true
    saveDay(addDays(TODAY, -1), day5)

    const day6 = emptyDay()
    day6.habitsDone['健身'] = true
    saveDay(TODAY, day6)

    const stats = habitStats('健身', TODAY)
    expect(stats.totalCount).toBe(5) // 總共完成 5 次
    expect(stats.currentStreak).toBe(2) // 目前連續 2 天
    expect(stats.bestStreak).toBe(3) // 最佳連續 3 天
  })
})
