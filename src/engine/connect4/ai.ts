// 四子棋的電腦。只看棋盤（四子棋沒有藏起來的資訊）。
// 都用「往後算幾步」（negamax＋alpha-beta），算到底了用局面分數：
//   - 每一段連續的四格（共 69 段）裡只有一方的子：三顆 +5、兩顆 +2；中間那一行的子 +3。
//   - 「聽牌」的空格（自己再下一顆就連成四）：落在對自己有利的高度（紅方從下數第 1、3、5 列，藍方第 2、4、6 列）+9，其他 +4。
//     四子棋下到最後輪到誰下在哪一列是固定的，所以聽牌在哪一列很重要。
//   難度：
//   v1.1.12 使用者嫌難度差太少（低跟高一樣難）：低、中整個往下調。
//   - 低：只看一步、一半的步從前 5 名亂挑，常常沒看到對方下一步就連成四（四成）、偶爾自己能連成四也沒發現（兩成）。
//   - 中：算兩步、四分之一的步從前 3 名挑，偶爾漏擋（15%）。
//   實測 40 局（「會贏就贏、會擋就擋、其他亂下」的新手當基準）：低對新手 27 勝 13 負（以前 40 勝 0 負）、中對低 34 勝 4 負、高對中 14 勝 3 負。
//   - 高：算七步、不失誤。
//   - 挑戰：一層一層往深算（記住算過的局面），10 萬個局面內算多深就多深，常常算到底。
import { nextRandom, type RngState } from '../common/rng'
import type { Level } from '../common/difficulty'
import { applyConnect4, COLS, ROWS, type Connect4Action, type Connect4State } from './rules'

const N = COLS * ROWS
const WIN = 100000
const ORDER = [3, 2, 4, 1, 5, 0, 6]

/** 所有連續四格（橫、直、斜） */
const WINDOWS: number[][] = (() => {
  const out: number[][] = []
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
      ]) {
        const w: number[] = []
        for (let k = 0; k < 4; k++) {
          const rr = r + dr * k
          const cc = c + dc * k
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) break
          w.push(rr * COLS + cc)
        }
        if (w.length === 4) out.push(w)
      }
  return out
})()

export interface Style {
  depth: number
  /** 亂挑的機率、從前幾名挑 */
  whim: number
  pool: number
  /** 漏看對方一步連成四的機率 */
  blind: number
  /** 漏看自己一步連成四的機率 */
  miss: number
  /** 挑戰：一層一層往深算的局面上限（0＝固定深度） */
  budget: number
}
export const CONNECT4_STYLE: Record<Level, Style> = {
  low: { depth: 1, whim: 0.5, pool: 5, blind: 0.4, miss: 0.2, budget: 0 },
  mid: { depth: 2, whim: 0.25, pool: 3, blind: 0.15, miss: 0.05, budget: 0 },
  high: { depth: 7, whim: 0, pool: 1, blind: 0, miss: 0, budget: 0 },
  master: { depth: 0, whim: 0, pool: 1, blind: 0, miss: 0, budget: 100000 },
}

/** 搜尋用的可變棋盤 */
class Board {
  b: Int8Array
  top: Int8Array
  count = 0
  h1 = 0
  h2 = 0
  constructor(cells: readonly number[]) {
    this.b = Int8Array.from(cells)
    this.top = new Int8Array(COLS)
    for (let c = 0; c < COLS; c++) {
      let r = ROWS - 1
      while (r >= 0 && this.b[r * COLS + c] >= 0) r--
      this.top[c] = r
    }
    for (let i = 0; i < N; i++)
      if (this.b[i] >= 0) {
        this.count++
        this.h1 ^= Z1[i * 2 + this.b[i]]
        this.h2 ^= Z2[i * 2 + this.b[i]]
      }
  }
  play(c: number, p: number) {
    const i = this.top[c] * COLS + c
    this.b[i] = p
    this.top[c]--
    this.count++
    this.h1 ^= Z1[i * 2 + p]
    this.h2 ^= Z2[i * 2 + p]
    return i
  }
  undo(c: number) {
    this.top[c]++
    const i = this.top[c] * COLS + c
    const p = this.b[i]
    this.b[i] = -1
    this.count--
    this.h1 ^= Z1[i * 2 + p]
    this.h2 ^= Z2[i * 2 + p]
  }
  /** p 下在 c 這一行會不會直接連成四 */
  wins(c: number, p: number): boolean {
    const r = this.top[c]
    if (r < 0) return false
    const b = this.b
    for (const [dr, dc] of DIRS) {
      let n = 1
      for (const k of [1, -1]) {
        let rr = r + dr * k
        let cc = c + dc * k
        while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === p) {
          n++
          rr += dr * k
          cc += dc * k
        }
      }
      if (n >= 4) return true
    }
    return false
  }
}
const DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]
// 記住算過的局面用的隨機碼（固定種子，結果每次都一樣）
const Z1 = new Int32Array(N * 2)
const Z2 = new Int32Array(N * 2)
{
  let x = 0x9e3779b9
  const nx = () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return x | 0
  }
  for (let i = 0; i < N * 2; i++) {
    Z1[i] = nx()
    Z2[i] = nx()
  }
}

/** 局面分數（從 p 的角度看） */
export function evaluate(b: Int8Array, p: number): number {
  let score = 0
  const threat = new Int8Array(N * 2)
  for (const w of WINDOWS) {
    let mine = 0
    let theirs = 0
    let empty = -1
    for (const i of w) {
      const v = b[i]
      if (v === p) mine++
      else if (v >= 0) theirs++
      else empty = i
    }
    if (mine && theirs) continue
    if (mine === 3) {
      score += 5
      threat[empty * 2] = 1
    } else if (mine === 2) score += 2
    else if (theirs === 3) {
      score -= 5
      threat[empty * 2 + 1] = 1
    } else if (theirs === 2) score -= 2
  }
  for (let r = 0; r < ROWS; r++) {
    const v = b[r * COLS + 3]
    if (v === p) score += 3
    else if (v >= 0) score -= 3
  }
  // 聽牌的高度：紅方（0）喜歡從下數奇數列、藍方（1）喜歡偶數列
  for (let i = 0; i < N; i++) {
    const fromBottom = ROWS - Math.floor(i / COLS)
    const oddRow = fromBottom % 2 === 1
    if (threat[i * 2]) score += (p === 0) === oddRow ? 9 : 4
    if (threat[i * 2 + 1]) score -= (p === 0) !== oddRow ? 9 : 4
  }
  return score
}

interface Entry {
  depth: number
  value: number
  flag: 0 | 1 | 2 // 0 準確、1 下限、2 上限
  move: number
}

class Search {
  nodes = 0
  budget = Infinity
  aborted = false
  tt = new Map<number, Entry>()
  /** 之前造成剪枝的步（每一格一個分數），排序時先算 */
  hist = new Int32Array(N)
  constructor(public bd: Board) {}
  /** 走法順序：記住的最好步 → 歷史分數高的 → 靠中間的 */
  order(first: number): number[] {
    const bd = this.bd
    const out = ORDER.filter((c) => bd.top[c] >= 0 && c !== first)
    const h = this.hist
    out.sort((a, b) => h[bd.top[b] * COLS + b] - h[bd.top[a] * COLS + a])
    return first >= 0 && bd.top[first] >= 0 ? [first, ...out] : out
  }
  key() {
    return (this.bd.h1 >>> 0) + (this.bd.h2 & 0x1fffff) * 4294967296
  }
  negamax(depth: number, alpha: number, beta: number, p: number): number {
    const bd = this.bd
    if (++this.nodes > this.budget) {
      this.aborted = true
      return 0
    }
    // 一步就贏
    for (const c of ORDER) if (bd.top[c] >= 0 && bd.wins(c, p)) return WIN - bd.count - 1
    if (bd.count >= N - 1) return 0
    const q = 1 - p
    // 對方有兩個以上一步就贏的點，擋不完
    let forced = -1
    let threats = 0
    for (const c of ORDER)
      if (bd.top[c] >= 0 && bd.wins(c, q)) {
        threats++
        forced = c
      }
    if (threats >= 2) return -(WIN - bd.count - 2)
    if (depth <= 0) return evaluate(bd.b, p)
    const a0 = alpha
    const k = this.key()
    const hit = this.tt.get(k)
    let first = -1
    if (hit) {
      if (hit.depth >= depth) {
        if (hit.flag === 0) return hit.value
        if (hit.flag === 1 && hit.value >= beta) return hit.value
        if (hit.flag === 2 && hit.value <= alpha) return hit.value
      }
      first = hit.move
    }
    const moves = forced >= 0 ? [forced] : this.order(first)
    let best = -Infinity
    let bestMove = -1
    for (const c of moves) {
      if (bd.top[c] < 0) continue
      bd.play(c, p)
      const v = -this.negamax(depth - 1, -beta, -alpha, q)
      bd.undo(c)
      if (this.aborted) return 0
      if (v > best) {
        best = v
        bestMove = c
      }
      if (v > alpha) alpha = v
      if (alpha >= beta) {
        this.hist[bd.top[c] * COLS + c] += depth * depth
        break
      }
    }
    this.tt.set(k, { depth, value: best, flag: best <= a0 ? 2 : best >= beta ? 1 : 0, move: bestMove })
    return best
  }
}

/** 每一行的分數（固定深度，全部算清楚，給亂挑用） */
function rootScores(s: Connect4State, depth: number): { col: number; v: number }[] {
  const bd = new Board(s.cells)
  const se = new Search(bd)
  const p = s.turn
  const out: { col: number; v: number }[] = []
  for (const c of ORDER) {
    if (bd.top[c] < 0) continue
    if (bd.wins(c, p)) {
      out.push({ col: c, v: WIN })
      continue
    }
    bd.play(c, p)
    const v = -se.negamax(depth - 1, -Infinity, Infinity, 1 - p)
    bd.undo(c)
    out.push({ col: c, v })
  }
  return out
}

/** 分數一樣好的步裡挑一步（v0.56.1：以前直接挑排序第一的那一行，算到「怎麼下都和棋」時就一直往同一行疊、滿了才換下一行，
 *  看起來像亂下）：再看下了之後的局面（evaluate）、靠中間一點，加一點點亂數 */
function tieBreak(s: Connect4State, cols: number[], rand: () => number): number {
  if (cols.length === 1) return cols[0]
  const bd = new Board(s.cells)
  const p = s.turn
  let best = cols[0]
  let bestV = -Infinity
  for (const c of cols) {
    bd.play(c, p)
    const v = evaluate(bd.b, p) - Math.abs(c - 3) * 0.6 + rand() * 1.5
    bd.undo(c)
    if (v > bestV) {
      bestV = v
      best = c
    }
  }
  return best
}

/** 差不多一樣好：勝負已定（贏、輸、和）的分數要一模一樣，其他的差 TIE 以內 */
const TIE = 2
const sameAs = (v: number, best: number) => (Math.abs(best) >= WIN - N || best === 0 ? v === best : v >= best - TIE)

/** 挑戰：一層一層往深算，局面數到上限就用上一層的結果；回傳最後算完那一層差不多一樣好的步 */
function deepPick(s: Connect4State, budget: number): number[] {
  const bd = new Board(s.cells)
  const se = new Search(bd)
  se.budget = budget
  const p = s.turn
  let best = ORDER.find((c) => bd.top[c] >= 0)!
  let good = [best]
  for (let depth = 1; depth <= N - bd.count; depth++) {
    let alpha = -Infinity
    let pick = -1
    const vals: { c: number; v: number }[] = []
    const hit = se.tt.get(se.key())
    const order = hit && hit.move >= 0 ? [best, ...ORDER.filter((c) => c !== best)] : ORDER
    for (const c of order) {
      if (bd.top[c] < 0) continue
      if (bd.wins(c, p)) return [c]
      bd.play(c, p)
      // 視窗放寬 TIE：跟目前最好差不多的步也算出準確的分數（才知道哪些一樣好）
      const v = -se.negamax(depth - 1, -Infinity, -(alpha - TIE - 1), 1 - p)
      bd.undo(c)
      if (se.aborted) break
      vals.push({ c, v })
      if (v > alpha) {
        alpha = v
        pick = c
      }
    }
    if (se.aborted) break
    if (pick >= 0) {
      best = pick
      good = vals.filter((x) => sameAs(x.v, alpha)).map((x) => x.c)
    }
    se.tt.set(se.key(), { depth, value: alpha, flag: 0, move: best })
    // 確定贏或確定輸了就不用再往深算
    if (Math.abs(alpha) >= WIN - N) break
  }
  return good
}

export function chooseConnect4Action(s: Connect4State, level: Level, rng: RngState): [Connect4Action, RngState] {
  const st = CONNECT4_STYLE[level]
  const p = s.turn
  let r: number
  const rand = () => {
    ;[r, rng] = nextRandom(rng)
    return r
  }
  const bd = new Board(s.cells)
  const open = ORDER.filter((c) => bd.top[c] >= 0)
  if (!open.length) return [{ type: 'timeout' }, rng]
  // 開局：先手下中間；後手第一手在中間三行裡挑（每局不一樣）
  if (bd.count === 0 && (level === 'high' || level === 'master')) return [{ type: 'drop', col: 3 }, rng]
  if (bd.count === 1 && (level === 'high' || level === 'master')) return [{ type: 'drop', col: [2, 3, 4][Math.floor(rand() * 3)] }, rng]
  // 一步就贏
  const win = open.find((c) => bd.wins(c, p))
  if (win !== undefined && (st.miss === 0 || rand() >= st.miss)) return [{ type: 'drop', col: win }, rng]
  // 擋對方一步連成四（低偶爾漏看）
  const block = open.find((c) => bd.wins(c, 1 - p))
  if (block !== undefined && rand() >= st.blind) return [{ type: 'drop', col: block }, rng]
  if (st.budget > 0) return [{ type: 'drop', col: tieBreak(s, deepPick(s, st.budget), rand) }, rng]
  const scored = rootScores(s, st.depth)
  scored.sort((a, b) => b.v - a.v)
  if (st.whim > 0 && rand() < st.whim) {
    const k = Math.floor(rand() * Math.min(st.pool, scored.length))
    return [{ type: 'drop', col: scored[k].col }, rng]
  }
  const top = scored[0].v
  return [{ type: 'drop', col: tieBreak(s, scored.filter((x) => sameAs(x.v, top)).map((x) => x.col), rand) }, rng]
}

/** 測試、模擬用：照兩邊的難度下到結束 */
export function playOut(s: Connect4State, levels: [Level, Level], rng: RngState): [Connect4State, RngState] {
  let st = s
  while (st.status === 'playing') {
    let a: Connect4Action
    ;[a, rng] = chooseConnect4Action(st, levels[st.turn], rng)
    const r = applyConnect4(st, a)
    if (!r.ok) throw new Error(r.reason)
    st = r.state
  }
  return [st, rng]
}
