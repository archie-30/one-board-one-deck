// 閃亮牌背的光（CardBack 的 .cb-sheen）：從左邊掃到右邊一次，約 0.7 秒；不常駐、不閃爍（使用者要的：不要光害）。
// 牌飛出去時（cardStage 的 move）、牌背一出現時各叫一次。
import { reducedMotion } from '@/core/motion'

export function shineBack(el: Element | null | undefined, delay = 0) {
  if (!el || reducedMotion()) return
  el.animate(
    [
      { transform: 'translateX(0px)', opacity: 0 },
      { transform: 'translateX(40px)', opacity: 1, offset: 0.35 },
      { transform: 'translateX(120px)', opacity: 0 },
    ],
    { duration: 720, delay, easing: 'ease-in-out' },
  )
}
/** 一張牌（含正反面的整個元素）裡的閃亮牌背掃一次光 */
export function shineIn(root: Element | null | undefined, delay = 0) {
  const el = root?.querySelector('.cb-sheen')
  if (el) shineBack(el, delay)
}
