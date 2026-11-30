import { describe, expect, it } from 'vitest'
import { seedRng, type RngState } from '@/engine/common/rng'
import { applyAbalone, CELLS, cellOf, countOf, createAbalone, legalMoves, lineOf, MARBLES, MAX_PLIES, QR, RING, STEP, tryMove, type AbaloneAction, type AbaloneState, type Side } from './rules'
import { ABALONE_STYLE, chooseAbaloneAction } from './ai'

const apply = (s: AbaloneState, a: AbaloneAction) => {
  const r = applyAbalone(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}
const C = cellOf
/** 自己擺一個局面：mine、theirs 是格子 */
function setup(mine: number[], theirs: number[], turn: Side = 0): AbaloneState {
  const s = createAbalone()
  s.board = Array(CELLS).fill(-1)
  mine.forEach((c, k) => (s.board[c] = k))
  theirs.forEach((c, k) => (s.board[c] = MARBLES + k))
  s.turn = turn
  return s
}
// 方向：0 右、1 右上、2 左上、3 左、4 左下、5 右下
const E = 0
const W = 3

describe('角力棋：棋盤', () => {
  it('61 格、中心離每一邊 4 格；每格最多 6 個鄰居', () => {
    expect(QR.length).toBe(61)
    expect(RING[C(0, 0)]).toBe(0)
    expect(QR.filter((_, i) => RING[i] === 4).length).toBe(24)
    expect(STEP[C(0, 0)].every((n) => n >= 0)).toBe(true)
    expect(STEP[C(4, -4)].filter((n) => n >= 0).length).toBe(3)
  })
  it('標準開局：每人 14 顆、左右對稱、0 號先走', () => {
    const s = createAbalone()
    expect(countOf(s.board, 0)).toBe(14)
    expect(countOf(s.board, 1)).toBe(14)
    expect(s.turn).toBe(0)
    // 0 號在下面（r 大）
    expect(s.board[C(0, 4)]).toBeGreaterThanOrEqual(0)
    expect(s.board[C(0, 2)]).toBeGreaterThanOrEqual(0)
    expect(s.board[C(0, 0)]).toBe(-1)
  })
  it('比利時雛菊：每人兩朵 7 顆', () => {
    const s = createAbalone('belgian')
    expect(countOf(s.board, 0)).toBe(14)
    expect(countOf(s.board, 1)).toBe(14)
    expect(s.board[C(-3, 3)]).toBeLessThan(MARBLES)
    expect(s.board[C(0, 3)] - MARBLES).toBeGreaterThanOrEqual(0)
    expect(s.board[C(0, 0)]).toBe(-1)
  })
})

describe('角力棋：走法', () => {
  it('排成一直線的 1～3 顆才算一組', () => {
    expect(lineOf([C(0, 0), C(1, 0), C(2, 0)])?.cells.length).toBe(3)
    expect(lineOf([C(2, 0), C(0, 0), C(1, 0)])?.cells).toEqual([C(0, 0), C(1, 0), C(2, 0)])
    expect(lineOf([C(0, 0), C(2, 0)])).toBeNull()
    expect(lineOf([C(0, 0), C(1, 0), C(0, 1)])).toBeNull()
    expect(lineOf([C(0, 0), C(1, 0), C(2, 0), C(3, 0)])).toBeNull()
  })
  it('直推：前面空的就走一格；橫移：每顆前面都要空', () => {
    let s = setup([C(0, 0), C(1, 0)], [C(-3, 0)])
    s = apply(s, { type: 'move', cells: [C(0, 0), C(1, 0)], dir: E })
    expect(s.board[C(2, 0)]).toBeGreaterThanOrEqual(0)
    expect(s.board[C(0, 0)]).toBe(-1)
    const t = setup([C(0, 0), C(1, 0)], [C(1, -1)])
    // 往右上橫移：(1,0) 要去的 (2,-1) 空，(0,0) 要去的 (1,-1) 有人 → 不行（橫移不能推）
    expect(tryMove(t.board, 0, [C(0, 0), C(1, 0)], 1)).toBe('blocked')
    // 往左下橫移可以
    expect(Array.isArray(tryMove(t.board, 0, [C(0, 0), C(1, 0)], 4))).toBe(true)
  })
  it('推：2 推 1、3 推 2 可以；一樣多、少推多都不行', () => {
    const a = setup([C(0, 0), C(1, 0)], [C(2, 0)])
    expect(Array.isArray(tryMove(a.board, 0, [C(0, 0), C(1, 0)], E))).toBe(true)
    const b = setup([C(0, 0), C(1, 0)], [C(2, 0), C(3, 0)])
    expect(tryMove(b.board, 0, [C(0, 0), C(1, 0)], E)).toBe('tooFew')
    const c = setup([C(-2, 0), C(-1, 0), C(0, 0)], [C(1, 0), C(2, 0)])
    expect(Array.isArray(tryMove(c.board, 0, [C(-2, 0), C(-1, 0), C(0, 0)], E))).toBe(true)
    const d = setup([C(0, 0)], [C(1, 0)])
    expect(tryMove(d.board, 0, [C(0, 0)], E)).toBe('tooFew')
  })
  it('對方後面緊跟著自己的彈珠：推不動', () => {
    const s = setup([C(-1, 0), C(0, 0), C(2, 0)], [C(1, 0)])
    expect(tryMove(s.board, 0, [C(-1, 0), C(0, 0)], E)).toBe('blocked')
  })
  it('推到棋盤外面：出局，推出 6 顆就贏', () => {
    let s = setup([C(2, 0), C(3, 0)], [C(4, 0)])
    s.lost = [0, 5]
    s = apply(s, { type: 'move', cells: [C(2, 0), C(3, 0)], dir: E })
    expect(s.lost).toEqual([0, 6])
    expect(s.status).toBe('pushed')
    expect(s.winner).toBe(0)
    expect(s.last?.moves.some(([, , to]) => to < 0)).toBe(true)
  })
  it('自己的彈珠不能走出棋盤；不是自己的不能動', () => {
    const s = setup([C(4, 0)], [C(0, 0)])
    expect(tryMove(s.board, 0, [C(4, 0)], E)).toBe('off')
    expect(applyAbalone(s, { type: 'move', cells: [C(0, 0)], dir: W }).ok).toBe(false)
  })
  it('開局能走的步都合法、沒有重複', () => {
    const s = createAbalone()
    const ms = legalMoves(s)
    expect(ms.length).toBeGreaterThan(20)
    const keys = ms.map((m) => [...m.cells].sort((a, b) => a - b).join(',') + '/' + m.dir)
    expect(new Set(keys).size).toBe(keys.length)
    for (const m of ms) expect(applyAbalone(s, { type: 'move', cells: m.cells, dir: m.dir }).ok).toBe(true)
  })
  it('時間到換人、認輸對方贏、走太多步照推出顆數判', () => {
    let s = createAbalone()
    s = apply(s, { type: 'timeout' })
    expect(s.turn).toBe(1)
    expect(apply(s, { type: 'resign', side: 1 }).winner).toBe(0)
    const t = setup([C(0, 0), C(1, 0)], [C(-4, 4)])
    t.plies = MAX_PLIES - 1
    t.lost = [1, 2]
    const u = apply(t, { type: 'move', cells: [C(0, 0)], dir: 2 })
    expect(u.status).toBe('limit')
    expect(u.winner).toBe(0)
  })
})

describe('角力棋：電腦', () => {
  it('能推出去就推', () => {
    const s = setup([C(1, 0), C(2, 0), C(3, 0), C(-2, 2)], [C(4, 0), C(-1, -1)])
    const [a] = chooseAbaloneAction(s, ABALONE_STYLE.mid, seedRng(1))
    expect(a).toMatchObject({ type: 'move', dir: E })
  })
  it('難度一級比一級強（電腦互下）', () => {
    const play = (a: keyof typeof ABALONE_STYLE, b: keyof typeof ABALONE_STYLE, seed: number) => {
      let s = createAbalone()
      let rng: RngState = seedRng(seed)
      // 開局隨便走兩步，每局不一樣
      for (let k = 0; k < 2; k++) {
        const ms = legalMoves(s)
        const m = ms[(seed * 7 + k * 13) % ms.length]
        s = apply(s, { type: 'move', cells: m.cells, dir: m.dir })
      }
      while (s.status === 'playing' && s.plies < 160) {
        const st = ABALONE_STYLE[(s.turn === 0) === seed % 2 > 0 ? a : b]
        let x: AbaloneAction | null
        ;[x, rng] = chooseAbaloneAction(s, st, rng)
        s = x ? apply(s, x) : apply(s, { type: 'timeout' })
      }
      // a 是哪一方：seed 單數時 a 拿 0 號
      const aSide: Side = seed % 2 ? 0 : 1
      const margin = s.lost[1 - aSide] - s.lost[aSide]
      return s.winner === aSide || (s.winner === null && margin > 0) ? 1 : s.winner === null && margin === 0 ? 0.5 : 0
    }
    let mid = 0
    for (let k = 1; k <= 6; k++) mid += play('mid', 'low', k)
    expect(mid).toBeGreaterThanOrEqual(4)
  }, 120000)
})
