// 海戰棋的電腦：只看公開資訊（自己開火的紀錄、打沉的船、對方還剩哪幾種長度），不偷看對方的船。
//   低：亂打，打中了不到一半會往旁邊補（常常又跑去亂打）
//   中：圍捕：沒線索時亂打，打中了就往旁邊找、兩格連成一線就順著打下去
//   高：機率地圖（剩下的船每一種擺法都數一遍，哪一格被蓋到的次數最多就打那裡），沒線索時一半照棋盤格亂打
//   挑戰：機率地圖、不失誤；船不能碰在一起時，打沉的船周圍一圈直接不打
import { nextInt, nextRandom, type RngState } from '../common/rng'
import type { Level } from '../common/difficulty'
import { around, shipCells, type BattleshipAction, type BattleshipState, type Mark, type ShotView, type Side, viewFor } from './rules'

/** 打過或確定是空的格子以外，還能打的格子 */
function openCells(v: ShotView): number[] {
  const blocked = blockedCells(v)
  const out: number[] = []
  for (let i = 0; i < v.shots.length; i++) if (!v.shots[i] && !blocked.has(i)) out.push(i)
  return out
}

/** 打沉的船佔的格子；船不能碰時，它們周圍一圈也一定是海水 */
function sunkCells(v: ShotView): Set<number> {
  const out = new Set<number>()
  for (const s of v.sunkShips) for (const c of shipCells(v.size, s) ?? []) out.add(c)
  return out
}
function blockedCells(v: ShotView): Set<number> {
  const out = new Set<number>()
  if (v.touch) return out
  for (const c of sunkCells(v)) for (const n of around(v.size, c)) out.add(n)
  return out
}

/** 打中了、但那艘船還沒沉的格子（線索） */
export function openHits(v: ShotView): number[] {
  const sunk = sunkCells(v)
  const out: number[] = []
  v.shots.forEach((m, i) => m === 2 && !sunk.has(i) && out.push(i))
  return out
}

const neighbors4 = (size: number, cell: number): number[] => {
  const r = Math.floor(cell / size)
  const c = cell % size
  const out: number[] = []
  if (r > 0) out.push(cell - size)
  if (r < size - 1) out.push(cell + size)
  if (c > 0) out.push(cell - 1)
  if (c < size - 1) out.push(cell + 1)
  return out
}

/**
 * 機率地圖：剩下的每一種船、每一種擺法（不能蓋到打空的格子、已經沉的船，船不能碰時也不能碰到沉船），
 * 有線索（打中沒沉）時只數蓋到線索的擺法，蓋到越多個線索越重。回傳每一格的分數（打過的格子是 0）。
 */
export function heatMap(v: ShotView): number[] {
  const n = v.size
  const heat: number[] = Array(n * n).fill(0)
  const sunk = sunkCells(v)
  const blocked = blockedCells(v)
  const hits = new Set(openHits(v))
  const target = hits.size > 0
  for (const len of v.remaining) {
    for (let at = 0; at < n * n; at++)
      for (const vert of [false, true]) {
        const cells = shipCells(n, { len, at, vert })
        if (!cells) continue
        let covered = 0
        let ok = true
        for (const c of cells) {
          if (v.shots[c] === 1 || sunk.has(c) || blocked.has(c)) {
            ok = false
            break
          }
          if (hits.has(c)) covered++
        }
        if (!ok || (target && !covered)) continue
        const w = target ? Math.pow(8, covered) : 1
        for (const c of cells) if (!v.shots[c]) heat[c] += w
      }
  }
  return heat
}

/** 從分數最高（差不多高）的格子裡隨機挑一格 */
function pickBest(cells: number[], score: (c: number) => number, rng: RngState): [number, RngState] {
  let best = -Infinity
  for (const c of cells) best = Math.max(best, score(c))
  const top = cells.filter((c) => score(c) >= best - 1e-9)
  const [k, s] = nextInt(rng, top.length)
  return [top[k], s]
}

/** 圍捕（打中的格子連成一線就順著打，不然打旁邊），沒線索就亂打（parityOn：只打棋盤格的一半） */
function huntTarget(v: ShotView, open: number[], rng: RngState, parityOn = true): [number, RngState] {
  const hits = openHits(v)
  const isOpen = new Set(open)
  if (hits.length) {
    const hitSet = new Set(hits)
    const line: number[] = []
    for (const h of hits)
      for (const step of [1, v.size]) {
        if (!hitSet.has(h + step) || (step === 1 && (h % v.size) + 1 >= v.size)) continue
        // 這一串往兩頭延伸到第一個沒打中的格子
        let a = h
        while (hitSet.has(a - step) && (step !== 1 || a % v.size > 0)) a -= step
        let b = h
        while (hitSet.has(b + step) && (step !== 1 || (b % v.size) + 1 < v.size)) b += step
        if (step === 1) {
          if (a % v.size > 0 && isOpen.has(a - 1)) line.push(a - 1)
          if ((b % v.size) + 1 < v.size && isOpen.has(b + 1)) line.push(b + 1)
        } else {
          if (isOpen.has(a - step)) line.push(a - step)
          if (isOpen.has(b + step)) line.push(b + step)
        }
      }
    const near = line.length ? line : hits.flatMap((h) => neighbors4(v.size, h)).filter((c) => isOpen.has(c))
    if (near.length) {
      const [k, s] = nextInt(rng, near.length)
      return [near[k], s]
    }
  }
  const minLen = Math.min(...v.remaining)
  const parity = parityOn && minLen >= 2 ? open.filter((c) => (Math.floor(c / v.size) + (c % v.size)) % 2 === 0) : open
  const pool = parity.length ? parity : open
  const [k, s] = nextInt(rng, pool.length)
  return [pool[k], s]
}

/**
 * 挑戰：整支船隊一起抽樣。隨機擺出很多種「跟目前紀錄都對得上」的船隊（打中沒沉的格子一定要有船蓋到、
 * 打空的格子不能有船、船不能碰時也不能碰在一起），數每一格有船的次數。
 * 比 heatMap 準：它會顧到船跟船互相擋住的情形。回傳 null＝抽不出來（改用 heatMap）。
 */
export function sampleMap(v: ShotView, rng: RngState, samples = 360): [number[] | null, RngState] {
  const n = v.size
  const bad = new Set<number>([...sunkCells(v), ...blockedCells(v)])
  v.shots.forEach((m, i) => m === 1 && bad.add(i))
  const hits = openHits(v)
  // 先把每一種長度能擺的位置列好
  const lens = [...new Set(v.remaining)]
  const spots = new Map<number, number[][]>()
  for (const len of lens) {
    const list: number[][] = []
    for (let at = 0; at < n * n; at++)
      for (const vert of [false, true]) {
        const cells = shipCells(n, { len, at, vert })
        if (cells && cells.every((c) => !bad.has(c))) list.push(cells)
      }
    spots.set(len, list)
  }
  const count: number[] = Array(n * n).fill(0)
  let s = rng
  let got = 0
  for (let tries = 0; tries < samples * 6 && got < samples; tries++) {
    const taken = new Set<number>()
    const near = new Set<number>()
    const left = v.remaining.slice()
    const need = new Set(hits)
    let ok = true
    const fits = (cells: number[]) => cells.every((c) => !taken.has(c) && !near.has(c))
    const put = (cells: number[]) => {
      for (const c of cells) {
        taken.add(c)
        need.delete(c)
        if (!v.touch) for (const x of around(n, c)) near.add(x)
      }
    }
    while (left.length && ok) {
      let pool: { k: number; cells: number[] }[] = []
      if (need.size) {
        // 還有沒被蓋到的打中格子：先挑一艘船蓋住它
        const h = need.values().next().value as number
        left.forEach((len, k) => {
          for (const cells of spots.get(len)!) if (cells.includes(h) && fits(cells)) pool.push({ k, cells })
        })
      } else {
        let k: number
        ;[k, s] = nextInt(s, left.length)
        pool = spots.get(left[k])!.filter(fits).map((cells) => ({ k, cells }))
      }
      if (!pool.length) {
        ok = false
        break
      }
      let p: number
      ;[p, s] = nextInt(s, pool.length)
      put(pool[p].cells)
      left.splice(pool[p].k, 1)
    }
    if (!ok || need.size) continue
    got++
    for (const c of taken) if (!v.shots[c]) count[c]++
  }
  return [got >= 30 ? count : null, s]
}

/** 照難度挑下一發要打哪一格（只用公開資訊） */
export function chooseShot(v: ShotView, level: Level, rng: RngState): [number, RngState] {
  let s = rng
  // 「挑戰」以外不會想到「沉船旁邊一定是海水」
  const view = level === 'master' ? v : { ...v, touch: true }
  const open = openCells(view)
  if (!open.length) return [v.shots.indexOf(0 as Mark), s]
  if (level === 'low') {
    const hits = openHits(view)
    let r: number
    ;[r, s] = nextRandom(s)
    if (hits.length && r < 0.45) {
      const near = hits.flatMap((h) => neighbors4(v.size, h)).filter((c) => !v.shots[c])
      if (near.length) {
        const [k, s2] = nextInt(s, near.length)
        return [near[k], s2]
      }
    }
    const [k, s2] = nextInt(s, open.length)
    return [open[k], s2]
  }
  if (level === 'mid') return huntTarget(view, open, s, false)
  if (level === 'master') {
    let map: number[] | null
    ;[map, s] = sampleMap(view, s)
    if (map) {
      const m = map
      return pickBest(open, (c) => m[c], s)
    }
  }
  const heat = heatMap(view)
  if (level === 'high' && !openHits(view).length) {
    // 沒線索時一半的時候不看地圖，照棋盤格隨便打（跟「中」一樣）
    let r: number
    ;[r, s] = nextRandom(s)
    if (r < 0.5) return huntTarget(view, open, s)
  }
  return pickBest(open, (c) => heat[c], s)
}

export function chooseBattleshipAction(state: BattleshipState, side: Side, level: Level, rng: RngState): [BattleshipAction, RngState] {
  const [cell, s] = chooseShot(viewFor(state, side), level, rng)
  return [{ type: 'fire', cell }, s]
}
