// 角力棋（Abalone，雙人）。純函式，不碰畫面。
// 規則（官方規則）：
//   - 六角形棋盤，每邊 5 格，共 61 格；每人 14 顆彈珠。0 號（黑）先走。
//   - 每一步：把自己 1～3 顆「排成一直線、相鄰」的彈珠，往六個方向之一移動一格。
//       直推（沿著那條線的方向）：最前面那顆的前一格要是空的，或是能推（見下面）。
//       橫移（不是沿著線的方向）：每一顆要去的格子都要是空的；橫移不能推人。
//   - 推（Sumito）：直推時前面是對方的彈珠，而且自己這一排比對方那一排多（3 推 2、3 推 1、2 推 1），
//     對方那一排後面是空格或棋盤外面，就把對方整排往前推一格；推到棋盤外面的就出局。
//     對方後面緊跟著自己的彈珠、或是一樣多（1 對 1、2 對 2、3 對 3）都推不動。自己的彈珠不能走出棋盤。
//   - 先把對方 6 顆推出棋盤的人贏。
//   - （我們加的）整局走了 MAX_PLIES 步還沒分出來：推出比較多顆的贏，一樣多和棋。時間到＝這一步跳過；可以認輸。
// 格子：軸座標 (q, r)，|q|、|r|、|q + r| 都 ≤ 4；照列（r 由 -4 到 4，上到下）、每列由左到右編號 0～60。
// 畫面上 0 號在下面（r 大的那邊），1 號在上面。
import type { Result } from '../common/types'

export type Side = 0 | 1
export const R = 4
export const CELLS = 61
export const MARBLES = 14
/** 推出幾顆就贏 */
export const WIN_OFF = 6
export const MAX_PLIES = 300
export type Layout = 'standard' | 'belgian'

/** 每一格的軸座標 */
export const QR: readonly [number, number][] = (() => {
  const out: [number, number][] = []
  for (let r = -R; r <= R; r++) for (let q = Math.max(-R, -R - r); q <= Math.min(R, R - r); q++) out.push([q, r])
  return out
})()
const INDEX = new Map(QR.map(([q, r], i) => [`${q},${r}`, i]))
/** (q, r) 是第幾格（棋盤外面 -1） */
export const cellOf = (q: number, r: number) => INDEX.get(`${q},${r}`) ?? -1
/** 六個方向：0 右、1 右上、2 左上、3 左、4 左下、5 右下（對面的方向＝(d + 3) % 6） */
export const DIRS: readonly [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
]
/** 每一格往每個方向的下一格（-1＝出界） */
export const STEP: readonly number[][] = QR.map(([q, r]) => DIRS.map(([dq, dr]) => cellOf(q + dq, r + dr)))
/** 離中心幾格 */
export const RING: readonly number[] = QR.map(([q, r]) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)))

export interface AbaloneState {
  /** 每一格的彈珠編號（-1＝空）：0～13 是 0 號的、14～27 是 1 號的 */
  board: number[]
  turn: Side
  /** 每個人被推出去幾顆 */
  lost: [number, number]
  status: 'playing' | 'pushed' | 'resigned' | 'limit'
  winner: Side | null
  plies: number
  /** 上一步：哪幾顆彈珠（編號）從哪格到哪格（-1＝被推出棋盤） */
  last: { side: Side; moves: [number, number, number][] } | null
}

export type AbaloneAction = { type: 'move'; cells: number[]; dir: number } | { type: 'timeout' } | { type: 'resign'; side: Side }
export type AbaloneError = 'over' | 'notYours' | 'notLine' | 'blocked' | 'tooFew' | 'off' | 'bad'

export const ownerOf = (id: number): Side => (id < MARBLES ? 0 : 1)
const other = (s: Side): Side => (s === 0 ? 1 : 0)

/** 開局擺法：標準（每人兩排加三顆）、比利時雛菊（每人兩朵 7 顆的花） */
export function startCells(layout: Layout, side: Side): number[] {
  const flip = (cells: number[]) => cells.map((i) => cellOf(-QR[i][0], -QR[i][1]))
  if (layout === 'belgian') {
    // 比利時雛菊（比賽常用）：0 號左下、右上各一朵；1 號左上、右下各一朵（每朵＝中心＋旁邊 6 格）
    const daisy = (q: number, r: number) => [cellOf(q, r), ...STEP[cellOf(q, r)]]
    return side === 0 ? [...daisy(-3, 3), ...daisy(3, -3)] : [...daisy(0, -3), ...daisy(0, 3)]
  }
  // 標準：0 號下面兩排（5＋6 顆）＋第三排中間 3 顆；1 號轉半圈
  const mine = QR.map((_, i) => i).filter((i) => {
    const [q, r] = QR[i]
    return r === 4 || r === 3 || (r === 2 && q >= -2 && q <= 0)
  })
  return side === 0 ? mine : flip(mine)
}

export function createAbalone(layout: Layout = 'standard'): AbaloneState {
  const board = Array(CELLS).fill(-1)
  startCells(layout, 0).forEach((c, k) => (board[c] = k))
  startCells(layout, 1).forEach((c, k) => (board[c] = MARBLES + k))
  return { board, turn: 0, lost: [0, 0], status: 'playing', winner: null, plies: 0, last: null }
}

/** 這幾格是不是排成一直線、相鄰（1～3 格）：是的話回傳由一頭排到另一頭的順序與線的方向（0～2；單顆 -1） */
export function lineOf(cells: readonly number[]): { cells: number[]; axis: number } | null {
  const n = cells.length
  if (n < 1 || n > 3 || new Set(cells).size !== n || cells.some((c) => c < 0 || c >= CELLS)) return null
  if (n === 1) return { cells: [cells[0]], axis: -1 }
  for (let d = 0; d < 3; d++) {
    // 找一頭：往反方向沒有同一組的
    const set = new Set(cells)
    const head = cells.find((c) => !set.has(STEP[c][d + 3]))
    if (head === undefined) continue
    const seq = [head]
    while (seq.length < n) {
      const nx = STEP[seq[seq.length - 1]][d]
      if (nx < 0 || !set.has(nx)) break
      seq.push(nx)
    }
    if (seq.length === n) return { cells: seq, axis: d }
  }
  return null
}

/** 試著移動：成功回傳每顆彈珠的 [編號, 從, 到]（到 -1＝被推出去），失敗回傳原因 */
export function tryMove(board: readonly number[], side: Side, cells: readonly number[], dir: number): [number, number, number][] | AbaloneError {
  if (dir < 0 || dir > 5 || !Number.isInteger(dir)) return 'bad'
  if (cells.some((c) => board[c] < 0 || ownerOf(board[c]) !== side)) return 'notYours'
  const line = lineOf(cells)
  if (!line) return 'notLine'
  const seq = line.cells
  const inline = line.axis === -1 || dir % 3 === line.axis
  const moves: [number, number, number][] = []
  if (!inline) {
    // 橫移：每一顆的前面都要是空的
    for (const c of seq) {
      const to = STEP[c][dir]
      if (to < 0) return 'off'
      if (board[to] >= 0) return 'blocked'
      moves.push([board[c], c, to])
    }
    return moves
  }
  // 直推：從後面排到前面（往 dir 走，最前面那顆在最後）
  const order = dir === line.axis || line.axis === -1 ? seq : [...seq].reverse()
  const front = order[order.length - 1]
  let at = STEP[front][dir]
  if (at < 0) return 'off'
  // 前面對方的那一排
  const foes: number[] = []
  while (at >= 0 && board[at] >= 0) {
    if (ownerOf(board[at]) === side) return 'blocked'
    foes.push(at)
    at = STEP[at][dir]
  }
  if (foes.length && foes.length >= order.length) return 'tooFew'
  // 推人（從最前面那顆開始挪）
  for (let k = foes.length - 1; k >= 0; k--) moves.push([board[foes[k]], foes[k], STEP[foes[k]][dir]])
  for (let k = order.length - 1; k >= 0; k--) moves.push([board[order[k]], order[k], STEP[order[k]][dir]])
  return moves
}

/** 所有能走的步（同一組彈珠照線的順序只列一次） */
export function legalMoves(s: Pick<AbaloneState, 'board' | 'turn'>): { cells: number[]; dir: number; push: number; off: boolean }[] {
  const out: { cells: number[]; dir: number; push: number; off: boolean }[] = []
  const side = s.turn
  const b = s.board
  const groups: number[][] = []
  for (let c = 0; c < CELLS; c++) {
    if (b[c] < 0 || ownerOf(b[c]) !== side) continue
    groups.push([c])
    for (let d = 0; d < 3; d++) {
      const n1 = STEP[c][d]
      if (n1 < 0 || b[n1] < 0 || ownerOf(b[n1]) !== side) continue
      groups.push([c, n1])
      const n2 = STEP[n1][d]
      if (n2 >= 0 && b[n2] >= 0 && ownerOf(b[n2]) === side) groups.push([c, n1, n2])
    }
  }
  for (const g of groups) {
    for (let d = 0; d < 6; d++) {
      const m = tryMove(b, side, g, d)
      if (typeof m === 'string') continue
      const push = m.filter(([id]) => ownerOf(id) !== side).length
      out.push({ cells: g, dir: d, push, off: m.some(([, , to]) => to < 0) })
    }
  }
  return out
}

export function applyAbalone(s: AbaloneState, a: AbaloneAction): Result<AbaloneState, AbaloneError> {
  if (s.status !== 'playing') return { ok: false, reason: 'over' }
  if (a.type === 'resign') return { ok: true, state: { ...s, status: 'resigned', winner: other(a.side), last: null } }
  if (a.type === 'timeout') return { ok: true, state: { ...s, turn: other(s.turn), plies: s.plies + 1, last: null } }
  const m = tryMove(s.board, s.turn, a.cells, a.dir)
  if (typeof m === 'string') return { ok: false, reason: m }
  const board = s.board.slice()
  for (const [, from] of m) board[from] = -1
  const lost: [number, number] = [s.lost[0], s.lost[1]]
  for (const [id, , to] of m) {
    if (to >= 0) board[to] = id
    else lost[ownerOf(id)]++
  }
  const plies = s.plies + 1
  const foe = other(s.turn)
  let status: AbaloneState['status'] = 'playing'
  let winner: Side | null = null
  if (lost[foe] >= WIN_OFF) {
    status = 'pushed'
    winner = s.turn
  } else if (plies >= MAX_PLIES) {
    status = 'limit'
    winner = lost[0] === lost[1] ? null : lost[0] < lost[1] ? 0 : 1
  }
  return { ok: true, state: { board, turn: foe, lost, status, winner, plies, last: { side: s.turn, moves: m } } }
}

/** 還在棋盤上的彈珠數 */
export const countOf = (b: readonly number[], side: Side) => b.reduce((n, id) => n + (id >= 0 && ownerOf(id) === side ? 1 : 0), 0)
