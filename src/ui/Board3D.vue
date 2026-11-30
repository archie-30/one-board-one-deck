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
import { setProjector } from '@/core/board3d'
import { reducedMotion } from '@/core/motion'
import { settings } from '@/core/settings'
import { S } from '@/data/strings'
import type { Scene3D } from './three/types'
import { SCENE3D } from './three/useScene'
import type { View, World } from './three/World'

const DEFAULT: View = { elev: 46, spin: 0, zoom: 1 }
const ELEV: [number, number] = [22, 89]
const ZOOM: [number, number] = [0.75, 2.6]
const lowGpu = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

const stage = ref<HTMLElement>()
const layer = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const ctl = ref<HTMLElement>()

const on = computed(() => !!settings.board3d)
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
function mapping(space: Element, units?: [number, number]) {
  const sr = stage.value!.getBoundingClientRect()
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
  if (!world || !s.space || !stage.value) return
  const m = mapping(s.space, s.units)
  world.apply(s, m.toPx, m.k)
}

async function ensureWorld() {
  if (world) return world
  worldMod ??= await import('./three/World')
  if (!canvas.value || !stage.value) return null
  world = new worldMod.World(canvas.value, { lowGpu })
  world.reduce = reducedMotion()
  world.resize(stage.value.clientWidth, stage.value.clientHeight)
  setProjector((x, y) => {
    const sr = stage.value!.getBoundingClientRect()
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
      w.setView({ elev: from.elev + (to.elev - from.elev) * e, spin: from.spin + ds * e, zoom: from.zoom + (to.zoom - from.zoom) * e })
      syncDefault()
      if (x < 1) raf = requestAnimationFrame(step)
      else done()
    }
    raf = requestAnimationFrame(step)
  })
}
function syncDefault() {
  const v = world?.view
  atDefault.value = !v || (Math.abs(v.elev - DEFAULT.elev) < 0.5 && Math.abs(v.spin) < 0.5 && Math.abs(v.zoom - 1) < 0.01)
}
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

// ── 切換 2D／3D（有動畫接續） ──
let turnId = 0
async function turn(v: boolean) {
  const id = ++turnId
  window.clearTimeout(hintTimer)
  if (v) {
    mode.value = 'to3d'
    const w = await ensureWorld()
    if (!w || id !== turnId) return
    w.resize(stage.value!.clientWidth, stage.value!.clientHeight)
    w.setView({ elev: 90, spin: 0, zoom: 1 })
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
    await tween(DEFAULT, 900, easeOutBack)
    if (id !== turnId) return
    mode.value = 'd3'
    hint.value = true
    hintTimer = window.setTimeout(() => (hint.value = false), 3200)
  } else {
    hint.value = false
    if (!world) {
      mode.value = 'flat'
      return
    }
    mode.value = 'to2d'
    // 轉回正上方、跟 2D 一樣大，再淡出換回 2D
    await tween({ elev: 90, spin: 0, zoom: 1 }, 620)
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
watch(on, (v) => turn(v))
function reset() {
  if (mode.value !== 'd3' || atDefault.value) return
  playSound('slide')
  tween(DEFAULT, 620)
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
  kind: 'board' | 'orbit' | 'pinch'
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
  /** 雙指 */
  d0?: number
  z0?: number
}
let g: Gesture | null = null
const pts = new Map<number, { x: number; y: number }>()
let hoverEl: Element | null = null
let lastClick: { down: Element | null; up: Element | null; px: number; py: number; e: PointerEvent } | null = null

function local(e: { clientX: number; clientY: number }) {
  const r = stage.value!.getBoundingClientRect()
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
  const r = stage.value!.getBoundingClientRect()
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
  if (e.pointerType === 'mouse' && e.button !== 0) return
  e.preventDefault()
  const { x, y } = local(e)
  pts.set(e.pointerId, { x, y })
  origSet.call(canvas.value!, e.pointerId)
  if (pts.size === 2) {
    // 第二根手指：改成縮放（原本按著棋盤的那一下取消）
    if (g?.kind === 'board') {
      fire('pointercancel', e, g.px!, g.py!, g.down)
      if (g.piece) world.hold(g.piece, null)
    }
    const [a, b] = [...pts.values()]
    g = { kind: 'pinch', id: e.pointerId, x, y, d0: Math.hypot(a.x - b.x, a.y - b.y), z0: world.view.zoom }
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
    world.setView({ zoom: clamp(g.z0! * (d / Math.max(1, g.d0!)), ZOOM) })
    syncDefault()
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
    // 拖著棋子時打到的是那顆棋子自己：改用棋盤表面的位置
    const surf = g.piece && g.moved > 4 ? world.pick(x, y) : null
    const q = surf && surf.piece === g.piece ? surfaceAt(x, y) ?? p : p
    const el = hitAt(stage.value!.getBoundingClientRect().left + q.px, stage.value!.getBoundingClientRect().top + q.py) ?? g.down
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
    const el = hitAt(stage.value!.getBoundingClientRect().left + hit.px, stage.value!.getBoundingClientRect().top + hit.py)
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
  if (g.kind === 'pinch') {
    if (pts.size === 0) g = null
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
  const r = stage.value!.getBoundingClientRect()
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
function rotateBy(dx: number, dy: number) {
  if (!world) return
  world.setView({ spin: world.view.spin - dx * 0.4, elev: clamp(world.view.elev + dy * 0.3, ELEV) })
  syncDefault()
}

// ── 控制放哪裡（照順序試，不能擋到別的東西）：out＝棋盤右邊外面、above＝棋盤上面靠右、in＝棋盤右上角裡面（那角是空的才行）、left＝棋盤左上角外面 ──
type Place = 'out' | 'above' | 'in' | 'left'
const PLACES: Place[] = ['out', 'above', 'in', 'left']
const place = ref<Place>('out')
const placed = ref(false)
function isContent(el: Element) {
  const st = stage.value
  if (!st || el.contains(st)) return false
  if (st.contains(el)) {
    if (el === layer.value || el === canvas.value) return false
    if (el instanceof SVGSVGElement && !el.ownerSVGElement) return false
    return true
  }
  // 只看同一個畫面裡的東西（彈窗、猜拳視窗不算：它們會關掉）
  const root = st.closest('section') ?? document.body
  if (!root.contains(el) || el.closest('[role="dialog"]')) return false
  if (el instanceof SVGElement || /^(IMG|CANVAS|BUTTON|INPUT)$/.test(el.tagName)) return true
  const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
  return text || el.children.length === 0
}
function collides() {
  const c = ctl.value
  if (!c) return false
  const r = c.getBoundingClientRect()
  if (r.left < 2 || r.top < 2 || r.right > window.innerWidth - 2 || r.bottom > window.innerHeight - 2) return true
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 2; j++) {
      const x = r.left + 2 + ((r.width - 4) * i) / 4
      const y = r.top + 2 + ((r.height - 4) * j) / 2
      const hit = document.elementsFromPoint(x, y).find((el) => !c.contains(el) && el !== canvas.value)
      if (hit && isContent(hit)) return true
    }
  }
  return false
}
/** 同一個瞬間把控制搬到每個候選位置量一下再放回來（不會畫出來，不會閃） */
let strikes = 0
function choosePlace(again = false) {
  const c = ctl.value
  if (!c || g) return
  let pick: Place = 'in'
  // 已經放好了：現在的位置沒被擋到就不動；被擋到要連續兩次才換（頭像會跳，免得開關跟著跳來跳去）
  const stay = placed.value && !collides()
  if (stay) strikes = 0
  else if (placed.value && again && ++strikes < 2) return
  if (stay) pick = place.value
  else {
    strikes = 0
    for (const cand of PLACES) {
      c.classList.remove(...PLACES)
      c.classList.add(cand)
      if (!collides()) {
        pick = cand
        break
      }
    }
    c.classList.remove(...PLACES)
    c.classList.add(place.value)
  }
  place.value = pick
  placed.value = true
}
let placeTimer = 0
let placeTick = 0

let ro: ResizeObserver | null = null
let enterTimer = 0
onMounted(() => {
  ro = new ResizeObserver(() => {
    if (world && stage.value) {
      world.resize(stage.value.clientWidth, stage.value.clientHeight)
      if (scene.value) applyScene(scene.value)
    }
    window.clearTimeout(placeTimer)
    placeTimer = window.setTimeout(() => choosePlace(), placed.value ? 250 : 700)
  })
  if (stage.value) ro.observe(stage.value)
  placeTick = window.setInterval(() => choosePlace(true), 1200)
  // 上次是 3D：等棋盤浮上來再接成 3D、倒下去
  if (on.value) enterTimer = window.setTimeout(() => turn(true), 480)
})
onBeforeUnmount(() => {
  turnId++
  cancelAnimationFrame(raf)
  window.clearTimeout(enterTimer)
  window.clearTimeout(hintTimer)
  window.clearTimeout(placeTimer)
  window.clearInterval(placeTick)
  ro?.disconnect()
  dropWorld()
})
</script>

<template>
  <div ref="stage" class="b3" :class="{ live: mode === 'd3', shown }">
    <div ref="layer" class="layer"><slot /></div>
    <canvas
      v-show="active"
      ref="canvas"
      class="gl"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onLeave"
      @click="onClick"
      @wheel="onWheel"
      @contextmenu.prevent
    />
    <!-- 右上角：2D｜3D 滑軌＋回到預設視角，三格一組 -->
    <div ref="ctl" class="ctl" :class="[place, { placed }]">
      <div class="seg" :class="{ on, busy }" role="group" :aria-label="S.board3d.toggle">
        <span class="knob" aria-hidden="true" />
        <button class="opt" :class="{ cur: !on }" :aria-pressed="!on" @click="set(false)">{{ S.board3d.d2 }}</button>
        <button class="opt" :class="{ cur: on }" :aria-pressed="on" @click="set(true)">{{ S.board3d.d3 }}</button>
        <span class="bar" aria-hidden="true" />
        <button class="rst" :class="{ idle: !on || atDefault || mode !== 'd3' }" :aria-label="S.board3d.reset" :title="S.board3d.reset" @click="reset">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 9.5A7.3 7.3 0 1 1 4.8 14" /><path d="M4.4 4.6v5.2h5.2" /></svg>
        </button>
      </div>
    </div>
    <Transition name="ht">
      <p v-if="hint" class="hint">{{ S.board3d.hint }}</p>
    </Transition>
  </div>
</template>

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
.b3.shown .layer {
  opacity: 0;
}
.gl {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  opacity: 0;
  touch-action: none;
  transition: opacity 220ms ease;
}
.b3.shown .gl {
  opacity: 1;
}
.b3.live .gl {
  cursor: grab;
}

/* ── 右上角的控制：一顆膠囊三格（2D｜3D 滑軌＋回到預設視角） ── */
.ctl {
  position: absolute;
  z-index: 6;
  opacity: 0;
  pointer-events: none;
  transition: opacity 300ms ease;
}
.ctl.placed {
  opacity: 1;
}
.ctl.placed > * {
  pointer-events: auto;
}
.ctl.out {
  top: 0;
  left: 100%;
  margin-left: 0.55rem;
}
.ctl.above {
  right: 0;
  bottom: 100%;
  margin-bottom: 0.45rem;
}
.ctl.in {
  top: 0.35rem;
  right: 0.35rem;
}
.ctl.left {
  top: 0;
  right: 100%;
  margin-right: 0.55rem;
}
.seg {
  position: relative;
  display: grid;
  height: 1.9rem;
  grid-template-columns: 2.3rem 2.3rem 0.13rem 2rem;
  align-items: stretch;
  border: 0.13rem solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-card);
  box-shadow: 0.16rem 0.16rem 0 var(--color-ink);
  overflow: hidden;
}
/* 黃色的滑塊：在 2D、3D 兩格之間滑 */
.knob {
  position: absolute;
  top: 0.14rem;
  bottom: 0.14rem;
  left: 0.14rem;
  width: calc(2.3rem - 0.28rem);
  border: 0.12rem solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-yellow);
  box-shadow: 0.08rem 0.1rem 0 var(--color-ink);
  transition: translate 380ms var(--ease-back);
}
.seg.on .knob {
  translate: 2.3rem 0;
}
.opt {
  position: relative;
  z-index: 1;
  padding: 0;
  border: 0;
  background: none;
  font-family: var(--font-slab);
  font-size: 0.72rem;
  color: var(--color-ink-3);
  transition: color 220ms ease;
}
.opt.cur {
  color: var(--color-ink);
}
.opt:active {
  translate: 0.05rem 0.06rem;
}
.bar {
  background: var(--color-ink);
}
.rst {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
  transition: opacity 220ms ease;
}
.rst svg {
  width: 1.05rem;
  height: 1.05rem;
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: rotate 420ms var(--ease-back);
}
.rst:not(.idle):active svg {
  rotate: -60deg;
}
.rst.idle {
  opacity: 0.3;
  pointer-events: none;
}
.seg.busy .opt {
  pointer-events: none;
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
