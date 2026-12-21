// 拱豬的牌桌版面：座位、手牌沿用大老二的排法（tableLayout.ts）；
// 桌框中間是這一墩（每個人出的牌放在靠近自己的那一邊），左邊是吃完的一般牌（蓋著疊起來），
// 每個人吃到的分數牌（紅心、豬、羊、變壓器）正面朝上攤在自己旁邊。純計算，不碰 DOM。
import { cardPoses, hash, makeLayout, type Layout } from '@/games/bigtwo/tableLayout'
import type { Pose } from '@/games/bigtwo/cardStage'
import { isScoreCard, type Card, type GongzhuState, type Play } from '@/engine/gongzhu/rules'

export interface GzLayout extends Layout {
  /** 桌面框 */
  box: { x: number; y: number; w: number; h: number }
  /** 這一墩的牌縮放倍率 */
  trickScale: number
  /** 這一墩的中心 */
  center: { x: number; y: number }
  /** 吃完的一般牌疊在哪 */
  dead: { x: number; y: number }
  /** 每個人吃到的分數牌攤在哪（起點、往哪邊排、間距） */
  taken: { x: number; y: number; dir: 1 | -1; step: number }[]
}

export function gzLayout(W: number, H: number): GzLayout {
  const L = makeLayout(W, H)
  const { cw } = L
  const ch = (cw * 108) / 78
  const top = cw * 1.2
  const bottom = H - cw * 1.62
  const w = Math.min(W * 0.56, W - cw * 6.2)
  const box = { x: W / 2 - w / 2, y: top, w, h: bottom - top }
  // 框最下面留一條給狀態文字
  const usable = box.h - cw * 0.6
  const trickScale = Math.min(0.85, (usable * 0.94) / (ch * 2), (box.w * 0.6) / (cw * 3.4))
  // 左右兩家吃到的分數牌放在名字、本局、累計那幾行下面（名牌約 76px 高），不能疊到字
  // 螢幕太矮（放下面會碰到自己名字上方的分數）就改放在名牌右邊（右家放左邊）、排密一點
  const below = Math.max(H * 0.62, H * 0.4 + 6 + 76 + ch * 0.23 + 4)
  const roomy = below + ch * 0.23 + 4 <= H - cw - 37
  const sideY = roomy ? below : H * 0.4 + cw * 1.05
  const sideX = roomy ? cw * 0.6 : cw * 1.75
  const sideStep = 0.12
  return {
    ...L,
    box,
    trickScale,
    center: { x: box.x + box.w / 2 + cw * 0.3, y: box.y + usable / 2 + cw * 0.05 },
    dead: { x: box.x + cw * 0.62, y: box.y + usable / 2 + cw * 0.1 },
    taken: [
      { x: cw * 1.75, y: H - cw * 0.62, dir: 1, step: 0.12 },
      { x: W - sideX, y: sideY, dir: -1, step: sideStep },
      { x: W / 2 + cw * 2.7, y: cw * 0.62, dir: 1, step: 0.16 },
      { x: sideX, y: sideY, dir: 1, step: sideStep },
    ],
  }
}

/** 第 p 位出的牌在這一墩的位置 */
export function trickSpot(L: GzLayout, p: number, salt = 0): Pose {
  const s = L.trickScale
  const ch = (L.cw * 108) / 78
  const dx = [0, 1.15, 0, -1.15][p] * L.cw * s
  const dy = [0.52, 0, -0.52, 0][p] * ch * s
  return { x: L.center.x + dx + hash(salt, 1) * 4, y: L.center.y + dy + hash(salt, 2) * 4, r: hash(salt, 3) * 14, s, f: 1, z: 0 }
}

/** 每一張牌該在哪裡；showing＝剛出齊、還擺在桌上給大家看的那一墩 */
export function gzPoses(L: GzLayout, s: GongzhuState, selected: Card[], gathered: boolean, showing: Play[] | null, peek: Play[] | null = null): Map<Card, Pose> {
  const out = cardPoses(L, { hands: s.hands, selected, pile: [], discard: [], gathered })
  if (gathered) return out
  // 別人亮的牌：在他手上也是正面
  s.exposed.forEach((cards, p) => {
    if (p === 0) return
    for (const c of cards) {
      const pose = out.get(c)
      if (pose) out.set(c, { ...pose, f: 1 })
    }
  })
  const shown = new Set((showing ?? []).map((t) => t.card))
  // 吃完的一般牌：蓋著疊在框的左邊
  let k = 0
  for (const c of s.played) {
    if (isScoreCard(c) || shown.has(c)) continue
    out.set(c, { x: L.dead.x + hash(c, 5) * 3 - k * 0.12, y: L.dead.y - k * 0.32, r: hash(c, 6) * 10, s: 0.5, f: 0, z: 60 + k })
    k++
  }
  // 分數牌：攤在吃到的人旁邊
  s.taken.forEach((cards, p) => {
    const spot = L.taken[p]
    const list = cards.filter((c) => !shown.has(c))
    // 往左排的（右家）後來的牌壓在下面，每張左上角的點數才露得出來（跟上面那家一樣看得到）
    list.forEach((c, i) => {
      out.set(c, { x: spot.x + spot.dir * i * L.cw * spot.step, y: spot.y + hash(c, 7) * L.cw * 0.06, r: hash(c, 8) * 10, s: 0.46, f: 1, z: spot.dir > 0 ? 150 + i : 150 + list.length - i })
    })
  })
  // 這一墩
  ;[...s.trick, ...(showing ?? [])].forEach((t, i) => {
    out.set(t.card, { ...trickSpot(L, t.player, t.card * 3 + s.round), z: 500 + i })
  })
  // 按住「上一墩」：剛剛那一墩翻開擺回桌上，疊在這一墩上面
  ;(peek ?? []).forEach((t, i) => {
    out.set(t.card, { ...trickSpot(L, t.player, t.card * 3 + s.round), z: 700 + i })
  })
  return out
}
