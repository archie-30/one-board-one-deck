// 十三隻的牌桌版面：座位、手牌沿用大老二的排法（tableLayout.ts）。
// 擺牌時：桌框裡由上到下三排格子（頭墩 3、中墩 5、尾墩 5），手牌在下面。
// 翻開時：四個人擺好的三墩排成菱形（上面上家、下面你、左右兩家），用桌框加上手牌那一塊的空間。
// 純計算，不碰 DOM。
import { cardPoses, makeLayout, type Layout } from '@/games/bigtwo/tableLayout'
import type { Pose } from '@/games/bigtwo/cardStage'
import { ROW_SIZES, type Card, type Rows } from '@/engine/thirteen/rules'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface ThirteenLayout extends Layout {
  box: Rect
  /** 擺牌格子的縮放、每一張的間距 */
  rs: number
  step: number
  /** 三墩格子（整排的範圍，點這裡放牌） */
  rows: Rect[]
  /** 翻開時：每個人那一塊的縮放、每一塊的中心 */
  as: number
  blocks: { x: number; y: number }[]
  /** 翻開時一塊的寬高 */
  blockW: number
  blockH: number
}

/** 擺牌時上下兩排重疊多少（上面那排只露出上面的點數花色） */
const ROW_GAP = 0.8
/** 翻開時每一墩往下錯開多少、同一墩每張錯開多少 */
const A_ROW = 0.62
const A_COL = 0.5

export function thirteenLayout(W: number, H: number): ThirteenLayout {
  const L = makeLayout(W, H)
  const { cw } = L
  const ch = (cw * 108) / 78
  const top = cw * 1.05
  // 選起來的手牌會往上浮，桌框底剛好在它上面
  const bottom = H - cw * 1.75
  const w = Math.min(W * 0.56, W - cw * 6.2)
  const box = { x: W / 2 - w / 2, y: top, w, h: bottom - top }
  // 三排格子：框底留一條給狀態文字、兩邊留給墩名與牌型
  const avail = box.h - cw * 0.25 - cw * 0.55
  const rs = Math.min(0.85, avail / (ch * (1 + 2 * ROW_GAP)), (box.w - cw * 2.6) / (5 * cw * 1.04))
  const step = cw * rs * 1.04
  const rh = ch * rs
  const rows = [0, 1, 2].map((k) => ({ x: box.x, y: box.y + cw * 0.25 + k * rh * ROW_GAP, w: box.w, h: rh * (k === 2 ? 1 : ROW_GAP) }))
  // 翻開：可以用到手牌那一塊
  const R = { x: box.x, y: box.y, w: box.w, h: H - 6 - box.y }
  const hFit = (R.h - cw * 0.2) / 2 / (ch * (1 + 2 * A_ROW))
  const wFit = (R.w - cw * 0.4) / 3 / (cw * (1 + 4 * A_COL) + cw * 0.6)
  const as = Math.min(0.75, hFit, wFit)
  const blockW = cw * as * (1 + 4 * A_COL)
  const blockH = ch * as * (1 + 2 * A_ROW)
  const cx = R.x + R.w / 2
  const cy = R.y + R.h / 2
  const blocks = [
    { x: cx, y: R.y + R.h - blockH / 2 },
    { x: R.x + R.w - blockW / 2 - cw * as * 0.9, y: cy },
    { x: cx, y: R.y + blockH / 2 },
    { x: R.x + blockW / 2 + cw * 0.1, y: cy },
  ]
  return { ...L, pile: { x: W / 2, y: box.y + box.h / 2 }, box, rs, step, rows, as, blocks, blockW, blockH }
}

/** 擺牌格子第 k 墩第 i 張的中心 */
export function slotAt(L: ThirteenLayout, k: number, i: number): { x: number; y: number } {
  const n = ROW_SIZES[k]
  const ch = (L.cw * 108) / 78
  return { x: L.box.x + L.box.w / 2 + (i - (n - 1) / 2) * L.step, y: L.rows[k].y + (ch * L.rs) / 2 }
}
/** 翻開時第 p 個人第 k 墩第 i 張的中心 */
export function shownAt(L: ThirteenLayout, p: number, k: number, i: number): { x: number; y: number } {
  const n = ROW_SIZES[k]
  const ch = (L.cw * 108) / 78
  const b = L.blocks[p]
  return { x: b.x + (i - (n - 1) / 2) * L.cw * L.as * A_COL, y: b.y - L.blockH / 2 + (ch * L.as) / 2 + k * ch * L.as * A_ROW }
}
/** 翻開時第 p 個人第 k 墩旁邊的分數放哪（右邊那位放左邊） */
export function gainAt(L: ThirteenLayout, p: number, k: number): { x: number; y: number; left: boolean } {
  const a = shownAt(L, p, k, 0)
  const left = p === 1
  return { x: L.blocks[p].x + (left ? -1 : 1) * (L.blockW / 2 + L.cw * 0.08), y: a.y - ((L.cw * 108) / 78) * L.as * 0.18, left }
}

export interface ThirteenModel {
  /** 每個人手上還沒放的牌（你的在下面扇開，別人的蓋著） */
  hands: Card[][]
  selected: Card[]
  /** 你擺到格子裡的牌 */
  placed: Rows
  gathered: boolean
  /** 翻開時每個人擺好的三墩；opened＝已經翻成正面 */
  shown: (Rows | null)[] | null
  opened: boolean
  /** 正在比第幾墩（那一墩浮起來一點） */
  focus: number
}

export function thirteenPoses(L: ThirteenLayout, m: ThirteenModel): Map<Card, Pose> {
  const out = cardPoses(L, { hands: m.hands, selected: m.selected.slice(), pile: [], discard: [], gathered: m.gathered })
  if (m.gathered) return out
  m.placed.forEach((row, k) =>
    row.forEach((c, i) => {
      const at = slotAt(L, k, i)
      out.set(c, { x: at.x, y: at.y, r: 0, s: L.rs, f: 1, z: 400 + k * 10 + i })
    }),
  )
  m.shown?.forEach((rows, p) =>
    rows?.forEach((row, k) =>
      row.forEach((c, i) => {
        const at = shownAt(L, p, k, i)
        const up = m.focus === k ? L.cw * L.as * 0.12 : 0
        out.set(c, { x: at.x, y: at.y - up, r: 0, s: L.as * (m.focus === k ? 1.06 : 1), f: m.opened ? 1 : 0, z: 500 + p * 40 + k * 10 + i })
      }),
    ),
  )
  return out
}
