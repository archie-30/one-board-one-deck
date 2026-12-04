// 五子棋往後算（挑戰難度用）：alpha-beta 往後看幾手，每個局面看「整個棋盤」的形勢，不只看下的那一點。
//   形勢：棋盤上每一段連續 5 格（橫、直、兩條斜線）裡，只有一方的棋子時，子越多分數越高（2 子、3 子、4 子越來越值錢）。
//         這樣跳三、跳四、還沒連起來的潛力都算得到，而且是整盤一起看。
//   每一步：自己能連五就贏；對手已經有四一定要擋（只看擋的點）；其他照「攻＋守」排好只看前幾名。
// 純函式：不碰 UI。
import { winPoints } from './vcf'
import { defenseCells, nearCells, threatLevel } from './threats'
import { DIRECTIONS, type GomokuState, type Player, type Stone } from './rules'

const WIN = 10_000_000
/** 一段 5 格裡有 1～4 顆同色子的分數 */
const W = [0, 1, 14, 180, 2600]

/** 每一段 5 格的格子編號（依棋盤大小算一次就記住） */
const windowsCache = new Map<number, Int16Array>()
function windows(size: number): Int16Array {
  const hit = windowsCache.get(size)
  if (hit) return hit
  const out: number[] = []
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (const [dx, dy] of DIRECTIONS) {
        const ex = x + dx * 4
        const ey = y + dy * 4
        if (ex < 0 || ey < 0 || ex >= size || ey >= size) continue
        for (let k = 0; k < 5; k++) out.push((y + dy * k) * size + (x + dx * k))
      }
  const arr = Int16Array.from(out)
  windowsCache.set(size, arr)
  return arr
}

/** 整盤形勢（輪到 me 的角度；輪到的人多一點優勢） */
export function evaluate(board: readonly Stone[], size: number, me: Player): number {
  const win = windows(size)
  let mine = 0
  let theirs = 0
  for (let i = 0; i < win.length; i += 5) {
    let a = 0
    let b = 0
    for (let k = 0; k < 5; k++) {
      const v = board[win[i + k]]
      if (v === me) a++
      else if (v) b++
    }
    if (a && !b) mine += W[a]
    else if (b && !a) theirs += W[b]
  }
  return mine * 1.15 - theirs
}

export interface SearchOptions {
  /** 往後看幾手 */
  depth: number
  /** 每一步只看前幾名 */
  width: number
  /** 最多想幾個局面 */
  nodes: number
  /** 排序候選：輪到 state.turn 時，好棋排前面 */
  order: (state: GomokuState) => number[]
  /** 第一步只考慮 candidates（外面已經挑好、檢查過） */
  exact?: boolean
}

interface Ctx extends SearchOptions {
  count: number
  size: number
  overline: boolean
  /** 這一輪想超過上限：結果不算 */
  out: boolean
}

/**
 * 這一步要考慮哪些走法：
 *   對手活三（下一手就能活四／雙四）：只考慮擋它的點＋自己能做出四的點（逼對手先擋）；
 *   其他時候照好壞排序取前幾名。
 */
export function rootMoves(state: GomokuState, width: number, order: (s: GomokuState) => number[]): number[] {
  const ctx = { width, order, size: state.size } as Ctx
  const opp: Player = state.turn === 1 ? 2 : 1
  return movesFor(ctx, state, state.turn, opp)
}

function movesFor(ctx: Ctx, s: GomokuState, me: Player, opp: Player, extra: readonly number[] = []): number[] {
  const board = s.board
  const near = nearCells(board, ctx.size)
  const strong = near.filter((i) => threatLevel(board, ctx.size, i, opp) >= 2)
  const ordered = ctx.order(s)
  if (!strong.length) {
    const out = ordered.slice(0, ctx.width)
    for (const m of extra) if (!out.includes(m)) out.push(m)
    return out
  }
  const keep = new Set<number>(defenseCells(board, ctx.size, strong, opp))
  for (const i of near) if (threatLevel(board, ctx.size, i, me) >= 1) keep.add(i)
  const rank = new Map<number, number>()
  ordered.forEach((m, k) => rank.set(m, k))
  return [...keep].filter((m) => board[m] === 0).sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999))
}

function negamax(ctx: Ctx, s: GomokuState, depth: number, alpha: number, beta: number, ply: number): number {
  const me = s.turn
  const opp: Player = me === 1 ? 2 : 1
  const board = s.board as Stone[]
  if (winPoints(board, ctx.size, me, ctx.overline).length) return WIN - ply
  if (++ctx.count > ctx.nodes) {
    ctx.out = true
    return 0
  }
  const threats = winPoints(board, ctx.size, opp, ctx.overline)
  // 對手兩個四：擋不完
  if (threats.length >= 2) return -(WIN - ply - 1)
  if (!threats.length) {
    // 自己下一手就能活四，而對手連一個四都做不出來：贏定了
    const near = nearCells(board, ctx.size)
    if (near.some((i) => threatLevel(board, ctx.size, i, me) >= 2) && !near.some((i) => threatLevel(board, ctx.size, i, opp) >= 1)) return WIN - ply - 2
  }
  if (depth <= 0) return evaluate(board, ctx.size, me)
  const moves = threats.length ? threats : movesFor(ctx, s, me, opp)
  if (!moves.length) return 0
  let best = -Infinity
  for (const m of moves) {
    board[m] = me
    const v = -negamax(ctx, { ...s, board, turn: opp }, depth - 1, -beta, -alpha, ply + 1)
    board[m] = 0
    if (ctx.out) return 0
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  return best
}

/**
 * 從 candidates 裡挑往後算最好的一手（candidates 已經照好壞排好）。
 * 一層一層往深算（2、4、6…手），每一輪在局面上限內算完才算數，超過就用上一輪的結果——
 * 不會只有第一個候選算得深、後面的都沒算到。
 */
export function searchBest(state: GomokuState, candidates: readonly number[], opt: SearchOptions): number {
  const ctx: Ctx = { ...opt, count: 0, size: state.size, overline: state.options.overlineWins, out: false }
  const board = state.board.slice()
  const me = state.turn
  const opp: Player = me === 1 ? 2 : 1
  const root = { ...state, board }
  const forced = winPoints(board, ctx.size, opp, ctx.overline)
  let moves = forced.length ? forced : opt.exact ? [...candidates] : movesFor(ctx, root, me, opp, candidates)
  if (!moves.length) moves = [...candidates]
  let pick = moves[0]
  for (let depth = 2; depth <= opt.depth; depth += 2) {
    let alpha = -Infinity
    let best = moves[0]
    const scores = new Map<number, number>()
    for (const m of moves) {
      board[m] = me
      const v = -negamax(ctx, { ...state, board, turn: opp }, depth - 1, -Infinity, -alpha, 1)
      board[m] = 0
      if (ctx.out) break
      scores.set(m, v)
      if (v > alpha) {
        alpha = v
        best = m
      }
    }
    if (ctx.out) break
    pick = best
    // 已經看出必勝：不用再算深
    if (alpha >= WIN - 100) break
    // 下一輪先算這一輪最好的
    moves = [...moves].sort((a, b) => (scores.get(b) ?? -Infinity) - (scores.get(a) ?? -Infinity))
  }
  return pick
}
