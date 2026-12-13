import { beforeEach, describe, expect, it } from 'vitest'
import { backTier, costOf, equipBack, equippedBack, gacha, gachaLeft, prizePool, pull, resetGacha, tossTier } from './gacha'
import { pickPrize, rollShiny, upgradeTo } from './gachaLogic'
import { hasPart, resetProfile } from './profile'
import { CARD_BACKS, GACHA_COST, GACHA_MAX_TIER, GACHA_PICK_COST } from '@/data/gacha'
import { TOSS_ITEMS } from '@/data/tossItems'

describe('轉蛋（v1.1.12）', () => {
  beforeEach(() => {
    resetProfile()
    resetGacha()
  })

  it('純邏輯：沒抽滿的每一樣機率一樣、閃亮多升一級、不超過最高', () => {
    const pool = [
      { cat: 'toss' as const, id: 'a', tier: 3, max: 3 },
      { cat: 'toss' as const, id: 'b', tier: 1, max: 3 },
      { cat: 'back' as const, id: 'c', tier: 0, max: 2 },
    ]
    expect(pickPrize(pool, 0)?.id).toBe('b')
    expect(pickPrize(pool, 0.99)?.id).toBe('c')
    expect(pickPrize([pool[0]], 0.5)).toBeNull()
    expect(upgradeTo(0, 3, false)).toBe(1)
    expect(upgradeTo(1, 3, true)).toBe(3)
    expect(upgradeTo(1, 2, true)).toBe(2)
    expect(rollShiny(1, 0)).toBe(false)
    expect(rollShiny(3, 0.05)).toBe(true)
    expect(rollShiny(3, 0.2)).toBe(false)
  })

  it('一抽 4 點、指定類別 5 點，抽到才扣', () => {
    expect(costOf()).toBe(GACHA_COST)
    expect(costOf('back')).toBe(GACHA_PICK_COST)
    gacha.points = 3
    expect(pull()).toBeNull()
    expect(gacha.points).toBe(3)
    gacha.points = 9
    const r = pull('back', () => 0.5)!
    expect(r.cat).toBe('back')
    expect(gacha.points).toBe(4)
    expect(backTier(r.id)).toBe(r.to)
  })

  it('道具抽到重複就升級，三級抽滿就不會再抽到', () => {
    gacha.points = 1000
    const rand = () => 0.5
    const ids = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const r = pull('toss', rand)
      if (!r) break
      expect(r.to).toBe(r.from + 1)
      ids.add(r.id)
    }
    expect(gachaLeft('toss')).toBe(false)
    for (const t of TOSS_ITEMS) expect(tossTier(t.id)).toBe(GACHA_MAX_TIER.toss)
    expect(pull('toss')).toBeNull()
    expect(prizePool('toss')).toEqual([])
  })

  it('10% 閃亮：沒有的直接到 2 級（道具），牌背直接滿', () => {
    gacha.points = 100
    const seq = [0, 0.01] // 挑第一個、閃亮
    let k = 0
    const r = pull('back', () => seq[k++ % 2])!
    expect(r.shiny).toBe(true)
    expect(r.from).toBe(0)
    expect(r.to).toBe(2)
  })

  it('頭像零件抽到就有、只有一級', () => {
    gacha.points = 100
    const r = pull('avatar', () => 0)!
    expect(r.cat).toBe('avatar')
    const [part, value] = r.id.split(':')
    expect(hasPart(part as 'tone', value)).toBe(true)
    expect(r.to).toBe(1)
  })

  it('牌背：預設那張一開始就有；選裝哪一級，不能超過有的等級', () => {
    expect(equippedBack.value).toEqual({ id: 'classic', tier: 1 })
    expect(prizePool('back').length).toBe(CARD_BACKS.length - 1)
    gacha.backs.pinwheel = 2
    equipBack('pinwheel', 1)
    expect(equippedBack.value).toEqual({ id: 'pinwheel', tier: 1 })
    equipBack('pinwheel', 5)
    expect(equippedBack.value.tier).toBe(2)
    equipBack('night')
    expect(equippedBack.value.id).toBe('pinwheel')
  })
})
