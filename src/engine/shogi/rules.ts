// 將棋規則引擎（本將棋，日本將棋連盟的正式規則）。純函式，狀態可序列化成 JSON。
//   棋盤：81 格，index = 列 × 9 + 行；列 0 在上（後手那邊）、列 8 在下（先手那邊）；行 0 是畫面左邊。
//   棋子：大寫先手（0 號，往上走）、小寫後手（1 號，往下走）；升變的前面加 '+'（'+P'、'+r'）；'' 空格。
//     K 玉／王、R 飛車、B 角行、G 金將、S 銀將、N 桂馬、L 香車、P 步兵。
//   吃到的子變成自己的「持駒」（升變的翻回原本的樣子），之後可以打到棋盤上任何空格（打入）。
//   升變：走進、走出或在敵陣（對方那邊的三列）裡走，可以選擇升變；步、香走到最後一列、桂走到最後兩列一定要升變。
//   打入的限制：不能打在走不動的地方（步、香最後一列，桂最後兩列）；二步（同一行已經有自己沒升變的步）；
//     打步詰（打步直接把對方將死）。
//   結束：對方沒有合法的步（被將死）就贏；認輸；時間到（被將軍時時間到直接算輸，其他時候跳過這一步）；
//     千日手：同一局面（棋盤、持駒、輪到誰都一樣）第四次出現＝和棋；但其中一方一路都在將軍（連續王手的千日手）＝將軍的那方輸；
//     400 步（MAX_PLIES）還沒分出來＝和棋（我定的，正式的「持將棋」算點太複雜）。

export type Side = 0 | 1
/** 持駒的種類（打入用） */
export type Hand = 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P'
export const HANDS: readonly Hand[] = ['R', 'B', 'G', 'S', 'N', 'L', 'P']

export interface ShogiMove {
  /** 打入時是 -1 */
  from: number
  to: number
  /** 升變 */
  promo?: boolean
  /** 打入哪一種持駒 */
  drop?: Hand
}

export type ShogiStatus = 'playing' | 'checkmate' | 'repetition' | 'perpetual' | 'resigned' | 'timeout' | 'limit'

export interface ShogiState {
  board: string[]
  /** 兩邊的持駒：照 HANDS 的順序記幾張 */
  hands: [number[], number[]]
  turn: Side
  /** 每一步之後的局面代碼（history[0] 是開局） */
  history: string[]
  /** 每一步：走的人 × 2 ＋（這一步有沒有將軍）；log[k] 對應 history[k + 1] */
  log: number[]
  status: ShogiStatus
  winner: Side | null
  lastMove: ShogiMove | null
  /** 被吃掉的子（吃到當下的樣子，照順序） */
  captured: string[]
  plies: number
}

export type ShogiAction = { type: 'move'; move: ShogiMove } | { type: 'resign'; side: Side } | { type: 'timeout' }
export type ShogiError = 'over' | 'illegal' | 'nifu' | 'uchifuzume' | 'selfCheck'

export const MAX_PLIES = 400
export const N = 9

export const START = 'lnsgkgsnl' + '.r.....b.' + 'ppppppppp' + '.'.repeat(27) + 'PPPPPPPPP' + '.B.....R.' + 'LNSGKGSNL'

export const rowOf = (i: number) => Math.floor(i / N)
export const colOf = (i: number) => i % N
export const sideOf = (p: string): Side => (p[p.length - 1] === p[p.length - 1].toUpperCase() ? 0 : 1)
/** 去掉升變、轉成大寫的種類（K R B G S N L P） */
export const baseOf = (p: string) => p[p.length - 1].toUpperCase()
export const isPromoted = (p: string) => p[0] === '+'
/** 大寫、帶升變記號的種類（'+R'、'P'…） */
export const kindOf = (p: string) => (isPromoted(p) ? '+' : '') + baseOf(p)
const mk = (kind: string, side: Side) => (side === 0 ? kind : kind.toLowerCase())
export const canPromoteKind = (base: string) => base !== 'K' && base !== 'G'

// ── 走法（先手的方向：列往上是 -1） ──
type D = readonly [number, number]
const GOLD: D[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]]
const KING: D[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]
const DIAG: D[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]]
const ORTHO: D[] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const STEPS: Record<string, D[]> = {
  K: KING,
  G: GOLD,
  S: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]],
  N: [[-2, -1], [-2, 1]],
  P: [[-1, 0]],
  L: [],
  B: [],
  R: [],
  '+P': GOLD,
  '+L': GOLD,
  '+N': GOLD,
  '+S': GOLD,
  '+B': ORTHO,
  '+R': DIAG,
}
const SLIDES: Record<string, D[]> = { L: [[-1, 0]], B: DIAG, R: ORTHO, '+B': DIAG, '+R': ORTHO }

/** 這一種棋子能不能往 (dr, dc) 方向動 dist 格（先手的方向；dist > 1 只有飛的才行） */
function reaches(kind: string, dr: number, dc: number, dist: number): boolean {
  if (SLIDES[kind]?.some(([r, c]) => r === dr && c === dc)) return true
  return dist === 1 && STEPS[kind].some(([r, c]) => r === dr && c === dc)
}

/** sq 這一格有沒有被 by 那一方的棋子攻擊 */
export function attacked(board: readonly string[], sq: number, by: Side): boolean {
  const r0 = rowOf(sq)
  const c0 = colOf(sq)
  for (const [dr, dc] of KING) {
    let r = r0 + dr
    let c = c0 + dc
    let dist = 1
    while (r >= 0 && r < N && c >= 0 && c < N) {
      const p = board[r * N + c]
      if (p) {
        // 棋子在 sq 的 (dr, dc) 方向，要往 (-dr, -dc) 走才打得到；後手的方向上下顛倒
        if (sideOf(p) === by && reaches(kindOf(p), by === 0 ? -dr : dr, -dc, dist)) return true
        break
      }
      r += dr
      c += dc
      dist++
    }
  }
  // 桂馬：先手的桂在 sq 下面兩列、左右一行
  const kr = r0 + (by === 0 ? 2 : -2)
  if (kr >= 0 && kr < N)
    for (const kc of [c0 - 1, c0 + 1]) {
      if (kc < 0 || kc >= N) continue
      const p = board[kr * N + kc]
      if (p && sideOf(p) === by && kindOf(p) === 'N') return true
    }
  return false
}

export const kingSquare = (board: readonly string[], side: Side) => board.indexOf(side === 0 ? 'K' : 'k')
export function inCheck(board: readonly string[], side: Side): boolean {
  const k = kingSquare(board, side)
  return k >= 0 && attacked(board, k, side === 0 ? 1 : 0)
}

/** 敵陣：先手是最上面三列，後手是最下面三列 */
export const inZone = (sq: number, side: Side) => (side === 0 ? rowOf(sq) <= 2 : rowOf(sq) >= 6)
/** 走到這裡之後走不動了（一定要升變／不能打在這裡） */
export function deadEnd(base: string, sq: number, side: Side): boolean {
  const rank = side === 0 ? rowOf(sq) : N - 1 - rowOf(sq)
  if (base === 'P' || base === 'L') return rank === 0
  if (base === 'N') return rank <= 1
  return false
}

/** 從 from 走到 to 能不能升變、一定要升變 */
export function promotion(board: readonly string[], from: number, to: number): { can: boolean; must: boolean } {
  const p = board[from]
  if (!p || isPromoted(p) || !canPromoteKind(baseOf(p))) return { can: false, must: false }
  const side = sideOf(p)
  const can = inZone(from, side) || inZone(to, side)
  return { can, must: can && deadEnd(baseOf(p), to, side) }
}

/** 這顆棋子能到的格子（不管會不會讓自己被將軍） */
function reachFrom(board: readonly string[], from: number): number[] {
  const p = board[from]
  if (!p) return []
  const side = sideOf(p)
  const kind = kindOf(p)
  const out: number[] = []
  const r0 = rowOf(from)
  const c0 = colOf(from)
  const f = side === 0 ? 1 : -1
  for (const [dr, dc] of STEPS[kind]) {
    const r = r0 + dr * f
    const c = c0 + dc
    if (r < 0 || r >= N || c < 0 || c >= N) continue
    const q = board[r * N + c]
    if (!q || sideOf(q) !== side) out.push(r * N + c)
  }
  for (const [dr, dc] of SLIDES[kind] ?? []) {
    let r = r0 + dr * f
    let c = c0 + dc
    while (r >= 0 && r < N && c >= 0 && c < N) {
      const q = board[r * N + c]
      if (q) {
        if (sideOf(q) !== side) out.push(r * N + c)
        break
      }
      out.push(r * N + c)
      r += dr * f
      c += dc
    }
  }
  return out
}

/** 有沒有同一行的自己沒升變的步（二步） */
function pawnOnFile(board: readonly string[], col: number, side: Side): boolean {
  const me = side === 0 ? 'P' : 'p'
  for (let r = 0; r < N; r++) if (board[r * N + col] === me) return true
  return false
}

const aligned = (a: number, b: number) => {
  const dr = rowOf(a) - rowOf(b)
  const dc = colOf(a) - colOf(b)
  return dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc)
}

/** 走這一步之後自己的玉有沒有被將（在原本的棋盤上暫時改、再改回來） */
function leavesCheck(board: string[], m: ShogiMove, side: Side, king: number): boolean {
  const from = m.from
  const moving = from >= 0 ? board[from] : mk(m.drop!, side)
  const took = board[m.to]
  if (from >= 0) board[from] = ''
  board[m.to] = moving
  const k = from === king ? m.to : king
  const bad = attacked(board, k, side === 0 ? 1 : 0)
  board[m.to] = took
  if (from >= 0) board[from] = moving
  return bad
}

/**
 * 輪到 side 的人所有合法的步。
 * full＝連「不升變」也列出來（一定要升變的除外）；電腦用 false：飛、角、步能升變一定升變（不升變沒有好處）。
 * checkUchi＝要不要檢查打步詰（看對方有沒有步可走的時候不用：對方的回應不會是打步把我將死）
 */
export function movesFor(s: Pick<ShogiState, 'board' | 'hands'>, side: Side, full = true, checkUchi = true, stopAtOne = false, drops = true): ShogiMove[] {
  const board = s.board as string[]
  const king = kingSquare(board, side)
  const opp: Side = side === 0 ? 1 : 0
  const check = king >= 0 && attacked(board, king, opp)
  const out: ShogiMove[] = []
  const ok = (m: ShogiMove) => king < 0 || (!check && m.from !== king && (m.from < 0 || !aligned(m.from, king))) || !leavesCheck(board, m, side, king)
  for (let from = 0; from < 81; from++) {
    const p = board[from]
    if (!p || sideOf(p) !== side) continue
    const base = baseOf(p)
    for (const to of reachFrom(board, from)) {
      const m: ShogiMove = { from, to }
      if (!ok(m)) continue
      const pr = promotion(board, from, to)
      if (pr.can) {
        out.push({ from, to, promo: true })
        if (!pr.must && (full || !(base === 'P' || base === 'B' || base === 'R'))) out.push(m)
      } else out.push(m)
      if (stopAtOne && out.length) return out
    }
  }
  const hand = s.hands[side]
  if (drops && hand.some((n) => n > 0)) {
    const oppKing = kingSquare(board, opp)
    for (let k = 0; k < HANDS.length; k++) {
      if (!hand[k]) continue
      const h = HANDS[k]
      for (let to = 0; to < 81; to++) {
        if (board[to] || deadEnd(h, to, side)) continue
        if (h === 'P') {
          if (pawnOnFile(board, colOf(to), side)) continue
          if (checkUchi && oppKing >= 0 && to + (side === 0 ? -N : N) === oppKing && uchifuzume(s, to, side)) continue
        }
        const m: ShogiMove = { from: -1, to, drop: h }
        if (check && !ok(m)) continue
        out.push(m)
        if (stopAtOne) return out
      }
    }
  }
  return out
}

/** 在 to 打步會不會直接把對方將死（打步詰，不能這樣打） */
function uchifuzume(s: Pick<ShogiState, 'board' | 'hands'>, to: number, side: Side): boolean {
  const board = s.board as string[]
  board[to] = mk('P', side)
  const opp: Side = side === 0 ? 1 : 0
  const mated = inCheck(board, opp) && movesFor({ board, hands: s.hands }, opp, true, false, true).length === 0
  board[to] = ''
  return mated
}

export const legalMoves = (s: ShogiState) => (s.status === 'playing' ? movesFor(s, s.turn) : [])

/** 這顆棋子能走到哪（給畫面用）；from < 0 時是打入：-1 - HANDS 的編號 */
export function targetsFrom(s: ShogiState, from: number): number[] {
  if (s.status !== 'playing') return []
  if (from >= 0) {
    const p = s.board[from]
    if (!p || sideOf(p) !== s.turn) return []
  }
  const drop = from < 0 ? HANDS[-1 - from] : undefined
  const set = new Set<number>()
  for (const m of movesFor(s, s.turn)) if (drop ? m.drop === drop : m.from === from) set.add(m.to)
  return [...set]
}

function key(s: Pick<ShogiState, 'board' | 'hands' | 'turn'>): string {
  return s.board.map((p) => p || '.').join(',') + '|' + s.hands[0].join('') + '|' + s.hands[1].join('') + '|' + s.turn
}

/** 從棋盤字串建立局面（測試、教學用）：81 格，'.' 是空格，升變的寫成 '+' 接下一個字 */
export function fromBoard(layout: string, turn: Side = 0, hands: [number[], number[]] = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]]): ShogiState {
  const board: string[] = []
  for (let i = 0; i < layout.length; i++) {
    const ch = layout[i]
    if (ch === '+') {
      board.push('+' + layout[++i])
      continue
    }
    board.push(ch === '.' ? '' : ch)
  }
  const s: ShogiState = { board, hands: [hands[0].slice(), hands[1].slice()], turn, history: [], log: [], status: 'playing', winner: null, lastMove: null, captured: [], plies: 0 }
  s.history = [key(s)]
  return s
}

export const createShogi = (): ShogiState => fromBoard(START)

/** 走一步（不檢查合不合法、不判斷結束；電腦往後算用） */
export function makeMove(s: ShogiState, m: ShogiMove): ShogiState {
  const board = s.board.slice()
  const side = s.turn
  const hands: [number[], number[]] = [s.hands[0], s.hands[1]]
  const mine = hands[side].slice()
  hands[side] = mine
  let captured = s.captured
  if (m.from < 0) {
    board[m.to] = mk(m.drop!, side)
    mine[HANDS.indexOf(m.drop!)]--
  } else {
    const took = board[m.to]
    if (took) {
      mine[HANDS.indexOf(baseOf(took) as Hand)]++
      captured = [...captured, took]
    }
    const p = board[m.from]
    board[m.from] = ''
    board[m.to] = m.promo ? mk('+' + baseOf(p), side) : p
  }
  return { ...s, board, hands, turn: side === 0 ? 1 : 0, captured, lastMove: m, plies: s.plies + 1 }
}

const same = (a: ShogiMove, b: ShogiMove) => a.from === b.from && a.to === b.to && !!a.promo === !!b.promo && (a.drop ?? '') === (b.drop ?? '')

/** 結束了沒：對方沒有步＝被將死；千日手；步數上限 */
function settle(next: ShogiState): ShogiState {
  const mover: Side = next.turn === 0 ? 1 : 0
  if (!movesFor(next, next.turn, true, true, true).length) return { ...next, status: 'checkmate', winner: mover }
  const k = next.history[next.history.length - 1]
  const count = next.history.filter((h) => h === k).length
  if (count >= 4) {
    // 第一次出現之後的每一步：某一方每一步都在將軍＝連續王手的千日手，那方輸
    const first = next.history.indexOf(k)
    for (const side of [0, 1] as Side[]) {
      const mine = next.log.slice(first).filter((x) => x >> 1 === side)
      if (mine.length && mine.every((x) => x & 1)) return { ...next, status: 'perpetual', winner: side === 0 ? 1 : 0 }
    }
    return { ...next, status: 'repetition', winner: null }
  }
  if (next.plies >= MAX_PLIES) return { ...next, status: 'limit', winner: null }
  return next
}

export function applyShogi(s: ShogiState, a: ShogiAction): { ok: true; state: ShogiState } | { ok: false; reason: ShogiError } {
  if (s.status !== 'playing') return { ok: false, reason: 'over' }
  if (a.type === 'resign') return { ok: true, state: { ...s, status: 'resigned', winner: a.side === 0 ? 1 : 0 } }
  if (a.type === 'timeout') {
    // 被將軍時跳過＝玉會被吃，直接算輸
    if (inCheck(s.board, s.turn)) return { ok: true, state: { ...s, status: 'timeout', winner: s.turn === 0 ? 1 : 0 } }
    const next: ShogiState = { ...s, turn: s.turn === 0 ? 1 : 0, plies: s.plies + 1, lastMove: null }
    next.history = [...s.history, key(next)]
    next.log = [...s.log, s.turn * 2]
    return { ok: true, state: settle(next) }
  }
  const m = a.move
  if (!movesFor(s, s.turn).some((x) => same(x, m))) {
    // 說得出為什麼不行的：二步、打步詰、會被將軍
    if (m.drop === 'P' && m.to >= 0 && m.to < 81 && !s.board[m.to] && pawnOnFile(s.board, colOf(m.to), s.turn)) return { ok: false, reason: 'nifu' }
    if (m.drop === 'P' && m.to >= 0 && m.to < 81 && !s.board[m.to] && s.hands[s.turn][6] > 0 && !deadEnd('P', m.to, s.turn)) {
      const board = s.board.slice()
      if (uchifuzume({ board, hands: s.hands }, m.to, s.turn)) return { ok: false, reason: 'uchifuzume' }
    }
    if (m.from >= 0 && m.to >= 0 && m.to < 81 && reachFrom(s.board, m.from).includes(m.to) && s.board[m.from] && sideOf(s.board[m.from]) === s.turn) {
      const board = s.board.slice()
      if (leavesCheck(board, m, s.turn, kingSquare(board, s.turn))) return { ok: false, reason: 'selfCheck' }
    }
    return { ok: false, reason: 'illegal' }
  }
  const next = makeMove(s, m)
  next.history = [...s.history, key(next)]
  next.log = [...s.log, s.turn * 2 + (inCheck(next.board, next.turn) ? 1 : 0)]
  return { ok: true, state: settle(next) }
}

/** 局面代碼（電腦用來避開重複局面） */
export const positionKey = (s: Parameters<typeof key>[0]) => key(s)
