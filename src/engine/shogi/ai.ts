// 將棋電腦對手：子力（盤上＋持駒）＋玉的安全＋往前壓，交給西洋棋、象棋共用的搜尋挑一步。純函式。
import type { ChessStyle } from '../common/personas'
import type { RngState } from '../common/rng'
import { chooseMove, MATE, type SearchGame } from '../common/search'
import { baseOf, HANDS, inCheck, kindOf, kingSquare, makeMove, movesFor, rowOf, colOf, sideOf, type ShogiMove, type ShogiState, type Side, positionKey } from './rules'

/** 子力（步 = 100 左右） */
export const VALUE: Record<string, number> = {
  P: 90,
  L: 300,
  N: 330,
  S: 480,
  G: 540,
  B: 820,
  R: 980,
  K: 0,
  '+P': 520,
  '+L': 500,
  '+N': 510,
  '+S': 530,
  '+B': 1050,
  '+R': 1250,
}
/** 持駒比盤上的多值一點（可以打到任何地方） */
const HAND_VALUE = HANDS.map((h) => Math.round(VALUE[h] * 1.12))

/** 從 side 來看的局面分數 */
function sideScore(s: ShogiState, side: Side, style: ChessStyle): number {
  let v = 0
  const opp: Side = side === 0 ? 1 : 0
  const myKing = kingSquare(s.board, side)
  const oppKing = kingSquare(s.board, opp)
  for (let i = 0; i < 81; i++) {
    const p = s.board[i]
    if (!p || sideOf(p) !== side) continue
    const k = kindOf(p)
    v += VALUE[k]
    if (k === 'K') continue
    const adv = side === 0 ? 8 - rowOf(i) : rowOf(i)
    // 步、銀、桂往前壓一點好
    if (k === 'P' || k === 'S' || k === 'N') v += adv * 4
    // 金銀守在玉旁邊
    if (myKing >= 0 && (k === 'G' || k === 'S' || k[0] === '+') && Math.max(Math.abs(rowOf(i) - rowOf(myKing)), Math.abs(colOf(i) - colOf(myKing))) <= 1) v += 18 + style.safety * 22
    // 靠近對方的玉＝在攻
    if (oppKing >= 0) {
      const d = Math.max(Math.abs(rowOf(i) - rowOf(oppKing)), Math.abs(colOf(i) - colOf(oppKing)))
      if (d <= 2) v += 14 + style.attack * 20
    }
  }
  s.hands[side].forEach((n, k) => (v += n * HAND_VALUE[k]))
  // 玉待在自己那邊、不要跑到中間
  if (myKing >= 0) {
    const home = side === 0 ? 8 - rowOf(myKing) : rowOf(myKing)
    v -= home * 20
  }
  return v
}

export function evaluateShogi(s: ShogiState, style: ChessStyle): number {
  const me = s.turn
  const opp: Side = me === 0 ? 1 : 0
  const base = sideScore(s, me, style) - sideScore(s, opp, style)
  return base - (inCheck(s.board, me) ? 30 + style.safety * 40 : 0)
}

const valueOf = (p: string) => VALUE[kindOf(p)]

export const shogiGame: SearchGame<ShogiState, ShogiMove> = {
  moves: (s) => movesFor(s, s.turn, false),
  captures: (s) => movesFor(s, s.turn, false, false, false, false).filter((m) => s.board[m.to] || m.promo),
  play: (s, m) => makeMove(s, m),
  evaluate: evaluateShogi,
  captureValue: (s, m) => {
    if (m.from < 0) return 0
    const victim = s.board[m.to]
    const mover = s.board[m.from]
    const gain = m.promo ? VALUE['+' + baseOf(mover)] - VALUE[kindOf(mover)] : 0
    return (victim ? valueOf(victim) * 10 - valueOf(mover) / 10 : 0) + gain
  },
  noMoves: () => -MATE,
  seen: (s, m) => {
    const k = positionKey(makeMove(s, m))
    return s.history.filter((h) => h === k).length
  },
}

export function chooseShogiMove(s: ShogiState, style: ChessStyle, rng: RngState): [ShogiMove | null, RngState] {
  // 將棋打入的步很多，局面上限比西洋棋小一點，手機上才不會想太久
  return chooseMove(shogiGame, s, { ...style, nodes: Math.min(style.nodes ?? 40000, 40000) }, rng)
}
