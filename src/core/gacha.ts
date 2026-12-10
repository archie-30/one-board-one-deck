// 轉蛋（v1.1.0 使用者要的）：贏一場拿點數（跟每日任務一樣：低／簡單 1、中以上 2、挑戰 3；單人玩法過關也算），
// 5 點抽一次；30 個道具機率一樣、已經有的砍半；抽到重複的返還 2 點。存檔 obod.gacha.v1。
// 改版那一次（以前照等級解鎖道具）：道具收回只剩一開始的 3 個，照目前等級送點數（每級 1 點）。
import { reactive, watch } from 'vue'
import { GACHA_COST, GACHA_OWNED_WEIGHT, GACHA_REFUND, TOSS_ITEMS } from '@/data/tossItems'
import { freeToss, gachaPick } from './tossLogic'
import { dailyPoints } from './daily'
import { levelOf, profile } from './profile'
import { loadSave, writeSave } from './storage'

interface GachaSave {
  /** 手上的點數 */
  points: number
  /** 抽到過的道具（含一開始就有的） */
  owned: string[]
  /** 每個道具抽到幾次 */
  pulls: Record<string, number>
  /** 改版送點數送過了 */
  granted: boolean
}

export const gacha = reactive(loadSave<GachaSave>('gacha', { points: 0, owned: [], pulls: {}, granted: false }))
watch(gacha, (v) => writeSave('gacha', v), { deep: true })

const KNOWN = new Set(TOSS_ITEMS.map((t) => t.id))
function tidy() {
  gacha.owned = [...new Set([...freeToss(), ...gacha.owned.filter((id) => KNOWN.has(id))])]
  if (!gacha.granted) {
    gacha.granted = true
    gacha.points += levelOf(profile.xp)
  }
}
tidy()

/** 已經有的道具 */
export const ownedToss = () => gacha.owned
export const hasToss = (id: string) => gacha.owned.includes(id)
export const canPull = () => gacha.points >= GACHA_COST

/** 贏一場（recordResult 叫）：照難度加點數，回傳加了幾點 */
export function gachaResult(result: 'w' | 'l' | 'd', level = 'mid'): number {
  if (result !== 'w') return 0
  const pts = dailyPoints(level)
  gacha.points += pts
  return pts
}

export interface PullResult {
  id: string
  /** 第一次抽到 */
  fresh: boolean
  /** 重複返還的點數 */
  refund: number
}
/** 抽一次（點數不夠回 null） */
export function pull(rand: () => number = Math.random): PullResult | null {
  if (!canPull()) return null
  gacha.points -= GACHA_COST
  const id = gachaPick(gacha.owned, rand(), GACHA_OWNED_WEIGHT)
  const fresh = !gacha.owned.includes(id)
  gacha.pulls[id] = (gacha.pulls[id] ?? 0) + 1
  if (fresh) gacha.owned.push(id)
  else gacha.points += GACHA_REFUND
  return { id, fresh, refund: fresh ? 0 : GACHA_REFUND }
}

/** 格式化：點數歸零、道具收回（不再送改版點數） */
export function resetGacha() {
  Object.assign(gacha, { points: 0, owned: freeToss(), pulls: {}, granted: true })
}
