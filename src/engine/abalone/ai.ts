// 角力棋的電腦。只看棋盤（沒有藏起來的資訊）。
// 往後算幾步（alpha-beta），局面分數看：推出去幾顆（最重要）、彈珠離中心多近（中間的推不出去、還能推人）、
// 自己人黏在一起（相鄰的對數，散開的容易被推）、站在最外圈又被對方從背後頂著的（危險）。
// 推人、推出去的步先算（剪枝比較快）。
//   低：只看這一步，常從前幾名亂挑；中：看兩步、偶爾亂挑；高：看三步（節點上限內），不失誤。
import { nextRandom, type RngState } from '../common/rng'
import type { CardLevel } from '../common/difficulty'
import { applyAbalone, CELLS, legalMoves, ownerOf, R, RING, STEP, type AbaloneAction, type AbaloneState, type Side } from './rules'

const other = (s: Side): Side => (s === 0 ? 1 : 0)
const WIN = 1_000_000

export interface AbaloneStyle {
  depth: number
  /** 從前幾名裡亂挑（1＝挑最好的） */
  top: number
  /** 亂挑的機率 */
  noise: number
  /** 搜尋的節點上限 */
  budget: number
}
export const ABALONE_STYLE: Record<CardLevel, AbaloneStyle> = {
  low: { depth: 1, top: 4, noise: 0.45, budget: 5000 },
  mid: { depth: 2, top: 2, noise: 0.15, budget: 20000 },
  high: { depth: 3, top: 1, noise: 0, budget: 30000 },
}

/** 局面分數（side 的角度，越大越好） */
export function evaluate(s: AbaloneState, side: Side): number {
  if (s.status !== 'playing') return s.winner === null ? 0 : s.winner === side ? WIN - s.plies : -WIN + s.plies
  const foe = other(side)
  let v = (s.lost[foe] - s.lost[side]) * 1000
  const b = s.board
  for (let c = 0; c < CELLS; c++) {
    const id = b[c]
    if (id < 0) continue
    const sign = ownerOf(id) === side ? 1 : -1
    const me = ownerOf(id)
    // 離中心近
    let x = (R - RING[c]) * 10
    // 黏在一起
    let friends = 0
    for (let d = 0; d < 6; d++) {
      const n = STEP[c][d]
      if (n >= 0 && b[n] >= 0 && ownerOf(b[n]) === me) friends++
    }
    x += friends * 3
    // 最外圈：背後就是棋盤外，前面又有對方頂著＝危險
    if (RING[c] === R) {
      for (let d = 0; d < 6; d++) {
        if (STEP[c][(d + 3) % 6] >= 0) continue
        const n = STEP[c][d]
        if (n >= 0 && b[n] >= 0 && ownerOf(b[n]) !== me) x -= 25
      }
    }
    v += sign * x
  }
  return v
}

type Move = ReturnType<typeof legalMoves>[number]
const act = (m: Move): AbaloneAction => ({ type: 'move', cells: m.cells, dir: m.dir })

/** 推出去的 > 推人的 > 一次動比較多顆的 */
function ordered(s: AbaloneState): Move[] {
  return legalMoves(s).sort((a, b) => Number(b.off) * 4 + b.push * 2 + b.cells.length * 0.1 - (Number(a.off) * 4 + a.push * 2 + a.cells.length * 0.1))
}

let nodes = 0
function search(s: AbaloneState, depth: number, alpha: number, beta: number, side: Side, budget: number): number {
  nodes++
  if (depth === 0 || s.status !== 'playing' || nodes > budget) return evaluate(s, side)
  const max = s.turn === side
  let best = max ? -Infinity : Infinity
  for (const m of ordered(s)) {
    const r = applyAbalone(s, act(m))
    if (!r.ok) continue
    const v = search(r.state, depth - 1, alpha, beta, side, budget)
    if (max) {
      if (v > best) best = v
      if (best > alpha) alpha = best
    } else {
      if (v < best) best = v
      if (best < beta) beta = best
    }
    if (alpha >= beta) break
  }
  return best === Infinity || best === -Infinity ? evaluate(s, side) : best
}

/** 電腦選一步；沒得走回 null */
export function chooseAbaloneAction(s: AbaloneState, style: AbaloneStyle, rng: RngState): [AbaloneAction | null, RngState] {
  const side = s.turn
  const moves = ordered(s)
  if (!moves.length) return [null, rng]
  nodes = 0
  const scored: { m: Move; v: number }[] = []
  for (const m of moves) {
    const r = applyAbalone(s, act(m))
    if (!r.ok) continue
    // 每一步都至少算過一次（節點上限只限制更深的部分）
    const v = search(r.state, style.depth - 1, -Infinity, Infinity, side, nodes + style.budget / moves.length)
    scored.push({ m, v })
  }
  let r: number
  ;[r, rng] = nextRandom(rng)
  // 分數一樣的，打亂一下（不然每局都走一樣）
  let jitter: number
  ;[jitter, rng] = nextRandom(rng)
  scored.sort((a, b) => b.v - a.v || ((a.m.cells[0] * 7 + a.m.dir + Math.floor(jitter * 100)) % 13) - ((b.m.cells[0] * 7 + b.m.dir + Math.floor(jitter * 100)) % 13))
  let pick = scored[0]
  if (r < style.noise && scored.length > 1) {
    let k: number
    ;[k, rng] = nextRandom(rng)
    // 亂挑也不會把自己的彈珠送出去：只在沒有變差太多的步裡挑
    const pool = scored.slice(0, style.top).filter((x) => x.v > scored[0].v - 900)
    pick = pool[Math.floor(k * pool.length)] ?? scored[0]
  }
  return [act(pick.m), rng]
}
