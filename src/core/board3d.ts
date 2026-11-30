// 棋類 3D 視角（`ui/Board3D.vue`）：棋盤放在一個往後倒的平面上，可以轉角度。
// 3D 時螢幕上看到的位置跟棋盤「平放」時的位置不一樣：棋盤算點到哪一格、拖曳時，要先換回平放時的位置。
//   toFlat：螢幕上的點 → 棋盤平放時的點；flatRect：元素平放時的框；flatCTM：SVG 平放時的座標轉換；
//   toScreen：反過來，平放時的點 → 現在螢幕上的位置（棋子從棋罐飛過去要落在哪）。
// 2D（沒有轉）時這些都跟原本一樣（直接用瀏覽器量到的）。
// 平面的樣子：stage（不轉）裡面 post（2D 平移＋縮放，讓轉過的棋盤剛好放得下、置中）→ persp（透視）→ plane（rotateX 傾斜、rotateZ 旋轉）。

import { reactive } from 'vue'

/** 棋子立體用（棋盤元件讀）：on＝現在是 3D（棋子要畫側邊、立起來） */
export const view3d = reactive({ on: false })
/**
 * 棋子畫的先後：遠的（棋盤上面）先畫、近的（下面）後畫，有厚度、立起來的棋子才不會互相蓋錯。
 * 只照上下排（視角最多轉 ±55°，上下永遠是遠近的主要方向），2D、3D、轉視角都是同一個順序：
 * 順序一變 Vue 會搬動元素，剛下的子、剛走的棋子的動畫會重播一次，所以順序要固定。
 */
export function byDepth<T>(items: T[], pos: (t: T) => [number, number]): T[] {
  return items
    .map((t, i) => ({ t, i, d: pos(t)[1] }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.t)
}

export interface View3D {
  stage: HTMLElement
  post: HTMLElement
  plane: HTMLElement
  /** 往後倒幾度 */
  pitch: number
  /** 轉幾度 */
  yaw: number
  /** 透視距離（px） */
  P: number
  /** 轉完之後縮放、平移（讓整塊放得下） */
  k: number
  tx: number
  ty: number
  /** 剛好是 2D（沒有任何 transform） */
  flat: boolean
}

const views = new Set<View3D>()
export function registerView(v: View3D) {
  views.add(v)
}
export function unregisterView(v: View3D) {
  views.delete(v)
}

/** el 是哪一個 3D 棋盤裡的（或包著它）；2D 時回 null */
function viewOf(el?: Element | null): View3D | null {
  for (const v of views) {
    if (v.flat) continue
    if (!el || v.stage.contains(el) || el.contains(v.stage)) return v
  }
  return null
}

const RAD = Math.PI / 180

/** 平面上（以中心為原點）的點 → stage 上（以中心為原點）看到的位置（還沒縮放平移） */
export function project(pitch: number, yaw: number, P: number, a: number, b: number): [number, number] {
  const cy = Math.cos(yaw * RAD)
  const sy = Math.sin(yaw * RAD)
  const cp = Math.cos(pitch * RAD)
  const sp = Math.sin(pitch * RAD)
  const a1 = a * cy - b * sy
  const b1 = a * sy + b * cy
  const z = b1 * sp
  const f = P / (P - z)
  return [a1 * f, b1 * cp * f]
}

/** 反過來：stage 上看到的位置（以中心為原點、已扣掉縮放平移）→ 平面上的點 */
export function unproject(pitch: number, yaw: number, P: number, u: number, w: number): [number, number] {
  const cy = Math.cos(yaw * RAD)
  const sy = Math.sin(yaw * RAD)
  const cp = Math.cos(pitch * RAD)
  const sp = Math.sin(pitch * RAD)
  const b1 = (w * P) / (P * cp + w * sp)
  const a1 = (u * (P - b1 * sp)) / P
  return [a1 * cy + b1 * sy, -a1 * sy + b1 * cy]
}

/** 轉過的 W × H 平面要縮多少、移多少才剛好放進 W × H 裡面、置中 */
export function fitView(W: number, H: number, pitch: number, yaw: number, P: number) {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const [a, b] of [
    [-W / 2, -H / 2],
    [W / 2, -H / 2],
    [W / 2, H / 2],
    [-W / 2, H / 2],
  ]) {
    const [x, y] = project(pitch, yaw, P, a, b)
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const k = Math.min(1, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0))
  return { k, tx: (-k * (x0 + x1)) / 2, ty: (-k * (y0 + y1)) / 2, box: { x0: k * x0, x1: k * x1, y0: k * y0, y1: k * y1 } }
}

function center(v: View3D) {
  const r = v.stage.getBoundingClientRect()
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
}

/** 螢幕上的點 → 棋盤平放時會在的點（client 座標） */
export function toFlat(x: number, y: number, el?: Element | null): { x: number; y: number } {
  const v = viewOf(el)
  if (!v) return { x, y }
  const { cx, cy } = center(v)
  const [a, b] = unproject(v.pitch, v.yaw, v.P, (x - cx - v.tx) / v.k, (y - cy - v.ty) / v.k)
  return { x: cx + a, y: cy + b }
}

/** 棋盤平放時的點 → 現在螢幕上看到的位置；sx、sy 是那附近放大了多少（棋子飛過去要變多大） */
export function toScreen(x: number, y: number, el?: Element | null): { x: number; y: number; sx: number; sy: number } {
  const v = viewOf(el)
  if (!v) return { x, y, sx: 1, sy: 1 }
  const { cx, cy } = center(v)
  const at = (a: number, b: number) => {
    const [u, w] = project(v.pitch, v.yaw, v.P, a, b)
    return [cx + v.tx + v.k * u, cy + v.ty + v.k * w]
  }
  const [px, py] = at(x - cx, y - cy)
  const [ax, ay] = at(x - cx + 1, y - cy)
  const [bx, by] = at(x - cx, y - cy + 1)
  return { x: px, y: py, sx: Math.hypot(ax - px, ay - py), sy: Math.hypot(bx - px, by - py) }
}

/** 棋子「往上抬 h」（平放時的 px）在平放的棋盤上要往哪邊挪（跟 Board3D 的 --b3-ux／--b3-uy 一樣）；2D 時是 0 */
export function liftOffset(h: number, el?: Element | null): { x: number; y: number } {
  const v = viewOf(el)
  if (!v) return { x: 0, y: 0 }
  const t = Math.tan(v.pitch * RAD)
  return { x: -t * Math.sin(v.yaw * RAD) * h, y: -t * Math.cos(v.yaw * RAD) * h }
}

/** 暫時把棋盤放平量東西（同一個瞬間放回去，畫面不會閃） */
export function whileFlat<T>(v: View3D, fn: () => T): T {
  const a = v.post.style.transform
  const b = v.plane.style.transform
  v.post.style.transform = 'none'
  v.plane.style.transform = 'none'
  try {
    return fn()
  } finally {
    v.post.style.transform = a
    v.plane.style.transform = b
  }
}

/** 元素平放時的框（2D 時就是 getBoundingClientRect） */
export function flatRect(el: Element): DOMRect {
  const v = viewOf(el)
  return v ? whileFlat(v, () => el.getBoundingClientRect()) : el.getBoundingClientRect()
}

/** SVG 平放時的 getScreenCTM（配 toFlat 的點用） */
export function flatCTM(el: SVGGraphicsElement): DOMMatrix | null {
  const v = viewOf(el)
  return v ? whileFlat(v, () => el.getScreenCTM()) : el.getScreenCTM()
}

/** 螢幕上的點 → SVG 裡的座標（3D 時先換回平放） */
export function svgPoint(el: SVGGraphicsElement, x: number, y: number): DOMPoint | null {
  const m = flatCTM(el)
  if (!m) return null
  const p = toFlat(x, y, el)
  return new DOMPoint(p.x, p.y).matrixTransform(m.inverse())
}
