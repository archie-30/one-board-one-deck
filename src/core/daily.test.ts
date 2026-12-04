import { beforeEach, describe, expect, it } from 'vitest'
import { DAILY_GOAL, daily, dailyResult, resetDaily } from './daily'

describe('每日任務', () => {
  beforeEach(() => resetDaily())
  it('贏對戰才算，單人玩法、輸、和不算，最多算到 5 場', () => {
    dailyResult('gomoku', 'w')
    dailyResult('bigtwo', 'l')
    dailyResult('chess', 'd')
    dailyResult('solitaire', 'w')
    dailyResult('pegs', 'w')
    expect(daily.wins).toBe(1)
    for (let i = 0; i < 10; i++) dailyResult('go', 'w')
    expect(daily.wins).toBe(DAILY_GOAL)
  })
  it('換日歸零', () => {
    dailyResult('gomoku', 'w')
    daily.day = '2000-01-01'
    dailyResult('gomoku', 'l')
    expect(daily.wins).toBe(0)
  })
})
