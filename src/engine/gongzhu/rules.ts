// 拱豬（台灣常見玩法）：四個人，每人 13 張，不傳牌。拿梅花 2 的人第一墩先出梅花 2。
// 一墩：輪流各出一張，一定要跟出的花色；沒有那個花色才可以墊別的牌。出的花色裡最大的（A 最大、2 最小）吃下這一墩、下一墩先出。
// 只算吃到的分數牌：
//   紅心：A -50、K -40、Q -30、J -20、10～5 各 -10、4～2 0 分（規則設定可改成每張 -10）
//   黑桃 Q（豬）-100、方塊 J（羊）+100
//   梅花 10（變壓器）：吃到的人分數 ×2；只吃到它一張分數牌時 +50
//   紅心全收（13 張）：紅心變正分，豬也變 +100
// 亮牌（規則設定，預設關）：開局可以把手上的豬、羊、變壓器、紅心 A 亮出來給大家看，效果加倍（變壓器 ×4、單吃 +100；亮紅心 A＝紅心全部加倍）；
//   亮過的牌在那個花色第一次出的那一墩不能出（手上那個花色只剩它的話可以）。
// 打到有人總分到 -1000（規則設定可改成只打一局），總分最高的人贏。
// 純函式，狀態可序列化成 JSON。
import { seedRng, shuffle } from '../common/rng'
import type { Result } from '../common/types'

export const PLAYERS = 4
/** 牌：0～51。花色 = card / 13（0 梅花、1 方塊、2 紅心、3 黑桃），點數 = card % 13 + 1（1 = A … 13 = K） */
export type Card = number
export const suitOf = (c: Card) => Math.floor(c / 13)
export const rankOf = (c: Card) => (c % 13) + 1
export const makeCard = (suit: number, rank: number): Card => suit * 13 + rank - 1
/** 比大小用：A 最大 */
export const powerOf = (c: Card) => (rankOf(c) === 1 ? 14 : rankOf(c))
export const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const

export const CLUB_TWO = makeCard(0, 2)
export const PIG = makeCard(3, 12)
export const SHEEP = makeCard(1, 11)
export const TRANSFORMER = makeCard(0, 10)
export const HEART_ACE = makeCard(2, 1)
/** 可以亮的牌 */
export const EXPOSABLE: readonly Card[] = [PIG, SHEEP, TRANSFORMER, HEART_ACE]
export const HEART = 2

export interface GongzhuRules {
  /** 紅心怎麼算：tw＝A -50、K -40、Q -30、J -20、10～5 -10；flat＝每張 -10 */
  hearts: 'tw' | 'flat'
  /** 亮牌 */
  expose: boolean
  /** 一局一局打、分數累計，有人累計到 -target 或 +target 整場結束（500＝超速模式，預設） */
  target: GongzhuTarget
}
export type GongzhuTarget = 500 | 800 | 1000
export const GONGZHU_TARGETS: readonly GongzhuTarget[] = [500, 800, 1000]
export const DEFAULT_GONGZHU_RULES: GongzhuRules = { hearts: 'tw', expose: false, target: 500 }
/** 打到幾分整場結束（舊存檔沒有 target：以前是打到 -1000） */
export const targetOf = (r: Partial<GongzhuRules>): GongzhuTarget => (GONGZHU_TARGETS.includes(r.target as GongzhuTarget) ? (r.target as GongzhuTarget) : 1000)
/** 設定、連線送來的值轉成 target（字串或數字都收，不認得的用預設） */
export const asTarget = (v: unknown): GongzhuTarget => (GONGZHU_TARGETS.includes(Number(v) as GongzhuTarget) ? (Number(v) as GongzhuTarget) : DEFAULT_GONGZHU_RULES.target)
/** 累計分數到了整場結束的線（正負都算） */
export const reachedTarget = (total: number, r: Partial<GongzhuRules>) => Math.abs(total) >= targetOf(r)

export interface Play {
  player: number
  card: Card
}

export interface GongzhuState {
  rules: GongzhuRules
  /** expose＝大家決定要不要亮牌；play＝打牌；done＝這一局打完了 */
  phase: 'expose' | 'play' | 'done'
  hands: Card[][]
  /** 每個人亮的牌 */
  exposed: Card[][]
  /** 每個人亮牌決定好了沒 */
  exposeDone: boolean[]
  /** 這一墩出到哪裡（最多 3 張；第 4 張出完馬上結算到 lastTrick） */
  trick: Play[]
  turn: number
  /** 第一墩：一定要先出梅花 2 */
  first: boolean
  /** 哪些花色已經有人帶頭出過（亮牌限制用） */
  led: boolean[]
  /** 每個人吃到的分數牌 */
  taken: Card[][]
  /** 每個人吃了幾墩 */
  tricks: number[]
  /** 已經出完的牌（照順序，公開資訊） */
  played: Card[]
  /** 誰已經沒有哪個花色（沒跟出，公開資訊） */
  voids: boolean[][]
  /** 上一墩：四張牌與誰吃 */
  lastTrick: { plays: Play[]; winner: number } | null
  moves: number
  /** 這一局每個人的分數（打完才有） */
  scores: number[] | null
  /** 總分 */
  totals: number[]
  /** 第幾局（從 1 開始） */
  round: number
  /** 整場結束 */
  over: boolean
}

export type GongzhuAction = { type: 'expose'; player: number; cards: Card[] } | { type: 'play'; player: number; card: Card } | { type: 'timeout'; player: number }
export type GongzhuError = 'over' | 'notYourTurn' | 'notInHand' | 'mustFollow' | 'needClubTwo' | 'exposedFirst' | 'badExpose' | 'notNow'

export const sortHand = (h: readonly Card[]) => h.slice().sort((a, b) => suitOf(a) - suitOf(b) || powerOf(a) - powerOf(b))

/** 發牌開局（同一個 seed 會發出同一副牌）；totals／round 給下一局用 */
export function dealGongzhu(seed: number, rules: GongzhuRules = DEFAULT_GONGZHU_RULES, totals: number[] = [0, 0, 0, 0], round = 1): GongzhuState {
  const [deck] = shuffle(
    Array.from({ length: 52 }, (_, i) => i),
    seedRng(seed),
  )
  return createGongzhu(
    Array.from({ length: PLAYERS }, (_, p) => deck.slice(p * 13, p * 13 + 13)),
    rules,
    totals,
    round,
  )
}

/** 用指定的手牌開局（測試、教學用）：拿梅花 2 的人先出；沒人拿就由 0 號先、不限第一手 */
export function createGongzhu(hands: Card[][], rules: GongzhuRules = DEFAULT_GONGZHU_RULES, totals: number[] = [0, 0, 0, 0], round = 1): GongzhuState {
  const starter = hands.findIndex((h) => h.includes(CLUB_TWO))
  // 手上沒有可以亮的牌的人，不用等他決定
  const exposeDone = hands.map((h) => !rules.expose || !h.some((c) => EXPOSABLE.includes(c)))
  return {
    rules,
    phase: exposeDone.every(Boolean) ? 'play' : 'expose',
    hands: hands.map(sortHand),
    exposed: hands.map(() => []),
    exposeDone,
    trick: [],
    turn: starter < 0 ? 0 : starter,
    first: starter >= 0,
    led: [false, false, false, false],
    taken: hands.map(() => []),
    tricks: hands.map(() => 0),
    played: [],
    voids: hands.map(() => [false, false, false, false]),
    lastTrick: null,
    moves: 0,
    scores: null,
    totals: totals.slice(),
    round,
    over: false,
  }
}

/** 這一局所有人亮的牌 */
export const allExposed = (s: Pick<GongzhuState, 'exposed'>): Card[] => s.exposed.flat()

/** player 的手上 c 現在能不能出 */
export function canPlayCard(s: GongzhuState, player: number, c: Card): GongzhuError | null {
  const hand = s.hands[player]
  if (!hand.includes(c)) return 'notInHand'
  if (s.first && s.trick.length === 0) return c === CLUB_TWO || !hand.includes(CLUB_TWO) ? null : 'needClubTwo'
  const suit = suitOf(c)
  if (s.trick.length) {
    const ledSuit = suitOf(s.trick[0].card)
    if (suit !== ledSuit && hand.some((x) => suitOf(x) === ledSuit)) return 'mustFollow'
  }
  // 亮過的牌：那個花色第一次出的那一墩不能出（手上那個花色只剩它就可以）
  const ledSuit = s.trick.length ? suitOf(s.trick[0].card) : suit
  if (s.exposed[player].includes(c) && suit === ledSuit && !s.led[suit] && hand.some((x) => x !== c && suitOf(x) === suit)) return 'exposedFirst'
  return null
}

/** player 現在能出的牌 */
export const legalPlays = (s: GongzhuState, player = s.turn): Card[] => s.hands[player].filter((c) => canPlayCard(s, player, c) === null)

/** 這一墩誰吃：出的花色裡最大的 */
export function trickWinner(plays: readonly Play[]): number {
  const suit = suitOf(plays[0].card)
  let best = plays[0]
  for (const p of plays) if (suitOf(p.card) === suit && powerOf(p.card) > powerOf(best.card)) best = p
  return best.player
}

/** 紅心一張的分數（正的數字，算的時候再決定正負） */
export function heartValue(c: Card, rules: Pick<GongzhuRules, 'hearts'>): number {
  if (suitOf(c) !== HEART) return 0
  if (rules.hearts === 'flat') return 10
  const r = rankOf(c)
  if (r === 1) return 50
  if (r >= 11) return (r - 9) * 10
  return r >= 5 ? 10 : 0
}

/** 是不是分數牌（紅心、豬、羊、變壓器） */
export const isScoreCard = (c: Card) => suitOf(c) === HEART || c === PIG || c === SHEEP || c === TRANSFORMER

/** 一個人吃到的牌算幾分；exposed 是這一局所有人亮的牌 */
export function scoreTaken(taken: readonly Card[], rules: Pick<GongzhuRules, 'hearts'>, exposed: readonly Card[] = []): number {
  const hearts = taken.filter((c) => suitOf(c) === HEART)
  const all = hearts.length === 13
  const hm = exposed.includes(HEART_ACE) ? 2 : 1
  const heartSum = hearts.reduce((t, c) => t + heartValue(c, rules), 0) * hm
  let base = all ? heartSum : 0 - heartSum
  if (taken.includes(PIG)) base += (all ? 100 : -100) * (exposed.includes(PIG) ? 2 : 1)
  if (taken.includes(SHEEP)) base += 100 * (exposed.includes(SHEEP) ? 2 : 1)
  if (!taken.includes(TRANSFORMER)) return base || 0
  const exposedT = exposed.includes(TRANSFORMER)
  const alone = !hearts.length && !taken.includes(PIG) && !taken.includes(SHEEP)
  if (alone) return exposedT ? 100 : 50
  return base * (exposedT ? 4 : 2) || 0
}

/** 一局打完：每個人的分數 */
export const handScores = (s: GongzhuState): number[] => s.taken.map((t) => scoreTaken(t, s.rules, allExposed(s)))

/** 總分最高的人（可能不只一個） */
/** 名次：比自己總分高的人數 + 1（並列同名次） */
export function placeOf(s: Pick<GongzhuState, 'totals'>, p: number): number {
  return 1 + s.totals.filter((x) => x > s.totals[p]).length
}

/** 整場的贏家：前兩名都算贏（v1.6.0 使用者要的；並列第二的也算） */
export function winners(s: Pick<GongzhuState, 'totals'>): number[] {
  return s.totals.map((_, i) => i).filter((i) => placeOf(s, i) <= 2)
}

/** 時間到要出的牌：能出的牌裡最小、又不是分數牌的（都是分數牌就挑最小的） */
export function timeoutCard(s: GongzhuState, player: number): Card {
  const legal = legalPlays(s, player)
  const plain = legal.filter((c) => !isScoreCard(c))
  const pool = plain.length ? plain : legal
  return pool.reduce((a, b) => (powerOf(b) < powerOf(a) ? b : a))
}

export function applyGongzhu(state: GongzhuState, action: GongzhuAction): Result<GongzhuState, GongzhuError> {
  if (state.over || state.phase === 'done') return { ok: false, reason: 'over' }
  const p = action.player
  if (state.phase === 'expose') {
    if (action.type === 'play') return { ok: false, reason: 'notNow' }
    if (state.exposeDone[p]) return { ok: false, reason: 'notNow' }
    const cards = action.type === 'expose' ? action.cards : []
    if (cards.some((c) => !EXPOSABLE.includes(c) || !state.hands[p].includes(c)) || new Set(cards).size !== cards.length) return { ok: false, reason: 'badExpose' }
    const exposed = state.exposed.map((e, i) => (i === p ? cards.slice() : e))
    const exposeDone = state.exposeDone.map((d, i) => d || i === p)
    return { ok: true, state: { ...state, exposed, exposeDone, phase: exposeDone.every(Boolean) ? 'play' : 'expose' } }
  }
  if (action.type === 'expose') return { ok: false, reason: 'notNow' }
  if (p !== state.turn) return { ok: false, reason: 'notYourTurn' }
  const card = action.type === 'timeout' ? timeoutCard(state, p) : action.card
  const err = canPlayCard(state, p, card)
  if (err) return { ok: false, reason: err }
  const hands = state.hands.map((h, i) => (i === p ? h.filter((c) => c !== card) : h))
  const trick = [...state.trick, { player: p, card }]
  const ledSuit = suitOf(trick[0].card)
  let voids = state.voids
  if (suitOf(card) !== ledSuit && !state.voids[p][ledSuit]) voids = state.voids.map((v, i) => (i === p ? v.map((x, k) => x || k === ledSuit) : v))
  const led = state.trick.length === 0 && !state.led[ledSuit] ? state.led.map((x, k) => x || k === ledSuit) : state.led
  const moves = state.moves + 1
  if (trick.length < PLAYERS) return { ok: true, state: { ...state, hands, trick, voids, led, turn: (p + 1) % PLAYERS, first: state.first, moves } }
  // 四張出齊：最大的吃下，分數牌收到他前面
  const w = trickWinner(trick)
  const scoreCards = trick.map((t) => t.card).filter(isScoreCard)
  const taken = state.taken.map((t, i) => (i === w ? [...t, ...scoreCards] : t))
  const tricks = state.tricks.map((n, i) => (i === w ? n + 1 : n))
  let next: GongzhuState = {
    ...state,
    hands,
    trick: [],
    voids,
    led,
    taken,
    tricks,
    played: [...state.played, ...trick.map((t) => t.card)],
    lastTrick: { plays: trick, winner: w },
    turn: w,
    first: false,
    moves,
  }
  if (hands.every((h) => !h.length)) {
    const scores = handScores(next)
    const totals = next.totals.map((t, i) => t + scores[i])
    const over = totals.some((t) => reachedTarget(t, next.rules))
    next = { ...next, phase: 'done', scores, totals, over }
  }
  return { ok: true, state: next }
}

/** 打下一局（分數接著算） */
export const nextRound = (s: GongzhuState, seed: number): GongzhuState => dealGongzhu(seed, s.rules, s.totals, s.round + 1)
