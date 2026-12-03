// 棋盤元件說出自己的 3D 場景：外面有 Board3D 才有用（教學裡沒有，什麼都不做）
import { inject, onBeforeUnmount, type InjectionKey } from 'vue'
import type { Scene3D } from './types'

export type SceneSink = (fn: (() => Scene3D) | null) => void
export const SCENE3D: InjectionKey<SceneSink> = Symbol('scene3d')

/** 在棋盤元件的 setup 裡叫：fn 照目前的狀態回傳場景（3D 開著時才會被叫，會自動跟著狀態變） */
export function useScene3D(fn: () => Scene3D) {
  const sink = inject(SCENE3D, null)
  if (!sink) return
  sink(fn)
  onBeforeUnmount(() => sink(null))
}

/** 從 CSS 變數拿顏色（棋盤畫面跟 2D 用同一組顏色） */
const cache = new Map<string, string>()
export function cssColor(v: string): string {
  if (!v.startsWith('var(')) return v
  const name = v.slice(4, -1).split(',')[0].trim()
  let c = cache.get(name)
  if (!c) {
    // 深色模式時棋盤、棋子照淺色的顏色：從一個看不到的 .obj 元素讀（style.css 在 .obj 裡換回淺色的值）
    let probe = document.getElementById('obj-probe')
    if (!probe) {
      probe = document.createElement('i')
      probe.id = 'obj-probe'
      probe.className = 'obj'
      probe.hidden = true
      document.body.appendChild(probe)
    }
    c = getComputedStyle(probe).getPropertyValue(name).trim() || '#000'
    cache.set(name, c)
  }
  return c
}
