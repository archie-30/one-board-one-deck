import { beforeEach, describe, expect, it } from 'vitest'
import { DAILY_GOAL, daily, dailyPoints, dailyResult, dailyXp, resetDaily } from './daily'
import { profile, resetProfile } from './profile'
import { recordResult } from './settings'

describe('每日任務', () => {
  beforeEach(() => {
    resetDaily()
    resetProfile()
  })
  it('只算贏（單人玩法過關也算），輸、和不算，最多算到目標', () => {
    dailyResult('w')
    dailyResult('l')
    dailyResult('d')
    expect(daily.wins).toBe(1)
    for (let i = 0; i < 10; i++) dailyResult('w')
    expect(daily.wins).toBe(DAILY_GOAL)
  })
  it('剛好完成那一場回傳 true，之後不再給', () => {
    const done = Array.from({ length: DAILY_GOAL + 2 }, () => dailyResult('w'))
    expect(done.filter(Boolean).length).toBe(1)
    expect(done[DAILY_GOAL - 1]).toBe(true)
  })
  it('完成那一局多給經驗', () => {
    for (let i = 0; i < DAILY_GOAL - 1; i++) recordResult('solitaire', 'hard', 'w', 0.5)
    const before = profile.xp
    recordResult('solitaire', 'hard', 'w', 0.5)
    const last = profile.xp - before
    const before2 = profile.xp
    recordResult('solitaire', 'hard', 'w', 0.5)
    expect(last - (profile.xp - before2)).toBe(dailyXp())
  })
  it('中等以上贏 2 場或挑戰贏 1 場；低、簡單不算', () => {
    expect(DAILY_GOAL).toBe(2)
    expect(dailyResult('w', 'low')).toBe(false)
    expect(dailyResult('w', 'easy')).toBe(false)
    expect(daily.wins).toBe(0)
    expect(dailyResult('w', 'master')).toBe(true)
    resetDaily()
    expect(dailyResult('w', 'mid')).toBe(false)
    expect(dailyResult('w', 'high')).toBe(true)
    resetDaily()
    expect(dailyResult('w', 'mid')).toBe(false)
    expect(dailyResult('l', 'master')).toBe(false)
    expect(dailyResult('w', 'master')).toBe(true)
    expect(daily.wins).toBe(DAILY_GOAL)
    expect([dailyPoints('normal'), dailyPoints('hard'), dailyPoints('all')]).toEqual([1, 1, 1])
  })
  it('週六日獎勵 150，平日 100', () => {
    expect(dailyXp(new Date(2026, 11, 5))).toBe(150) // 週六
    expect(dailyXp(new Date(2026, 11, 6))).toBe(150) // 週日
    expect(dailyXp(new Date(2026, 11, 7))).toBe(100) // 週一
    expect(dailyXp(new Date(2026, 11, 4))).toBe(100) // 週五
  })
  it('換日歸零', () => {
    dailyResult('w')
    daily.day = '2000-01-01'
    dailyResult('l')
    expect(daily.wins).toBe(0)
  })
})
