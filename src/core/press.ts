// 觸控按下的樣子：手機上手指點一下很快就放開，CSS 的 :active 只亮一瞬間（常常一格畫面都不到），
// 看起來像沒按下去。所以手指（或觸控筆）按下時，替按到的元素和它外面每一層加上 .pressing，
// 至少留 MIN_MS 才拿掉。樣式裡所有的 :active 在打包時都會改成 :is(:active, .pressing)（vite.config.ts 的 pressAlias），
// 不用每個按鈕各自改。滑鼠照舊用 :active。
const MIN_MS = 160
let held: Element[] = []
let since = 0
let timer = 0

function release() {
  const wait = Math.max(0, MIN_MS - (performance.now() - since))
  const els = held
  held = []
  window.clearTimeout(timer)
  timer = window.setTimeout(() => els.forEach((el) => el.classList.remove('pressing')), wait)
}

export function initPress() {
  // iOS Safari 要有 touchstart 監聽 :active 才會生效
  document.addEventListener('touchstart', () => undefined, { passive: true })
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' || !e.isPrimary) return
      // 上一次還沒拿掉的先拿掉（連點時不會兩個同時亮著）
      window.clearTimeout(timer)
      document.querySelectorAll('.pressing').forEach((el) => el.classList.remove('pressing'))
      held = []
      for (let el = e.target as Element | null; el && el !== document.body; el = el.parentElement) {
        if ((el as HTMLButtonElement).disabled) continue
        el.classList.add('pressing')
        held.push(el)
      }
      since = performance.now()
    },
    true,
  )
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, (e) => (e as PointerEvent).isPrimary && held.length && release(), true)
}
