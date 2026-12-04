// 每日任務：每天都是「贏得 3 場」（照手機自己的日期，過了午夜重新算），完成時多給經驗（平日 DAILY_XP、週六日 DAILY_XP_WEEKEND）。
// 單人玩法（接龍類、孔明棋）過關也算贏；同機雙打、看電腦玩、觀戰本來就不記戰績，不算。
// 存檔 obod.daily.v1：哪一天、那天贏了幾場。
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

/** 每局結束時叫（recordResult）；這一場剛好完成今天的任務就回傳 true（要給獎勵） */
export function dailyResult(result: 'w' | 'l' | 'd'): boolean {
  refreshDaily()
  if (result !== 'w' || daily.wins >= DAILY_GOAL) return false
  daily.wins++
  writeSave('daily', { ...daily })
  return daily.wins === DAILY_GOAL
}

/** 格式化遊戲進度時歸零 */
export function resetDaily() {
  daily.day = today()
  daily.wins = 0
  writeSave('daily', { ...daily })
}
