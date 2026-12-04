// 五子棋「連續活三、衝四取勝」（VCT）：一直做出四或活三逼對手擋，最後做出活四／雙四或連五。
// 挑戰難度用來找必勝的下法，也用來檢查「下了這手之後對手會不會有必勝的下法」（防守）。
// 對手擋活三時可以擋在任何一個有用的空格，也可以先衝四（我照擋，再回來擋活三）。
// 有上限：想太多就當「找不到」（寧可漏掉，不會亂說有必勝）。純函式。
import type { GomokuState, Player, Stone } from './rules'
import { DIRECTIONS } from './rules'
import { defenseCells, nearCells, threatLevel } from './threats'
import { winPoints } from './vcf'

interface Ctx {
  size: number
  overline: boolean
  nodes: number
  limit: number
}

const other = (p: Player): Player => (p === 1 ? 2 : 1)

/** 下了之後能做出活四／雙四的點（＝活三） */
function strongPoints(board: readonly Stone[], size: number, near: readonly number[], p: Player): number[] {
  return near.filter((i) => board[i] === 0 && threatLevel(board, size, i, p) >= 2)
}

/** 剛下在 at 的子造成的活三：只會在經過 at 的四條線上（前後 4 格內） */
function strongAround(board: readonly Stone[], size: number, at: number, p: Player): number[] {
  const x = at % size
  const y = (at - x) / size
  const out: number[] = []
  for (const [dx, dy] of DIRECTIONS)
    for (let k = -4; k <= 4; k++) {
      if (!k) continue
      const xx = x + dx * k
      const yy = y + dy * k
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue
      const i = yy * size + xx
      if (board[i] === 0 && !out.includes(i) && threatLevel(board, size, i, p) >= 2) out.push(i)
    }
  return out
}

/** 可能做出活三的位置：在只有自己 2 子、沒有對手子的 5 格段裡的空格 */
function threeCands(board: readonly Stone[], size: number, p: Player): number[] {
  const seen = new Uint8Array(board.length)
  const out: number[] = []
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== p) continue
    const x = i % size
    const y = (i - x) / size
    for (const [dx, dy] of DIRECTIONS)
      for (let s = -4; s <= 0; s++) {
        const sx = x + dx * s
        const sy = y + dy * s
        const ex = sx + dx * 4
        const ey = sy + dy * 4
        if (sx < 0 || sy < 0 || sx >= size || sy >= size || ex < 0 || ey < 0 || ex >= size || ey >= size) continue
        let own = 0
        let bad = false
        for (let k = 0; k < 5 && !bad; k++) {
          const v = board[(sy + dy * k) * size + (sx + dx * k)]
          if (v === p) own++
          else if (v) bad = true
        }
        if (bad || own !== 2) continue
        for (let k = 0; k < 5; k++) {
          const j = (sy + dy * k) * size + (sx + dx * k)
          if (!board[j] && !seen[j]) {
            seen[j] = 1
            out.push(j)
          }
        }
      }
  }
  return out
}

/** 輪到 me（攻方）：有沒有連續活三衝四取勝的第一手 */
function attack(ctx: Ctx, board: Stone[], me: Player, depth: number): number {
  if (++ctx.nodes > ctx.limit || depth <= 0) return -1
  const opp = other(me)
  const mine = winPoints(board, ctx.size, me, ctx.overline)
  if (mine.length) return mine[0]
  // 對手已經有四：這一手一定要擋，不算進攻
  if (winPoints(board, ctx.size, opp, ctx.overline).length) return -1
  const near = nearCells(board, ctx.size)
  // 棋盤越滿、每個局面要看的格子越多：照格子數多算一點，後半盤也不會想太久
  ctx.nodes += near.length / 40
  const fours = near.filter((i) => threatLevel(board, ctx.size, i, me) >= 1)
  let oppFours: boolean | null = null
  // 先試衝四（對手只能擋一個點）
  for (const p of fours) {
    const lv = threatLevel(board, ctx.size, p, me)
    board[p] = me
    const threats = winPoints(board, ctx.size, me, ctx.overline)
    let ok = false
    if (threats.length >= 2) ok = true
    else if (lv >= 2 && !(oppFours ??= near.some((i) => !board[i] && threatLevel(board, ctx.size, i, opp) >= 1))) ok = true
    else if (threats.length === 1) {
      const b = threats[0]
      board[b] = opp
      ok = attack(ctx, board, me, depth - 1) >= 0
      board[b] = 0
    }
    board[p] = 0
    if (ok) return p
    if (ctx.nodes > ctx.limit) return -1
  }
  // 再試做活三（對手擋得到的點都要試過）
  if (depth < 2) return -1
  for (const p of threeCands(board, ctx.size, me)) {
    if (fours.includes(p)) continue
    board[p] = me
    const ok = strongAround(board, ctx.size, p, me).length > 0 && defend(ctx, board, me, depth - 1)
    board[p] = 0
    if (ok) return p
    if (ctx.nodes > ctx.limit) return -1
  }
  return -1
}

/** 輪到守方：攻方有活三。守方每一種擋法（含先衝四）攻方都還贏得了嗎 */
function defend(ctx: Ctx, board: Stone[], me: Player, depth: number): boolean {
  if (++ctx.nodes > ctx.limit) return false
  const opp = other(me)
  // 守方能直接連五：攻方輸
  if (winPoints(board, ctx.size, opp, ctx.overline).length) return false
  const near = nearCells(board, ctx.size)
  ctx.nodes += near.length / 40
  const strong = strongPoints(board, ctx.size, near, me)
  if (!strong.length) return attack(ctx, board, me, depth) >= 0
  const tries = new Set<number>(defenseCells(board, ctx.size, strong, me))
  for (const i of near) if (threatLevel(board, ctx.size, i, opp) >= 1) tries.add(i)
  for (const d of tries) {
    if (board[d]) continue
    board[d] = opp
    let win: boolean
    const counter = winPoints(board, ctx.size, opp, ctx.overline)
    if (counter.length >= 2) win = false
    else if (counter.length === 1) {
      // 守方衝四：攻方照擋，守方再回來擋
      const b = counter[0]
      board[b] = me
      win = winPoints(board, ctx.size, me, ctx.overline).length >= 2 || defend(ctx, board, me, depth - 1)
      board[b] = 0
    } else win = attack(ctx, board, me, depth) >= 0
    board[d] = 0
    if (!win) return false
  }
  return true
}

/** 輪到 who 的話，有沒有連續活三衝四取勝；有就回傳第一手（找不到或想太多回傳 -1） */
export function findVct(state: GomokuState, who: Player = state.turn, depth = 7, limit = 2500): number {
  const ctx: Ctx = { size: state.size, overline: state.options.overlineWins, nodes: 0, limit }
  return attack(ctx, state.board.slice(), who, depth)
}
