import { beforeEach, describe, expect, it } from 'vitest'
import { DAILY_GOAL, daily, dailyPoints, dailyResult, dailyXp, resetDaily, resultPoints, soloPoints } from './daily'
import { lastGain, profile, resetProfile } from './profile'
import { recordResult } from './settings'
import { gacha, resetGacha } from './gacha'
import { DAILY_GACHA } from '@/data/profile'

describe('每日任務', () => {
  beforeEach(() => {
    resetDaily()
    resetProfile()
  })
  it('只算贏（單人玩法過關也算），輸、和不算，最多算到目標', () => {
    dailyResult(resultPoints('w', 'easy'))
    dailyResult(resultPoints('l', 'easy'))
    dailyResult(resultPoints('d', 'easy'))
    expect(daily.wins).toBe(1)
    for (let i = 0; i < 10; i++) dailyResult(resultPoints('w', 'easy'))
    expect(daily.wins).toBe(DAILY_GOAL)
  })
  it('剛好完成那一場回傳 true，之後不再給', () => {
    const done = Array.from({ length: DAILY_GOAL + 2 }, () => dailyResult(resultPoints('w', 'easy')))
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
    expect(last - (profile.xp - before2)).toBe(dailyXp())
  })
  it('完成那一局另外送轉蛋點數（跟贏一場簡單一樣）', () => {
    expect(DAILY_GACHA).toBe(dailyPoints('easy'))
    for (let i = 0; i < DAILY_GOAL - 1; i++) recordResult('bigtwo', 'low', 'w', 0.5)
    const p0 = gacha.points
    recordResult('bigtwo', 'low', 'w', 0.5) // 這場剛好完成
    expect(gacha.points - p0).toBe(1 + DAILY_GACHA)
    const p1 = gacha.points
    recordResult('bigtwo', 'low', 'w', 0.5) // 之後只拿這局的
    expect(gacha.points - p1).toBe(1)
  })
  it('連輸兩場送 1 點鼓勵（和局不中斷、贏了重算；接龍類、孔明棋不算）', () => {
    resetGacha()
    recordResult('gomoku', 'mid', 'l')
    expect(gacha.points).toBe(0)
    recordResult('gomoku', 'mid', 'd')
    recordResult('chess', 'high', 'l')
    expect(gacha.points).toBe(1)
    expect(lastGain.pts).toBe(1)
    expect(lastGain.ptsCheer).toBe(1)
    recordResult('chess', 'high', 'l')
    recordResult('chess', 'low', 'w') // 贏一場重算（贏拿 1 點）
    expect(gacha.points).toBe(2)
    recordResult('chess', 'high', 'l')
    expect(gacha.points).toBe(2)
    recordResult('solitaire', 'easy', 'l')
    recordResult('pegs', 'all', 'l', 0.5, undefined, 20)
    expect(gacha.points).toBe(2)
    recordResult('bigtwo', 'mid', 'l', 0.5, 4)
    expect(gacha.points).toBe(3)
    expect(lastGain.pts).toBe(1)
  })
  it('每日積分：低／簡單 1 分、中以上 2 分、挑戰 3 分，拿滿 3 分完成', () => {
    expect(DAILY_GOAL).toBe(3)
    expect(dailyResult(resultPoints('w', 'low'))).toBe(false)
    expect(dailyResult(resultPoints('w', 'easy'))).toBe(false)
    expect(dailyResult(resultPoints('w', 'easy'))).toBe(true)
    resetDaily()
    expect(dailyResult(resultPoints('w', 'master'))).toBe(true)
    resetDaily()
    expect(dailyResult(resultPoints('w', 'mid'))).toBe(false)
    expect(dailyResult(resultPoints('l', 'master'))).toBe(false)
    expect(dailyResult(resultPoints('w', 'high'))).toBe(true)
    expect(daily.wins).toBe(DAILY_GOAL)
    resetDaily()
    expect(dailyResult(resultPoints('w', 'low'))).toBe(false)
    expect(dailyResult(resultPoints('w', 'mid'))).toBe(true)
    expect([dailyPoints('normal'), dailyPoints('hard'), dailyPoints('all')]).toEqual([2, 2, 2])
  })
  it('週六日獎勵 150，平日 100', () => {
    expect(dailyXp(new Date(2026, 11, 5))).toBe(150) // 週六
    expect(dailyXp(new Date(2026, 11, 6))).toBe(150) // 週日
    expect(dailyXp(new Date(2026, 11, 7))).toBe(100) // 週一
    expect(dailyXp(new Date(2026, 11, 4))).toBe(100) // 週五
  })
  it('換日歸零', () => {
    dailyResult(resultPoints('w'))
    daily.day = '2000-01-01'
    dailyResult(resultPoints('l'))
    expect(daily.wins).toBe(0)
  })
  it('撲克牌第 1 名（含並列）拿滿、第 2 名少 1 點、其他沒有', () => {
    expect(resultPoints('d', 'mid', 1)).toBe(2)
    expect(resultPoints('l', 'mid', 2)).toBe(1)
    expect(resultPoints('l', 'high', 2)).toBe(1)
    expect(resultPoints('l', 'low', 2)).toBe(0)
    expect(resultPoints('l', 'mid', 3)).toBe(0)
    expect(resultPoints('l', 'mid')).toBe(0)
    expect(resultPoints('w', 'master')).toBe(3)
  })
  it('單人玩法過關的點數', () => {
    expect(soloPoints('spider', 'easy', 'w')).toBe(1)
    expect(soloPoints('spider', 'normal', 'w')).toBe(2)
    expect(soloPoints('spider', 'hard', 'w')).toBe(3)
    expect(soloPoints('spider', 'hard', 'l')).toBe(0)
    expect(soloPoints('solitaire', 'easy', 'w')).toBe(1)
    expect(soloPoints('solitaire', 'hard', 'w')).toBe(2)
    expect(soloPoints('freecell', 'all', 'w')).toBe(2)
    expect(soloPoints('pyramid', 'easy', 'w')).toBe(1)
    expect(soloPoints('pyramid', 'hard', 'w')).toBe(2)
    expect(soloPoints('pegs', 'all', 'w', 1)).toBe(3)
    expect(soloPoints('pegs', 'all', 'l', 2)).toBe(2)
    expect(soloPoints('pegs', 'all', 'l', 4)).toBe(1)
    expect(soloPoints('pegs', 'all', 'l', 5)).toBe(0)
    expect(soloPoints('gomoku', 'mid', 'w')).toBeUndefined()
  })
})
