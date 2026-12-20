// 牌桌版面：依畫面大小算出每個座位、牌堆、棄牌堆的位置，以及每張牌該在哪裡。
// 純計算，不碰 DOM。座位：0 下（你）、1 右、2 上、3 左（出牌順序也是這樣）。
import type { Card } from '@/engine/bigtwo/cards'
import type { Pose } from './cardStage'

export interface PileGroup {
  id: number
  cards: Card[]
  from: number
}

export interface TableModel {
  hands: Card[][]
  selected: Card[]
  pile: PileGroup[]
  discard: Card[]
  /** 發牌前、收牌時：牌都在桌子中間的牌堆 */
  gathered: boolean
  /** 一共幾張牌（大老二 52、瘋狂大老二 104；沒給就是 52） */
  deck?: number
  /** 手牌超過 13 張時分成上下兩排（瘋狂大老二的規則設定）：上排比較小的牌，一部分壓在下排後面 */
  twoRows?: boolean
}

export interface Seat {
  /** 頭像中心 x、底邊 y、邊長 */
  kid: { x: number; y: number; w: number }
  /** 名字標籤的位置與對齊 */
  label: { x: number; y: number; align: 'left' | 'center' | 'right' }
  /** 「過」印章的位置 */
  stamp: { x: number; y: number }
  /** 這一輪剛出的牌（小張）擺在哪：中心點（你的在頭像右邊、手牌左邊；左家在名字下面；右家在頭像上面，下面留給「取消選取」等按鈕；上家在牌背右邊） */
  last: { x: number; y: number }
}

export interface Layout {
  W: number
  H: number
  /** 手牌一張牌的寬度（px） */
  cw: number
  seats: Seat[]
  pile: { x: number; y: number }
  discard: { x: number; y: number }
}

/** 由編號算出固定的亂數（同一手牌每次都落在同一個位置） */
export function hash(n: number, k: number): number {
  const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453
  return x - Math.floor(x) - 0.5
}

export function makeLayout(W: number, H: number): Layout {
  const cw = Math.min(H * 0.2, W * 0.08)
  const kw = cw * 1.05
  return {
    W,
    H,
    cw,
    seats: [
      { kid: { x: cw * 0.8, y: H - 8, w: cw * 0.9 }, label: { x: cw * 0.8, y: H - cw - 12, align: 'center' }, stamp: { x: W / 2, y: H - cw * 1.95 }, last: { x: cw * 2.25, y: H - cw * 0.95 } },
      { kid: { x: W - cw * 0.8, y: H * 0.4, w: kw * 0.85 }, label: { x: W - cw * 0.8, y: H * 0.4 + 6, align: 'center' }, stamp: { x: W - cw * 2.2, y: H * 0.3 }, last: { x: W - cw * 0.85, y: H * 0.4 - cw * 1.6 } },
      { kid: { x: W / 2 - cw * 1.75, y: cw * 1.02, w: kw * 0.85 }, label: { x: W / 2 - cw * 2.35, y: cw * 0.3, align: 'right' }, stamp: { x: W / 2 + cw * 0.6, y: cw * 0.95 }, last: { x: W / 2 + cw * 2.55, y: cw * 0.62 } },
      { kid: { x: cw * 0.8, y: H * 0.4, w: kw * 0.85 }, label: { x: cw * 0.8, y: H * 0.4 + 6, align: 'center' }, stamp: { x: cw * 2.2, y: H * 0.3 }, last: { x: cw * 1.05, y: H * 0.4 + cw * 1.05 } },
    ],
    pile: { x: W / 2, y: H * 0.42 },
    // 棄牌堆：在 TABLE 框裡的左側（框是 pile ± 3.1 張寬、± 1.25 張寬）
    discard: { x: W / 2 - cw * 2.3, y: H * 0.42 + cw * 0.12 },
  }
}

const BACK = 0.48

/** 發牌順序：一人一張輪流發（第 k 輪：0 號、1 號…） */
export function dealOrder(hands: readonly (readonly Card[])[]): Card[] {
  const out: Card[] = []
  const most = Math.max(0, ...hands.map((h) => h.length))
  for (let k = 0; k < most; k++) hands.forEach((h) => h[k] !== undefined && out.push(h[k]))
  return out
}
const PILE = 0.8

/** 算出所有牌的目標姿勢 */
export function cardPoses(L: Layout, m: TableModel): Map<Card, Pose> {
  const out = new Map<Card, Pose>()
  const { W, H, cw } = L

  if (m.gathered) {
    const total = m.deck ?? 52
    const k = 52 / total
    // 照發牌順序疊：第一張要發的在最上面，發牌時一張張從頂上拿（不是從牌堆底下抽出來）
    const dealt = dealOrder(m.hands)
    const has = new Set(dealt)
    const stack: Card[] = []
    for (let c = 0; c < total; c++) if (!has.has(c)) stack.push(c)
    stack.push(...dealt.reverse())
    stack.forEach((c, i) => out.set(c, { x: L.pile.x - i * 0.25 * k, y: L.pile.y - i * 0.35 * k, r: hash(c, 1) * 4, s: 0.62, f: 0, z: 10 + i }))
    return out
  }

  // 你的手牌：微微拱起的扇形。牌多又開了「分兩排」：前一半（比較小的牌）放上排、後一半放下排，
  // 上排往上挪一點、壓在下排後面（只露出上半截的點數花色）
  const mine = m.hands[0]
  const rows = m.twoRows && mine.length > 13 ? [mine.slice(0, Math.ceil(mine.length / 2)), mine.slice(Math.ceil(mine.length / 2))] : [mine]
  const ch = (cw * 108) / 78
  rows.forEach((row, ri) => {
    const n = row.length
    // 牌多（瘋狂大老二 26 張擠成一排）時扇形拉寬一點
    const span = W * (n > 13 ? 0.56 : 0.5)
    const bend = n > 13 ? 13 / n : 1
    const gap = n > 1 ? Math.min(cw * 0.62, (span - cw) / (n - 1)) : 0
    const lift = rows.length > 1 && ri === 0 ? ch * 0.42 : 0
    row.forEach((c, i) => {
      const k = i - (n - 1) / 2
      out.set(c, {
        x: W / 2 + k * gap,
        // 牌多時拱得平一點、斜得少一點，兩端才不會掉出畫面
        y: H - cw * 0.74 - lift + k * k * 0.9 * bend * bend - (m.selected.includes(c) ? cw * 0.32 : 0),
        r: k * 1.3 * bend,
        s: 1,
        f: 1,
        // 上排在下排後面
        z: 300 + ri * 40 + i,
      })
    })
  })

  // 上方對手：橫向一排牌背
  const top = m.hands[2]
  top.forEach((c, i) => {
    const k = i - (top.length - 1) / 2
    const step = Math.min(0.17, 2.4 / Math.max(1, top.length))
    out.set(c, { x: W / 2 + cw * 0.6 + k * cw * step, y: cw * 0.62, r: k * 1.6 * (step / 0.17), s: BACK, f: 0, z: 100 + i })
  })
  // 左右對手：直向一排牌背
  for (const seat of [1, 3]) {
    const side = seat === 1 ? 1 : -1
    const hand = m.hands[seat]
    hand.forEach((c, i) => {
      const k = i - (hand.length - 1) / 2
      const step = Math.min(0.13, 1.8 / Math.max(1, hand.length))
      out.set(c, { x: seat === 1 ? W - cw * 2.15 : cw * 2.15, y: H * 0.3 + k * cw * step, r: side * 90 + k * 1.4 * side * (step / 0.13), s: BACK, f: 0, z: 100 + i })
    })
  }

  // 牌堆：每一手各有自己的落點與角度，一手疊在一手上
  m.pile.forEach((g, gi) => {
    // 這一輪的牌放在框的中間偏右（左邊留給棄牌堆）
    const ax = L.pile.x + cw * 0.45 + hash(g.id, 1) * cw * 1.0
    const ay = L.pile.y + hash(g.id, 2) * cw * 0.5
    const ar = hash(g.id, 3) * 22
    const rad = (ar * Math.PI) / 180
    const step = cw * PILE * 0.44
    g.cards.forEach((c, k) => {
      const d = (k - (g.cards.length - 1) / 2) * step
      out.set(c, {
        x: ax + Math.cos(rad) * d,
        y: ay + Math.sin(rad) * d,
        r: ar + hash(c, 4) * 6,
        s: PILE,
        f: 1,
        z: 200 + gi * 6 + k,
      })
    })
  })

  // 棄牌堆：一輪結束後被推到旁邊、蓋起來的牌
  m.discard.forEach((c, i) => {
    out.set(c, { x: L.discard.x + hash(c, 5) * cw * 0.3, y: L.discard.y + hash(c, 6) * cw * 0.2 - i * 0.3, r: hash(c, 7) * 36, s: 0.6, f: 0, z: 20 + i })
  })
  return out
}
