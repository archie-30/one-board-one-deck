import { describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size
  },
}

describe('轉蛋舊存檔搬家（v1.1.12）', () => {
  it('道具照抽到次數變等級、等級解鎖過的頭像零件留著', async () => {
    localStorage.clear()
    localStorage.setItem('obod.gacha.v1', JSON.stringify({ points: 7, owned: ['tomato', 'heart', 'star', 'grapes', 'egg'], pulls: { grapes: 1, egg: 4, tomato: 1 }, granted: true }))
    localStorage.setItem('obod.profile.v1', JSON.stringify({ name: 'A', xp: 1200, xpv: 3, titles: [], equipped: [], look: { shape: 'circle', tone: 'blue', fill: 'solid' } }))
    vi.resetModules()
    const g = await import('./gacha')
    const p = await import('./profile')
    expect(g.gacha.points).toBe(7 + 4 + 5) // 加上 v1.4.3 送的一次轉蛋（4 點）、v1.5.2 送的 5 點
    expect(g.tossTier('grapes')).toBe(1)
    expect(g.tossTier('egg')).toBe(3)
    expect(g.tossTier('tomato')).toBe(2) // 免費的算一次＋抽到一次
    expect(g.tossTier('heart')).toBe(1)
    expect(g.tossTier('kiwi')).toBe(0)
    // Lv 7：鈷藍（Lv 3）以前就解鎖了，留著；頭像不變
    expect(p.hasPart('tone', 'blue')).toBe(true)
    expect(p.myLook().tone).toBe('blue')
  })
})

describe('牌背重畫（v1.1.13）', () => {
  it('舊牌背搬到新的那一款，裝著的也換過去', async () => {
    localStorage.clear()
    localStorage.setItem('obod.gacha.v1', JSON.stringify({ points: 0, gv: 2, granted: true, tiers: {}, backs: { stripes: 2, moon: 1, night: 2, checker: 1 }, back: 'moon', backTier: 1 }))
    vi.resetModules()
    const g = await import('./gacha')
    expect(g.backTier('pinwheel')).toBe(2)
    expect(g.backTier('night')).toBe(2)
    expect(g.backTier('bauhaus')).toBe(1)
    expect(g.gacha.backs.stripes).toBeUndefined()
    expect(g.equippedBack.value).toEqual({ id: 'night', tier: 1 })
  })
})
