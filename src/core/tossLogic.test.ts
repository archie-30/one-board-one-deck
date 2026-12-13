import { describe, expect, it } from 'vitest'
import { createTossGate, fanFor, fillSlots, freeToss, gachaPick, gachaWeight, pickSlot, slotAngles } from './tossLogic'
import { DEFAULT_TOSS, TOSS_ITEMS, TOSS_SLOTS } from '@/data/tossItems'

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

describe('道具與轉蛋', () => {
  it('會散開的 20 個、友善 15 個；一開始有 2～3 個（有番茄）', () => {
    expect(TOSS_ITEMS.filter((t) => t.kind === 'fruit').length).toBe(20)
    expect(TOSS_ITEMS.filter((t) => t.kind === 'friendly').length).toBe(15)
    const free = freeToss()
    expect(free.length).toBeGreaterThanOrEqual(2)
    expect(free.length).toBeLessThanOrEqual(3)
    expect(free).toContain(DEFAULT_TOSS)
    expect(new Set(TOSS_ITEMS.map((t) => t.id)).size).toBe(TOSS_ITEMS.length)
  })
  it('每個都抽得到；每抽到一次乘 2/3，5 次之後不再出現', () => {
    const pulls: Record<string, number> = { [TOSS_ITEMS[0].id]: 1, [TOSS_ITEMS[1].id]: 2, [TOSS_ITEMS[2].id]: 5 }
    const count = new Map<string, number>()
    const N = 30000
    for (let i = 0; i < N; i++) {
      const id = gachaPick(pulls, (i + 0.5) / N, 2 / 3, 5)!
      count.set(id, (count.get(id) ?? 0) + 1)
    }
    expect(count.size).toBe(TOSS_ITEMS.length - 1)
    expect(count.has(TOSS_ITEMS[2].id)).toBe(false)
    const total = TOSS_ITEMS.length - 3 + 2 / 3 + 4 / 9
    expect(count.get(TOSS_ITEMS[0].id)! / N).toBeCloseTo(2 / 3 / total, 2)
    expect(count.get(TOSS_ITEMS[1].id)! / N).toBeCloseTo(4 / 9 / total, 2)
    expect(count.get(TOSS_ITEMS[20].id)! / N).toBeCloseTo(1 / total, 2)
    expect(gachaWeight(5, 2 / 3, 5)).toBe(0)
    expect(gachaPick({}, 0, 2 / 3, 5)).toBe(TOSS_ITEMS[0].id)
    expect(gachaPick({}, 1, 2 / 3, 5)).toBe(TOSS_ITEMS[TOSS_ITEMS.length - 1].id)
    const all = Object.fromEntries(TOSS_ITEMS.map((t) => [t.id, 5]))
    expect(gachaPick(all, 0.5, 2 / 3, 5)).toBeNull()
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
