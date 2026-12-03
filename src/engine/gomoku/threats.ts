// 五子棋的「威脅」判斷（挑戰難度往後算時用）：很快地看出哪裡下了會變成四、活四，對手的活三要怎麼擋。
// 只看每一段連續 5 格（不管長連、禁手，夠用來排序與剪枝）。純函式。
import { DIRECTIONS, type Player, type Stone } from './rules'

/** player 下在 p 之後，會多出幾個「再下一手就連五」的點（0＝沒有、1＝四、2 以上＝活四或雙四，擋不完） */
export function threatLevel(board: readonly Stone[], size: number, p: number, player: Player): number {
  const x = p % size
  const y = (p - x) / size
  let first = -1
  for (const [dx, dy] of DIRECTIONS) {
    for (let s = -4; s <= 0; s++) {
      const sx = x + dx * s
      const sy = y + dy * s
      const ex = sx + dx * 4
      const ey = sy + dy * 4
      if (sx < 0 || sy < 0 || sx >= size || sy >= size || ex < 0 || ey < 0 || ex >= size || ey >= size) continue
      let own = 0
      let hole = -1
      let bad = false
      for (let k = 0; k < 5; k++) {
        const i = (sy + dy * k) * size + (sx + dx * k)
        const v = i === p ? player : board[i]
        if (v === player) own++
        else if (v === 0) {
          if (hole >= 0) {
            bad = true
            break
          }
          hole = i
        } else {
          bad = true
          break
        }
      }
      if (bad || own !== 4 || hole < 0) continue
      if (first < 0) first = hole
      else if (hole !== first) return 2
    }
  }
  return first < 0 ? 0 : 1
}

/** 有子的格子附近 2 格內的空格 */
export function nearCells(board: readonly Stone[], size: number): number[] {
  const seen = new Uint8Array(board.length)
  const out: number[] = []
  for (let i = 0; i < board.length; i++) {
    if (!board[i]) continue
    const x = i % size
    const y = (i - x) / size
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx
        const yy = y + dy
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue
        const j = yy * size + xx
        if (!board[j] && !seen[j]) {
          seen[j] = 1
          out.push(j)
        }
      }
  }
  return out
}

/**
 * 對手的「活三」（下一手就能做出活四／雙四的點）要擋在哪裡：
 * 那些點本身，加上它們所在、只有對手 3 子＋2 空格的 5 格段裡的空格（跳三也擋得到）
 */
export function defenseCells(board: readonly Stone[], size: number, strong: readonly number[], opp: Player): number[] {
  const out = new Set<number>(strong)
  for (const q of strong) {
    const x = q % size
    const y = (q - x) / size
    for (const [dx, dy] of DIRECTIONS) {
      for (let s = -4; s <= 0; s++) {
        const sx = x + dx * s
        const sy = y + dy * s
        const ex = sx + dx * 4
        const ey = sy + dy * 4
        if (sx < 0 || sy < 0 || sx >= size || sy >= size || ex < 0 || ey < 0 || ex >= size || ey >= size) continue
        let own = 0
        let other = 0
        const holes: number[] = []
        for (let k = 0; k < 5; k++) {
          const i = (sy + dy * k) * size + (sx + dx * k)
          const v = board[i]
          if (v === opp) own++
          else if (v === 0) holes.push(i)
          else other++
        }
        if (!other && own === 3) for (const h of holes) out.add(h)
      }
    }
  }
  return [...out]
}
