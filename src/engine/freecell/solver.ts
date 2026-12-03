// 新接龍解題（觀賞電腦玩用）：電腦照「看起來最接近過關」的局面先試（最佳優先搜尋），找一組能收完的走法。
//   每個局面打分：收上去的牌越多越好、壓在小牌上面的大牌越少越好、空的暫存格與空的一疊越多越好。
//   一定安全的收牌（兩種相反顏色都已經收到它前一張）直接收，不分岔；一樣的局面只試一次。
//   試的局面有上限，超過就回傳 null（畫面上會說這一副電腦也解不開）。
// 純函式，只用規則引擎，不碰畫面。
import { isRed, suitOf } from '@/engine/bigtwo/cards'
import { valueOf } from '@/engine/solitaire/rules'
import { applyFreeCell, canPlace, cardsAt, COLS, finishPlan, type FreeCellAction, type FreeCellState, type Source, type Target } from './rules'

/** 最多試幾個局面：實測 40 副解出 39 副，多半 0.1 秒內，解不出來的約 1 秒放棄（電腦上） */
export const FREECELL_BUDGET = 15000

/** 局面的鑰匙：暫存格、各疊的順序不重要 */
function keyOf(s: FreeCellState): string {
  const cells = s.cells.map((c) => (c === null ? -1 : c)).sort((a, b) => a - b)
  const cols = s.tableau.map((c) => c.join(',')).sort()
  return `${cells.join(',')}|${cols.join('/')}`
}

/** 一定安全、該直接收的牌 */
function safe(s: FreeCellState, card: number): boolean {
  const v = valueOf(card)
  if (v <= 2) return true
  const red = isRed(card)
  const other = [0, 1, 2, 3].filter((suit) => (suit === 1 || suit === 2) !== red).map((suit) => s.foundations[suit].length)
  return v <= Math.min(...other) + 1
}

/** 一定安全的收牌都先收（out：每一步記下來） */
function autoPlay(s: FreeCellState, out: FreeCellAction[]): FreeCellState {
  for (let moved = true; moved; ) {
    moved = false
    const srcs: Source[] = []
    s.cells.forEach((c, slot) => c !== null && srcs.push({ pile: 'cell', slot }))
    s.tableau.forEach((c, col) => c.length && srcs.push({ pile: 'tableau', col, index: c.length - 1 }))
    for (const from of srcs) {
      const card = cardsAt(s, from)[0]
      if (!safe(s, card)) continue
      const a: FreeCellAction = { type: 'move', from, to: { pile: 'foundation', slot: suitOf(card) } }
      const r = applyFreeCell(s, a)
      if (r.ok) {
        out.push(a)
        s = r.state
        moved = true
        break
      }
    }
  }
  return s
}

/** 分數越小越好 */
function cost(s: FreeCellState): number {
  const home = s.foundations.reduce((n, f) => n + f.length, 0)
  let blocked = 0
  for (const col of s.tableau) {
    let min = 99
    for (const c of col) {
      const v = valueOf(c)
      if (v > min) blocked++
      min = Math.min(min, v)
    }
  }
  const freeCells = s.cells.filter((c) => c === null).length
  const emptyCols = s.tableau.filter((c) => !c.length).length
  return (52 - home) * 4 + blocked * 3 - freeCells * 2 - emptyCols * 4
}

/** 這個局面可以走的步 */
function candidates(s: FreeCellState): FreeCellAction[] {
  const out: FreeCellAction[] = []
  const srcs: Source[] = []
  s.cells.forEach((c, slot) => c !== null && srcs.push({ pile: 'cell', slot }))
  s.tableau.forEach((col, i) => {
    for (let k = col.length - 1; k >= 0; k--) {
      if (!cardsAt(s, { pile: 'tableau', col: i, index: k }).length) break
      srcs.push({ pile: 'tableau', col: i, index: k })
    }
  })
  const freeCell = s.cells.indexOf(null)
  for (const from of srcs) {
    const cards = cardsAt(s, from)
    const single = cards.length === 1
    if (single) {
      const f: Target = { pile: 'foundation', slot: suitOf(cards[0]) }
      if (canPlace(s, cards, f)) out.push({ type: 'move', from, to: f })
    }
    let emptyDone = false
    for (let col = 0; col < COLS; col++) {
      if (from.pile === 'tableau' && from.col === col) continue
      const empty = !s.tableau[col].length
      if (empty && (emptyDone || (from.pile === 'tableau' && from.index === 0))) continue
      const t: Target = { pile: 'tableau', col }
      if (!canPlace(s, cards, t)) continue
      out.push({ type: 'move', from, to: t })
      if (empty) emptyDone = true
    }
    if (single && from.pile === 'tableau' && freeCell >= 0) out.push({ type: 'move', from, to: { pile: 'cell', slot: freeCell } })
  }
  return out
}

/** 最小堆 */
class Heap<T> {
  private a: { k: number; v: T }[] = []
  get size() {
    return this.a.length
  }
  push(k: number, v: T) {
    const a = this.a
    a.push({ k, v })
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p].k <= a[i].k) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop(): T {
    const a = this.a
    const top = a[0].v
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l].k < a[m].k) m = l
        if (r < a.length && a[r].k < a[m].k) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

interface Node {
  s: FreeCellState
  /** 從上一個局面走到這裡的每一步 */
  steps: FreeCellAction[]
  parent: Node | null
  depth: number
}

/** 找一組收完的走法；找不到（或試太多）回傳 null */
export function solveFreeCell(start: FreeCellState, budget = FREECELL_BUDGET): FreeCellAction[] | null {
  const seen = new Set<string>()
  const heap = new Heap<Node>()
  const first: FreeCellAction[] = []
  const s0 = autoPlay(start, first)
  heap.push(0, { s: s0, steps: first, parent: null, depth: 0 })
  let nodes = 0
  const pathOf = (n: Node, tail: FreeCellAction[]) => {
    const parts: FreeCellAction[][] = [tail]
    for (let x: Node | null = n; x; x = x.parent) parts.push(x.steps)
    return parts.reverse().flat()
  }
  while (heap.size && nodes < budget) {
    const n = heap.pop()
    if (n.s.won) return pathOf(n, [])
    const fin = finishPlan(n.s)
    if (fin) return pathOf(n, fin)
    const k = keyOf(n.s)
    if (seen.has(k)) continue
    seen.add(k)
    nodes++
    for (const a of candidates(n.s)) {
      const r = applyFreeCell(n.s, a)
      if (!r.ok) continue
      const steps = [a]
      const next = autoPlay(r.state, steps)
      if (seen.has(keyOf(next))) continue
      // 走的步數也算一點（同樣好的局面，走得少的先試），但主要看局面
      heap.push(cost(next) + (n.depth + 1) * 0.5, { s: next, steps, parent: n, depth: n.depth + 1 })
    }
  }
  return null
}
