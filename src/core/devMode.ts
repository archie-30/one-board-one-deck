// 隱藏的開發者模式（v1.1.13 使用者要的，只有網頁版；App 不放）：
//   在畫面上連續按五次 0（每下間隔 DEV_GAP 毫秒內，不能停太久）→ 跳密碼視窗（ui/DevGate.vue）→ 密碼對了就進開發者模式：
//   - 所有轉蛋獎品（道具最高級、牌背閃亮、頭像零件）、稱號全解鎖（gacha.ts／profile.ts 的 tossTier、backTier、hasPart、hasTitle）
//   - 轉蛋不扣點、抽不完（canPull 永遠可以；都抽滿了就從整類裡隨便抽）
//   - 對局勝負不記（settings.ts 的 recordResult 直接返回：不加戰績、經驗、點數、每日任務）
//   - 不寫任何存檔（storage.ts 的 freezeSaves），所以重新整理頁面就回到原本的樣子＝自動退出
// 密碼不直接寫在程式裡，只放雜湊（FNV-1a）。
import { ref } from 'vue'
import { freezeSaves } from './storage'

export const devMode = ref(false)
/** 密碼視窗開著 */
export const devAsk = ref(false)
/** 連續兩次按 0 最多隔多久 */
export const DEV_GAP = 1000
const KEY_HASH = 2533983749

export function fnv(s: string): number {
  let h = 0x811c9dc5
  for (const c of s) {
    h ^= c.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

/** 按鍵計數：連續五個 0（每下間隔 DEV_GAP 內）就回 true */
export function createZeroCounter(need = 5, gap = DEV_GAP) {
  let n = 0
  let last = 0
  return (key: string, now: number): boolean => {
    if (key !== '0') {
      n = 0
      return false
    }
    n = now - last <= gap ? n + 1 : 1
    last = now
    if (n < need) return false
    n = 0
    return true
  }
}

/** 輸入密碼：對了就進開發者模式 */
export function tryDev(code: string): boolean {
  if (fnv(code.trim()) !== KEY_HASH) return false
  freezeSaves()
  devMode.value = true
  return true
}
