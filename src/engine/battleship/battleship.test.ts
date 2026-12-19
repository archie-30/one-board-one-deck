import { describe, expect, it } from 'vitest'
import { seedRng, type RngState } from '@/engine/common/rng'
import type { Level } from '@/engine/common/difficulty'
import { applyBattleship, canPlace, createBattleship, fleetProblem, randomFleet, recordShot, SETUPS, setupFor, shipCells, viewFor, type BattleshipAction, type BattleshipState, type Ship } from './rules'
import { chooseBattleshipAction, chooseShot, heatMap } from './ai'

const C = SETUPS.classic
const apply = (s: BattleshipState, a: BattleshipAction) => {
  const r = applyBattleship(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}
/** 一排一艘，從第 0 列開始橫放 */
const rowsFleet = (fleet: readonly number[], size = 10): Ship[] => fleet.map((len, i) => ({ len, at: i * 2 * size, vert: false }))

describe('海戰棋：擺船', () => {
  it('船的格子：橫放往右、直放往下，超出海域不行', () => {
    expect(shipCells(10, { len: 3, at: 12, vert: false })).toEqual([12, 13, 14])
    expect(shipCells(10, { len: 3, at: 12, vert: true })).toEqual([12, 22, 32])
    expect(shipCells(10, { len: 3, at: 8, vert: false })).toBeNull()
    expect(shipCells(10, { len: 3, at: 80, vert: true })).toBeNull()
  })
  it('不能重疊、長度要照船隊；船可以緊貼，關掉「可以緊貼」後連斜角都不能碰', () => {
    const ok = rowsFleet(C.fleet)
    expect(fleetProblem(10, C.fleet, ok, true)).toBeNull()
    expect(fleetProblem(10, C.fleet, ok.slice(1), true)).toBe('fleet')
    const overlap = ok.map((s, i) => (i === 1 ? { ...s, at: 0 } : s))
    expect(fleetProblem(10, C.fleet, overlap, true)).toBe('overlap')
    const tight = C.fleet.map((len, i) => ({ len, at: i * 10, vert: false }))
    expect(fleetProblem(10, C.fleet, tight, true)).toBeNull()
    expect(fleetProblem(10, C.fleet, tight, false)).toBe('touch')
    expect(fleetProblem(10, C.fleet, ok, false)).toBeNull()
    // 斜角碰到也不行
    expect(canPlace(10, [{ len: 2, at: 0, vert: false }], { len: 2, at: 12, vert: false }, false)).toBe(false)
    expect(canPlace(10, [{ len: 2, at: 0, vert: false }], { len: 2, at: 12, vert: false }, true)).toBe(true)
  })
  it('隨機擺船一定合法（兩種船隊、可不可以緊貼都試）', () => {
    let rng: RngState = seedRng(7)
    for (const setup of [SETUPS.small, SETUPS.classic])
      for (const touch of [true, false])
        for (let k = 0; k < 40; k++) {
          let ships: Ship[]
          ;[ships, rng] = randomFleet(setup.size, setup.fleet, touch, rng)
          expect(fleetProblem(setup.size, setup.fleet, ships, touch)).toBeNull()
        }
  })
  it('難度低是 8 × 8、4 艘；其他是 10 × 10、5 艘', () => {
    expect(setupFor('low')).toEqual({ size: 8, fleet: [5, 4, 3, 2] })
    for (const l of ['mid', 'high', 'master']) expect(setupFor(l)).toEqual({ size: 10, fleet: [5, 4, 3, 3, 2] })
  })
})

describe('海戰棋：開火', () => {
  const start = () => createBattleship(10, C.fleet, [rowsFleet(C.fleet), rowsFleet(C.fleet)])
  it('打中、沒打中都換人；同一格不能打兩次', () => {
    let s = apply(start(), { type: 'fire', cell: 0 })
    expect(s.shots[0][0]).toBe(2)
    expect(s.last).toEqual({ side: 0, cell: 0, hit: true, sunk: -1 })
    expect(s.turn).toBe(1)
    s = apply(s, { type: 'fire', cell: 99 })
    expect(s.shots[1][99]).toBe(1)
    expect(s.turn).toBe(0)
    expect(applyBattleship(s, { type: 'fire', cell: 0 })).toEqual({ ok: false, reason: 'fired' })
    expect(applyBattleship(s, { type: 'fire', cell: 100 })).toEqual({ ok: false, reason: 'illegal' })
  })
  it('一艘船每一格都打中就擊沉；整支船隊沉光就贏', () => {
    let s = start()
    const targets = rowsFleet(C.fleet).flatMap((sh) => shipCells(10, sh)!)
    let miss = 99
    for (const cell of targets) {
      s = apply(s, { type: 'fire', cell })
      if (s.status !== 'playing') break
      s = apply(s, { type: 'fire', cell: miss-- })
    }
    expect(s.status).toBe('done')
    expect(s.winner).toBe(0)
    expect(s.sunk[0]).toEqual([0, 1, 2, 3, 4])
    expect(s.last?.sunk).toBe(4)
  })
  it('時間到＝跳過換對方；認輸＝對方贏', () => {
    const s = apply(start(), { type: 'timeout' })
    expect(s.turn).toBe(1)
    expect(s.last).toEqual({ side: 0, cell: -1, hit: false, sunk: -1 })
    const r = apply(s, { type: 'resign', side: 1 })
    expect(r.status).toBe('resigned')
    expect(r.winner).toBe(0)
  })
})

/** 某個難度打沉一支隨機船隊要幾發（平均） */
function averageShots(level: Level, games: number, seed: number): number {
  const setup = setupFor(level === 'low' ? 'mid' : level)
  let rng: RngState = seedRng(seed)
  let total = 0
  for (let g = 0; g < games; g++) {
    let foe: Ship[]
    let mine: Ship[]
    ;[foe, rng] = randomFleet(setup.size, setup.fleet, true, rng)
    ;[mine, rng] = randomFleet(setup.size, setup.fleet, true, rng)
    let s = createBattleship(setup.size, setup.fleet, [mine, foe])
    while (s.status === 'playing') {
      let a: BattleshipAction
      ;[a, rng] = chooseBattleshipAction(s, 0, level, rng)
      s = apply(s, a)
      if (s.status === 'playing') s = apply(s, { type: 'timeout' })
    }
    total += s.shots[0].filter(Boolean).length
  }
  return total / games
}

describe('海戰棋：電腦', () => {
  it('不偷看：對方還沒沉的船換位置（打過的格子結果一樣），決定完全一樣', () => {
    let rng: RngState = seedRng(3)
    let foe: Ship[]
    ;[foe, rng] = randomFleet(10, C.fleet, true, rng)
    let s = createBattleship(10, C.fleet, [rowsFleet(C.fleet), foe])
    // 打幾發，留下一些打中、沒打中的紀錄
    for (let k = 0; k < 30 && s.status === 'playing'; k++) {
      let a: BattleshipAction
      ;[a, rng] = chooseBattleshipAction(s, 0, 'mid', rng)
      s = apply(apply(s, a), { type: 'timeout' })
    }
    const view = viewFor(s, 0)
    for (const level of ['low', 'mid', 'high', 'master'] as Level[]) {
      const [a] = chooseShot(view, level, seedRng(11))
      // 換一個「跟目前紀錄一樣」的對方船隊：狀態裡的船不一樣，電腦看到的公開資訊一樣
      const other = { ...s, ships: [s.ships[0], s.ships[1].map((x) => ({ ...x }))] as [Ship[], Ship[]] }
      expect(chooseShot(viewFor(other, 0), level, seedRng(11))[0]).toBe(a)
      expect(viewFor(other, 0)).toEqual(view)
    }
  })
  it('打中一格之後，機率地圖只往它旁邊找', () => {
    const shots = Array(100).fill(0)
    shots[44] = 2
    const heat = heatMap({ size: 10, touch: true, shots, sunkShips: [], remaining: [5, 4, 3, 3, 2] })
    const best = heat.indexOf(Math.max(...heat))
    expect([34, 43, 45, 54]).toContain(best)
  })
  it('船不能碰時，「挑戰」不會打沉船旁邊的格子', () => {
    const shots = Array(100).fill(0)
    shots[0] = 2
    shots[1] = 2
    for (let k = 0; k < 20; k++) {
      const [c] = chooseShot({ size: 10, touch: false, shots, sunkShips: [{ len: 2, at: 0, vert: false }], remaining: [5, 4, 3, 3] }, 'master', seedRng(k))
      expect([2, 10, 11, 12]).not.toContain(c)
    }
  })
  // 挑戰每一發要推算好幾百種擺法，局數放少一點（CI 的機器比較慢，曾經跑超過 60 秒）
  it('難度越高，打沉整支船隊要的發數越少', { timeout: 120000 }, () => {
    const mid = averageShots('mid', 60, 1)
    const high = averageShots('high', 60, 2)
    const master = averageShots('master', 36, 3)
    const low = averageShots('low', 60, 4)
    expect(low).toBeGreaterThan(mid + 5)
    expect(mid).toBeGreaterThan(high + 3)
    expect(high).toBeGreaterThan(master + 2)
  })

  it('recordShot（連線：只知道開火結果、不知道對方船在哪）跟知道整支船隊時算出一樣的局面', () => {
    let rng: RngState = seedRng(77)
    let a: Ship[], b: Ship[]
    ;[a, rng] = randomFleet(10, C.fleet, true, rng)
    ;[b, rng] = randomFleet(10, C.fleet, true, rng)
    let full = createBattleship(10, C.fleet, [a, b], true)
    let blind = createBattleship(10, C.fleet, [a, []], true)
    for (let k = 0; k < 400 && full.status === 'playing'; k++) {
      const side = full.turn
      let act
      ;[act, rng] = chooseBattleshipAction(full, side, 'high', rng)
      if (act.type !== 'fire') break
      full = apply(full, act)
      const l = full.last!
      blind = recordShot(blind, l.cell, l.hit, l.sunk, l.sunk >= 0 ? full.ships[1 - side][l.sunk] : undefined)
      expect(blind.shots).toEqual(full.shots)
      expect(blind.sunk).toEqual(full.sunk)
      expect(blind.turn).toBe(full.turn)
    }
    expect(full.status).toBe('done')
    expect(blind.status).toBe('done')
    expect(blind.winner).toBe(full.winner)
    // 打沉的船都知道在哪
    for (const i of blind.sunk[0]) expect(blind.ships[1][i]).toEqual(b[i])
  })
})
