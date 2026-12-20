// 拱豬的電腦：只看自己的手牌和公開資訊（出過的牌、這一墩、誰吃了什麼、誰亮了什麼、誰已經沒有哪個花色），看不到別人的牌。
// 跟牌：這一墩有負分（紅心、豬）就盡量用「壓不過的最大張」躲；有羊就用剛好壓得過的牌搶；最後一個出、沒風險時用大牌吃下來甩掉大牌。
// 墊牌（沒有那個花色）：先把豬丟給別人，再丟大紅心、還有豬在外面時的黑桃 A／K、其他大牌；羊留著。
// 帶頭：挑最不會吃到東西的牌（比它大的牌還在外面越多越好），手上有豬不帶黑桃；豬還在外面、自己沒有黑桃 A／K 時用小黑桃把豬逼出來。
import { nextInt, nextRandom, type RngState } from '../common/rng'
import { HEART, HEART_ACE, PIG, SHEEP, TRANSFORMER, allExposed, heartValue, legalPlays, makeCard, powerOf, suitOf, type Card, type GongzhuAction, type GongzhuState, type Play } from './rules'

export interface GongzhuStyle {
  /** 0～1：會不會算 */
  skill: number
  /** 0～1：隨手亂出的機率 */
  blunder: number
}

/** 電腦看得到的東西（不含別人的手牌） */
interface View {
  me: number
  hand: Card[]
  legal: Card[]
  trick: Play[]
  /** 還不知道在誰手上的牌（別人的手牌） */
  unknown: Set<Card>
  exposed: Card[]
  hm: number
  rules: GongzhuState['rules']
}

function viewOf(s: GongzhuState): View {
  const me = s.turn
  const seen = new Set<Card>([...s.hands[me], ...s.played, ...s.trick.map((t) => t.card)])
  const unknown = new Set<Card>()
  for (let c = 0; c < 52; c++) if (!seen.has(c)) unknown.add(c)
  const exposed = allExposed(s)
  return { me, hand: s.hands[me], legal: legalPlays(s, me), trick: s.trick, unknown, exposed, hm: exposed.includes(HEART_ACE) ? 2 : 1, rules: s.rules }
}

/** 一張牌對吃到的人值多少（大概）：紅心、豬是負的，羊是正的，變壓器當成有點危險 */
function cardValue(v: View, c: Card): number {
  if (suitOf(c) === HEART) return -heartValue(c, v.rules) * v.hm
  if (c === PIG) return -100 * (v.exposed.includes(PIG) ? 2 : 1)
  if (c === SHEEP) return 100 * (v.exposed.includes(SHEEP) ? 2 : 1)
  if (c === TRANSFORMER) return -30
  return 0
}

const outstanding = (v: View, c: Card) => v.unknown.has(c)
/** 這個花色比 c 大、還在別人手上的牌有幾張 */
const higherOut = (v: View, c: Card) => {
  let n = 0
  for (const x of v.unknown) if (suitOf(x) === suitOf(c) && powerOf(x) > powerOf(c)) n++
  return n
}
const suitOut = (v: View, suit: number) => {
  let n = 0
  for (const x of v.unknown) if (suitOf(x) === suit) n++
  return n
}

/** 墊牌時想丟掉的程度（越高越想丟） */
function dumpScore(v: View, c: Card, st: GongzhuStyle): number {
  if (c === PIG) return 1000
  if (c === SHEEP) return -500
  const suit = suitOf(c)
  let s = powerOf(c)
  if (suit === HEART) s += heartValue(c, v.rules) * 1.2 * st.skill + 6
  if (suit === 3 && outstanding(v, PIG) && powerOf(c) > 12) s += 40 * st.skill
  if (c === TRANSFORMER) s += 20 * st.skill
  // 那個花色自己手上只剩少少幾張：丟光了之後也能墊牌
  const mine = v.hand.filter((x) => suitOf(x) === suit).length
  s += (4 - Math.min(4, mine)) * 2 * st.skill
  return s
}

function follow(v: View, st: GongzhuStyle): Card {
  const ledSuit = suitOf(v.trick[0].card)
  const mine = v.legal.filter((c) => suitOf(c) === ledSuit)
  // 沒有那個花色：墊牌
  if (!mine.length) return v.legal.reduce((a, b) => (dumpScore(v, b, st) > dumpScore(v, a, st) ? b : a))
  const top = Math.max(...v.trick.filter((t) => suitOf(t.card) === ledSuit).map((t) => powerOf(t.card)))
  const trickVal = v.trick.reduce((t, x) => t + cardValue(v, x.card), 0)
  const last = v.trick.length === 3
  const under = mine.filter((c) => powerOf(c) < top)
  const over = mine.filter((c) => powerOf(c) > top)
  const hi = (cs: Card[]) => cs.reduce((a, b) => (powerOf(b) > powerOf(a) ? b : a))
  const lo = (cs: Card[]) => cs.reduce((a, b) => (powerOf(b) < powerOf(a) ? b : a))
  // 壓不過：丟最糟的那張（豬、大紅心），不然丟最大的
  if (!over.length) {
    if (mine.includes(PIG)) return PIG
    return under.reduce((a, b) => (cardValue(v, b) < cardValue(v, a) || (cardValue(v, b) === cardValue(v, a) && powerOf(b) > powerOf(a)) ? b : a))
  }
  // 黑桃：豬還在外面，沒出的人可能把豬丟過來
  const pigRisk = ledSuit === 3 && outstanding(v, PIG) && !last
  if (last) {
    const nonPig = over.filter((c) => c !== PIG)
    // 最後一個出：吃下來沒壞處（或有羊）就用最大的吃，甩掉大牌
    if (trickVal >= 0 && nonPig.length) {
      const pick = hi(nonPig)
      if (trickVal + cardValue(v, pick) >= 0) return pick
    }
    if (under.length) return under.includes(PIG) ? PIG : hi(under.filter((c) => c !== SHEEP).length ? under.filter((c) => c !== SHEEP) : under)
    return nonPig.length ? (trickVal + cardValue(v, hi(nonPig)) >= 0 ? hi(nonPig) : lo(nonPig)) : PIG
  }
  // 這一墩有羊、沒負分：用壓得過的最大張搶（後面的人可能更大）
  if (trickVal > 0 && st.skill > 0.3 && !pigRisk) return hi(over.filter((c) => c !== PIG).length ? over.filter((c) => c !== PIG) : over)
  // 其他：能躲就躲（壓不過的最大張）
  if (under.length) {
    const safe = under.filter((c) => c !== SHEEP)
    return hi(safe.length ? safe : under)
  }
  // 躲不掉：出最小的，後面的人可能還更大
  const nonPig = over.filter((c) => c !== PIG)
  return lo(nonPig.length ? nonPig : over)
}

function leadScore(v: View, c: Card, st: GongzhuStyle): number {
  const suit = suitOf(c)
  const h = higherOut(v, c)
  const out = suitOut(v, suit)
  // 別人都沒有這個花色了：一定自己吃，大家還會把爛牌墊過來
  if (!out) return -90 - powerOf(c)
  const win = h === 0 ? 1 : 1 / (1 + h * 1.5)
  let risk = 25
  if (suit === HEART) risk = 45
  if (suit === 3 && outstanding(v, PIG)) risk = 110
  if (suit === 0 && outstanding(v, TRANSFORMER)) risk += 10
  let s = -win * risk * st.skill - powerOf(c) * 0.6
  if (c === PIG) s -= 150
  if (c === SHEEP && h === 0) s += 120 * st.skill
  if (suit === 1 && outstanding(v, SHEEP) && h === 0 && powerOf(c) > 11) s += 30 * st.skill
  // 豬還在外面，自己沒有黑桃 A／K：小黑桃帶出去把豬逼出來
  if (suit === 3 && outstanding(v, PIG) && !v.hand.includes(PIG) && powerOf(c) < 12 && !v.hand.some((x) => x === makeCard(3, 1) || x === makeCard(3, 13))) s += 35 * st.skill
  if (suit === 3 && v.hand.includes(PIG) && c !== PIG) s -= 30 * st.skill
  // 那個花色手上很少：出掉之後可以墊牌
  const mine = v.hand.filter((x) => suitOf(x) === suit).length
  if (mine <= 2) s += 6 * st.skill
  return s
}

/** 亮牌：豬有很多小黑桃保護、羊有大方塊保護時才亮 */
export function chooseExpose(s: GongzhuState, player: number, st: GongzhuStyle, rng: RngState): [Card[], RngState] {
  const hand = s.hands[player]
  const n = (suit: number) => hand.filter((c) => suitOf(c) === suit).length
  const out: Card[] = []
  let r: number
  ;[r, rng] = nextRandom(rng)
  if (st.skill < 0.25) {
    // 不太會算的人偶爾亂亮
    if (r < 0.12) out.push(...hand.filter((c) => c === PIG || c === SHEEP))
    return [out, rng]
  }
  if (hand.includes(PIG) && n(3) >= 5) out.push(PIG)
  if (hand.includes(SHEEP) && n(1) >= 4 && (hand.includes(makeCard(1, 1)) || hand.includes(makeCard(1, 13)))) out.push(SHEEP)
  return [out, rng]
}

export function chooseGongzhuAction(s: GongzhuState, st: GongzhuStyle, rng: RngState): [GongzhuAction, RngState] {
  const p = s.turn
  const v = viewOf(s)
  if (!v.legal.length) return [{ type: 'timeout', player: p }, rng]
  let r: number
  ;[r, rng] = nextRandom(rng)
  if (v.legal.length > 1 && r < st.blunder) {
    let k: number
    ;[k, rng] = nextInt(rng, v.legal.length)
    return [{ type: 'play', player: p, card: v.legal[k] }, rng]
  }
  if (v.legal.length === 1) return [{ type: 'play', player: p, card: v.legal[0] }, rng]
  if (v.trick.length) return [{ type: 'play', player: p, card: follow(v, st) }, rng]
  let best = v.legal[0]
  let bestV = -Infinity
  for (const c of v.legal) {
    let n: number
    ;[n, rng] = nextRandom(rng)
    const val = leadScore(v, c, st) + (n - 0.5) * 30 * (1 - st.skill)
    if (val > bestV) ((bestV = val), (best = c))
  }
  return [{ type: 'play', player: p, card: best }, rng]
}
