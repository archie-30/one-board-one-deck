// 每日任務（v0.58.7 使用者要的）：每日積分，一天拿滿 DAILY_GOAL（3）分完成（照手機自己的日期，過了午夜重新算），
// 完成時多給經驗（平日 DAILY_XP、週六日 DAILY_XP_WEEKEND）。
// 贏一場拿分：低／簡單 1 分、中等以上（中、高、普通、困難、沒有難度的 'all'）2 分、挑戰 3 分；輸、和不給分。
// 單人玩法（接龍類、孔明棋）過關也算贏；同機雙打、看電腦玩、觀戰本來就不記戰績，不算。
// 存檔 obod.daily.v1：哪一天、那天的積分（欄位名稱沿用 wins）。
import { reactive } from 'vue'
import { loadSave, writeSave } from './storage'

import { DAILY_GOAL, DAILY_XP, DAILY_XP_WEEKEND } from '@/data/profile'

export { DAILY_GOAL } from '@/data/profile'
/** 今天完成每日任務給多少經驗：週六、週日比較多 */
export const dailyXp = (d = new Date()) => (d.getDay() === 0 || d.getDay() === 6 ? DAILY_XP_WEEKEND : DAILY_XP)

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const daily = reactive(loadSave<{ day: string; wins: number }>('daily', { day: '', wins: 0 }))

/** 換日了就歸零 */
export function refreshDaily() {
  const t = today()
  if (daily.day !== t) {
    daily.day = t
    daily.wins = 0
    writeSave('daily', { ...daily })
  }
}

/** 這個難度贏一場拿幾分：挑戰 3、低／簡單 1、其他（中、高、普通、困難、沒有難度的 'all'）2 */
export function dailyPoints(level: string): number {
  if (level === 'master') return 3
  if (level === 'low' || level === 'easy') return 1
  return 2
}

/** 這一局拿幾點（每日任務、轉蛋共用；v1.1.0 使用者要的）：贏（或撲克牌第 1 名，含並列）拿這個難度的點數，
 *  撲克牌第 2 名拿少 1 點，其他 0 */
export function resultPoints(result: 'w' | 'l' | 'd', level = 'mid', place?: number): number {
  const pts = dailyPoints(level)
  if (result === 'w' || place === 1) return pts
  if (place === 2) return Math.max(0, pts - 1)
  return 0
}

/** 每局結束時叫（recordResult）；pts＝這一局拿幾點（resultPoints）。這一場剛好完成今天的任務就回傳 true（要給獎勵） */
export function dailyResult(pts: number): boolean {
  refreshDaily()
  if (!pts || daily.wins >= DAILY_GOAL) return false
  daily.wins = Math.min(DAILY_GOAL, daily.wins + pts)
  writeSave('daily', { ...daily })
  return daily.wins === DAILY_GOAL
}

/** 格式化遊戲進度時歸零 */
export function resetDaily() {
  daily.day = today()
  daily.wins = 0
  writeSave('daily', { ...daily })
}
