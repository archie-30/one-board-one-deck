import { describe, expect, it } from 'vitest'
import { arrangeThirteen, greedyRows } from './ai'
import {
  applyArrange,
  compareHand,
  dealThirteen,
  DEFAULT_THIRTEEN_OPTIONS,
  evalHand,
  FLUSH,
  FULL_HOUSE,
  HIGH,
  makeCard,
  PAIR,
  placesOf,
  rowsProblem,
  scoreThirteen,
  specialOf,
  STRAIGHT,
  STRAIGHT_FLUSH,
  TRIPS,
  TWO_PAIR,
  type Play,
  type Rows,
} from './rules'

// 牌的寫法：'S A'、'H 10'…（S 黑桃 H 紅心 D 方塊 C 梅花）
const SUIT: Record<string, number> = { C: 0, D: 1, H: 2, S: 3 }
const RANK: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 }
const c = (s: string) => {
  const [su, r] = s.split(' ')
  return makeCard(SUIT[su], RANK[r] ?? Number(r))
}
const cs = (s: string) => s.split(',').map((x) => c(x.trim()))
const ev = (s: string, wheel: 'low' | 'second' = 'low') => evalHand(cs(s), wheel)
const rows = (h: string, m: string, t: string): Rows => [cs(h), cs(m), cs(t)]
const play = (r: Rows): Play => ({ rows: r, special: null })

describe('牌型', () => {
  it('五張牌型', () => {
    expect(ev('S 2,S 3,S 4,S 5,S 6').type).toBe(STRAIGHT_FLUSH)
    expect(ev('S 2,H 2,D 2,C 9,S 9').type).toBe(FULL_HOUSE)
    expect(ev('S 2,S 7,S 4,S 9,S K').type).toBe(FLUSH)
    expect(ev('S 10,H J,D Q,C K,S A').type).toBe(STRAIGHT)
    expect(ev('S 4,H 4,D 9,C 9,S K').type).toBe(TWO_PAIR)
  })
  it('頭墩只有三條、一對、散牌', () => {
    expect(ev('S 2,S 3,S 4').type).toBe(HIGH)
    expect(ev('S 2,H 2,S 4').type).toBe(PAIR)
    expect(ev('S 2,H 2,D 2').type).toBe(TRIPS)
  })
  it('A2345：預設最小的順子，可以改成第二大', () => {
    const wheel = 'S A,H 2,D 3,C 4,S 5'
    const six = 'S 2,H 3,D 4,C 5,S 6'
    const top = 'S 10,H J,D Q,C K,D A'
    expect(compareHand(ev(wheel), ev(six))).toBeLessThan(0)
    expect(compareHand(ev(wheel, 'second'), ev('S 9,H 10,D J,C Q,S K', 'second'))).toBeGreaterThan(0)
    expect(compareHand(ev(wheel, 'second'), ev(top, 'second'))).toBeLessThan(0)
  })
  it('一樣大比花色（黑桃最大）', () => {
    expect(compareHand(ev('S K,H 4,D 2'), ev('H K,S 4,D 2'))).toBeGreaterThan(0)
    expect(compareHand(ev('C 9,D 9,H 3,S 4,C 6'), ev('H 9,S 9,C 3,D 4,H 6'))).toBeLessThan(0)
    // 比點數優先於花色
    expect(compareHand(ev('C A,D 2,C 5'), ev('S K,S 2,S 5'))).toBeGreaterThan(0)
  })
})

describe('擺牌', () => {
  it('倒水不能送出', () => {
    expect(rowsProblem(rows('S A,H A,D 3', 'S 2,H 5,D 7,C 9,S J', 'S 4,H 4,D 8,C 8,S K'))).toBe('headOverMid')
    expect(rowsProblem(rows('S 2,H 3,D 4', 'S 4,H 4,D 8,C 8,S K', 'S 5,H 5,D 7,C 9,S J'))).toBe('midOverTail')
    expect(rowsProblem(rows('S 2,H 3,D 4', 'S 5,H 5,D 7,C 9,S J', 'S 4,H 4,D 8,C 8,S K'))).toBeNull()
  })
  it('頭墩一對跟中墩一樣的一對不算倒水', () => {
    expect(rowsProblem(rows('S 9,H 9,D 4', 'D 9,C 9,S 2,H 3,C 5', 'S 4,H 4,D 8,C 8,S K'))).toBeNull()
  })
  it('牌要剛好是自己的手牌', () => {
    const st = dealThirteen(3)
    const bad = applyArrange(st, 0, play(greedyRows(st.hands[1])))
    expect(bad.ok).toBe(false)
    const ok = applyArrange(st, 0, play(greedyRows(st.hands[0])))
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(applyArrange(ok.state, 0, play(greedyRows(st.hands[0]))).ok).toBe(false)
  })
  it('四個人都擺好就結束', () => {
    let st = dealThirteen(8)
    for (let p = 0; p < 4; p++) {
      const r = applyArrange(st, p, play(greedyRows(st.hands[p])))
      expect(r.ok).toBe(true)
      if (r.ok) st = r.state
    }
    expect(st.over).toBe(true)
  })
  it('同一個種子發一樣的牌，每人 13 張不重複', () => {
    const a = dealThirteen(42)
    expect(dealThirteen(42).hands).toEqual(a.hands)
    expect(new Set(a.hands.flat()).size).toBe(52)
  })
})

describe('特殊牌型', () => {
  it('一條龍', () => {
    expect(specialOf(cs('S A,H 2,D 3,C 4,S 5,H 6,D 7,C 8,S 9,H 10,D J,C Q,S K'))).toBe('dragon')
  })
  it('六對半', () => {
    expect(specialOf(cs('S A,H A,D 3,C 3,S 5,H 5,D 7,C 7,S 9,H 9,D J,C J,S K'))).toBe('sixPairs')
  })
  it('三同花', () => {
    expect(specialOf(cs('S A,S 2,S 9,H 3,H 4,H 7,H 9,H J,D 2,D 5,D 8,D 10,D Q'))).toBe('threeFlush')
  })
  it('三順子（頭墩 QKA 也算）', () => {
    expect(specialOf(cs('S Q,H K,D A,C 2,S 3,H 4,D 5,C 6,S 7,H 8,D 9,C 10,S J'))).toBe('dragon')
    expect(specialOf(cs('S Q,H K,D A,C 2,S 3,H 4,D 5,C 6,S 6,H 7,D 8,C 9,S 10'))).toBe('threeStraight')
  })
  it('普通的牌不是特殊牌型', () => {
    expect(specialOf(cs('S A,H A,D 3,C 3,S 5,H 5,D 7,C 7,S 9,H 9,D J,C Q,S K'))).toBeNull()
  })
  it('報到要真的是那個牌型', () => {
    const st = dealThirteen(1)
    const r = applyArrange(st, 0, { rows: greedyRows(st.hands[0]), special: 'dragon' })
    expect(r.ok).toBe(false)
  })
})

describe('算分', () => {
  const weak = rows('S 2,H 3,D 5', 'C 4,D 6,H 7,S 8,C 10', 'D 9,C J,H Q,S K,D 4')
  it('一墩 1 分，三墩都贏打槍 ×2', () => {
    const strong = rows('S A,H A,D 2', 'C K,D K,H 3,S 4,C 5', 'D Q,C Q,H Q,S 6,D 7')
    const s = scoreThirteen([play(strong), play(weak)])
    expect(s.pairs[0].rows).toEqual([1, 1, 1])
    expect(s.pairs[0].shot).toBe(1)
    expect(s.totals).toEqual([6, -6])
    const noShoot = scoreThirteen([play(strong), play(weak)], { ...DEFAULT_THIRTEEN_OPTIONS, shoot: false })
    expect(noShoot.totals).toEqual([3, -3])
  })
  it('墩位加分：頭墩三條 3、中墩葫蘆 2', () => {
    const r = rows('S A,H A,D A', 'C K,D K,H K,S 4,C 4', 'D Q,C Q,H Q,S Q,D 7')
    const s = scoreThirteen([play(r), play(weak)])
    // 頭 3 + 中 2 + 尾鐵支 4 = 9，打槍 18
    expect(s.totals[0]).toBe(18)
    const plain = scoreThirteen([play(r), play(weak)], { ...DEFAULT_THIRTEEN_OPTIONS, bonus: false })
    expect(plain.totals[0]).toBe(6)
  })
  it('全壘打：三家都打槍再 ×2', () => {
    const strong = rows('S A,H A,D 2', 'C K,D K,H 3,S 4,C 5', 'D Q,C Q,H Q,S 6,D 7')
    const w2 = rows('C 2,D 3,H 5', 'S 4,H 6,C 7,D 8,H 10', 'C 9,D J,S Q,H K,C 3')
    const w3 = rows('H 2,C 3,S 5', 'D 4,C 6,S 7,H 8,D 10', 'H 9,S J,C K,D K,H 4')
    const s = scoreThirteen([play(strong), play(weak), play(w2), play(w3)])
    expect(s.homerun).toBe(0)
    expect(s.totals[0]).toBe(3 * 2 * 2 * 3)
    const off = scoreThirteen([play(strong), play(weak), play(w2), play(w3)], { ...DEFAULT_THIRTEEN_OPTIONS, homerun: false })
    expect(off.homerun).toBe(-1)
    expect(off.totals[0]).toBe(18)
  })
  it('報到：跟一般的拿特殊分；兩個報到比大的', () => {
    const dragon: Play = { rows: rows('S A,H 2,D 3', 'C 4,S 5,H 6,D 7,C 8', 'S 9,H 10,D J,C Q,S K'), special: 'dragon' }
    const pairs: Play = { rows: weak, special: 'sixPairs' }
    const s = scoreThirteen([dragon, play(weak), pairs])
    expect(s.totals).toEqual([26, -3 - 0, -13 + 3].map((x, i) => (i === 1 ? -13 - 3 : x)))
  })
  it('總分加起來是 0，名次並列', () => {
    expect(placesOf([5, 5, -3, -7])).toEqual([1, 1, 3, 4])
    const st = dealThirteen(77)
    const s = scoreThirteen(st.hands.map((h) => play(greedyRows(h))))
    expect(s.totals.reduce((a, b) => a + b, 0)).toBe(0)
  })
})

describe('電腦', () => {
  it('擺出來的一定能送出', () => {
    for (let seed = 0; seed < 12; seed++) {
      const st = dealThirteen(seed)
      for (const lv of ['low', 'mid', 'high'] as const)
        for (let p = 0; p < 4; p++) {
          const { play: pl } = arrangeThirteen(st.hands[p], lv, st.opts, seed * 7 + p)
          expect(applyArrange(st, p, pl).ok).toBe(true)
        }
    }
  }, 60000)
  it('有特殊牌型時中高一定報到', () => {
    const hand = cs('S A,H A,D 3,C 3,S 5,H 5,D 7,C 7,S 9,H 9,D J,C J,S K')
    expect(arrangeThirteen(hand, 'mid').play.special).toBe('sixPairs')
    expect(arrangeThirteen(hand, 'high').play.special).toBe('sixPairs')
  }, 20000)
  it('難度一級比一級強', () => {
    // 同一副牌、同樣的三家（中），只換自己的難度，比自己的分數（電腦互擺實測 300 副：高 -238、中 -477、低 -3341）
    const sum = { low: 0, mid: 0, high: 0 }
    for (let seed = 0; seed < 60; seed++) {
      const st = dealThirteen(7000 + seed)
      const opp = st.hands.map((h, p) => (p ? arrangeThirteen(h, 'mid', st.opts, 3 + p * 2).play : null))
      for (const lv of ['high', 'mid', 'low'] as const) {
        const plays = opp.slice()
        plays[0] = arrangeThirteen(st.hands[0], lv, st.opts, seed).play
        sum[lv] += scoreThirteen(plays as Play[]).totals[0]
      }
    }
    expect(sum.high).toBeGreaterThan(sum.mid)
    expect(sum.mid).toBeGreaterThan(sum.low)
  }, 120000)
})
