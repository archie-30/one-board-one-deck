import { describe, expect, it } from 'vitest'
import { chooseShogiMove } from './ai'
import { applyShogi, createShogi, fromBoard, inCheck, legalMoves, makeMove, movesFor, targetsFrom, type ShogiMove, type ShogiState } from './rules'
import { chessAt } from '../common/difficulty'
import { PERSONAS } from '../common/personas'
import { seedRng, type RngState } from '../common/rng'

/** 用每一列 9 個字元畫棋盤（最上面是後手那邊） */
const board = (...rows: string[]) => rows.join('')
const E = '.........'
const sq = (r: number, c: number) => r * 9 + c
function perft(s: ShogiState, d: number): number {
  if (d === 0) return 1
  let n = 0
  for (const m of movesFor(s, s.turn)) n += d === 1 ? 1 : perft(makeMove(s, m), d - 1)
  return n
}
function play(s: ShogiState, m: ShogiMove): ShogiState {
  const r = applyShogi(s, { type: 'move', move: m })
  if (!r.ok) throw new Error(`${JSON.stringify(m)}: ${r.reason}`)
  return r.state
}

describe('將棋：走法', () => {
  it('開局 30 種走法；往下數兩層 900、三層 25470（通用的核對數字）', () => {
    const s = createShogi()
    expect(legalMoves(s)).toHaveLength(30)
    expect(perft(s, 2)).toBe(900)
    expect(perft(s, 3)).toBe(25470)
  })
  it('吃到的子變成持駒，升變的翻回原本的樣子，可以打到空格', () => {
    let s = fromBoard(board('....k....', E, E, E, '....+r....', '....R....', E, E, '....K....'))
    s = play(s, { from: sq(5, 4), to: sq(4, 4) })
    expect(s.hands[0][0]).toBe(1)
    expect(s.captured).toEqual(['+r'])
    s = play(s, { from: sq(0, 4), to: sq(0, 3) })
    s = play(s, { from: -1, to: sq(2, 0), drop: 'R' })
    expect(s.board[sq(2, 0)]).toBe('R')
    expect(s.hands[0][0]).toBe(0)
  })
  it('升變：進敵陣可以選；步走到最後一列一定要升變', () => {
    const s = fromBoard(board('....k....', 'P........', E, '.S.......', E, E, E, E, '....K....'))
    const pawn = legalMoves(s).filter((m) => m.from === sq(1, 0))
    expect(pawn).toEqual([{ from: sq(1, 0), to: sq(0, 0), promo: true }])
    const silver = legalMoves(s).filter((m) => m.from === sq(3, 1) && m.to === sq(2, 1))
    expect(silver).toHaveLength(2)
  })
  it('桂馬跳過棋子；走到最後兩列一定要升變', () => {
    const s = fromBoard(board('....k....', E, E, '.p.......', '.p.......', '.N.......', E, E, '....K....'))
    const t = targetsFrom(s, sq(5, 1)).sort((a, b) => a - b)
    expect(t).toEqual([sq(3, 0), sq(3, 2)])
    expect(legalMoves(s).filter((m) => m.from === sq(5, 1)).every((m) => !m.promo)).toBe(true)
    const s2 = fromBoard(board('....k....', E, '.N.......', E, E, E, E, E, '....K....'))
    expect(legalMoves(s2).filter((m) => m.from === sq(2, 1)).every((m) => m.promo)).toBe(true)
  })
  it('二步：同一行已經有自己的步就不能再打步', () => {
    const s = fromBoard(board('....k....', E, E, E, E, E, '..P......', E, '....K....'), 0, [[0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0]])
    const drops = legalMoves(s).filter((m) => m.drop === 'P')
    expect(drops.some((m) => m.to % 9 === 2)).toBe(false)
    expect(drops.some((m) => m.to % 9 === 3)).toBe(true)
    // 最上面一列不能打
    expect(drops.some((m) => m.to < 9)).toBe(false)
    const r = applyShogi(s, { type: 'move', move: { from: -1, to: sq(4, 2), drop: 'P' } })
    expect(r.ok ? '' : r.reason).toBe('nifu')
  })
  it('打步詰：打步直接把對方將死不行；用盤上的步走過去將死可以', () => {
    // 後手的玉在角落，旁邊是自己的桂；金撐著打下去的步
    const s = fromBoard(board('kn.......', E, '.G.......', E, E, E, E, E, '....K....'), 0, [[0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0]])
    const r = applyShogi(s, { type: 'move', move: { from: -1, to: sq(1, 0), drop: 'P' } })
    expect(r.ok ? '' : r.reason).toBe('uchifuzume')
    // 打步只是將軍、沒將死就可以：拿掉金
    const s2 = fromBoard(board('kn.......', E, E, E, E, E, E, E, '....K....'), 0, [[0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0]])
    expect(applyShogi(s2, { type: 'move', move: { from: -1, to: sq(1, 0), drop: 'P' } }).ok).toBe(true)
    // 同樣的形，步從下面走上去將死可以
    const s3 = fromBoard(board('kn.......', E, 'PG.......', E, E, E, E, E, '....K....'))
    const s4 = play(s3, { from: sq(2, 0), to: sq(1, 0) })
    expect(s4.status).toBe('checkmate')
  })
  it('將死：沒有合法的步就輸', () => {
    const s = fromBoard(board('k........', '.G.......', '.G.......', E, E, E, E, E, '....K....'))
    const s2 = play(s, { from: sq(1, 1), to: sq(1, 0) })
    expect(inCheck(s2.board, 1)).toBe(true)
    expect(s2.status).toBe('checkmate')
    expect(s2.winner).toBe(0)
  })
  it('不能走會讓自己被將軍的步', () => {
    const s = fromBoard(board('....r....', E, E, E, E, E, E, '....G....', '....K....'))
    expect(targetsFrom(s, sq(7, 4)).every((t) => t % 9 === 4)).toBe(true)
    const r = applyShogi(s, { type: 'move', move: { from: sq(7, 4), to: sq(7, 3) } })
    expect(r.ok ? '' : r.reason).toBe('selfCheck')
  })
  it('千日手：同一局面第四次＝和棋', () => {
    let s = createShogi()
    // 兩邊的飛車往旁邊一格再走回來
    const loop: ShogiMove[] = [
      { from: sq(7, 7), to: sq(7, 6) },
      { from: sq(1, 1), to: sq(1, 2) },
      { from: sq(7, 6), to: sq(7, 7) },
      { from: sq(1, 2), to: sq(1, 1) },
    ]
    for (let k = 0; k < 2; k++) for (const m of loop) s = play(s, m)
    expect(s.status).toBe('playing')
    for (const m of loop) s = play(s, m)
    expect(s.status).toBe('repetition')
    expect(s.winner).toBe(null)
  })
  it('連續王手的千日手：一路將軍的那方輸', () => {
    let s = fromBoard(board('....k....', E, E, E, '...R.....', E, E, E, 'K........'))
    const loop: ShogiMove[] = [
      { from: sq(4, 3), to: sq(4, 4) }, // 王手
      { from: sq(0, 4), to: sq(0, 3) },
      { from: sq(4, 4), to: sq(4, 3) }, // 王手
      { from: sq(0, 3), to: sq(0, 4) },
    ]
    for (let k = 0; k < 3 && s.status === 'playing'; k++) for (const m of loop) if (s.status === 'playing') s = play(s, m)
    expect(s.status).toBe('perpetual')
    expect(s.winner).toBe(1)
  })
  it('時間到：沒被將軍就跳過；被將軍直接輸', () => {
    const s = createShogi()
    const r = applyShogi(s, { type: 'timeout' })
    expect(r.ok && r.state.turn).toBe(1)
    const c = fromBoard(board('....k....', '....G....', E, E, E, E, E, E, '....K....'), 1)
    const r2 = applyShogi(c, { type: 'timeout' })
    expect(r2.ok && r2.state.winner).toBe(0)
  })
})

describe('將棋：電腦', () => {
  it('一步就能吃掉白送的飛車', () => {
    const s = fromBoard(board('....k....', E, E, E, '....r....', E, E, '....R....', '....K....'))
    const [m] = chooseShogiMove(s, chessAt(PERSONAS[0].chess, 'mid'), seedRng(1))
    expect(m).toMatchObject({ from: sq(7, 4), to: sq(4, 4) })
  })
  it('一步將死就走那一步（打金頭金）', () => {
    const s = fromBoard(board('....k....', E, '....P....', E, E, E, E, E, '....K....'), 0, [[0, 0, 1, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]])
    const [m] = chooseShogiMove(s, chessAt(PERSONAS[0].chess, 'high'), seedRng(2))
    const r = applyShogi(s, { type: 'move', move: m! })
    expect(r.ok && r.state.status).toBe('checkmate')
  })
  it('電腦互下一盤不出錯、每一步都合法', () => {
    let s = createShogi()
    let rng: RngState = seedRng(7)
    for (let i = 0; i < 60 && s.status === 'playing'; i++) {
      let m: ShogiMove | null
      ;[m, rng] = chooseShogiMove(s, chessAt(PERSONAS[i % PERSONAS.length].chess, 'mid'), rng)
      s = play(s, m!)
    }
    expect(s.plies).toBeGreaterThan(10)
  }, 60000)
  it('挑戰一步不會想太久', () => {
    const s = createShogi()
    const t = Date.now()
    chooseShogiMove(s, chessAt(PERSONAS[0].chess, 'master'), seedRng(3))
    expect(Date.now() - t).toBeLessThan(8000)
  }, 20000)
})
