import { describe, expect, it } from 'vitest'
import { gongzhuAt } from '../common/difficulty'
import { PERSONAS } from '../common/personas'
import { seedRng, shuffle, type RngState } from '../common/rng'
import { chooseExpose, chooseGongzhuAction } from './ai'
import {
  applyGongzhu,
  canPlayCard,
  CLUB_TWO,
  createGongzhu,
  dealGongzhu,
  DEFAULT_GONGZHU_RULES,
  HEART_ACE,
  legalPlays,
  makeCard,
  nextRound,
  PIG,
  scoreTaken,
  SHEEP,
  targetOf,
  asTarget,
  TRANSFORMER,
  trickWinner,
  winners,
  placeOf,
  type GongzhuAction,
  type GongzhuState,
} from './rules'

const C = makeCard
const H = (r: number) => C(2, r)
const ALL_HEARTS = Array.from({ length: 13 }, (_, i) => H(i + 1))
const TW = DEFAULT_GONGZHU_RULES
function must(s: GongzhuState, a: GongzhuAction) {
  const r = applyGongzhu(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

describe('拱豬：計分', () => {
  it('紅心照台灣算法：A -50、K -40、Q -30、J -20、10～5 -10、4～2 0', () => {
    expect(scoreTaken([H(1)], TW)).toBe(-50)
    expect(scoreTaken([H(13), H(12), H(11)], TW)).toBe(-90)
    expect(scoreTaken([H(10), H(5), H(4), H(3), H(2)], TW)).toBe(-20)
    expect(scoreTaken(ALL_HEARTS.slice(0, 12), TW)).toBe(-200 + 40)
  })
  it('規則設定改成每張 -10', () => {
    expect(scoreTaken([H(1), H(2)], { hearts: 'flat' })).toBe(-20)
  })
  it('豬 -100、羊 +100', () => {
    expect(scoreTaken([PIG], TW)).toBe(-100)
    expect(scoreTaken([SHEEP], TW)).toBe(100)
    expect(scoreTaken([PIG, SHEEP, H(1)], TW)).toBe(-50)
  })
  it('變壓器加倍；只吃到它一張 +50', () => {
    expect(scoreTaken([TRANSFORMER], TW)).toBe(50)
    expect(scoreTaken([TRANSFORMER, PIG], TW)).toBe(-200)
    expect(scoreTaken([TRANSFORMER, SHEEP], TW)).toBe(200)
    // 吃到 0 分的紅心也算有其他分數牌：0 × 2 = 0
    expect(scoreTaken([TRANSFORMER, H(2)], TW)).toBe(0)
  })
  it('紅心全收變正分，豬也變正的；全部收齊（大滿貫）+800', () => {
    expect(scoreTaken(ALL_HEARTS, TW)).toBe(200)
    expect(scoreTaken([...ALL_HEARTS, PIG], TW)).toBe(300)
    expect(scoreTaken([...ALL_HEARTS, PIG, SHEEP, TRANSFORMER], TW)).toBe(800)
  })
  it('亮牌加倍：豬 -200、羊 +200、變壓器 ×4（單吃 +100）、紅心 A 讓紅心全部加倍', () => {
    expect(scoreTaken([PIG], TW, [PIG])).toBe(-200)
    expect(scoreTaken([SHEEP], TW, [SHEEP])).toBe(200)
    expect(scoreTaken([TRANSFORMER], TW, [TRANSFORMER])).toBe(100)
    expect(scoreTaken([TRANSFORMER, PIG], TW, [TRANSFORMER])).toBe(-400)
    expect(scoreTaken([H(13), H(5)], TW, [HEART_ACE])).toBe(-100)
  })
})

describe('拱豬：出牌', () => {
  it('每人 13 張，拿梅花 2 的人先出梅花 2', () => {
    const s = dealGongzhu(5)
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13])
    expect(s.hands[s.turn]).toContain(CLUB_TWO)
    expect(legalPlays(s)).toEqual([CLUB_TWO])
    expect(s.phase).toBe('play')
  })
  it('一定要跟出的花色；沒有才可以墊別的', () => {
    let s = createGongzhu([[CLUB_TWO, C(1, 5)], [C(0, 9), C(3, 12)], [C(1, 3), PIG - 1], [C(2, 4), C(1, 1)]])
    s = must(s, { type: 'play', player: 0, card: CLUB_TWO })
    expect(canPlayCard(s, 1, C(3, 12))).toBe('mustFollow')
    s = must(s, { type: 'play', player: 1, card: C(0, 9) })
    // 2 號沒有梅花：什麼都能出
    expect(legalPlays(s, 2).length).toBe(2)
  })
  it('出的花色最大的吃下，A 最大；墊的牌再大也不算', () => {
    expect(trickWinner([{ player: 0, card: C(0, 5) }, { player: 1, card: C(0, 1) }, { player: 2, card: C(3, 1) }, { player: 3, card: C(0, 13) }])).toBe(1)
    expect(trickWinner([{ player: 2, card: C(1, 2) }, { player: 3, card: C(0, 1) }, { player: 0, card: C(2, 1) }, { player: 1, card: C(1, 3) }])).toBe(1)
  })
  it('吃下的分數牌收到他前面、由他先出；打完一局算分、加進總分', () => {
    let s = createGongzhu([[CLUB_TWO], [C(0, 9)], [PIG], [H(1)]])
    s = must(s, { type: 'play', player: 0, card: CLUB_TWO })
    s = must(s, { type: 'play', player: 1, card: C(0, 9) })
    s = must(s, { type: 'play', player: 2, card: PIG })
    s = must(s, { type: 'play', player: 3, card: H(1) })
    expect(s.lastTrick?.winner).toBe(1)
    expect(s.taken[1].sort()).toEqual([H(1), PIG].sort())
    expect(s.voids[2][0]).toBe(true)
    expect(s.phase).toBe('done')
    expect(s.scores).toEqual([0, -150, 0, 0])
    expect(s.totals).toEqual([0, -150, 0, 0])
    expect(s.over).toBe(false)
    expect(applyGongzhu(s, { type: 'play', player: 1, card: 0 })).toEqual({ ok: false, reason: 'over' })
    const n = nextRound(s, 9)
    expect(n.totals).toEqual([0, -150, 0, 0])
    expect(n.round).toBe(2)
  })
  it('累計到 -目標或 +目標才整場結束（預設 500，可選 800、1000）', () => {
    const play = (r: typeof TW, totals: number[]) => {
      let s = createGongzhu([[CLUB_TWO], [C(0, 9)], [PIG], [H(1)]], r, totals)
      for (const [p, c] of [[0, CLUB_TWO], [1, C(0, 9)], [2, PIG], [3, H(1)]]) s = must(s, { type: 'play', player: p, card: c })
      return s
    }
    expect(TW.target).toBe(500)
    const s = play(TW, [0, -400, 0, 0])
    expect(s.over).toBe(true)
    expect(winners(s)).toEqual([0, 2, 3])
    expect(play(TW, [0, -300, 0, 0]).over).toBe(false)
    expect(play({ ...TW, target: 1000 }, [0, -400, 0, 0]).over).toBe(false)
    expect(play({ ...TW, target: 800 }, [0, -700, 0, 0]).over).toBe(true)
    // 正的也算：羊 +100 讓人到 +500
    let up = createGongzhu([[CLUB_TWO], [C(0, 9)], [SHEEP], [C(0, 4)]], TW, [0, 400, 0, 0])
    for (const [p, c] of [[0, CLUB_TWO], [1, C(0, 9)], [2, SHEEP], [3, C(0, 4)]]) up = must(up, { type: 'play', player: p, card: c })
    expect(up.totals[1]).toBe(500)
    expect(up.over).toBe(true)
    // 前兩名都算贏：並列第二的三個人也算
    expect(winners(up)).toEqual([0, 1, 2, 3])
    expect(winners({ totals: [120, -300, 40, -20] })).toEqual([0, 2])
    expect(placeOf({ totals: [120, -300, 40, -20] }, 3)).toBe(3)
    expect(winners({ totals: [50, 50, 10, -90] })).toEqual([0, 1])
    // 舊存檔沒有 target：照以前的 1000
    expect(targetOf({ hearts: 'tw', expose: false } as never)).toBe(1000)
    expect(asTarget('800')).toBe(800)
    expect(asTarget('one')).toBe(500)
  })
  it('時間到：出能出的最小、不是分數牌的牌', () => {
    let s = createGongzhu([[CLUB_TWO, C(1, 4)], [C(0, 9), C(1, 2)], [C(1, 9), C(3, 5)], [H(1), H(2), C(2, 6)]])
    s = must(s, { type: 'timeout', player: 0 })
    s = must(s, { type: 'play', player: 1, card: C(0, 9) })
    s = must(s, { type: 'play', player: 2, card: C(1, 9) })
    s = must(s, { type: 'timeout', player: 3 })
    expect(s.lastTrick?.plays[3].card).toBe(H(2))
  })
})

describe('拱豬：亮牌', () => {
  const rules = { ...TW, expose: true }
  it('有能亮的牌的人才要決定；大家都決定好才開始出牌', () => {
    let s = createGongzhu([[CLUB_TWO, PIG, C(3, 3)], [SHEEP, C(1, 2), C(0, 5)], [C(0, 4), C(1, 6), C(1, 7)], [C(3, 5), C(3, 6), C(2, 3)]], rules)
    expect(s.phase).toBe('expose')
    expect(s.exposeDone).toEqual([false, false, true, true])
    expect(applyGongzhu(s, { type: 'expose', player: 0, cards: [SHEEP] })).toEqual({ ok: false, reason: 'badExpose' })
    expect(applyGongzhu(s, { type: 'play', player: 0, card: CLUB_TWO })).toEqual({ ok: false, reason: 'notNow' })
    s = must(s, { type: 'expose', player: 0, cards: [PIG] })
    s = must(s, { type: 'expose', player: 1, cards: [] })
    expect(s.phase).toBe('play')
    expect(s.exposed[0]).toEqual([PIG])
  })
  it('亮過的牌在那個花色第一次出的那一墩不能出，只剩它一張就可以', () => {
    let s = createGongzhu([[CLUB_TWO, C(1, 9), C(1, 10)], [C(0, 9), PIG, C(3, 3)], [C(0, 4), C(3, 2), C(3, 9)], [C(0, 6), C(3, 6), C(1, 3)]], rules)
    s = must(s, { type: 'expose', player: 1, cards: [PIG] })
    for (const [p, c] of [[0, CLUB_TWO], [1, C(0, 9)], [2, C(0, 4)], [3, C(0, 6)]]) s = must(s, { type: 'play', player: p, card: c })
    // 1 號吃，帶頭：不能帶亮過的豬（黑桃還沒出過）
    expect(s.turn).toBe(1)
    expect(canPlayCard(s, 1, PIG)).toBe('exposedFirst')
    s = must(s, { type: 'play', player: 1, card: C(3, 3) })
    for (const [p, c] of [[2, C(3, 9)], [3, C(3, 6)], [0, C(1, 9)]]) s = must(s, { type: 'play', player: p, card: c })
    // 黑桃出過了，豬可以出了
    expect(canPlayCard(s, 1, PIG)).toBe(null)
    // 只剩亮過的那一張：可以出
    const t = createGongzhu([[CLUB_TWO, C(1, 9)], [C(0, 9), C(3, 12)], [C(3, 3), C(0, 3)], [C(3, 4), C(0, 4)]], rules)
    const u = { ...t, phase: 'play' as const, exposeDone: [true, true, true, true], exposed: [[], [PIG], [], []], turn: 2, first: false }
    const v = must(u, { type: 'play', player: 2, card: C(3, 3) })
    expect(canPlayCard(v, 3, C(3, 4))).toBe(null)
  })
})

describe('拱豬：電腦', () => {
  const style = gongzhuAt(PERSONAS[0].bigtwo, 'high')
  it('打完整局：每一步都合法，分數總和合理', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = dealGongzhu(seed, { ...TW, expose: true })
      let rng: RngState = seedRng(seed)
      for (let p = 0; p < 4; p++) {
        if (s.exposeDone[p]) continue
        let cards: number[]
        ;[cards, rng] = chooseExpose(s, p, style, rng)
        s = must(s, { type: 'expose', player: p, cards })
      }
      let n = 0
      while (s.phase === 'play') {
        let a: GongzhuAction
        ;[a, rng] = chooseGongzhuAction(s, gongzhuAt(PERSONAS[s.turn].bigtwo, (['low', 'mid', 'high'] as const)[seed % 3]), rng)
        s = must(s, a)
        n++
      }
      expect(n).toBe(52)
      expect(s.taken.flat().length).toBe(16)
    }
  })
  it('壓不過時把豬丟出去；沒有那個花色時先墊豬', () => {
    // 黑桃 A 已經出了，我手上有豬：丟豬
    let s = createGongzhu([[C(3, 1), C(0, 3)], [PIG, C(3, 5)], [C(0, 4), C(1, 3)], [C(0, 5), C(1, 4)]])
    s = { ...s, turn: 0, first: false }
    s = must(s, { type: 'play', player: 0, card: C(3, 1) })
    const [a] = chooseGongzhuAction(s, style, seedRng(1))
    expect(a).toEqual({ type: 'play', player: 1, card: PIG })
    let t = createGongzhu([[C(0, 13), C(0, 3)], [C(1, 5), C(0, 6)], [PIG, H(1), C(1, 3)], [C(0, 5), C(1, 4)]])
    t = { ...t, turn: 0, first: false }
    t = must(t, { type: 'play', player: 0, card: C(0, 13) })
    t = must(t, { type: 'play', player: 1, card: C(0, 6) })
    const [b] = chooseGongzhuAction(t, style, seedRng(1))
    expect(b).toEqual({ type: 'play', player: 2, card: PIG })
  })
  it('有紅心的墩能躲就躲', () => {
    let s = createGongzhu([[H(9), C(0, 3)], [H(13), H(5), C(1, 5)], [C(0, 4), C(1, 3)], [C(0, 5), C(1, 4)]])
    s = { ...s, turn: 0, first: false }
    s = must(s, { type: 'play', player: 0, card: H(9) })
    const [a] = chooseGongzhuAction(s, style, seedRng(2))
    expect(a).toEqual({ type: 'play', player: 1, card: H(5) })
  })
  it('不偷看：把別人的手牌打亂，電腦的決定完全一樣', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = dealGongzhu(seed)
      let rng: RngState = seedRng(seed * 3)
      // 隨便先打幾手
      for (let k = 0; k < (seed % 20) + 1 && s.phase === 'play'; k++) {
        let a: GongzhuAction
        ;[a, rng] = chooseGongzhuAction(s, style, rng)
        s = must(s, a)
      }
      if (s.phase !== 'play') continue
      const me = s.turn
      const others = [0, 1, 2, 3].filter((p) => p !== me)
      const pool = others.flatMap((p) => s.hands[p])
      const [mixed] = shuffle(pool, seedRng(seed + 99))
      let k = 0
      const hands = s.hands.map((h, p) => (p === me ? h : mixed.slice(k, (k += h.length))))
      const t = { ...s, hands }
      for (const st of [gongzhuAt(PERSONAS[1].bigtwo, 'low'), gongzhuAt(PERSONAS[2].bigtwo, 'mid'), style]) {
        expect(chooseGongzhuAction(t, st, seedRng(seed))).toEqual(chooseGongzhuAction(s, st, seedRng(seed)))
      }
    }
  })
  it('難度一級比一級強：高對三個低，平均分數比較好', () => {
    const run = (levels: ('low' | 'mid' | 'high')[]) => {
      let sum = 0
      for (let seed = 1; seed <= 120; seed++) {
        let s = dealGongzhu(seed * 7)
        let rng: RngState = seedRng(seed)
        while (s.phase === 'play') {
          let a: GongzhuAction
          ;[a, rng] = chooseGongzhuAction(s, gongzhuAt(PERSONAS[s.turn + 4].bigtwo, levels[s.turn]), rng)
          s = must(s, a)
        }
        sum += s.scores![0]
      }
      return sum / 120
    }
    const highVsLow = run(['high', 'low', 'low', 'low'])
    const lowVsLow = run(['low', 'low', 'low', 'low'])
    const midVsLow = run(['mid', 'low', 'low', 'low'])
    expect(highVsLow).toBeGreaterThan(lowVsLow)
    expect(midVsLow).toBeGreaterThan(lowVsLow)
  })
})
