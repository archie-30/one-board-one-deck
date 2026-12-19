// 十三隻（撲克牌，台灣常見玩法）：四個人，每人 13 張。每個人把手牌分成三墩：
//   頭墩 3 張、中墩 5 張、尾墩 5 張，而且要「頭墩 ≤ 中墩 ≤ 尾墩」（倒水＝擺錯，不能送出）。
// 大家擺好一起翻開，每個人跟其他三家各比一次：頭比頭、中比中、尾比尾，每墩贏的拿分（照墩位加分），輸的扣分。
//   打槍：三墩都贏同一家，跟那家的分數 ×2。全壘打：三家都被你打槍，這三家的分數再 ×2。
//   特殊牌型（報到）：一條龍、六對半、三同花、三順子，不用比墩，直接跟每一家拿分。
// 牌型（大到小）：同花順、鐵支、葫蘆、同花、順子、三條、兩對、一對、散牌；頭墩只有三條、一對、散牌。
// 點數 A 最大、2 最小；牌型一樣大時比最大那張的花色（黑桃 > 紅心 > 方塊 > 梅花）。
// 規則設定：特殊牌型、墩位加分、打槍加倍、全壘打、A2345 順子的大小。
// 純函式，狀態可序列化成 JSON。
import { seedRng, shuffle } from '../common/rng'

export const PLAYERS = 4
export const HAND = 13
/** 牌：0～51。花色 = card / 13（0 梅花、1 方塊、2 紅心、3 黑桃），點數 = card % 13 + 1（1 = A … 13 = K） */
export type Card = number
export const suitOf = (c: Card) => Math.floor(c / 13)
export const rankOf = (c: Card) => (c % 13) + 1
/** 比大小用的點數：2～14（A＝14） */
export const valueOf = (c: Card) => (c % 13 === 0 ? 14 : (c % 13) + 1)
export const makeCard = (suit: number, rank: number): Card => suit * 13 + rank - 1
export const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const

export interface ThirteenOptions {
  /** 特殊牌型（報到）：一條龍、六對半、三同花、三順子 */
  special: boolean
  /** 墩位加分：頭墩三條 3、中墩葫蘆 2、中墩鐵支 8、中墩同花順 10、尾墩鐵支 4、尾墩同花順 5 */
  bonus: boolean
  /** 打槍：三墩都贏同一家 ×2 */
  shoot: boolean
  /** 全壘打：三家都被你打槍，再 ×2 */
  homerun: boolean
  /** A2345 順子：low＝最小的順子；second＝第二大（只輸 10JQKA） */
  wheel: 'low' | 'second'
}
export const DEFAULT_THIRTEEN_OPTIONS: ThirteenOptions = { special: true, bonus: true, shoot: true, homerun: true, wheel: 'low' }

/** 牌型 */
export const HIGH = 0
export const PAIR = 1
export const TWO_PAIR = 2
export const TRIPS = 3
export const STRAIGHT = 4
export const FLUSH = 5
export const FULL_HOUSE = 6
export const QUADS = 7
export const STRAIGHT_FLUSH = 8

export interface HandValue {
  type: number
  /** 比大小的點數，照重要程度排（一對：對子、再來單張由大到小；順子：最大那張） */
  ranks: number[]
  /** 牌型一樣大時比的花色：最重要那張（對子、三條的那幾張裡）最大的花色 */
  suit: number
}

/** 算一墩的牌型（3 張或 5 張） */
export function evalHand(cards: readonly Card[], wheel: ThirteenOptions['wheel'] = 'low'): HandValue {
  const vals = cards.map(valueOf)
  const count = new Map<number, number>()
  for (const v of vals) count.set(v, (count.get(v) ?? 0) + 1)
  // 照（張數多、點數大）排：一對 → [對子, 單張…]
  const groups = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const ranks = groups.map((g) => g[0])
  const top = (v: number) => Math.max(...cards.filter((c) => valueOf(c) === v).map(suitOf))
  if (cards.length === 3) {
    const type = groups[0][1] === 3 ? TRIPS : groups[0][1] === 2 ? PAIR : HIGH
    return { type, ranks, suit: top(ranks[0]) }
  }
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]))
  const sorted = [...new Set(vals)].sort((a, b) => b - a)
  let straightTop = 0
  let topCard = 0
  if (sorted.length === 5) {
    if (sorted[0] - sorted[4] === 4) ((straightTop = sorted[0]), (topCard = sorted[0]))
    else if (sorted[0] === 14 && sorted[1] === 5) {
      // A2345：最小的順子，或第二大（只輸 10JQKA）
      straightTop = wheel === 'second' ? 13.5 : 5
      topCard = wheel === 'second' ? 14 : 5
    }
  }
  if (straightTop && flush) return { type: STRAIGHT_FLUSH, ranks: [straightTop], suit: suitOf(cards[0]) }
  if (groups[0][1] === 4) return { type: QUADS, ranks, suit: top(ranks[0]) }
  if (groups[0][1] === 3 && groups[1][1] === 2) return { type: FULL_HOUSE, ranks, suit: top(ranks[0]) }
  if (flush) return { type: FLUSH, ranks: sorted, suit: suitOf(cards[0]) }
  if (straightTop) return { type: STRAIGHT, ranks: [straightTop], suit: top(topCard) }
  if (groups[0][1] === 3) return { type: TRIPS, ranks, suit: top(ranks[0]) }
  if (groups[0][1] === 2 && groups[1][1] === 2) return { type: TWO_PAIR, ranks, suit: top(ranks[0]) }
  if (groups[0][1] === 2) return { type: PAIR, ranks, suit: top(ranks[0]) }
  return { type: HIGH, ranks, suit: top(ranks[0]) }
}

/** 比兩墩：> 0＝a 大。withSuit＝一樣大時比花色（比輸贏用）；擺牌檢查倒水時不比花色 */
export function compareHand(a: HandValue, b: HandValue, withSuit = true): number {
  if (a.type !== b.type) return a.type - b.type
  const n = Math.min(a.ranks.length, b.ranks.length)
  for (let i = 0; i < n; i++) if (a.ranks[i] !== b.ranks[i]) return a.ranks[i] - b.ranks[i]
  return withSuit ? a.suit - b.suit : 0
}

/** 三墩：頭 3、中 5、尾 5 */
export type Rows = [Card[], Card[], Card[]]
export const ROW_SIZES = [3, 5, 5] as const

/** 擺法有沒有問題：張數不對、倒水（頭墩比中墩大、中墩比尾墩大） */
export function rowsProblem(rows: Rows, opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS): 'count' | 'headOverMid' | 'midOverTail' | null {
  if (rows.some((r, i) => r.length !== ROW_SIZES[i])) return 'count'
  const [h, m, t] = rows.map((r) => evalHand(r, opts.wheel))
  if (compareHand(h, m, false) > 0) return 'headOverMid'
  if (compareHand(m, t, false) > 0) return 'midOverTail'
  return null
}

/** 這一墩贏了拿幾分（墩位加分） */
export function rowPoints(row: number, hv: HandValue, opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS): number {
  if (!opts.bonus) return 1
  if (row === 0) return hv.type === TRIPS ? 3 : 1
  if (row === 1) return hv.type === STRAIGHT_FLUSH ? 10 : hv.type === QUADS ? 8 : hv.type === FULL_HOUSE ? 2 : 1
  return hv.type === STRAIGHT_FLUSH ? 5 : hv.type === QUADS ? 4 : 1
}

// ── 特殊牌型 ──
export type SpecialKind = 'dragon' | 'sixPairs' | 'threeFlush' | 'threeStraight'
export const SPECIAL_POINTS: Record<SpecialKind, number> = { dragon: 13, sixPairs: 3, threeFlush: 3, threeStraight: 3 }

/** 3 張是不是順子（三順子的頭墩用；A23、QKA 都算） */
function straight3(cards: readonly Card[]): boolean {
  const v = cards.map(valueOf).sort((a, b) => a - b)
  if (new Set(v).size !== 3) return false
  return v[2] - v[0] === 2 || (v[2] === 14 && v[0] === 2 && v[1] === 3)
}
function straight5(cards: readonly Card[]): boolean {
  const t = evalHand(cards).type
  return t === STRAIGHT || t === STRAIGHT_FLUSH
}

/** 13 張牌的所有 k 張組合（用位置的位元表示） */
function subsets(n: number, k: number): number[] {
  const out: number[] = []
  const walk = (start: number, left: number, mask: number) => {
    if (!left) return void out.push(mask)
    for (let i = start; i <= n - left; i++) walk(i + 1, left - 1, mask | (1 << i))
  }
  walk(0, k, 0)
  return out
}
export const SUBSETS_5 = subsets(HAND, 5)
export const SUBSETS_3 = subsets(HAND, 3)
const pick = (cards: readonly Card[], mask: number) => cards.filter((_, i) => mask & (1 << i))

/** 能不能排成三順子：回傳那個擺法（頭墩 3 張順子、中尾兩個 5 張順子） */
export function threeStraightRows(cards: readonly Card[]): Rows | null {
  if (cards.length !== HAND) return null
  const full = (1 << HAND) - 1
  for (const a of SUBSETS_5) {
    const A = pick(cards, a)
    if (!straight5(A)) continue
    for (const b of SUBSETS_5) {
      if (b & a || b < a) continue
      const B = pick(cards, b)
      if (!straight5(B)) continue
      const H = pick(cards, full & ~a & ~b)
      if (straight3(H)) return sortRows([H, A, B])
    }
  }
  return null
}
/** 能不能排成三同花 */
export function threeFlushRows(cards: readonly Card[]): Rows | null {
  if (cards.length !== HAND) return null
  const bySuit = [0, 1, 2, 3].map((s) => cards.filter((c) => suitOf(c) === s)).filter((g) => g.length)
  const sizes = bySuit.map((g) => g.length).sort((a, b) => b - a).join(',')
  if (!['13', '10,3', '8,5', '5,5,3'].includes(sizes)) return null
  // 同一個花色太多張就切開
  const pieces: Card[][] = []
  for (const g of bySuit) {
    const s = g.slice().sort((x, y) => valueOf(x) - valueOf(y))
    if (s.length === 13) pieces.push(s.slice(0, 3), s.slice(3, 8), s.slice(8))
    else if (s.length === 10) pieces.push(s.slice(0, 5), s.slice(5))
    else if (s.length === 8) pieces.push(s.slice(0, 3), s.slice(3))
    else pieces.push(s)
  }
  const head = pieces.find((p) => p.length === 3)!
  const fives = pieces.filter((p) => p !== head)
  return sortRows([head, fives[0], fives[1]])
}
/** 這手牌是什麼特殊牌型（沒有就 null；好幾種時拿分最多的） */
export function specialOf(cards: readonly Card[]): SpecialKind | null {
  if (cards.length !== HAND) return null
  const vals = cards.map(valueOf)
  if (new Set(vals).size === 13) return 'dragon'
  const count = new Map<number, number>()
  for (const v of vals) count.set(v, (count.get(v) ?? 0) + 1)
  let pairs = 0
  for (const n of count.values()) pairs += Math.floor(n / 2)
  if (pairs === 6) return 'sixPairs'
  if (threeFlushRows(cards)) return 'threeFlush'
  if (threeStraightRows(cards)) return 'threeStraight'
  return null
}

/** 每一墩照點數由小到大排好（畫面用） */
export function sortRows(rows: Rows): Rows {
  return rows.map((r) => r.slice().sort((a, b) => valueOf(a) - valueOf(b) || suitOf(a) - suitOf(b))) as Rows
}

// ── 對局 ──
export interface Play {
  rows: Rows
  /** 報到（特殊牌型）；null＝照三墩比 */
  special: SpecialKind | null
}
export interface ThirteenState {
  hands: Card[][]
  /** 每個人擺好的牌（還沒擺好是 null） */
  plays: (Play | null)[]
  opts: ThirteenOptions
  over: boolean
}

export const sortHand = (h: readonly Card[]) => h.slice().sort((a, b) => valueOf(a) - valueOf(b) || suitOf(a) - suitOf(b))

export function dealThirteen(seed: number, opts: Partial<ThirteenOptions> = {}): ThirteenState {
  const [deck] = shuffle(
    Array.from({ length: 52 }, (_, i) => i),
    seedRng(seed),
  )
  return {
    hands: [0, 1, 2, 3].map((p) => sortHand(deck.slice(p * HAND, p * HAND + HAND))),
    plays: [null, null, null, null],
    opts: { ...DEFAULT_THIRTEEN_OPTIONS, ...opts },
    over: false,
  }
}

export type ThirteenError = 'over' | 'done' | 'cards' | 'count' | 'headOverMid' | 'midOverTail' | 'special'

/** 擺好送出：牌要剛好是自己的手牌、不能倒水；報到要真的是那個特殊牌型 */
export function arrangeProblem(state: ThirteenState, player: number, play: Play): ThirteenError | null {
  if (state.over) return 'over'
  if (state.plays[player]) return 'done'
  const all = play.rows.flat()
  const hand = state.hands[player]
  if (all.length !== HAND || new Set(all).size !== HAND || all.some((c) => !hand.includes(c))) return 'cards'
  if (play.special) {
    if (!state.opts.special || specialOf(hand) !== play.special) return 'special'
    return null
  }
  return rowsProblem(play.rows, state.opts)
}
export function applyArrange(state: ThirteenState, player: number, play: Play): { ok: true; state: ThirteenState } | { ok: false; error: ThirteenError } {
  const err = arrangeProblem(state, player, play)
  if (err) return { ok: false, error: err }
  const plays = state.plays.slice()
  plays[player] = { rows: sortRows(play.rows), special: play.special }
  return { ok: true, state: { ...state, plays, over: plays.every(Boolean) } }
}

// ── 算分 ──
export interface PairResult {
  a: number
  b: number
  /** 每一墩 a 拿幾分（負的＝b 拿） */
  rows: [number, number, number]
  /** 1＝a 打槍 b、-1＝b 打槍 a、0＝沒有 */
  shot: number
  /** 有人報到（不比墩） */
  special: boolean
  /** 全壘打的那個人（這一對有被他加倍）；-1＝沒有 */
  homerun: number
  /** a 總共拿幾分（b 就扣幾分） */
  total: number
}
export interface ThirteenScore {
  pairs: PairResult[]
  totals: number[]
  /** 全壘打的人（-1＝沒有） */
  homerun: number
  /** 每一墩每個人跟三家比完拿幾分（還沒加倍；畫面一墩一墩播用） */
  rowGain: number[][]
  /** 每個人的牌型（特殊牌型的人是 null） */
  values: (HandValue[] | null)[]
}

export function scoreThirteen(plays: readonly Play[], opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS): ThirteenScore {
  const n = plays.length
  const values = plays.map((p) => (p.special ? null : p.rows.map((r) => evalHand(r, opts.wheel))))
  const pairs: PairResult[] = []
  const rowGain = [0, 1, 2].map(() => new Array(n).fill(0))
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const pa = plays[a].special ? SPECIAL_POINTS[plays[a].special!] : 0
      const pb = plays[b].special ? SPECIAL_POINTS[plays[b].special!] : 0
      if (pa || pb) {
        pairs.push({ a, b, rows: [0, 0, 0], shot: 0, special: true, homerun: -1, total: pa > pb ? pa : pb > pa ? -pb : 0 })
        continue
      }
      const rows = [0, 1, 2].map((k) => {
        const c = compareHand(values[a]![k], values[b]![k])
        return c > 0 ? rowPoints(k, values[a]![k], opts) : c < 0 ? -rowPoints(k, values[b]![k], opts) : 0
      }) as [number, number, number]
      rows.forEach((v, k) => ((rowGain[k][a] += v), (rowGain[k][b] -= v)))
      const shot = rows.every((v) => v > 0) ? 1 : rows.every((v) => v < 0) ? -1 : 0
      const sum = rows[0] + rows[1] + rows[2]
      pairs.push({ a, b, rows, shot, special: false, homerun: -1, total: shot && opts.shoot ? sum * 2 : sum })
    }
  // 全壘打：其他每一家都被他打槍（大家都照三墩比的時候才有）
  let homerun = -1
  if (opts.homerun && opts.shoot && n === PLAYERS)
    for (let p = 0; p < n; p++) {
      const mine = pairs.filter((x) => x.a === p || x.b === p)
      if (mine.every((x) => !x.special && x.shot === (x.a === p ? 1 : -1))) {
        homerun = p
        for (const x of mine) ((x.total *= 2), (x.homerun = p))
      }
    }
  const totals = new Array(n).fill(0)
  for (const x of pairs) ((totals[x.a] += x.total), (totals[x.b] -= x.total))
  return { pairs, totals, homerun, rowGain, values }
}

/** 名次：總分高的在前，一樣多並列 */
export function placesOf(totals: readonly number[]): number[] {
  return totals.map((t) => 1 + totals.filter((u) => u > t).length)
}
