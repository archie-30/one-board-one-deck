// 同一段畫面放在兩個地方（同機雙打：兩位玩家各一套狀態＋按鈕）。
// <X.Define v-slot="{ pane }">…</X.Define> 先定義（不畫出來），<X.Reuse :pane="0" /> 在要放的地方畫一份；
// 定義裡用得到元件自己的變數與函式，pane 是傳進來的參數。
import { defineComponent, shallowRef, type Slot } from 'vue'

export function createReusable() {
  const slot = shallowRef<Slot | null>(null)
  const Define = defineComponent({
    setup(_, { slots }) {
      return () => {
        slot.value = slots.default ?? null
        return null
      }
    },
  })
  const Reuse = defineComponent({
    inheritAttrs: false,
    setup(_, { attrs }) {
      return () => slot.value?.(attrs)
    },
  })
  return { Define, Reuse }
}
