import { beforeEach, describe, expect, it } from 'vitest'
import { DAILY_GOAL, DAILY_XP, daily, dailyResult, resetDaily } from './daily'
import { profile, resetProfile } from './profile'
import { recordResult } from './settings'

describe('每日任務', () => {
  beforeEach(() => {
    resetDaily()
    resetProfile()
  })
  it('只算贏（單人玩法過關也算），輸、和不算，最多算到 5 場', () => {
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
    for (let i = 0; i < DAILY_GOAL - 1; i++) recordResult('solitaire', 'easy', 'w', 0.5)
    const before = profile.xp
    recordResult('solitaire', 'easy', 'w', 0.5)
    const last = profile.xp - before
    const before2 = profile.xp
    recordResult('solitaire', 'easy', 'w', 0.5)
    expect(last - (profile.xp - before2)).toBe(DAILY_XP)
  })
  it('換日歸零', () => {
    dailyResult('w')
    daily.day = '2000-01-01'
    dailyResult('l')
    expect(daily.wins).toBe(0)
  })
})
