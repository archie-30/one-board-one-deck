<script setup lang="ts">
// 棋類的 3D 視角。包住棋盤元件（2D 棋盤）：
//  - 2D：照原本的樣子。
//  - 3D：WebGL 畫真正的 3D 棋盤與棋子（ui/three/），2D 棋盤平放著藏在底下（透明、照樣排版）。
//    點擊、拖曳：從 3D 畫面打一條線到棋盤表面（或打到的棋子），換成平放時的位置，做成一樣的事件轉給 2D 棋盤
//    ——規則、操作的程式完全不用改；拖著棋子時 3D 的棋子跟著手指。
//  - 切換：2D→3D 先在正上方用跟 2D 一模一樣的大小接上（淡入），再倒下去；3D→2D 反過來（轉回正上方再淡出）。
//  - 拖曳棋盤外的空白處轉視角（放手有慣性），雙指或滾輪縮放，「回到預設視角」按鈕。每次開都是預設視角（不記角度）。
// 右上角一組控制：「2D｜3D」滑軌＋回到預設視角（圖示），位置自己找不擋東西的地方。設定 settings.board3d 所有棋類共用、會記住。
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { setProjector, setZoom2d } from '@/core/board3d'
import { liteFx } from '@/core/fx'
import { reducedMotion } from '@/core/motion'
import { settings } from '@/core/settings'
import { S } from '@/data/strings'
import type { Scene3D } from './three/types'
import { SCENE3D } from './three/useScene'
import type { View, World } from './three/World'

/** off：同機雙打不支援 3D（不放切換按鈕、不接成 3D，一直是 2D 棋盤） */
const props = defineProps<{ off?: boolean }>()
const FLAT_DEFAULT: View = { elev: 46, spin: 0, zoom: 1.25, panX: 0, panY: 0 }
/** 立著的棋盤（四子棋）：從正前方稍微高一點看（仰角 76＝往下看 14 度） */
const UPRIGHT_DEFAULT: View = { elev: 76, spin: 0, zoom: 0.95, panX: 0, panY: 0 }
const defView = () => (world?.upright ? UPRIGHT_DEFAULT : FLAT_DEFAULT)
const ELEV: [number, number] = [22, 89]
const ZOOM: [number, number] = [0.75, 2.6]
const lowGpu = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

const stage = ref<HTMLElement>()
const layer = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()

/** 設定「2D／3D 選單」關掉＝不放膠囊（只剩原本的選單按鈕）、一律 2D（v1.1.3） */
const ctl = computed(() => !props.off && settings.board3dMenu !== false)
const on = computed(() => !!settings.board3d && ctl.value)
/** flat＝2D；to3d／to2d＝切換動畫中；d3＝3D */
const mode = ref<'flat' | 'to3d' | 'd3' | 'to2d'>('flat')
/** 3D 畫布看得到（淡入淡出用） */
const shown = ref(false)
const busy = computed(() => mode.value === 'to3d' || mode.value === 'to2d')
const atDefault = ref(true)
const hint = ref(false)
let hintTimer = 0

// ── 棋盤元件說出自己的場景 ──
const sceneFn = shallowRef<(() => Scene3D) | null>(null)
provide(SCENE3D, (fn) => (sceneFn.value = fn))

let world: World | null = null
let worldMod: typeof import('./three/World') | null = null
const active = computed(() => mode.value !== 'flat')
/** 3D 開著時才算場景（2D 不花任何力氣） */
const scene = computed(() => (active.value && sceneFn.value ? sceneFn.value() : null))
watch(scene, (s) => s && applyScene(s), { flush: 'post' })

/** 棋盤座標 → 畫布 css px */
/** 3D 畫布的位置（畫布鋪滿整個對局畫面；World 用的 css px 都是從畫布左上角算） */
const cvRect = () => canvas.value!.getBoundingClientRect()
function mapping(space: Element, units?: [number, number]) {
  const sr = cvRect()
  if (units) {
    // HTML 棋盤：內框（扣掉框線）分成 units 格
    const r = space.getBoundingClientRect()
    const el = space as HTMLElement
    const kx = el.clientWidth / units[0]
    const ky = el.clientHeight / units[1]
    const ox = r.left - sr.left + el.clientLeft
    const oy = r.top - sr.top + el.clientTop
    return { toPx: (x: number, y: number): [number, number] => [ox + x * kx, oy + y * ky], k: kx }
  }
  if (space instanceof SVGGraphicsElement) {
    const m = space.getScreenCTM()
    if (m) return { toPx: (x: number, y: number): [number, number] => [m.a * x + m.c * y + m.e - sr.left, m.b * x + m.d * y + m.f - sr.top], k: Math.hypot(m.a, m.b) }
  }
  const r = space.getBoundingClientRect()
  return { toPx: (x: number, y: number): [number, number] => [r.left - sr.left + x, r.top - sr.top + y], k: 1 }
}
function applyScene(s: Scene3D) {
  if (!world || !s.space || !stage.value || !canvas.value) return
  syncSize()
  const m = mapping(s.space, s.units)
  world.apply(s, m.toPx, m.k)
}

async function ensureWorld() {
  if (world) return world
  worldMod ??= await import('./three/World')
  if (!canvas.value || !stage.value) return null
  world = new worldMod.World(canvas.value, { lowGpu, lite: liteFx.value })
  world.reduce = reducedMotion()
  syncSize()
  setProjector((x, y) => {
    const sr = cvRect()
    const [sx, sy] = world!.screenOf(x - sr.left, y - sr.top)
    const [ax] = world!.screenOf(x - sr.left + 1, y - sr.top)
    const [, by] = world!.screenOf(x - sr.left, y - sr.top + 1)
    return { x: sr.left + sx, y: sr.top + sy, sx: Math.abs(ax - sx), sy: Math.abs(by - sy) }
  })
  patchCapture(true)
  return world
}
function dropWorld() {
  world?.dispose()
  world = null
  setProjector(null)
  patchCapture(false)
}

/** 畫布大小＝整個對局畫面；預設把棋盤放在原本棋盤那一格（focus） */
function syncSize() {
  if (!world || !canvas.value || !stage.value) return
  const c = cvRect()
  const st = stage.value.getBoundingClientRect()
  if (Math.abs(c.width - world.W) > 0.5 || Math.abs(c.height - world.H) > 0.5) world.resize(c.width, c.height)
  const f = { x: st.left - c.left, y: st.top - c.top, w: st.width, h: st.height }
  const o = world.focus
  if (!o || Math.abs(o.x - f.x) + Math.abs(o.y - f.y) + Math.abs(o.w - f.w) + Math.abs(o.h - f.h) > 0.5) {
    world.focus = f
    world.updateCamera()
  }
}

// ── 視角補間 ──
let raf = 0
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
const easeOutBack = (x: number) => 1 + 2.1 * (x - 1) ** 3 + 1.1 * (x - 1) ** 2
function tween(to: View, ms: number, ease = easeInOut): Promise<void> {
  cancelAnimationFrame(raf)
  const w = world
  if (!w) return Promise.resolve()
  const from = { ...w.view }
  // 轉的方向走近的那邊
  let ds = to.spin - from.spin
  ds = ((((ds + 180) % 360) + 360) % 360) - 180
  if (reducedMotion() || ms <= 0) {
    w.setView(to)
    syncDefault()
    return Promise.resolve()
  }
  return new Promise((done) => {
    const t0 = performance.now()
    const step = (t: number) => {
      const x = Math.min(1, (t - t0) / ms)
      const e = ease(x)
      const fx = from.panX ?? 0
      const fy = from.panY ?? 0
      w.setView({
        elev: from.elev + (to.elev - from.elev) * e,
        spin: from.spin + ds * e,
        zoom: from.zoom + (to.zoom - from.zoom) * e,
        panX: fx + ((to.panX ?? 0) - fx) * e,
        panY: fy + ((to.panY ?? 0) - fy) * e,
      })
      syncDefault()
      if (x < 1) raf = requestAnimationFrame(step)
      else done()
    }
    raf = requestAnimationFrame(step)
  })
}
function syncDefault() {
  const v = world?.view
  const d = defView()
  atDefault.value = !v || (Math.abs(v.elev - d.elev) < 0.5 && Math.abs(v.spin) < 0.5 && Math.abs(v.zoom - d.zoom) < 0.01 && Math.abs(v.panX ?? 0) < 1 && Math.abs(v.panY ?? 0) < 1)
}
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

// ── 切換 2D／3D（有動畫接續） ──
let turnId = 0
async function turn(v: boolean) {
  const id = ++turnId
  window.clearTimeout(hintTimer)
  if (v) {
    // 2D 移過棋盤：先滑回原位，3D 才從同一個位置接上
    g2 = null
    touches2d.clear()
    await resetPan2d()
    if (id !== turnId) return
    mode.value = 'to3d'
    const w = await ensureWorld()
    if (!w || id !== turnId) return
    syncSize()
    w.setView({ elev: 90, spin: 0, zoom: 1, panX: 0, panY: 0 })
    await nextTick()
    if (scene.value) applyScene(scene.value)
    await frame()
    await frame()
    if (id !== turnId) return
    // 正上方、跟 2D 一樣大：淡入接上
    shown.value = true
    await wait(reducedMotion() ? 0 : 200)
    if (id !== turnId) return
    // 倒下去
    await tween(defView(), 900, easeOutBack)
    if (id !== turnId) return
    mode.value = 'd3'
    // 「滑動畫面轉動視角…」的提示不顯示了（使用者要的）
  } else {
    hint.value = false
    if (!world) {
      mode.value = 'flat'
      return
    }
    mode.value = 'to2d'
    // 轉回正上方、跟 2D 一樣大，再淡出換回 2D
    await tween({ elev: 90, spin: 0, zoom: 1, panX: 0, panY: 0 }, 620)
    if (id !== turnId) return
    shown.value = false
    await wait(reducedMotion() ? 0 : 220)
    if (id !== turnId) return
    mode.value = 'flat'
    dropWorld()
  }
}
function set(v: boolean) {
  if (busy.value || v === on.value) return
  settings.board3d = v
  playSound('tap')
}
watch(on, (v) => !props.off && turn(v))
/** 膠囊的第一格＝對局原本的選單按鈕（藏起來了，按它） */
function openMenu() {
  const b = host.value?.querySelector(':scope > .corner button') as HTMLButtonElement | null
  b?.click()
}
function reset() {
  if (mode.value === 'flat') {
    if (!pan2dMoved.value) return
    playSound('slide')
    resetPan2d()
    return
  }
  if (mode.value !== 'd3' || atDefault.value) return
  playSound('slide')
  tween(defView(), 620)
}

// ── 事件：3D 畫布上的手指／滑鼠 ──
/** 3D 時 2D 棋盤裡的元素不能真的搶走指標（不然真的事件會跑到 2D 棋盤去，位置是錯的）：先擋掉 */
const origSet = Element.prototype.setPointerCapture
const origRelease = Element.prototype.releasePointerCapture
function patchCapture(v: boolean) {
  if (v) {
    Element.prototype.setPointerCapture = function (id: number) {
      if (layer.value?.contains(this)) return
      return origSet.call(this, id)
    }
    Element.prototype.releasePointerCapture = function (id: number) {
      if (layer.value?.contains(this)) return
      return origRelease.call(this, id)
    }
  } else {
    Element.prototype.setPointerCapture = origSet
    Element.prototype.releasePointerCapture = origRelease
  }
}

interface Gesture {
  kind: 'board' | 'orbit' | 'pinch' | 'pan'
  /** 在等 2D 棋盤更新畫面，看它有沒有拿起棋子 */
  checking?: boolean
  id: number
  x: number
  y: number
  /** 轉給 2D 棋盤：按下去的元素、打到的棋子、最後的位置 */
  down?: Element | null
  piece?: string
  px?: number
  py?: number
  dragging?: boolean
  moved?: number
  vx?: number
  vy?: number
  t?: number
  /** 雙指：一開始的距離、縮放；兩指中點、平移（兩指一起滑＝移動棋盤） */
  d0?: number
  z0?: number
  cx?: number
  cy?: number
  p0x?: number
  p0y?: number
}
let g: Gesture | null = null
const pts = new Map<number, { x: number; y: number }>()
let hoverEl: Element | null = null
let lastClick: { down: Element | null; up: Element | null; px: number; py: number; e: PointerEvent } | null = null

function local(e: { clientX: number; clientY: number }) {
  const r = cvRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top, r }
}
/** 平放的 2D 棋盤上這一點是哪個元素（3D 畫布先讓開一下） */
function hitAt(cx: number, cy: number): Element | null {
  const c = canvas.value!
  c.style.pointerEvents = 'none'
  const el = document.elementFromPoint(cx, cy)
  c.style.pointerEvents = ''
  return el && layer.value?.contains(el) ? el : null
}
function fire(type: string, src: PointerEvent | MouseEvent, px: number, py: number, target?: Element | null) {
  const r = cvRect()
  const cx = r.left + px
  const cy = r.top + py
  const el = target ?? hitAt(cx, cy)
  if (!el) return null
  const pe = src as PointerEvent
  const init: PointerEventInit = {
    bubbles: type !== 'pointerenter' && type !== 'pointerleave',
    cancelable: true,
    composed: true,
    clientX: cx,
    clientY: cy,
    screenX: cx,
    screenY: cy,
    button: src.button,
    buttons: src.buttons,
    pointerId: pe.pointerId ?? 1,
    pointerType: pe.pointerType ?? 'mouse',
    isPrimary: true,
    view: window,
  }
  // 送出去的這一下，2D 棋盤自己可能會用 elementFromPoint 找格子：3D 畫布先讓開
  const c = canvas.value!
  c.style.pointerEvents = 'none'
  try {
    el.dispatchEvent(type === 'click' ? new MouseEvent('click', init) : new PointerEvent(type, init))
  } finally {
    c.style.pointerEvents = ''
  }
  return el
}
/** 滑鼠移到哪個元素：照瀏覽器的規矩送 pointerleave／pointerenter（棋盤的預覽靠這個） */
function hover(next: Element | null, src: PointerEvent, px: number, py: number) {
  const prev = hoverEl
  if (prev === next) return
  hoverEl = next
  const root = layer.value!
  if (prev) {
    fire('pointerout', src, px, py, prev)
    for (let el: Element | null = prev; el && el !== root; el = el.parentElement) if (!next || !el.contains(next)) fire('pointerleave', src, px, py, el)
  }
  if (next) {
    fire('pointerover', src, px, py, next)
    const chain: Element[] = []
    for (let el: Element | null = next; el && el !== root; el = el.parentElement) if (!prev || !el.contains(prev)) chain.unshift(el)
    for (const el of chain) fire('pointerenter', src, px, py, el)
  }
}
const inStage = (px: number, py: number) => !!world && px >= 0 && py >= 0 && px <= world.W && py <= world.H
const dragShown = () => !!layer.value?.querySelector('.floating, .dragging, .lifted')

function onDown(e: PointerEvent) {
  if (mode.value !== 'd3' || !world) return
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return
  e.preventDefault()
  const { x, y } = local(e)
  // 滑鼠右鍵拖＝移動棋盤（手機是兩指一起滑）
  if (e.pointerType === 'mouse' && e.button === 2) {
    origSet.call(canvas.value!, e.pointerId)
    cancelAnimationFrame(raf)
    g = { kind: 'pan', id: e.pointerId, x, y, cx: x, cy: y, p0x: world.view.panX ?? 0, p0y: world.view.panY ?? 0 }
    return
  }
  pts.set(e.pointerId, { x, y })
  origSet.call(canvas.value!, e.pointerId)
  if (pts.size === 2) {
    // 第二根手指：改成縮放（原本按著棋盤的那一下取消）
    if (g?.kind === 'board') {
      fire('pointercancel', e, g.px!, g.py!, g.down)
      if (g.piece) world.hold(g.piece, null)
    }
    const [a, b] = [...pts.values()]
    cancelAnimationFrame(raf)
    g = {
      kind: 'pinch',
      id: e.pointerId,
      x,
      y,
      d0: Math.hypot(a.x - b.x, a.y - b.y),
      z0: world.view.zoom,
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      p0x: world.view.panX ?? 0,
      p0y: world.view.panY ?? 0,
    }
    return
  }
  if (pts.size > 2) return
  const hit = world.pick(x, y)
  if (hit && inStage(hit.px, hit.py) && world.onBoard(x, y)) {
    const down = fire('pointerdown', e, hit.px, hit.py)
    g = { kind: 'board', id: e.pointerId, x, y, down, piece: hit.piece, px: hit.px, py: hit.py, moved: 0 }
  } else {
    g = { kind: 'orbit', id: e.pointerId, x, y, vx: 0, vy: 0, t: performance.now() }
    cancelAnimationFrame(raf)
  }
}
function onMove(e: PointerEvent) {
  if (mode.value !== 'd3' || !world) return
  const { x, y } = local(e)
  if (pts.has(e.pointerId)) pts.set(e.pointerId, { x, y })
  if (g?.kind === 'pinch') {
    if (pts.size < 2) return
    const [a, b] = [...pts.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    // 兩指一起滑：棋盤跟著移動；兩指張開、捏合：縮放
    panTo(g.p0x! + (a.x + b.x) / 2 - g.cx!, g.p0y! + (a.y + b.y) / 2 - g.cy!, clamp(g.z0! * (d / Math.max(1, g.d0!)), ZOOM))
    return
  }
  if (g?.kind === 'pan') {
    if (e.pointerId !== g.id) return
    panTo(g.p0x! + x - g.cx!, g.p0y! + y - g.cy!)
    return
  }
  if (g && e.pointerId !== g.id) return
  if (g?.kind === 'orbit') {
    const dx = x - g.x
    const dy = y - g.y
    const t = performance.now()
    const dt = Math.max(1, t - g.t!)
    g.vx = g.vx! * 0.5 + (dx / dt) * 0.5
    g.vy = g.vy! * 0.5 + (dy / dt) * 0.5
    g.x = x
    g.y = y
    g.t = t
    rotateBy(dx, dy)
    return
  }
  const hit = world.pick(x, y)
  if (g?.kind === 'board') {
    // 按著棋盤：照打到的位置（棋子或棋盤表面）轉給 2D 棋盤
    const p = hit ?? { px: g.px!, py: g.py! }
    if (hit) {
      g.px = hit.px
      g.py = hit.py
    }
    g.moved = Math.max(g.moved!, Math.hypot(x - g.x, y - g.y))
    // 在棋盤上滑：沒有拿起棋子（2D 棋盤沒開始拖）就改成轉視角（放很大時整個畫面都是棋盤，也要能轉）
    if (!g.dragging && g.moved > 10) {
      const surf0 = surfaceAt(x, y) ?? p
      fire('pointermove', e, surf0.px, surf0.py, g.down)
      // 2D 棋盤開始拖曳要等畫面更新（class 下一輪才出現）：等一下再判斷，還沒拿起棋子才改成轉視角
      if (!dragShown() && !g.checking) {
        const cur = g
        cur.checking = true
        void nextTick(() => {
          cur.checking = false
          if (g !== cur || cur.dragging || dragShown()) return
          fire('pointercancel', e, cur.px!, cur.py!, cur.down)
          if (cur.piece) world?.hold(cur.piece, null)
          g = { kind: 'orbit', id: cur.id, x, y, vx: 0, vy: 0, t: performance.now() }
          cancelAnimationFrame(raf)
        })
        return
      }
      if (g.checking) return
    }
    // 拖著棋子時打到的是那顆棋子自己：改用棋盤表面的位置
    const surf = g.piece && g.moved > 4 ? world.pick(x, y) : null
    const q = surf && surf.piece === g.piece ? surfaceAt(x, y) ?? p : p
    const el = hitAt(cvRect().left + q.px, cvRect().top + q.py) ?? g.down
    fire('pointermove', e, q.px, q.py, el)
    if (g.piece && dragShown()) {
      g.dragging = true
      world.hold(g.piece, q.px, q.py)
    }
    return
  }
  // 沒按著：滑鼠移過去的預覽
  if (e.pointerType !== 'mouse') return
  if (hit && inStage(hit.px, hit.py) && world.onBoard(x, y)) {
    const el = hitAt(cvRect().left + hit.px, cvRect().top + hit.py)
    hover(el, e, hit.px, hit.py)
    if (el) fire('pointermove', e, hit.px, hit.py, el)
  } else hover(null, e, 0, 0)
}
/** 棋盤表面上的位置（不管棋子） */
function surfaceAt(x: number, y: number) {
  if (!world) return null
  const keep = world.pickPieces
  world.pickPieces = false
  const p = world.pick(x, y)
  world.pickPieces = keep
  return p
}
function onUp(e: PointerEvent) {
  pts.delete(e.pointerId)
  if (!g || mode.value !== 'd3' || !world) {
    if (pts.size === 0) g = null
    return
  }
  if (g.kind === 'pinch' || g.kind === 'pan') {
    if (pts.size === 0 || g.kind === 'pan') g = null
    return
  }
  if (e.pointerId !== g.id) return
  const cur = g
  g = null
  if (cur.kind === 'orbit') {
    // 放手：照最後的速度再轉一段，慢慢停
    const late = performance.now() - cur.t! > 80
    let vx = late ? 0 : cur.vx! * 16
    let vy = late ? 0 : cur.vy! * 16
    if (reducedMotion() || (Math.abs(vx) < 0.5 && Math.abs(vy) < 0.5)) return
    const step = () => {
      vx *= 0.9
      vy *= 0.9
      rotateBy(vx, vy)
      if (Math.abs(vx) > 0.2 || Math.abs(vy) > 0.2) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return
  }
  const { x, y } = local(e)
  const hit = cur.dragging ? surfaceAt(x, y) : world.pick(x, y)
  const px = hit?.px ?? cur.px!
  const py = hit?.py ?? cur.py!
  const r = cvRect()
  const upEl = hitAt(r.left + px, r.top + py) ?? cur.down
  fire(e.type === 'pointercancel' ? 'pointercancel' : 'pointerup', e, px, py, upEl)
  if (cur.piece && cur.dragging) world.hold(cur.piece, null)
  lastClick = e.type === 'pointercancel' ? null : { down: cur.down ?? null, up: upEl ?? null, px, py, e }
}
function onClick(e: MouseEvent) {
  const c = lastClick
  lastClick = null
  if (!c || mode.value !== 'd3') return
  // 跟瀏覽器一樣：按下、放開的共同祖先收到 click
  let el: Element | null = c.up
  while (el && c.down && !el.contains(c.down)) el = el.parentElement
  if (!el || !layer.value?.contains(el)) return
  fire('click', e, c.px, c.py, el)
}
function onLeave(e: PointerEvent) {
  if (e.pointerType === 'mouse' && !g) hover(null, e, 0, 0)
}
function onWheel(e: WheelEvent) {
  if (mode.value !== 'd3' || !world) return
  e.preventDefault()
  world.setView({ zoom: clamp(world.view.zoom * Math.exp(-e.deltaY * 0.0016), ZOOM) })
  syncDefault()
}
const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v))
/** 移動棋盤（不能整個移出畫面：最多移到畫面大小的一半，放大時可以移比較多） */
function panTo(px: number, py: number, zoom = world?.view.zoom ?? 1) {
  if (!world) return
  const k = Math.max(1, zoom)
  world.setView({ zoom, panX: clamp(px, [-world.W * 0.5 * k, world.W * 0.5 * k]), panY: clamp(py, [-world.H * 0.5 * k, world.H * 0.5 * k]) })
  syncDefault()
}
// ── 2D 也能移動棋盤：兩指一起滑（滑鼠右鍵拖也行），整個 2D 棋盤跟著平移；「回到預設視角」歸零 ──
const pan2d = ref({ x: 0, y: 0, s: 1 })
const ZOOM2D: [number, number] = [1, 3]
/** 放手後歸零時才加過渡（拖著的時候要跟手） */
const pan2dEase = ref(false)
const layerStyle = computed(() => {
  const { x, y, s } = pan2d.value
  if (!x && !y && s === 1) return undefined
  return { translate: `${x}px ${y}px`, scale: s === 1 ? undefined : `${s}` }
})
watch(() => pan2d.value.s, (s) => setZoom2d(s))
const touches2d = new Map<number, { x: number; y: number; target: EventTarget | null }>()
/** 兩指手勢開始時的狀態：中點 m、平移 p、放大 s0、兩指距離 d0（0＝一根手指／滑鼠，只平移）、棋盤沒移動時的中心 c */
let g2: { ids: number[]; mx: number; my: number; px: number; py: number; s0: number; d0: number; cx: number; cy: number } | null = null
let synthetic = false
const mid2d = (ids: number[]) => {
  const ps = ids.map((i) => touches2d.get(i)!)
  return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length }
}
function pan2dTo(x: number, y: number, s = pan2d.value.s) {
  const r = stage.value?.getBoundingClientRect()
  const lx = (r?.width ?? 0) * 0.5 * s
  const ly = (r?.height ?? 0) * 0.5 * s
  pan2d.value = { x: clamp(x, [-lx, lx]), y: clamp(y, [-ly, ly]), s }
}
const dist2d = (ids: number[]) => {
  if (ids.length < 2) return 0
  const [a, b] = ids.map((i) => touches2d.get(i)!)
  return Math.hypot(a.x - b.x, a.y - b.y)
}
/** 記下手勢起點（換手指時也重記，不會跳） */
function grip(ids: number[]) {
  const m = mid2d(ids)
  const r = layer.value?.getBoundingClientRect()
  const { x, y, s } = pan2d.value
  g2 = { ids, mx: m.x, my: m.y, px: x, py: y, s0: s, d0: dist2d(ids), cx: (r ? r.left + r.width / 2 : 0) - x, cy: (r ? r.top + r.height / 2 : 0) - y }
  return g2
}
/** 棋盤原本的手勢（選子、拖子）收掉：送 pointercancel 給一開始按下去的元素 */
function cancelBoard(id: number) {
  const t = touches2d.get(id)?.target
  if (!(t instanceof Element)) return
  synthetic = true
  try {
    t.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, bubbles: true, pointerType: 'touch' }))
  } finally {
    synthetic = false
  }
}
/** 單指按下去還沒決定是拖棋盤還是點／拖棋子：滑超過 PAN1_PX 而且沒拿起棋子才改成拖棋盤（v1.1.10） */
let pend: { id: number; x0: number; y0: number; checking: boolean } | null = null
const PAN1_PX = 10
/** 按在按鈕、頭像這些東西上的單指不拿來拖棋盤 */
const NO_PAN1 = 'button, a, input, select, textarea, label, [role="button"], [tabindex], .toss-tg, .b3-ctl, .corner'
function down2d(e: PointerEvent) {
  // 選單關掉（ctl）＝棋盤固定在預設大小：不縮放、不拖
  if (synthetic || mode.value !== 'flat' || !ctl.value) return
  const mouse = e.pointerType === 'mouse'
  if (mouse && e.button !== 2) return
  touches2d.set(e.pointerId, { x: e.clientX, y: e.clientY, target: e.target })
  const ids = mouse ? [e.pointerId] : [...touches2d.keys()].filter((i) => i !== -1)
  if (!mouse && ids.length < 2) {
    // 單指：先讓棋盤照常收（點、拖棋子），滑開了再決定
    pend = !g2 && !(e.target instanceof Element && e.target.closest(NO_PAN1)) ? { id: e.pointerId, x0: e.clientX, y0: e.clientY, checking: false } : null
    return
  }
  pend = null
  if (!g2) for (const i of ids) if (i !== e.pointerId) cancelBoard(i)
  grip(ids.slice(0, 2))
  pan2dEase.value = false
  e.stopPropagation()
  e.preventDefault()
}
function move2d(e: PointerEvent) {
  if (synthetic) return
  const t = touches2d.get(e.pointerId)
  if (!t) return
  t.x = e.clientX
  t.y = e.clientY
  if (!g2 && pend && pend.id === e.pointerId && !pend.checking && Math.hypot(e.clientX - pend.x0, e.clientY - pend.y0) > PAN1_PX) {
    // 滑開了：等畫面更新一輪，棋盤沒拿起棋子就收掉棋盤的手勢、改成拖棋盤（從按下去那一點算，棋盤跟著手指）
    const cur = pend
    cur.checking = true
    requestAnimationFrame(() => {
      if (pend !== cur || g2 || !touches2d.has(cur.id)) return
      pend = null
      if (dragShown()) return
      cancelBoard(cur.id)
      const g = grip([cur.id])
      g.mx = cur.x0
      g.my = cur.y0
      pan2dEase.value = false
    })
  }
  if (!g2 || !g2.ids.includes(e.pointerId)) return
  const m = mid2d(g2.ids)
  const d = dist2d(g2.ids)
  if (!g2.d0 || !d) {
    pan2dTo(g2.px + m.x - g2.mx, g2.py + m.y - g2.my)
  } else {
    // 兩指捏合：照兩指距離放大縮小，手指底下那一點跟著手指走
    const s = clamp((g2.s0 * d) / g2.d0, ZOOM2D)
    const k = s / g2.s0
    pan2dTo(m.x - g2.cx - k * (g2.mx - g2.cx - g2.px), m.y - g2.cy - k * (g2.my - g2.cy - g2.py), s)
  }
  e.stopPropagation()
  e.preventDefault()
}
function up2d(e: PointerEvent) {
  if (synthetic || !touches2d.has(e.pointerId)) return
  touches2d.delete(e.pointerId)
  if (pend?.id === e.pointerId) pend = null
  if (!g2 || !g2.ids.includes(e.pointerId)) return
  // 兩指之一放開：這次平移結束（剩下那根手指也不再交給棋盤，免得一放開就點到東西）
  e.stopPropagation()
  if (touches2d.size === 0) g2 = null
  else g2.ids = g2.ids.filter((i) => i !== e.pointerId)
  if (g2 && g2.ids.length) grip(g2.ids)
}
/** 平移後手指放開時會冒出 click：這段時間內擋掉 */
let blockClickUntil = 0
function click2d(e: MouseEvent) {
  if (performance.now() < blockClickUntil) {
    e.stopPropagation()
    e.preventDefault()
  }
}
function upGuard(e: PointerEvent) {
  const panning = !!g2 && g2.ids.includes(e.pointerId)
  up2d(e)
  if (panning) blockClickUntil = performance.now() + 350
}
/** 2D 滾輪縮放（有滑鼠的裝置；v1.1.4：選單關掉時電腦上也要能放大），以游標那一點為準 */
function wheel2d(e: WheelEvent) {
  if (mode.value !== 'flat' || !stage.value || !ctl.value) return
  const r = layer.value?.getBoundingClientRect()
  if (!r) return
  const { x, y, s: s0 } = pan2d.value
  const s = clamp(s0 * Math.exp(-e.deltaY * 0.0015), ZOOM2D)
  if (s === s0) return
  e.preventDefault()
  const cx = r.left + r.width / 2 - x
  const cy = r.top + r.height / 2 - y
  const k = s / s0
  pan2dEase.value = false
  pan2dTo(e.clientX - cx - k * (e.clientX - cx - x), e.clientY - cy - k * (e.clientY - cy - y), s)
}
const pan2dMoved = computed(() => Math.abs(pan2d.value.x) > 1 || Math.abs(pan2d.value.y) > 1 || Math.abs(pan2d.value.s - 1) > 0.01)
async function resetPan2d(animate = true) {
  if (!pan2dMoved.value) return
  pan2dEase.value = animate && !reducedMotion()
  pan2d.value = { x: 0, y: 0, s: 1 }
  if (pan2dEase.value) await wait(320)
}

function rotateBy(dx: number, dy: number) {
  if (!world) return
  world.setView({ spin: world.view.spin - dx * 0.4, elev: clamp(world.view.elev + dy * 0.3, ELEV) })
  syncDefault()
}

// ── 畫布鋪滿整個對局畫面：搬到對局畫面（最外層的 section）裡面 ──
const host = shallowRef<HTMLElement | null>(null)
watch(shown, (v) => host.value?.classList.toggle('b3-shown', v))
watch([host, ctl], ([h, c]) => h?.classList.toggle('b3-noctl', !c), { immediate: true })
// 對局中（暫停選單的設定）把選單關掉：棋盤回到預設大小、位置
watch(ctl, (c) => {
  if (c) return
  g2 = null
  pend = null
  touches2d.clear()
  resetPan2d()
})
/** 2D 放大時棋盤會伸到兩旁底下：跟 3D 一樣墊紙色、空白處讓點擊穿過去 */
watch([host, () => pan2d.value.s > 1.02], ([h, z]) => h?.classList.toggle('b3-zoom', z), { immediate: true })

let ro: ResizeObserver | null = null
let enterTimer = 0
onMounted(() => {
  if (props.off) return
  host.value = (stage.value?.closest('section') as HTMLElement | null) ?? null
  host.value?.classList.add('b3-host')
  const h = host.value
  if (h) {
    h.addEventListener('pointerdown', down2d, true)
    h.addEventListener('pointermove', move2d, true)
    h.addEventListener('pointerup', upGuard, true)
    h.addEventListener('pointercancel', upGuard, true)
    h.addEventListener('click', click2d, true)
    h.addEventListener('wheel', wheel2d, { passive: false })
  }
  ro = new ResizeObserver(() => {
    if (world && stage.value && canvas.value) {
      syncSize()
      if (scene.value) applyScene(scene.value)
    }
  })
  if (stage.value) ro.observe(stage.value)
  if (host.value) ro.observe(host.value)
  // 上次是 3D：等棋盤浮上來再接成 3D、倒下去
  if (on.value) enterTimer = window.setTimeout(() => turn(true), 480)
})
onBeforeUnmount(() => {
  turnId++
  cancelAnimationFrame(raf)
  window.clearTimeout(enterTimer)
  window.clearTimeout(hintTimer)
  ro?.disconnect()
  const h = host.value
  if (h) {
    h.removeEventListener('pointerdown', down2d, true)
    h.removeEventListener('pointermove', move2d, true)
    h.removeEventListener('pointerup', upGuard, true)
    h.removeEventListener('pointercancel', upGuard, true)
    h.removeEventListener('click', click2d, true)
    h.removeEventListener('wheel', wheel2d)
  }
  host.value?.classList.remove('b3-host', 'b3-shown', 'b3-noctl', 'b3-zoom')
  setZoom2d(1)
  dropWorld()
})
</script>

<template>
  <div ref="stage" class="b3" :class="{ live: mode === 'd3', shown }">
    <div ref="layer" class="layer" :class="{ ease: pan2dEase }" :style="layerStyle"><slot /></div>
    <!-- 3D 畫布：鋪滿整個對局畫面（搬到 section 裡），棋盤旁邊的空間也看得到 -->
    <Teleport v-if="host" :to="host">
      <canvas
        v-show="active"
        ref="canvas"
        class="b3-gl"
        :class="{ shown, live: mode === 'd3' }"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @pointerleave="onLeave"
        @click="onClick"
        @wheel="onWheel"
        @contextmenu.prevent
      />
    </Teleport>
    <!-- 左上角：選單（☰）、2D／3D、回到預設視角三格一樣大，做成同一顆膠囊（第一格就是選單；原本的圓形選單按鈕藏起來，按這格＝按它） -->
    <Teleport v-if="host && ctl" :to="host">
      <div class="b3-ctl" :class="{ on, busy }" role="group" :aria-label="S.board3d.toggle">
        <button class="menu" :aria-label="S.common.menu" @click="openMenu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h12" /></svg>
        </button>
        <span class="bar" aria-hidden="true" />
        <!-- 2D／3D 一顆：寫著現在是哪一個，點一下字翻過去換成另一個 -->
        <button class="dim" :aria-label="S.board3d.toggle" :aria-pressed="on" @click="set(!on)">
          <Transition name="dim">
            <span :key="on ? 'd3' : 'd2'" class="dtx" :class="{ d3: on }">{{ on ? S.board3d.d3 : S.board3d.d2 }}</span>
          </Transition>
        </button>
        <span class="bar" aria-hidden="true" />
        <button class="rst" :class="{ idle: mode === 'flat' ? !pan2dMoved : atDefault || mode !== 'd3' }" :aria-label="S.board3d.reset" :title="S.board3d.reset" @click="reset">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 9.5A7.3 7.3 0 1 1 4.8 14" /><path d="M4.4 4.6v5.2h5.2" /></svg>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style>
/* 2D 也要兩指平移棋盤：整個對局畫面不讓瀏覽器自己處理兩指手勢（不然會被系統拿去、送 pointercancel） */
.b3-host {
  touch-action: none;
}
/* 3D 畫布鋪滿整個對局畫面（搬到 section 裡）；兩旁的欄位（名字、狀態、按鈕）疊在上面 */
.b3-host > .b3-gl {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  opacity: 0;
  touch-action: none;
  transition: opacity 220ms ease;
}
.b3-host > .b3-gl.shown {
  opacity: 1;
}
.b3-host > .b3-gl.live {
  cursor: grab;
}
.b3-host > aside {
  position: relative;
  z-index: 2;
}
/* 3D 時兩旁的欄蓋在畫布上面：空白的地方讓手指穿過去（棋盤轉到旁邊也點得到、轉得動），按鈕照常 */
.b3-host:is(.b3-shown, .b3-zoom) > aside {
  pointer-events: none;
  /* 墨黑的字（「換你了！」等）轉到深色的棋盤上也看得清楚：一圈紙色的光暈（按鈕裡的字不用） */
  text-shadow:
    0 0 0.12rem var(--color-paper),
    0 0 0.25rem var(--color-paper),
    0 0 0.45rem var(--color-paper),
    0 0 0.7rem var(--color-paper);
}
.b3-host:is(.b3-shown, .b3-zoom) > aside :is(button, [role='button']) {
  text-shadow: none;
}
/* 減少動畫效果：光暈只畫一層 */
html.lite .b3-host:is(.b3-shown, .b3-zoom) > aside {
  text-shadow: 0 0 0.4rem var(--color-paper);
}
.b3-host:is(.b3-shown, .b3-zoom) > aside :is(button, a, input, label, [role='button'], [tabindex]) {
  pointer-events: auto;
}
/* 3D 時棋盤可能轉到名字、提示字底下：兩旁墊一層往棋盤那邊漸漸透明的紙色，字才不會跟棋盤混在一起（右下角按鈕那段不墊） */
.b3-host > aside::before {
  content: '';
  position: absolute;
  inset: -0.7rem -1.4rem;
  z-index: -1;
  opacity: 0;
  pointer-events: none;
  transition: opacity 300ms ease;
}
.b3-host:is(.b3-shown, .b3-zoom) > aside::before {
  opacity: 1;
}
.b3-host > aside:first-of-type::before {
  /* 一直墊到螢幕最左邊（放大的棋盤伸到邊緣也蓋得住，v1.1.4） */
  left: -50vw;
  background: linear-gradient(90deg, var(--color-paper) 0 58%, color-mix(in srgb, var(--color-paper) 0%, transparent));
}
.b3-host > aside:last-of-type::before {
  right: -50vw;
  background: linear-gradient(270deg, var(--color-paper) 0 58%, color-mix(in srgb, var(--color-paper) 0%, transparent));
  mask-image: linear-gradient(180deg, #000 0 80%, transparent 92%);
}
/* 輪到誰的淡黃漸層（TurnGlow）平常墊在最底下；3D 時兩旁墊了紙色會把它蓋掉：改疊在上面、用相乘的方式染色（字還是看得清楚、點擊照樣穿過去） */
.b3-host:is(.b3-shown, .b3-zoom) > .turn-glow {
  z-index: 3;
  mix-blend-mode: multiply;
}

/* 左上角：跟選單按鈕併成一區（固定在螢幕角落，選單按鈕的右邊） */
.b3-ctl {
  /* 選單＋2D｜3D＋回到預設視角：一顆膠囊，放在原本選單按鈕的位置（左 0.9rem、上 0.7rem、跟它一樣 2.4rem 高） */
  position: fixed;
  top: 0.7rem;
  left: 0.9rem;
  z-index: 700;
  display: grid;
  height: 2.4rem;
  /* 三格都是正方形（使用者要的）：格寬＝膠囊內高 2.4 − 上下框 0.26 */
  grid-template-columns: 2.14rem 0.13rem 2.14rem 0.13rem 2.14rem;
  align-items: stretch;
  border: 0.13rem solid var(--color-ink);
  /* 圓角長方形（使用者要的） */
  border-radius: 0.7rem;
  background: var(--color-card);
  box-shadow: 0.15rem 0.15rem 0 var(--color-ink);
  overflow: hidden;
  animation: b3ctl-in 420ms var(--ease-back) both;
}
@keyframes b3ctl-in {
  from {
    opacity: 0;
    translate: 0 -0.5rem;
  }
}
/* 3D 棋類：原本的圓形選單按鈕藏起來（選單在膠囊第一格） */
.b3-host:not(.b3-noctl) > .corner {
  visibility: hidden;
}
.b3-ctl .menu {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
}
.b3-ctl .menu svg {
  width: 1.2rem;
  height: 1.2rem;
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.6;
  stroke-linecap: round;
}
.b3-ctl .menu:active svg {
  translate: 0.05rem 0.06rem;
}
/* 2D／3D：一顆按鈕寫著現在是哪個，點了字往上翻走、新的從下面翻上來 */
.b3-ctl .dim {
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: none;
  perspective: 6rem;
}
.b3-ctl .dim:active .dtx {
  translate: 0.05rem 0.06rem;
}
.b3-ctl .dtx {
  grid-area: 1 / 1;
  font-family: var(--font-slab);
  font-size: 0.86rem;
  color: var(--color-ink);
}
/* 3D 的字帶一點立體陰影，看起來就是 3D */
.b3-ctl .dtx.d3 {
  color: var(--color-red);
  text-shadow:
    0.05rem 0.05rem 0 var(--color-ink),
    0.1rem 0.1rem 0 var(--color-ink);
}
.dim-enter-active,
.dim-leave-active {
  transition:
    transform 420ms var(--ease-back),
    opacity 260ms ease;
}
.dim-enter-from {
  opacity: 0;
  transform: translateY(70%) rotateX(-90deg);
}
.dim-leave-to {
  opacity: 0;
  transform: translateY(-70%) rotateX(90deg);
}
.b3-ctl .bar {
  background: var(--color-ink);
}
.b3-ctl .rst {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
  transition: opacity 220ms ease;
}
.b3-ctl .rst svg {
  width: 1.15rem;
  height: 1.15rem;
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: rotate 420ms var(--ease-back);
}
.b3-ctl .rst:not(.idle):active svg {
  rotate: -60deg;
}
.b3-ctl .rst.idle {
  opacity: 0.3;
  pointer-events: none;
}
.b3-ctl.busy .dim {
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .b3-ctl,
  .dim-enter-active,
  .dim-leave-active,
  .b3-host > .b3-gl {
    animation: none;
    transition: none;
  }
}
</style>

<style scoped>
.b3 {
  position: relative;
  width: 100%;
  height: 100%;
}
.layer {
  position: absolute;
  inset: 0;
  transition: opacity 220ms ease;
}
.layer.ease {
  transition:
    opacity 220ms ease,
    translate 300ms var(--ease-out),
    scale 300ms var(--ease-out);
}
.b3.shown .layer {
  opacity: 0;
}
.hint {
  position: absolute;
  bottom: 0.2rem;
  left: 50%;
  z-index: 6;
  max-width: 96%;
  translate: -50% 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-ink) 82%, transparent);
  padding: 0.25rem 0.7rem;
  color: var(--color-paper);
  font-size: 0.66rem;
  white-space: nowrap;
  pointer-events: none;
}
.ht-enter-active,
.ht-leave-active {
  transition:
    opacity 300ms ease,
    translate 300ms var(--ease-out);
}
.ht-enter-from,
.ht-leave-to {
  opacity: 0;
  translate: -50% 0.4rem;
}
@media (prefers-reduced-motion: reduce) {
  .knob,
  .layer,
  .gl {
    transition: none;
  }
}
</style>
