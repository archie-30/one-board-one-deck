// 畫面導覽：一個簡單的堆疊。新增遊戲不需要改這裡。
// 換頁時使用瀏覽器的 View Transitions：整頁只做極短的淡入淡出，
// 兩個畫面上都有的元素（view-transition-name 相同）會直接「變形」過去，例如選擇畫面的色塊變成大廳的色塊。
import { computed, nextTick, reactive } from 'vue'
import { reducedMotion } from './motion'
import type { GameCategory } from '@/games/types'

export type Route =
  | { name: 'title' }
  | { name: 'names' }
  | { name: 'gacha'; tab?: 'toss' | 'avatar' | 'back' }
  | { name: 'profile'; tab?: 'titles' | 'record' }
  | { name: 'room' }
  | { name: 'category'; category: GameCategory }
  | { name: 'rules' | 'settings' | 'tutorial' | 'play'; gameId: string }

const stack = reactive<Route[]>([{ name: 'title' }])

export const route = computed(() => stack[stack.length - 1])
export const routeKey = computed(() => {
  const r = route.value
  return r.name + ('gameId' in r ? r.gameId : 'category' in r ? r.category : '')
})

type VT = { startViewTransition?: (cb: () => Promise<void>) => unknown }

function transition(change: () => void) {
  const doc = document as unknown as VT
  const reduced = reducedMotion()
  if (!doc.startViewTransition || reduced) return change()
  doc.startViewTransition(async () => {
    change()
    await nextTick()
  })
}

export function go(next: Route) {
  transition(() => stack.push(next))
}
export function replace(next: Route) {
  transition(() => {
    stack[stack.length - 1] = next
  })
}
/** 整個換成這幾頁（例如從房間直接回主畫面、進某個分類；返回時照這個順序退） */
export function resetTo(routes: Route[]) {
  transition(() => stack.splice(0, stack.length, ...routes))
}
/** 返回前要先問一下的頁面（例如個人資料改了還沒儲存）：回傳 false 就先不返回 */
let backGuard: (() => boolean) | null = null
export function setBackGuard(fn: (() => boolean) | null) {
  backGuard = fn
}
/** 打開個人資料（經驗卡上點剛解鎖的東西，v1.1.2 使用者要的）：在對局裡就先照一般的離開過場離開對局（PlayScreen 聽 obod:profile），其他畫面直接換頁 */
export function openProfile(tab: 'titles') {
  const r = route.value
  if (r.name === 'profile') return
  if (r.name === 'play') {
    window.dispatchEvent(new CustomEvent('obod:profile', { detail: tab }))
    return
  }
  go({ name: 'profile', tab })
}
export function back(force = false) {
  if (!force && backGuard && !backGuard()) return
  if (stack.length > 1) transition(() => stack.pop())
}
