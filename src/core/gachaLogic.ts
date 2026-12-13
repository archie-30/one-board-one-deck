// 轉蛋的純邏輯（不碰存檔、畫面，方便測試）：挑一個獎品、算升到幾級。
import { GACHA_SHINY } from '@/data/gacha'
import type { GachaCat } from '@/data/gacha'

export interface Prize {
  cat: GachaCat
  /** 道具、牌背的編號；頭像零件是 `形狀:triangle` 這樣 */
  id: string
  /** 現在幾級（0＝還沒有） */
  tier: number
  /** 最高幾級 */
  max: number
}

/** 還沒抽滿的每一樣東西機率都一樣（v1.1.12 使用者要的）；r 是 0～1 的亂數。沒得抽回 null */
export function pickPrize(pool: readonly Prize[], r: number): Prize | null {
  const open = pool.filter((p) => p.tier < p.max)
  if (!open.length) return null
  return open[Math.min(open.length - 1, Math.floor(Math.max(0, r) * open.length))]
}

/** 抽到之後升到幾級：平常升一級；閃亮（GACHA_SHINY 的機會）多升一級；不超過最高 */
export function upgradeTo(tier: number, max: number, shiny: boolean): number {
  return Math.min(max, tier + (shiny ? 2 : 1))
}

/** 這一抽是不是閃亮（只有不只一級的東西才會）；r 是 0～1 的亂數 */
export const rollShiny = (max: number, r: number) => max > 1 && r < GACHA_SHINY
