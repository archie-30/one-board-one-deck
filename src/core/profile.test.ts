import { beforeEach, describe, expect, it } from 'vitest'
import { accsOf, wearAcc, gainXp, hasPart, ownPart, partPool, setLook, hasTitle, isFresh, seeTitle, levelOf, levelProgress, levelStart, profile, resetProfile, saveProfile, unlockQueue } from './profile'
import { XP_GAME_CAP } from '@/data/profile'

describe('個人資料：經驗值與稱號', () => {
  beforeEach(() => resetProfile())

  it('一開始有 3 個免費稱號、Lv 1', () => {
    expect(profile.titles).toEqual(['rookie', 'passby', 'messy'])
    expect(profile.equipped).toEqual(['rookie'])
    expect(levelOf(profile.xp)).toBe(1)
  })

  it('分段升級：Lv 19 以前每級 200、Lv 20～49 每級 250、Lv 50 以上 300，最多 100 級', () => {
    expect(levelOf(199)).toBe(1)
    expect(levelOf(200)).toBe(2)
    expect(levelStart(20)).toBe(3800)
    expect(levelOf(3799)).toBe(19)
    expect(levelOf(3800)).toBe(20)
    expect(levelProgress(3800)).toEqual({ into: 0, need: 250 })
    expect(levelStart(50)).toBe(11300)
    expect(levelOf(11299)).toBe(49)
    expect(levelOf(11300)).toBe(50)
    expect(levelProgress(11300 + 299)).toEqual({ into: 299, need: 300 })
    expect(levelOf(levelStart(100))).toBe(100)
    expect(levelOf(levelStart(151) + 1)).toBe(100)
    expect(levelProgress(levelStart(100) + 50)).toEqual({ into: 300, need: 300 })
    for (let lv = 1; lv <= 100; lv++) expect(levelOf(levelStart(lv))).toBe(lv)
  })

  it('贏 > 和 > 輸；輸得越接近拿越多；一局不超過上限', () => {
    const w = gainXp('gomoku', 'mid', 'w', 0.5)
    const d = gainXp('gomoku', 'mid', 'd', 0.5)
    const lClose = gainXp('gomoku', 'mid', 'l', 1)
    const lFar = gainXp('gomoku', 'mid', 'l', 0)
    expect(w).toBeGreaterThan(d)
    expect(d).toBeGreaterThan(lFar)
    expect(lClose).toBeGreaterThan(lFar)
    expect(gainXp('gomoku', 'master', 'w', 1)).toBeLessThanOrEqual(XP_GAME_CAP)
    expect(gainXp('gomoku', 'mid', 'w', Number.NaN)).toBeGreaterThan(0)
  })

  it('電腦越強拿越多', () => {
    expect(gainXp('chess', 'master', 'w', 0.3)).toBeGreaterThan(gainXp('chess', 'low', 'w', 0.3))
  })

  it('贏 5 場才解鎖第一個稱號並排進解鎖彈窗；最難難度要贏 3 場', () => {
    unlockQueue.splice(0)
    for (let i = 0; i < 4; i++) gainXp('sevens', 'easy', 'w')
    expect(hasTitle('sevensA')).toBe(false)
    gainXp('sevens', 'easy', 'w')
    expect(hasTitle('sevensA')).toBe(true)
    expect(unlockQueue.at(-1)!.items).toContainEqual({ kind: 'title', id: 'sevensA' })
    // 剛解鎖的稱號標 NEW，看過就拿掉
    expect(isFresh('sevensA')).toBe(true)
    seeTitle('sevensA')
    expect(isFresh('sevensA')).toBe(false)
    gainXp('sevens', 'high', 'w')
    gainXp('sevens', 'high', 'w')
    expect(hasTitle('sevensTop')).toBe(false)
    gainXp('sevens', 'high', 'w')
    expect(hasTitle('sevensTop')).toBe(true)
  })

  it('新玩法：玩滿 100 場（輸贏都算）拿「玩滿」稱號；八種新玩法都贏過拿「八面玲瓏」', () => {
    for (let i = 0; i < 99; i++) gainXp('dots', 'mid', 'l', 0)
    expect(hasTitle('dotsP')).toBe(false)
    gainXp('dots', 'mid', 'l', 0)
    expect(hasTitle('dotsP')).toBe(true)
    const news = ['ninetynine', 'spider', 'freecell', 'banqi', 'checkers', 'starcheckers', 'quoridor']
    for (const id of news) gainXp(id, 'mid', 'w')
    expect(hasTitle('allNew')).toBe(false)
    gainXp('dots', 'mid', 'w')
    expect(hasTitle('allNew')).toBe(true)
  })

  it('儲存：最多裝 2 個稱號，沒解鎖的、沒解鎖的頭像零件都不採用', () => {
    saveProfile({ name: '  小明  ', equipped: ['rookie', 'passby', 'messy'], look: { shape: 'drop', tone: 'red', fill: 'dots', acc: 'crown' } })
    expect(profile.name).toBe('小明')
    expect(profile.equipped).toEqual(['rookie', 'passby'])
    expect(profile.look).toEqual({ shape: 'circle', tone: 'red', fill: 'solid', acc: 'none' })
    saveProfile({ name: '', equipped: ['lv100'], look: profile.look })
    expect(profile.equipped).toEqual([])
  })

  it('升級不再解鎖頭像零件（v1.1.12 改成轉蛋抽）', () => {
    unlockQueue.splice(0)
    profile.xp = levelStart(3) - 1
    gainXp('go', 'low', 'l', 0)
    const items = unlockQueue.flatMap((u) => u.items)
    expect(items).toContainEqual({ kind: 'level', level: 3 })
    expect(items.some((i) => i.kind === 'avatar')).toBe(false)
    expect(hasPart('tone', 'blue')).toBe(false)
  })

  it('頭像零件：一開始的免費、抽到才有；沒有的零件不能穿', () => {
    expect(hasPart('shape', 'circle')).toBe(true)
    expect(partPool()).toContain('tone:blue')
    setLook({ shape: 'circle', tone: 'blue', fill: 'solid' })
    expect(profile.look.tone).toBe('ink')
    ownPart('tone:blue')
    expect(hasPart('tone', 'blue')).toBe(true)
    expect(partPool()).not.toContain('tone:blue')
    setLook({ shape: 'circle', tone: 'blue', fill: 'solid' })
    expect(profile.look.tone).toBe('blue')
  })

  it('格式化：經驗、稱號歸零，名字留著', () => {
    profile.name = '小明'
    gainXp('go', 'low', 'w')
    resetProfile()
    expect(profile.xp).toBe(0)
    expect(profile.name).toBe('小明')
    expect(profile.titles.length).toBe(3)
  })
})

describe('頭像飾品：最多戴兩個（v1.2.9）', () => {
  const base = { shape: 'circle', tone: 'ink', fill: 'solid', acc: 'none' } as const
  it('不同位置可以一起戴；同位置換掉；再點一次拿下；「不戴」全部拿下', () => {
    let l = wearAcc({ ...base }, 'glasses')
    l = wearAcc(l, 'crown')
    expect(accsOf(l)).toEqual(['glasses', 'crown'])
    l = wearAcc(l, 'cap')
    expect(accsOf(l)).toEqual(['glasses', 'cap'])
    l = wearAcc(l, 'glasses')
    expect(accsOf(l)).toEqual(['cap'])
    expect(l.acc2).toBeUndefined()
    l = wearAcc(wearAcc(l, 'mustache'), 'none')
    expect(accsOf(l)).toEqual([])
    expect(l.acc).toBe('none')
  })
  it('已經兩個時戴第三個（不同位置）換掉比較早戴的', () => {
    const l = wearAcc(wearAcc(wearAcc({ ...base }, 'blush'), 'glasses'), 'crown')
    expect(accsOf(l)).toEqual(['glasses', 'crown'])
  })
  it('存著還沒抽到的飾品會被拿掉，另一個留著', () => {
    ownPart('acc:glasses')
    setLook({ ...base, acc: 'tophat', acc2: 'glasses' })
    expect(accsOf(profile.look)).toEqual(['glasses'])
  })
})
