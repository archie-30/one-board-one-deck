// 棋類 3D 視角的座標換算（`ui/Board3D.vue`）。
// 3D 時畫面是 WebGL 畫的，原本的 2D 棋盤平放著藏在底下：點擊、拖曳由 Board3D 換算成「平放時的位置」再轉給 2D 棋盤，
// 所以棋盤元件裡算格子的程式照舊（toFlat、flatRect、flatCTM 現在都是原封不動地回傳）。
// toScreen 反過來：平放時的點 → 現在 3D 畫面上看到的位置（五子棋、圍棋、黑白棋的棋子從棋罐飛過去要落在哪）。

type Projector = (x: number, y: number) => { x: number; y: number; sx: number; sy: number }
let projector: Projector | null = null
/** Board3D 開 3D 時設定、關掉時清掉 */
export function setProjector(p: Projector | null) {
  projector = p
}

/** 2D 棋盤雙指放大了幾倍（Board3D 設定）：用螢幕 px 直接當位移的拖曳要除以它，棋子才跟得上手指 */
export let zoom2d = 1
export function setZoom2d(s: number) {
  zoom2d = s
}

/** 螢幕上的點 → 棋盤平放時的點（2D 棋盤收到的點已經換算好了，原封不動） */
export function toFlat(x: number, y: number, _el?: Element | null): { x: number; y: number } {
  return { x, y }
}

/** 棋盤平放時的點 → 現在畫面上看到的位置；sx、sy 是那附近放大了多少（棋子飛過去要變多大） */
export function toScreen(x: number, y: number, _el?: Element | null): { x: number; y: number; sx: number; sy: number } {
  return projector ? projector(x, y) : { x, y, sx: 1, sy: 1 }
}

/** 元素平放時的框 */
export function flatRect(el: Element): DOMRect {
  return el.getBoundingClientRect()
}

/** SVG 平放時的 getScreenCTM */
export function flatCTM(el: SVGGraphicsElement): DOMMatrix | null {
  return el.getScreenCTM()
}
