// 減少動畫效果（設定，v0.56.0 使用者要的）：開著時動畫照樣有，只是換成比較不吃效能的做法
//   （模式選單卡片不加模糊、條列不用濾鏡變暗、滑鼠橘光不跟、3D 畫面解析度與影子降一級…，html 加 lite）。
// 預設：沒動過這個開關的人照裝置判斷——記憶體少、核心少，或開機時量到畫面掉格（一格超過 24 毫秒）就開。
// 判斷結果存在設定的 liteAuto（只量一次），使用者自己切過就照 liteFx。
import { computed } from 'vue'
import { settings } from './settings'

/** 現在有沒有開「減少動畫效果」 */
export const liteFx = computed(() => settings.liteFx ?? settings.liteAuto ?? false)

/** 不用量畫面就看得出來的弱裝置 */
function weakHardware(): boolean {
  if (typeof navigator === 'undefined') return false
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (mem !== undefined && mem < 4) return true
  const cores = navigator.hardwareConcurrency
  return cores !== undefined && cores > 0 && cores <= 4
}

/** 開機時量一下畫面順不順（看得到畫面時才量；量 50 格取中位數） */
export function probeFx() {
  if (settings.liteAuto !== undefined || typeof window === 'undefined') return
  if (weakHardware()) {
    settings.liteAuto = true
    return
  }
  const gaps: number[] = []
  let last = 0
  const step = (t: number) => {
    if (document.visibilityState !== 'visible') {
      // 切走了：重新量
      last = 0
      gaps.length = 0
      requestAnimationFrame(step)
      return
    }
    if (last) gaps.push(t - last)
    last = t
    if (gaps.length < 50) return void requestAnimationFrame(step)
    gaps.sort((a, b) => a - b)
    settings.liteAuto = gaps[25] > 24
  }
  // 等開機的東西先跑一下再量
  window.setTimeout(() => requestAnimationFrame(step), 400)
}
