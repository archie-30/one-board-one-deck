import { describe, expect, it } from 'vitest'
import { cpuTier, planToss, temperOf, type CpuTossEvent } from './cpuTossLogic'
import { CPU_TOSS_POOLS } from '@/data/cpuToss'
import { tossItem } from '@/data/tossItems'
import { seedRng, nextRandom } from '@/engine/common/rng'

const rng = (seed: number) => {
  let s = seedRng(seed)
  return () => {
    const [v, n] = nextRandom(s)
    s = n
    return v
  }
}

describe('電腦丟道具（v1.1.12）', () => {
  it('每位電腦個性固定、彼此不一樣', () => {
    expect(temperOf(3)).toEqual(temperOf(3))
    const all = Array.from({ length: 30 }, (_, i) => temperOf(i))
    const chatty = new Set(all.map((t) => t.chatty.toFixed(2)))
    const kind = new Set(all.map((t) => t.kind.toFixed(2)))
    expect(chatty.size).toBeGreaterThan(15)
    expect(kind.size).toBeGreaterThan(15)
    for (const t of all) {
      expect(t.burst).toBeGreaterThanOrEqual(1)
      expect(t.cap).toBeGreaterThanOrEqual(4)
      for (const id of t.fav) expect(tossItem(id)).toBeTruthy()
    }
  })

  it('不是每次都丟、丟的東西會變、照情況挑', () => {
    const r = rng(7)
    const ev: CpuTossEvent = { kind: 'gloat' }
    let thrown = 0
    const items = new Set<string>()
    const t = temperOf(0)
    for (let i = 0; i < 400; i++) {
      const p = planToss(t, ev, r)
      if (!p) continue
      thrown++
      for (const id of p.items) {
        items.add(id)
        expect([...CPU_TOSS_POOLS.taunt, ...CPU_TOSS_POOLS.cheer]).toContain(id)
      }
      expect(p.tier).toBeGreaterThanOrEqual(1)
      expect(p.tier).toBeLessThanOrEqual(3)
      expect(p.items.length).toBeLessThanOrEqual(t.burst)
      expect(p.beats.length).toBe(p.items.length - 1)
    }
    expect(thrown).toBeGreaterThan(20)
    expect(thrown).toBeLessThan(380)
    expect(items.size).toBeGreaterThan(3)
  })

  it('好心的電腦比較常稱讚、壞心的比較常丟水果', () => {
    const all = Array.from({ length: 30 }, (_, i) => temperOf(i))
    const nice = all.reduce((a, b) => (b.kind > a.kind ? b : a))
    const mean = all.reduce((a, b) => (b.kind < a.kind ? b : a))
    const praise = (t: typeof nice) => {
      const r = rng(11)
      let n = 0
      for (let i = 0; i < 600; i++) {
        const p = planToss(t, { kind: 'upset' }, r)
        if (p && tossItem(p.items[0])!.kind === 'friendly') n++
      }
      return n
    }
    expect(praise(nice)).toBeGreaterThan(praise(mean))
  })

  it('被丟水果、丟越多越想回丟；送好東西多半回禮', () => {
    const t = temperOf(2)
    const r = rng(3)
    let one = 0
    let many = 0
    for (let i = 0; i < 500; i++) {
      if (planToss(t, { kind: 'hit', item: 'egg', friendly: false, count: 1 }, r)) one++
      if (planToss(t, { kind: 'hit', item: 'egg', friendly: false, count: 6 }, r)) many++
    }
    expect(many).toBeGreaterThan(one)
    for (let i = 0; i < 100; i++) {
      const p = planToss(t, { kind: 'hit', item: 'heart', friendly: true, count: 1 }, r)
      if (p) for (const id of p.items) expect(CPU_TOSS_POOLS.thanks).toContain(id as (typeof CPU_TOSS_POOLS.thanks)[number])
    }
  })

  it('照玩家的等級丟：多半一樣、有時好一級，偶爾才炫彩（v1.4.4）', () => {
    for (const id of [0, 7, 19]) {
      const t = temperOf(id)
      const count = (base: number) => {
        const n = [0, 0, 0, 0]
        for (let i = 0; i < 2000; i++) n[cpuTier(t, base, Math.random(), Math.random())]++
        return n
      }
      const low = count(1)
      expect(low[1]).toBeGreaterThan(1000)
      expect(low[3]).toBeGreaterThan(0)
      expect(low[3]).toBeLessThan(260)
      const mid = count(2)
      expect(mid[1]).toBe(0)
      expect(mid[2]).toBeGreaterThan(1000)
    }
  })
})
