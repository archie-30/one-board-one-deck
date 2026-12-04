import { describe, expect, it } from 'vitest'
import { nextInt, seedRng } from '@/engine/common/rng'
import { applyConnect4, COLS, createConnect4, landingRow, openCols, type Connect4Action, type Connect4State } from './rules'
import { chooseConnect4Action, evaluate, playOut } from './ai'

const apply = (s: Connect4State, a: Connect4Action) => {
  const r = applyConnect4(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}
const drops = (cols: number[], s = createConnect4()) => cols.reduce((st, col) => apply(st, { type: 'drop', col }), s)
/** 擺一個局面：R 紅、B 藍、. 空，第一行是最上面那一列 */
function board(rows: string[], turn: 0 | 1 = 0): Connect4State {
  const s = createConnect4()
  s.cells = rows.join('').split('').map((ch) => (ch === 'R' ? 0 : ch === 'B' ? 1 : -1))
  s.turn = turn
  s.plies = s.cells.filter((v) => v >= 0).length
  return s
}

describe('四子棋：下子', () => {
  it('子掉到那一行最下面的空格，一層一層往上疊', () => {
    let s = drops([3])
    expect(s.cells[5 * COLS + 3]).toBe(0)
    s = drops([3], s)
    expect(s.cells[4 * COLS + 3]).toBe(1)
    expect(landingRow(s.cells, 3)).toBe(3)
    expect(s.turn).toBe(0)
  })
  it('滿了的那一行不能再丟；不存在的行不行', () => {
    const s = drops([0, 0, 0, 0, 0, 0])
    expect(landingRow(s.cells, 0)).toBe(-1)
    expect(openCols(s.cells)).not.toContain(0)
    expect(applyConnect4(s, { type: 'drop', col: 0 })).toEqual({ ok: false, reason: 'full' })
    expect(applyConnect4(s, { type: 'drop', col: 7 })).toEqual({ ok: false, reason: 'illegal' })
  })
  it('時間到＝跳過換對方；認輸＝對方贏', () => {
    const s = apply(createConnect4(), { type: 'timeout' })
    expect(s.turn).toBe(1)
    expect(s.last).toEqual({ side: 0, cell: -1 })
    const r = apply(s, { type: 'resign', side: 1 })
    expect(r.status).toBe('resigned')
    expect(r.winner).toBe(0)
  })
})

describe('四子棋：勝負', () => {
  it('橫的四顆', () => {
    const s = drops([0, 0, 1, 1, 2, 2, 3])
    expect(s.status).toBe('done')
    expect(s.winner).toBe(0)
    expect(s.line).toEqual([35, 36, 37, 38])
  })
  it('直的四顆', () => {
    const s = drops([4, 0, 4, 0, 4, 0, 4])
    expect(s.winner).toBe(0)
    expect(s.line.length).toBe(4)
  })
  it('兩個方向的斜線都算', () => {
    const up = board(['.......', '.......', '.......', '..RB...', '.RBB...', 'RBBR...'], 0)
    expect(apply(up, { type: 'drop', col: 3 }).winner).toBe(0)
    const down = board(['.......', '.......', '.......', '...BR..', '...BBR.', 'R..RBBR'], 0)
    expect(apply(down, { type: 'drop', col: 3 }).winner).toBe(0)
  })
  it('五顆連在一起也算，亮起來的是整串', () => {
    const s = board(['.......', '.......', '.......', '.......', 'BBB.BB.', 'RR.RR..'], 0)
    const t = apply(s, { type: 'drop', col: 2 })
    expect(t.winner).toBe(0)
    expect(t.line).toEqual([35, 36, 37, 38, 39])
  })
  it('棋盤下滿沒人連成四＝和棋；結束後不能再下', () => {
    // 每兩行換一次顏色的排法，誰都連不成四
    const rows = ['RRBBRRB', 'BBRRBBR', 'RRBBRRB', 'BBRRBBR', 'RRBBRRB', 'BBRRBB.']
    const s = board(rows, 0)
    const t = apply(s, { type: 'drop', col: 6 })
    expect(t.status).toBe('draw')
    expect(t.winner).toBe(null)
    expect(applyConnect4(t, { type: 'drop', col: 0 })).toEqual({ ok: false, reason: 'over' })
  })
})

describe('四子棋：電腦', () => {
  it('每一級都會：一步就贏的直接下', () => {
    const s = board(['.......', '.......', '.......', '.......', 'BBB....', 'RRR.B..'], 0)
    for (const lv of ['low', 'mid', 'high', 'master'] as const) expect(chooseConnect4Action(s, lv, seedRng(3))[0]).toEqual({ type: 'drop', col: 3 })
  })
  it('中以上：對方一步就連成四時會擋', () => {
    const s = board(['.......', '.......', '.......', '.......', '.......', 'BBB.RR.'], 0)
    for (const lv of ['mid', 'high', 'master'] as const) expect(chooseConnect4Action(s, lv, seedRng(5))[0]).toEqual({ type: 'drop', col: 3 })
  })
  it('高以上：不在對方聽牌的正下方墊子', () => {
    // 藍方在 (4,3) 聽牌（第二列中間）：紅方丟第 3 行會讓藍方接著下在上面連成四
    const s = board(['.......', '.......', '.......', '.......', '.BBB...', '.RRB.R.'], 0)
    for (const lv of ['high', 'master'] as const) expect(chooseConnect4Action(s, lv, seedRng(7))[0]).not.toEqual({ type: 'drop', col: 4 })
  })
  it('局面分數：自己有三顆連著（還能連成四）比對方好', () => {
    const s = board(['.......', '.......', '.......', '.......', '.......', 'RRR....'], 1)
    expect(evaluate(Int8Array.from(s.cells), 0)).toBeGreaterThan(0)
    expect(evaluate(Int8Array.from(s.cells), 1)).toBeLessThan(0)
  })
  it('只用合法的步，一定下得完', () => {
    let rng = seedRng(11)
    for (let g = 0; g < 4; g++) {
      let s = createConnect4()
      let c: number
      ;[c, rng] = nextInt(rng, 7)
      s = apply(s, { type: 'drop', col: c })
      ;[s, rng] = playOut(s, ['low', 'mid'], rng)
      expect(['done', 'draw']).toContain(s.status)
    }
  })
  it('難度一級比一級強（隨機開兩手、換邊各下一次）', () => {
    const duel = (a: 'low' | 'mid' | 'high' | 'master', b: 'low' | 'mid' | 'high' | 'master', games: number) => {
      let wins = 0
      let losses = 0
      for (let g = 0; g < games; g++) {
        let rng = seedRng(500 + (g >> 1))
        let s = createConnect4()
        for (let k = 0; k < 2; k++) {
          let c: number
          ;[c, rng] = nextInt(rng, 7)
          s = apply(s, { type: 'drop', col: c })
        }
        const aSide = g % 2
        ;[s, rng] = playOut(s, aSide === 0 ? [a, b] : [b, a], rng)
        if (s.winner === aSide) wins++
        else if (s.winner !== null) losses++
      }
      return wins - losses
    }
    // 贏的比輸的多（高很會守，挑戰對高常常和棋）
    expect(duel('master', 'high', 6)).toBeGreaterThanOrEqual(2)
    expect(duel('high', 'mid', 10)).toBeGreaterThanOrEqual(4)
    expect(duel('mid', 'low', 12)).toBeGreaterThanOrEqual(4)
  }, 240000) // GitHub 的機器比較慢（曾跑 67 秒超時，擋掉部署）
})
