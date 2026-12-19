// 海戰棋（Battleship，雙人）。純函式，不碰畫面。
// 規則（使用者選的）：
//   - 各自在自己的海域偷偷擺好船隊：船只能橫放或直放，不能重疊、不能超出海域。
//     船跟船可以緊貼（規則設定「船不能碰在一起」打開時，連斜角都不能碰到）。
//   - 兩人輪流朝對方的海域開火，一次一發，不管有沒有打中都換人。
//     打中回報「打中」、一艘船每一格都被打中就是「擊沉」（擊沉的船整艘亮出來）。
//   - 先把對方整支船隊打沉的人贏。時間到＝這一發跳過、換對方。可以認輸。
//   - 低難度：8 × 8 海域、4 艘船（5、4、3、2）；其他：10 × 10、5 艘船（5、4、3、3、2）。
// 格子編號：第 r 列第 c 行＝r × size + c（第 0 列在最上面）。
import type { Result } from '../common/types'
import { nextInt, type RngState } from '../common/rng'

export type Side = 0 | 1

export interface Ship {
  /** 長度 */
  len: number
  /** 船頭（最上面／最左邊那一格） */
  at: number
  /** 直放（往下延伸）；false＝橫放（往右延伸） */
  vert: boolean
}

/** 開火紀錄：0＝還沒打、1＝沒打中、2＝打中 */
export type Mark = 0 | 1 | 2

export interface BattleshipState {
  size: number
  /** 船隊（每艘船的長度，照順序） */
  fleet: number[]
  /** 船可以緊貼在一起 */
  touch: boolean
  /** 各自的船隊（ships[s] 是 s 自己的船） */
  ships: [Ship[], Ship[]]
  /** shots[s]：s 朝對方海域開火的紀錄 */
  shots: [Mark[], Mark[]]
  /** sunk[s]：s 打沉了對方哪幾艘（照打沉的順序，存的是對方 ships 的編號） */
  sunk: [number[], number[]]
  turn: Side
  status: 'playing' | 'done' | 'resigned'
  winner: Side | null
  plies: number
  /** 上一發：誰打的、打在哪（時間到跳過是 -1）、有沒有打中、打沉了哪一艘（-1＝沒有） */
  last: { side: Side; cell: number; hit: boolean; sunk: number } | null
}

export type BattleshipAction = { type: 'fire'; cell: number } | { type: 'timeout' } | { type: 'resign'; side: Side }
export type BattleshipError = 'over' | 'illegal' | 'fired'
/** 擺船的問題：超出海域、重疊、碰在一起、船隊不對 */
export type FleetProblem = 'out' | 'overlap' | 'touch' | 'fleet' | null

/** 照難度：低＝8 × 8、4 艘；其他＝10 × 10、5 艘（使用者定的） */
export const SETUPS = {
  small: { size: 8, fleet: [5, 4, 3, 2] },
  classic: { size: 10, fleet: [5, 4, 3, 3, 2] },
} as const
export const setupFor = (level: string) => (level === 'low' ? SETUPS.small : SETUPS.classic)

export const other = (s: Side): Side => (s === 0 ? 1 : 0)

/** 一艘船佔的格子（超出海域回傳 null） */
export function shipCells(size: number, ship: Ship): number[] | null {
  const r = Math.floor(ship.at / size)
  const c = ship.at % size
  if (ship.at < 0 || r >= size) return null
  if (ship.vert ? r + ship.len > size : c + ship.len > size) return null
  return Array.from({ length: ship.len }, (_, k) => (ship.vert ? ship.at + k * size : ship.at + k))
}

/** 一格周圍八格（含斜角） */
export function around(size: number, cell: number): number[] {
  const r = Math.floor(cell / size)
  const c = cell % size
  const out: number[] = []
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      const rr = r + dr
      const cc = c + dc
      if (rr >= 0 && rr < size && cc >= 0 && cc < size) out.push(rr * size + cc)
    }
  return out
}

/** 船隊擺得合不合法（船的長度要跟 fleet 一樣、照順序） */
export function fleetProblem(size: number, fleet: readonly number[], ships: readonly Ship[], touch: boolean): FleetProblem {
  if (ships.length !== fleet.length || ships.some((s, i) => s.len !== fleet[i])) return 'fleet'
  const owner = new Map<number, number>()
  for (let i = 0; i < ships.length; i++) {
    const cells = shipCells(size, ships[i])
    if (!cells) return 'out'
    for (const c of cells) {
      if (owner.has(c)) return 'overlap'
      owner.set(c, i)
    }
  }
  if (!touch)
    for (const [c, i] of owner) if (around(size, c).some((n) => owner.has(n) && owner.get(n) !== i)) return 'touch'
  return null
}

/** 一艘船能不能擺在這裡（其他船照舊；skip＝正在移動的那一艘，不算它） */
export function canPlace(size: number, ships: readonly Ship[], ship: Ship, touch: boolean, skip = -1): boolean {
  const cells = shipCells(size, ship)
  if (!cells) return false
  const taken = new Set<number>()
  ships.forEach((s, i) => {
    if (i === skip) return
    for (const c of shipCells(size, s) ?? []) {
      taken.add(c)
      if (!touch) for (const n of around(size, c)) taken.add(n)
    }
  })
  return cells.every((c) => !taken.has(c))
}

/** 隨機擺一支船隊（大船先擺，擺不下就整支重來） */
export function randomFleet(size: number, fleet: readonly number[], touch: boolean, rng: RngState): [Ship[], RngState] {
  let s = rng
  for (let tries = 0; tries < 200; tries++) {
    const order = fleet.map((len, i) => ({ len, i })).sort((a, b) => b.len - a.len)
    const ships: Ship[] = Array(fleet.length)
    let ok = true
    for (const { len, i } of order) {
      const placed = ships.filter(Boolean)
      let done = false
      for (let k = 0; k < 120 && !done; k++) {
        let v: number
        let at: number
        ;[v, s] = nextInt(s, 2)
        ;[at, s] = nextInt(s, size * size)
        const ship = { len, at, vert: v === 1 }
        if (canPlace(size, placed, ship, touch)) {
          ships[i] = ship
          done = true
        }
      }
      if (!done) {
        ok = false
        break
      }
    }
    if (ok) return [ships, s]
  }
  throw new Error('擺不下船隊')
}

export function createBattleship(size: number, fleet: readonly number[], ships: [Ship[], Ship[]], touch = true): BattleshipState {
  return {
    size,
    fleet: fleet.slice(),
    touch,
    ships: [ships[0].map((s) => ({ ...s })), ships[1].map((s) => ({ ...s }))],
    shots: [Array(size * size).fill(0), Array(size * size).fill(0)],
    sunk: [[], []],
    turn: 0,
    status: 'playing',
    winner: null,
    plies: 0,
    last: null,
  }
}

/** 對方海域裡哪一艘船佔了這一格（-1＝海水） */
export function shipAt(size: number, ships: readonly Ship[], cell: number): number {
  for (let i = 0; i < ships.length; i++) if (shipCells(size, ships[i])!.includes(cell)) return i
  return -1
}

export function applyBattleship(state: BattleshipState, a: BattleshipAction): Result<BattleshipState, BattleshipError> {
  if (state.status !== 'playing') return { ok: false, reason: 'over' }
  const me = state.turn
  if (a.type === 'resign') {
    return { ok: true, state: { ...state, status: 'resigned', winner: other(a.side), last: null } }
  }
  if (a.type === 'timeout') {
    return { ok: true, state: { ...state, turn: other(me), plies: state.plies + 1, last: { side: me, cell: -1, hit: false, sunk: -1 } } }
  }
  const n = state.size * state.size
  if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= n) return { ok: false, reason: 'illegal' }
  if (state.shots[me][a.cell]) return { ok: false, reason: 'fired' }
  const foe = state.ships[other(me)]
  const idx = shipAt(state.size, foe, a.cell)
  const mine = state.shots[me].slice()
  mine[a.cell] = idx >= 0 ? 2 : 1
  const shots: [Mark[], Mark[]] = me === 0 ? [mine, state.shots[1]] : [state.shots[0], mine]
  let sunkNow = -1
  const sunk: [number[], number[]] = [state.sunk[0], state.sunk[1]]
  if (idx >= 0 && shipCells(state.size, foe[idx])!.every((c) => mine[c] === 2)) {
    sunkNow = idx
    sunk[me] = [...state.sunk[me], idx]
  }
  const won = sunk[me].length === foe.length
  return {
    ok: true,
    state: {
      ...state,
      shots,
      sunk,
      turn: won ? me : other(me),
      status: won ? 'done' : 'playing',
      winner: won ? me : null,
      plies: state.plies + 1,
      last: { side: me, cell: a.cell, hit: idx >= 0, sunk: sunkNow },
    },
  }
}

/**
 * 連線用：照伺服器說的結果記一發（客戶端不知道對方的船在哪，打中沒、打沉哪艘由伺服器說）。
 * sunk ≥ 0 時 ship 是那艘被打沉的船（亮出來），放進對方船隊的那個位置。
 */
export function recordShot(state: BattleshipState, cell: number, hit: boolean, sunk: number, ship?: Ship): BattleshipState {
  if (state.status !== 'playing') return state
  const me = state.turn
  const foe = other(me)
  const mine = state.shots[me].slice()
  mine[cell] = hit ? 2 : 1
  const shots: [Mark[], Mark[]] = me === 0 ? [mine, state.shots[1]] : [state.shots[0], mine]
  const sunkArr: [number[], number[]] = [state.sunk[0], state.sunk[1]]
  const ships: [Ship[], Ship[]] = [state.ships[0], state.ships[1]]
  if (sunk >= 0 && !state.sunk[me].includes(sunk)) {
    sunkArr[me] = [...state.sunk[me], sunk]
    if (ship) {
      const list = ships[foe].slice()
      list[sunk] = { ...ship }
      ships[foe] = list
    }
  }
  const won = sunkArr[me].length === state.fleet.length
  return {
    ...state,
    ships,
    shots,
    sunk: sunkArr,
    turn: won ? me : foe,
    status: won ? 'done' : 'playing',
    winner: won ? me : null,
    plies: state.plies + 1,
    last: { side: me, cell, hit, sunk },
  }
}

/** 公開資訊（電腦只能看這個）：自己開火的紀錄、打沉了的船（位置已經亮出來）、對方還剩哪幾種長度的船 */
export interface ShotView {
  size: number
  touch: boolean
  shots: Mark[]
  sunkShips: Ship[]
  remaining: number[]
}
export function viewFor(state: BattleshipState, side: Side): ShotView {
  const foe = state.ships[other(side)]
  const sunkSet = new Set(state.sunk[side])
  return {
    size: state.size,
    touch: state.touch,
    shots: state.shots[side],
    sunkShips: state.sunk[side].map((i) => foe[i]),
    remaining: foe.flatMap((s, i) => (sunkSet.has(i) ? [] : [s.len])),
  }
}

/** 還沒打沉、還剩幾格沒被打中（畫面用：對方剩幾艘、還要打幾格） */
export function hitsLeft(state: BattleshipState, side: Side): number {
  const foe = state.ships[other(side)]
  const total = foe.reduce((t, s) => t + s.len, 0)
  return total - state.shots[side].filter((m) => m === 2).length
}
