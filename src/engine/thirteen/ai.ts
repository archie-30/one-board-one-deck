// 十三隻的電腦：只看自己的 13 張牌（別人的牌在翻開前完全不知道），決定怎麼擺三墩、要不要報到。
// 做法：把 13 張的所有擺法（尾墩 5 張 × 中墩 5 張 × 剩下的頭墩，約 7 萬種）都試一遍，
// 每一墩照「一般人擺出來的這一墩」的分布（odds.ts，用電腦自己互擺統計出來的）估計贏的機會，挑最好的。
//   低：一半的時候「尾墩挑最大、中墩挑剩下最大」這種直覺擺法，一半隨便擺一個不倒水的；有特殊牌型也常常沒發現
//   中：挑「三墩贏的機會加起來最多」的擺法，常常從前幾名裡挑；不管墩位加分、打槍
//   高：照期望分數挑（墩位加分、打槍都算進去），不失誤
import { nextRandom, type RngState } from '../common/rng'
import type { CardLevel } from '../common/difficulty'
import { HEAD_Q, MID_Q, TAIL_Q } from './odds'
import { DEFAULT_THIRTEEN_OPTIONS, evalHand, HAND, rowPoints, specialOf, SUBSETS_3, SUBSETS_5, threeFlushRows, threeStraightRows, sortRows, type Card, type HandValue, type Play, type Rows, type ThirteenOptions } from './rules'

/** 一墩的強度變成一個數字（大的贏；不比花色）。頭墩少的點數補 0，跟逐張比的結果一樣 */
export function power(hv: HandValue): number {
  let p = hv.type
  for (let i = 0; i < 5; i++) p = p * 32 + Math.round((hv.ranks[i] ?? 0) * 2)
  return p
}

/** 這個強度贏過「一般人這一墩」的機會（odds.ts 的分位數） */
export function winChance(q: readonly number[], v: number): number {
  let lo = 0
  let hi = q.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (q[mid] < v) lo = mid + 1
    else hi = mid
  }
  let eq = lo
  while (eq < q.length && q[eq] === v) eq++
  return (lo + (eq - lo) / 2) / q.length
}

const FULL = (1 << HAND) - 1
const IDX3 = new Int16Array(1 << HAND).fill(-1)
SUBSETS_3.forEach((m, i) => (IDX3[m] = i))
const pick = (cards: readonly Card[], mask: number) => cards.filter((_, i) => mask & (1 << i))

export interface Tables {
  head: readonly number[]
  mid: readonly number[]
  tail: readonly number[]
}
const DEFAULT_TABLES: Tables = { head: HEAD_Q, mid: MID_Q, tail: TAIL_Q }

interface Option {
  t: number
  m: number
  h: number
  score: number
}

/** 所有不倒水的擺法，照 score 打分 */
function search(hand: readonly Card[], score: (h: number, m: number, t: number) => number, keep: number, opts: ThirteenOptions): Option[] {
  const hv5 = SUBSETS_5.map((m) => evalHand(pick(hand, m), opts.wheel))
  const pw5 = hv5.map(power)
  const pw3 = SUBSETS_3.map((m) => power(evalHand(pick(hand, m), opts.wheel)))
  const best: Option[] = []
  for (let ti = 0; ti < SUBSETS_5.length; ti++) {
    const t = SUBSETS_5[ti]
    for (let mi = 0; mi < SUBSETS_5.length; mi++) {
      const m = SUBSETS_5[mi]
      if (m & t || pw5[mi] > pw5[ti]) continue
      const hi = IDX3[FULL & ~t & ~m]
      if (pw3[hi] > pw5[mi]) continue
      const s = score(hi, mi, ti)
      if (best.length < keep || s > best[best.length - 1].score) {
        best.push({ t: ti, m: mi, h: hi, score: s })
        best.sort((a, b) => b.score - a.score)
        if (best.length > keep) best.pop()
      }
    }
  }
  return best
}

const rowsOf = (hand: readonly Card[], o: Option): Rows => sortRows([pick(hand, SUBSETS_3[o.h]), pick(hand, SUBSETS_5[o.m]), pick(hand, SUBSETS_5[o.t])])

/** 直覺擺法：尾墩挑最大的 5 張、中墩挑剩下最大的 5 張、頭墩剩下的（一定不倒水） */
export function greedyRows(hand: readonly Card[], opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS): Rows {
  const best5 = (cards: readonly Card[], pool: readonly number[]) => {
    let bm = 0
    let bp = -1
    for (const m of pool) {
      const p = power(evalHand(pick(cards, m), opts.wheel))
      if (p > bp) ((bp = p), (bm = m))
    }
    return bm
  }
  const t = best5(hand, SUBSETS_5)
  const rest = pick(hand, FULL & ~t)
  const m8 = best5(rest, subsets8)
  const mid = pick(rest, m8)
  const head = rest.filter((c) => !mid.includes(c))
  return sortRows([head, mid, pick(hand, t)])
}
const subsets8 = (() => {
  const out: number[] = []
  for (let m = 0; m < 256; m++) {
    let n = 0
    for (let i = 0; i < 8; i++) if (m & (1 << i)) n++
    if (n === 5) out.push(m)
  }
  return out
})()

/** 隨便擺一個不倒水的（低難度用） */
function randomRows(hand: readonly Card[], rng: RngState, opts: ThirteenOptions): [Rows, RngState] {
  let r = rng
  for (let tries = 0; tries < 300; tries++) {
    let a: number
    let b: number
    ;[a, r] = nextRandom(r)
    ;[b, r] = nextRandom(r)
    const t = SUBSETS_5[Math.floor(a * SUBSETS_5.length)]
    const rest = FULL & ~t
    const ms = SUBSETS_5.filter((m) => !(m & t))
    const m = ms[Math.floor(b * ms.length)]
    const rows: Rows = [pick(hand, rest & ~m), pick(hand, m), pick(hand, t)]
    const [h, mm, tt] = rows.map((x) => power(evalHand(x, opts.wheel)))
    if (h <= mm && mm <= tt) return [sortRows(rows), r]
  }
  return [greedyRows(hand, opts), r]
}

/** 特殊牌型的擺法（畫面翻開時照這樣排） */
export function specialRows(hand: readonly Card[], opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS): Rows {
  const k = specialOf(hand)
  if (k === 'threeFlush') return threeFlushRows(hand)!
  if (k === 'threeStraight') return threeStraightRows(hand)!
  return greedyRows(hand, opts)
}

/** 電腦怎麼擺（只用自己的牌）。回傳擺法與用過的亂數 */
export function arrangeThirteen(hand: readonly Card[], level: CardLevel, opts: ThirteenOptions = DEFAULT_THIRTEEN_OPTIONS, rng: RngState = 1, tables: Tables = DEFAULT_TABLES): { play: Play; rng: RngState } {
  let r = rng
  let roll: number
  ;[roll, r] = nextRandom(r)
  const special = opts.special ? specialOf(hand) : null
  // 報到：低難度有四成沒發現；中、高一定報（特殊牌型跟每一家都拿分，比擺三墩划算）
  if (special && (level !== 'low' || roll < 0.6)) return { play: { rows: specialRows(hand, opts), special }, rng: r }
  if (level === 'low') {
    ;[roll, r] = nextRandom(r)
    if (roll < 0.5) return { play: { rows: greedyRows(hand, opts), special: null }, rng: r }
    const [rows, r2] = randomRows(hand, r, opts)
    return { play: { rows, special: null }, rng: r2 }
  }
  const hv3 = SUBSETS_3.map((m) => evalHand(pick(hand, m), opts.wheel))
  const hv5 = SUBSETS_5.map((m) => evalHand(pick(hand, m), opts.wheel))
  const ph = hv3.map((v) => winChance(tables.head, power(v)))
  const pm = hv5.map((v) => winChance(tables.mid, power(v)))
  const pt = hv5.map((v) => winChance(tables.tail, power(v)))
  if (level === 'mid') {
    const top = search(hand, (h, m, t) => ph[h] + pm[m] + pt[t], 8, opts)
    ;[roll, r] = nextRandom(r)
    // 七成的時候從前幾名裡挑
    const k = roll < 0.7 ? Math.min(top.length - 1, 1 + Math.floor((roll / 0.7) * (top.length - 1))) : 0
    return { play: { rows: rowsOf(hand, top[k]), special: null }, rng: r }
  }
  // 高：期望分數（墩位加分、打槍都算）
  const xh = hv3.map((v) => rowPoints(0, v, opts))
  const xm = hv5.map((v) => rowPoints(1, v, opts))
  const xt = hv5.map((v) => rowPoints(2, v, opts))
  const top = search(
    hand,
    (h, m, t) => {
      let ev = xh[h] * (2 * ph[h] - 1) + xm[m] * (2 * pm[m] - 1) + xt[t] * (2 * pt[t] - 1)
      if (opts.shoot) ev += ph[h] * pm[m] * pt[t] * (xh[h] + xm[m] + xt[t]) - (1 - ph[h]) * (1 - pm[m]) * (1 - pt[t]) * 3.4
      return ev
    },
    1,
    opts,
  )
  return { play: { rows: rowsOf(hand, top[0]), special: null }, rng: r }
}

