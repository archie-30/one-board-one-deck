// 轉蛋（v1.1.0 使用者要的）：贏一場拿點數（跟每日任務一樣：低／簡單 1、中以上 2、挑戰 3；單人玩法過關也算），
// 5 點抽一次；30 個道具機率一樣、已經有的砍半；抽到重複的返還 2 點。存檔 obod.gacha.v1。
// 改版那一次（以前照等級解鎖道具）：道具收回只剩一開始的 3 個，照目前等級送點數（每級 1 點）。
import { reactive, watch } from 'vue'
import { CHEER_LOSSES, CHEER_POINTS, CHEER_SKIP, GACHA_COST, GACHA_DECAY, GACHA_MAX_PULLS, GACHA_REFUND, TOSS_ITEMS } from '@/data/tossItems'
import { freeToss, gachaPick } from './tossLogic'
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
  /** 連輸幾場了（鼓勵點數用；和局不中斷、贏了歸零） */
  lossRun: number
}

export const gacha = reactive(loadSave<GachaSave>('gacha', { points: 0, owned: [], pulls: {}, granted: false, lossRun: 0 }))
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
/** 還有抽得到的道具嗎（每個都被抽滿 5 次就沒有了） */
export const gachaLeft = () => TOSS_ITEMS.some((t) => (gacha.pulls[t.id] ?? 0) < GACHA_MAX_PULLS)
export const canPull = () => gacha.points >= GACHA_COST && gachaLeft()

/** 一局結束（recordResult 叫）：加這一局拿到的點數（daily.ts 的 resultPoints） */
export function gachaResult(pts: number): number {
  if (pts > 0) gacha.points += pts
  return pts
}

/** 一局結束（recordResult 叫）：連輸 CHEER_LOSSES 場送 CHEER_POINTS 點鼓勵點數（回傳送了幾點）；四種接龍、孔明棋不算 */
export function gachaCheer(gameId: string, result: 'w' | 'l' | 'd'): number {
  if (CHEER_SKIP.includes(gameId)) return 0
  if (result === 'w') gacha.lossRun = 0
  if (result !== 'l') return 0
  gacha.lossRun = (gacha.lossRun ?? 0) + 1
  if (gacha.lossRun < CHEER_LOSSES) return 0
  gacha.lossRun = 0
  gacha.points += CHEER_POINTS
  return CHEER_POINTS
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
  const id = gachaPick(gacha.pulls, rand(), GACHA_DECAY, GACHA_MAX_PULLS)
  if (!id) return null
  gacha.points -= GACHA_COST
  const fresh = !gacha.owned.includes(id)
  gacha.pulls[id] = (gacha.pulls[id] ?? 0) + 1
  if (fresh) gacha.owned.push(id)
  else gacha.points += GACHA_REFUND
  return { id, fresh, refund: fresh ? 0 : GACHA_REFUND }
}

/** 格式化：點數歸零、道具收回（不再送改版點數） */
export function resetGacha() {
  Object.assign(gacha, { points: 0, owned: freeToss(), pulls: {}, granted: true, lossRun: 0 })
}
