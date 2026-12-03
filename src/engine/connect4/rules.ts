// 四子棋（雙人）。純函式，不碰畫面。
// 規則（常見的標準玩法）：
//   - 直立的棋盤 7 行 × 6 列。兩人輪流選一行把自己的子丟進去，子會掉到那一行最下面的空格。
//   - 先把自己的四顆子連成一直線（橫、直、斜都算）的人贏。
//   - 棋盤下滿還沒人連成四顆＝和棋。
//   - 紅方（0 號）先下。時間到＝這一手跳過、換對方。可以認輸。
// 格子編號：第 r 列第 c 行＝r × 7 + c（第 0 列在最上面、第 5 列在最下面）。
import type { Result } from '../common/types'

export type Side = 0 | 1
export const COLS = 7
export const ROWS = 6

export interface Connect4State {
  /** 每一格：-1＝空、0＝紅、1＝藍 */
  cells: number[]
  turn: Side
  status: 'playing' | 'done' | 'draw' | 'resigned'
  winner: Side | null
  plies: number
  /** 上一步（畫面做動畫用）：誰下在哪一格；時間到跳過時 cell 是 -1 */
  last: { side: Side; cell: number } | null
  /** 連成四顆（或更多）的那一串，畫面亮起來用 */
  line: number[]
}

export type Connect4Action = { type: 'drop'; col: number } | { type: 'timeout' } | { type: 'resign'; side: Side }
export type Connect4Error = 'over' | 'illegal' | 'full'

const other = (s: Side): Side => (s === 0 ? 1 : 0)

export function createConnect4(): Connect4State {
  return { cells: Array(COLS * ROWS).fill(-1), turn: 0, status: 'playing', winner: null, plies: 0, last: null, line: [] }
}

/** 這一行丟下去會落在第幾列（滿了回傳 -1） */
export function landingRow(cells: readonly number[], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (cells[r * COLS + col] < 0) return r
  return -1
}

/** 還能丟的行 */
export const openCols = (cells: readonly number[]): number[] => Array.from({ length: COLS }, (_, c) => c).filter((c) => cells[c] < 0)

const DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]

/** 經過 (r,c) 的連線：有四顆以上同色連在一起就回傳那一串（只看經過這一格的線） */
export function lineThrough(cells: readonly number[], r: number, c: number): number[] | null {
  const p = cells[r * COLS + c]
  if (p < 0) return null
  for (const [dr, dc] of DIRS) {
    const run = [r * COLS + c]
    for (const k of [1, -1]) {
      let rr = r + dr * k
      let cc = c + dc * k
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && cells[rr * COLS + cc] === p) {
        run.push(rr * COLS + cc)
        rr += dr * k
        cc += dc * k
      }
    }
    if (run.length >= 4) return run.sort((a, b) => a - b)
  }
  return null
}

export function applyConnect4(state: Connect4State, action: Connect4Action): Result<Connect4State, Connect4Error> {
  if (state.status !== 'playing') return { ok: false, reason: 'over' }
  if (action.type === 'resign') return { ok: true, state: { ...state, status: 'resigned', winner: other(action.side), last: null } }
  if (action.type === 'timeout') return { ok: true, state: { ...state, turn: other(state.turn), plies: state.plies + 1, last: { side: state.turn, cell: -1 } } }
  const col = action.col
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return { ok: false, reason: 'illegal' }
  const r = landingRow(state.cells, col)
  if (r < 0) return { ok: false, reason: 'full' }
  const side = state.turn
  const cells = state.cells.slice()
  const cell = r * COLS + col
  cells[cell] = side
  const s: Connect4State = { ...state, cells, turn: other(side), plies: state.plies + 1, last: { side, cell } }
  const line = lineThrough(cells, r, col)
  if (line) return { ok: true, state: { ...s, status: 'done', winner: side, line } }
  if (cells.every((v) => v >= 0)) return { ok: true, state: { ...s, status: 'draw' } }
  return { ok: true, state: s }
}
