import { describe, expect, it } from 'vitest'
import { quoridorAt, type Level } from '../common/difficulty'
import { PERSONAS } from '../common/personas'
import { seedRng } from '../common/rng'
import { chooseQuoridorAction } from './ai'
import { applyQuoridor, cellAt, createQuoridor, distance, legalWalls, pawnMoves, W, type QuoridorAction, type QuoridorState } from './rules'

const must = (s: QuoridorState, a: QuoridorAction) => {
  const r = applyQuoridor(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}
const at = (r: number, c: number) => r * W + c
const sorted = (a: number[]) => a.slice().sort((x, y) => x - y)

describe('步步為營規則', () => {
  it('開局：兩顆棋子在上下中間、各 10 道牆，0 號先走', () => {
    const s = createQuoridor()
    expect(s.pawns).toEqual([cellAt(8, 4), cellAt(0, 4)])
    expect(s.wallsLeft).toEqual([10, 10])
    expect(s.turn).toBe(0)
    expect(sorted(pawnMoves(s))).toEqual(sorted([cellAt(7, 4), cellAt(8, 3), cellAt(8, 5)]))
    expect(distance(s, 0)).toBe(8)
  })
  it('牆擋住通路；不能重疊、不能交叉', () => {
    // 橫牆 (7, 4)：擋住第 7、8 列之間的第 4、5 行
    let s = must(createQuoridor(), { type: 'wall', at: at(7, 4), o: 'h' })
    s = { ...s, turn: 0 }
    expect(pawnMoves(s)).not.toContain(cellAt(7, 4))
    expect(applyQuoridor(s, { type: 'wall', at: at(7, 4), o: 'h' })).toMatchObject({ ok: false, reason: 'overlap' })
    expect(applyQuoridor(s, { type: 'wall', at: at(7, 5), o: 'h' })).toMatchObject({ ok: false, reason: 'overlap' }) // 蓋到一半
    expect(applyQuoridor(s, { type: 'wall', at: at(7, 4), o: 'v' })).toMatchObject({ ok: false, reason: 'overlap' }) // 十字交叉
    expect(applyQuoridor(s, { type: 'wall', at: at(7, 6), o: 'h' }).ok).toBe(true) // 接在旁邊可以
  })
  it('不能把人完全堵死', () => {
    // 把第 0、1 列之間整排擋起來只能擋 8 格，最右邊那格一定要留：擋到最後一道就不行
    let s = createQuoridor()
    s = { ...s, wallsLeft: [10, 10] }
    for (const c of [0, 2, 4, 6]) s = { ...must(s, { type: 'wall', at: at(0, c), o: 'h' }), turn: 0 }
    // 現在第 8 行（最右邊）還開著；用直牆把它封死就會堵住
    expect(applyQuoridor(s, { type: 'wall', at: at(0, 7), o: 'v' })).toMatchObject({ ok: false, reason: 'blocks' })
  })
  it('面對面可以跳過去；後面有牆就斜跳', () => {
    const base = { ...createQuoridor(), pawns: [cellAt(5, 4), cellAt(4, 4)] as [number, number] }
    expect(pawnMoves(base)).toContain(cellAt(3, 4)) // 直跳
    expect(pawnMoves(base)).not.toContain(cellAt(4, 3))
    // 對方後面有橫牆 (3, 4)：擋住第 3、4 列之間 → 斜跳到對方的左右
    const walled = must({ ...base, turn: 1 }, { type: 'wall', at: at(3, 4), o: 'h' })
    const t = { ...walled, turn: 0 as const }
    expect(pawnMoves(t)).not.toContain(cellAt(3, 4))
    expect(pawnMoves(t)).toContain(cellAt(4, 3))
    expect(pawnMoves(t)).toContain(cellAt(4, 5))
    // 對方在邊界上：也是斜跳
    const edge = { ...createQuoridor(), pawns: [cellAt(1, 4), cellAt(0, 4)] as [number, number] }
    expect(sorted(pawnMoves(edge))).toEqual(sorted([cellAt(0, 3), cellAt(0, 5), cellAt(1, 3), cellAt(1, 5), cellAt(2, 4)]))
  })
  it('走到對面那一列就贏；牆用完就不能放；時間到換對方', () => {
    const s = { ...createQuoridor(), pawns: [cellAt(1, 0), cellAt(8, 8)] as [number, number] }
    expect(must(s, { type: 'move', to: cellAt(0, 0) })).toMatchObject({ status: 'goal', winner: 0 })
    const none = { ...createQuoridor(), wallsLeft: [0, 10] as [number, number] }
    expect(applyQuoridor(none, { type: 'wall', at: 0, o: 'h' })).toMatchObject({ ok: false, reason: 'noWalls' })
    expect(legalWalls(none)).toEqual([])
    expect(must(createQuoridor(), { type: 'timeout' }).turn).toBe(1)
  })
})

describe('步步為營電腦', () => {
  const play = (levels: [Level, Level], seed: number) => {
    let s = createQuoridor()
    let rng = seedRng(seed)
    while (s.status === 'playing') {
      const [a, r] = chooseQuoridorAction(s, quoridorAt(PERSONAS[(seed + s.turn * 7) % 30].chess, levels[s.turn as 0 | 1]), rng)
      rng = r
      s = must(s, a ?? { type: 'timeout' })
    }
    return s
  }
  it('四個難度都下得完、不出錯', () => {
    for (const lv of ['low', 'mid', 'high', 'master'] as const) {
      const s = play([lv, lv], 3)
      expect(s.status).not.toBe('playing')
    }
  }, 120000)
  it('難度一級比一級強', () => {
    const duel = (a: Level, b: Level, games: number) => {
      let w = 0
      for (let g = 0; g < games; g++) {
        const first = g % 2 === 0
        const s = play(first ? [a, b] : [b, a], 50 + g)
        if (s.winner === (first ? 0 : 1)) w++
      }
      return w
    }
    expect(duel('mid', 'low', 12)).toBeGreaterThanOrEqual(8)
    expect(duel('high', 'mid', 12)).toBeGreaterThanOrEqual(7)
    // 挑戰對高 32 局實測約 14 勝（同分步隨機挑之後每局不同，結果會上下跳）
    expect(duel('master', 'high', 16)).toBeGreaterThanOrEqual(9)
  }, 600000)

  it('牆用完了就照最短的路走，不會來回晃（對方故意原地踏步也一樣）', () => {
    for (const lv of ['low', 'mid', 'high', 'master'] as const) {
      // 電腦（1 號）沒有牆了；玩家（0 號）站在終點前一格，一直左右晃
      let s: QuoridorState = { ...createQuoridor(), pawns: [cellAt(1, 0), cellAt(0, 8)], wallsLeft: [3, 0], turn: 1 }
      let rng = seedRng(9)
      for (let k = 0; k < 6; k++) {
        const before = distance(s, 1)
        const [a, r] = chooseQuoridorAction(s, quoridorAt(PERSONAS[k].chess, lv), rng)
        rng = r
        expect(a?.type).toBe('move')
        s = must(s, a!)
        expect(distance(s, 1)).toBe(before - 1)
        // 玩家原地踏步（左右晃）
        s = must(s, { type: 'move', to: s.pawns[0] === cellAt(1, 0) ? cellAt(1, 1) : cellAt(1, 0) })
      }
    }
  })

  it('不會一開局就把牆用光：對手直直往前走，電腦前 6 步最多放 3 道牆（高、挑戰）', () => {
    for (const lv of ['high', 'master'] as const) {
      for (let g = 0; g < 3; g++) {
        let s = createQuoridor()
        let rng = seedRng(70 + g)
        for (let k = 0; k < 6 && s.status === 'playing'; k++) {
          // 對手（0 號）照最短的路走
          const d = distance(s, 0)
          const step = pawnMoves(s).find((m) => distance({ ...s, pawns: [m, s.pawns[1]] }, 0) < d) ?? pawnMoves(s)[0]
          s = must(s, { type: 'move', to: step })
          const [a, r] = chooseQuoridorAction(s, quoridorAt(PERSONAS[g].chess, lv), rng)
          rng = r
          s = must(s, a!)
        }
        expect(10 - s.wallsLeft[1]).toBeLessThanOrEqual(3)
      }
    }
  }, 60000)
})

describe('步步為營四人', () => {
  it('開局：四顆棋子在四邊中間、各 5 道牆；順時針輪流（下 → 左 → 上 → 右）', () => {
    const s = createQuoridor(4)
    expect(s.pawns).toEqual([cellAt(8, 4), cellAt(0, 4), cellAt(4, 0), cellAt(4, 8)])
    expect(s.wallsLeft).toEqual([5, 5, 5, 5])
    let t = s
    const order: number[] = []
    for (let k = 0; k < 4; k++) {
      order.push(t.turn)
      t = must(t, { type: 'timeout' })
    }
    expect(order).toEqual([0, 2, 1, 3])
  })
  it('左邊的人走到最右邊一行就贏；牆記得是誰放的', () => {
    let s = createQuoridor(4)
    s = must(s, { type: 'wall', at: at(0, 0), o: 'h' })
    expect(s.hBy?.[at(0, 0)]).toBe(0)
    s = { ...s, pawns: [cellAt(8, 4), cellAt(0, 4), cellAt(2, 7), cellAt(4, 8)], turn: 2 }
    s = must(s, { type: 'move', to: cellAt(2, 8) })
    expect(s.status).toBe('goal')
    expect(s.winner).toBe(2)
  })
  it('跳過棋子時後面又是一顆棋子：不能直跳，改斜跳', () => {
    const s = { ...createQuoridor(4), pawns: [cellAt(6, 4), cellAt(4, 4), cellAt(5, 4), cellAt(0, 8)] }
    const m = sorted(pawnMoves(s, 0))
    expect(m).not.toContain(cellAt(4, 4))
    expect(m).toContain(cellAt(5, 3))
    expect(m).toContain(cellAt(5, 5))
  })
  it('牆不能把任何一個人堵死（四個人都要有路）', () => {
    let s = createQuoridor(4)
    // 把左邊那位（2 號）的出路圍起來：他在 (4,0)，只差最後一道
    s = { ...s, v: s.v.slice(), h: s.h.slice() }
    s.h[at(2, 0)] = true
    s.h[at(4, 0)] = true
    expect(legalWalls(s).some((w) => w.o === 'v' && w.at === at(3, 0))).toBe(false)
  })
  it('電腦四個人一起下得完、不出錯', () => {
    for (const lv of ['low', 'mid', 'high', 'master'] as const) {
      let s = createQuoridor(4)
      let rng = seedRng(5)
      let n = 0
      while (s.status === 'playing' && n++ < 800) {
        const [a, r] = chooseQuoridorAction(s, quoridorAt(PERSONAS[(s.turn * 7 + 3) % 30].chess, lv), rng)
        rng = r
        s = must(s, a ?? { type: 'timeout' })
      }
      expect(s.status).not.toBe('playing')
    }
  }, 60000)
})
