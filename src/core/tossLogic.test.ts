import { describe, expect, it } from 'vitest'
import { createTossGate, fanFor, fillSlots, levelProblems, pickSlot, slotAngles, unlockedAt } from './tossLogic'
import { DEFAULT_TOSS, TOSS_ITEMS, TOSS_SLOTS } from '@/data/tossItems'
import { AVATAR_ACCS, AVATAR_FILLS, AVATAR_SHAPES, AVATAR_TONES, TITLES } from '@/data/profile'

const N = TOSS_SLOTS + 1

describe('放射狀選單的方向', () => {
  it('不貼邊＝整圈；最後一格（查看個人資料）朝正下方', () => {
    const fan = fanFor(500, 300, 1000, 600, 120)
    expect(fan.sweep).toBe(360)
    const a = slotAngles(fan, N)
    expect(a[N - 1]).toBe(90)
    expect(new Set(a.map(Math.round)).size).toBe(N)
  })
  it('貼右邊往左下、貼左邊往右下、貼上面往下、貼下面往上', () => {
    expect(fanFor(980, 300, 1000, 600, 120)).toEqual({ center: 135, sweep: 180 })
    expect(fanFor(20, 300, 1000, 600, 120)).toEqual({ center: 45, sweep: 180 })
    expect(fanFor(500, 20, 1000, 600, 120)).toEqual({ center: 90, sweep: 180 })
    expect(fanFor(500, 590, 1000, 600, 120)).toEqual({ center: 270, sweep: 180 })
  })
  it('半圓的每一格都在扇形裡、順序固定（順時針）', () => {
    const fan = fanFor(980, 300, 1000, 600, 120)
    const a = slotAngles(fan, N)
    for (const t of a) {
      const d = Math.abs(((t - fan.center + 540) % 360) - 180)
      expect(d).toBeLessThan(90)
    }
    // 順時針一格一格往後
    for (let i = 1; i < N; i++) expect(((a[i] - a[i - 1] + 360) % 360)).toBeCloseTo(180 / N)
  })
  it('手指方向對到格子；中央、太遠、扇形外面', () => {
    const fan = fanFor(980, 300, 1000, 600, 120)
    const a = slotAngles(fan, N)
    a.forEach((t, i) => {
      const r = 70
      const p = pickSlot(Math.cos((t * Math.PI) / 180) * r, Math.sin((t * Math.PI) / 180) * r, a, fan, 24, 160)
      expect(p).toBe(i)
    })
    expect(pickSlot(5, 5, a, fan, 24, 160)).toBe('center')
    expect(pickSlot(300, 0, a, fan, 24, 160)).toBe('cancel')
    // 往右上（扇形外面）
    expect(pickSlot(60, -60, a, fan, 24, 160)).toBe('cancel')
  })
})

describe('冷卻與每局上限', () => {
  it('3 秒內不能再丟、一局最多 10 次', () => {
    const g = createTossGate(3000, 10)
    expect(g.use(0)).toBe(true)
    expect(g.check(2999)).toBe('cooldown')
    expect(g.use(2999)).toBe(false)
    expect(g.use(3000)).toBe(true)
    for (let i = 2; i < 10; i++) expect(g.use(i * 3000)).toBe(true)
    expect(g.used).toBe(10)
    expect(g.check(1e9)).toBe('limit')
    g.reset()
    expect(g.check(0)).toBe('ok')
  })
})

describe('道具解鎖等級', () => {
  const taken = [
    ...AVATAR_SHAPES,
    ...AVATAR_TONES,
    ...AVATAR_FILLS,
    ...AVATAR_ACCS,
  ].map((a) => a.level)
    .concat(TITLES.flatMap((t) => (t.rule.kind === 'level' ? [t.rule.n] : [])))
    .filter((n) => n > 1)
  it('每一級最多一個、不跟頭像零件與等級稱號撞', () => {
    expect(levelProblems(TOSS_ITEMS, taken)).toEqual([])
  })
  it('檢查真的抓得到撞級', () => {
    const bad = [...TOSS_ITEMS, { id: 'x', kind: 'fruit' as const, level: 5, fx: 'splat' as const, mood: 'shock' as const }, { id: 'y', kind: 'fruit' as const, level: 13, fx: 'splat' as const, mood: 'shock' as const }]
    expect(levelProblems(bad, taken).length).toBe(2)
  })
  it('水果、友善各 15 個，都在 100 級以內解鎖；開局 2～3 個（有番茄）、99 級是金番茄', () => {
    expect(TOSS_ITEMS.filter((t) => t.kind === 'fruit').length).toBe(15)
    expect(TOSS_ITEMS.filter((t) => t.kind === 'friendly').length).toBe(15)
    expect(Math.max(...TOSS_ITEMS.map((t) => t.level))).toBeLessThanOrEqual(100)
    const free = unlockedAt(1)
    expect(free.length).toBeGreaterThanOrEqual(2)
    expect(free.length).toBeLessThanOrEqual(3)
    expect(free).toContain(DEFAULT_TOSS)
    expect(TOSS_ITEMS.find((t) => t.level === 99)?.id).toBe('goldtomato')
    expect(new Set(TOSS_ITEMS.map((t) => t.id)).size).toBe(TOSS_ITEMS.length)
  })
})

describe('快捷格道具', () => {
  it('空格補上新解鎖的，原本排好的不動', () => {
    expect(fillSlots([null, null, null, null, null], ['tomato', 'heart'], 5)).toEqual(['tomato', 'heart', null, null, null])
    expect(fillSlots(['heart', null, 'tomato', null, null], ['tomato', 'heart', 'star', 'banana'], 5)).toEqual(['heart', 'star', 'tomato', 'banana', null])
  })
  it('沒解鎖、不認得、重複的清掉', () => {
    expect(fillSlots(['cake', 'tomato', 'tomato', 'zzz'], ['tomato', 'heart'], 5)).toEqual(['heart', 'tomato', null, null, null])
  })
})
