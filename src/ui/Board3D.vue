<script setup lang="ts">
// 棋類的 3D 視角：把棋盤包起來，右上角（棋盤外面）有「2D｜3D」滑軌開關，3D 時多一顆「回正」。
// 3D：棋盤往後倒（rotateX）、可以轉（rotateZ），拖曳棋盤外的空白處調整角度（放手有慣性），整塊自動縮放置中放得下。
// 切換、回正都是一格一格畫面重算（不用 CSS 補間），棋盤裡算格子、拖曳時用 core/board3d.ts 換回平放的位置。
// 設定 settings.board3d／board3dView 所有棋類共用。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { playSound } from '@/core/audio'
import { fitView, registerView, unregisterView, view3d, whileFlat, type View3D } from '@/core/board3d'
import { reducedMotion } from '@/core/motion'
import { settings } from '@/core/settings'
import { S } from '@/data/strings'

const DEFAULT = { pitch: 38, yaw: 0 }
const PITCH: [number, number] = [8, 64]
const YAW: [number, number] = [-55, 55]

const stage = ref<HTMLElement>()
const post = ref<HTMLElement>()
const persp = ref<HTMLElement>()
const plane = ref<HTMLElement>()
const shade = ref<HTMLElement>()
const ctl = ref<HTMLElement>()

const on = computed(() => !!settings.board3d)
/** 現在的角度（3D 時）；t 是 2D→3D 的程度（0＝平放、1＝完全 3D） */
const cur = { pitch: settings.board3dView?.pitch ?? DEFAULT.pitch, yaw: settings.board3dView?.yaw ?? DEFAULT.yaw, t: 0 }
const atDefault = ref(true)
const hint = ref(false)
let hintTimer = 0

const view: View3D = { stage: null!, post: null!, plane: null!, pitch: 0, yaw: 0, P: 1000, k: 1, tx: 0, ty: 0, flat: true }

function apply() {
  const st = stage.value
  if (!st || !post.value || !plane.value || !persp.value) return
  const W = st.clientWidth
  const H = st.clientHeight
  const P = 2.4 * Math.max(W, H, 1)
  const pitch = cur.pitch * cur.t
  const yaw = cur.yaw * cur.t
  atDefault.value = Math.abs(cur.pitch - DEFAULT.pitch) < 0.5 && Math.abs(cur.yaw - DEFAULT.yaw) < 0.5
  Object.assign(view, { stage: st, post: post.value, plane: plane.value, pitch, yaw, P })
  if (cur.t <= 0.0005) {
    view.flat = true
    view.k = 1
    view.tx = view.ty = 0
    post.value.style.transform = ''
    plane.value.style.transform = ''
    persp.value.style.perspective = ''
    st.classList.remove('d3')
    if (shade.value) shade.value.style.opacity = '0'
    stand(st, 0, 0)
    return
  }
  const f = fitView(W, H, pitch, yaw, P)
  Object.assign(view, { flat: false, k: f.k, tx: f.tx, ty: f.ty })
  st.classList.add('d3')
  persp.value.style.perspective = `${P}px`
  post.value.style.transform = `translate(${f.tx.toFixed(2)}px, ${f.ty.toFixed(2)}px) scale(${f.k.toFixed(4)})`
  plane.value.style.transform = `rotateX(${pitch.toFixed(3)}deg) rotateZ(${yaw.toFixed(3)}deg)`
  stand(st, pitch, yaw)
  // 棋盤底下一團淡淡的影子（貼著近的那一邊）
  const s = shade.value
  if (s) {
    const w = (f.box.x1 - f.box.x0) * 0.92
    const h = Math.max(12, (f.box.y1 - f.box.y0) * 0.34)
    s.style.width = `${w}px`
    s.style.height = `${h}px`
    s.style.left = `${W / 2 + (f.box.x0 + f.box.x1) / 2 - w / 2}px`
    s.style.top = `${H / 2 + f.box.y1 - h * 0.62}px`
    s.style.opacity = String(Math.min(1, cur.t) * 0.9)
  }
}

/**
 * 棋子立體：照現在的角度算兩個 CSS 變數給棋盤裡的棋子用（不用重畫棋子）
 *   --b3-ux／--b3-uy：棋盤上「往上 1 單位高」要往哪邊挪（棋子的頂面往上抬、側邊一層層疊上去，`ui/art/Lift3D.vue`）
 *   --b3-bb：立起來的棋子（西洋棋）用的矩陣：不管怎麼轉都正面對著你、不被壓扁
 */
function stand(st: HTMLElement, pitch: number, yaw: number) {
  const p = (pitch * Math.PI) / 180
  const y = (yaw * Math.PI) / 180
  const t = Math.tan(p)
  const c = Math.cos(p)
  if (pitch <= 0.01) {
    st.style.removeProperty('--b3-ux')
    st.style.removeProperty('--b3-uy')
    st.style.removeProperty('--b3-bb')
  } else {
    st.style.setProperty('--b3-ux', `${(-t * Math.sin(y)).toFixed(4)}px`)
    st.style.setProperty('--b3-uy', `${(-t * Math.cos(y)).toFixed(4)}px`)
    st.style.setProperty('--b3-bb', `matrix(${Math.cos(y).toFixed(4)}, ${(-Math.sin(y)).toFixed(4)}, ${(Math.sin(y) / c).toFixed(4)}, ${(Math.cos(y) / c).toFixed(4)}, 0, 0)`)
  }
  const on = pitch > 0.01
  if (view3d.on !== on) view3d.on = on
}

// ── 補間（一格一格算） ──
let raf = 0
const easeOutBack = (x: number) => {
  const c = 1.25
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2
}
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
function stop() {
  cancelAnimationFrame(raf)
  raf = 0
}
function tween(to: Partial<typeof cur>, ms: number, ease: (x: number) => number, done?: () => void) {
  stop()
  const from = { ...cur }
  if (reducedMotion() || ms <= 0) {
    Object.assign(cur, to)
    apply()
    done?.()
    return
  }
  const t0 = performance.now()
  const step = (now: number) => {
    const x = Math.min(1, (now - t0) / ms)
    const e = ease(x)
    for (const key of Object.keys(to) as (keyof typeof cur)[]) cur[key] = from[key] + ((to[key] as number) - from[key]) * e
    apply()
    if (x < 1) raf = requestAnimationFrame(step)
    else {
      raf = 0
      done?.()
    }
  }
  raf = requestAnimationFrame(step)
}

function toggle() {
  settings.board3d = !on.value
  playSound('tap')
}
watch(on, (v) => turn(v))
function turn(v: boolean) {
  window.clearTimeout(hintTimer)
  if (v) {
    tween({ t: 1 }, 680, easeOutBack)
    hint.value = true
    hintTimer = window.setTimeout(() => (hint.value = false), 2800)
  } else {
    hint.value = false
    tween({ t: 0 }, 460, easeInOut)
  }
}
function reset() {
  if (!on.value) return
  playSound('slide')
  tween({ pitch: DEFAULT.pitch, yaw: DEFAULT.yaw, t: 1 }, 560, easeOutBack, save)
}
function save() {
  settings.board3dView = { pitch: Math.round(cur.pitch * 10) / 10, yaw: Math.round(cur.yaw * 10) / 10 }
}

// ── 拖曳空白處轉視角（放手有慣性） ──
const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v))
let rot: { id: number; x: number; y: number; vx: number; vy: number; t: number } | null = null
const turning = ref(false)
function isBlank(e: PointerEvent) {
  const tg = e.target
  return tg === stage.value || tg === post.value || tg === persp.value || tg === plane.value || tg === shade.value
}
function onDown(e: PointerEvent) {
  if (!on.value || cur.t < 0.99 || !isBlank(e) || (e.pointerType === 'mouse' && e.button !== 0)) return
  stop()
  rot = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: 0, vy: 0, t: performance.now() }
  stage.value?.setPointerCapture(e.pointerId)
  turning.value = true
  e.preventDefault()
}
function onMove(e: PointerEvent) {
  const r = rot
  if (!r || e.pointerId !== r.id) return
  const dx = e.clientX - r.x
  const dy = e.clientY - r.y
  const now = performance.now()
  const dt = Math.max(1, now - r.t)
  r.vx = r.vx * 0.5 + (dx / dt) * 0.5
  r.vy = r.vy * 0.5 + (dy / dt) * 0.5
  r.x = e.clientX
  r.y = e.clientY
  r.t = now
  cur.yaw = clamp(cur.yaw + dx * 0.32, YAW)
  cur.pitch = clamp(cur.pitch - dy * 0.3, PITCH)
  apply()
}
function onUp(e: PointerEvent) {
  const r = rot
  if (!r || e.pointerId !== r.id) return
  rot = null
  turning.value = false
  // 放手：照最後的速度再滑一段，慢慢停下來
  let vx = performance.now() - r.t > 80 ? 0 : r.vx * 16 * 0.32
  let vy = performance.now() - r.t > 80 ? 0 : -r.vy * 16 * 0.3
  if (reducedMotion() || (Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05)) return save()
  const step = () => {
    vx *= 0.9
    vy *= 0.9
    cur.yaw = clamp(cur.yaw + vx, YAW)
    cur.pitch = clamp(cur.pitch + vy, PITCH)
    apply()
    if (Math.abs(vx) > 0.03 || Math.abs(vy) > 0.03) raf = requestAnimationFrame(step)
    else {
      raf = 0
      save()
    }
  }
  raf = requestAnimationFrame(step)
}
function onCancel(e: PointerEvent) {
  if (rot && e.pointerId === rot.id) {
    rot = null
    turning.value = false
    save()
  }
}

// ── 開關放哪裡（照順序試，不能擋到別的東西，用 2D 的樣子量）：
//    out＝棋盤右邊外面（右上角）、above＝棋盤上面靠右、in＝棋盤右上角裡面（那個角是空的才行，例如海克斯、孔明棋）、left＝棋盤左上角外面
type Place = 'out' | 'above' | 'in' | 'left'
const PLACES: Place[] = ['out', 'above', 'in', 'left']
const place = ref<Place>('out')
const placed = ref(false)
/** 這一點是不是「有東西」（字、頭像、按鈕、棋盤上的格子）；只是排版用的外框、棋盤 SVG 的空白處不算 */
function isContent(el: Element) {
  const st = stage.value
  if (!st || el.contains(st)) return false
  if (st.contains(el)) {
    if (el === post.value || el === persp.value || el === plane.value || el === shade.value) return false
    // 棋盤 SVG 本身（沒有打到裡面的任何形狀）＝空白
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
    for (let j = 0; j <= 3; j++) {
      const x = r.left + 2 + ((r.width - 4) * i) / 4
      const y = r.top + 2 + ((r.height - 4) * j) / 3
      const hit = document.elementsFromPoint(x, y).find((el) => !c.contains(el))
      if (hit && isContent(hit)) return true
    }
  }
  return false
}
/** 同一個瞬間把開關搬到每個候選位置量一下再放回來（不會畫出來，不會閃）；棋盤先放平量（2D、3D 都不能擋到） */
function choosePlace(again = false) {
  const c = ctl.value
  if (!c || turning.value || !view.stage) return
  const pick = whileFlat(view, () => {
    // 隔一下的檢查：現在的位置沒被擋到就不動（頭像會晃，免得開關跳來跳去）
    if (again && placed.value && !collides()) return place.value
    for (const cand of PLACES) {
      c.classList.remove(...PLACES)
      c.classList.add(cand)
      if (!collides()) return cand
    }
    return 'in' as Place
  })
  c.classList.remove(...PLACES)
  c.classList.add(place.value)
  place.value = pick
  placed.value = true
}
let placeTimer = 0
let placeTick = 0
function placeLater(ms: number) {
  window.clearTimeout(placeTimer)
  placeTimer = window.setTimeout(() => choosePlace(), ms)
}

let ro: ResizeObserver | null = null
let enterTimer = 0
onMounted(() => {
  registerView(view)
  apply()
  ro = new ResizeObserver(() => {
    apply()
    placeLater(placed.value ? 250 : 700)
  })
  // 旁邊的東西會變（猜拳完頭像才出來、狀態文字變長）：隔一下再看一次會不會擋到
  placeTick = window.setInterval(() => choosePlace(true), 1200)
  if (stage.value) ro.observe(stage.value)
  // 一進來就是 3D：等棋盤浮上來再倒下去
  if (on.value) enterTimer = window.setTimeout(() => tween({ t: 1 }, 760, easeOutBack), 260)
})
onBeforeUnmount(() => {
  stop()
  window.clearTimeout(enterTimer)
  window.clearTimeout(hintTimer)
  window.clearTimeout(placeTimer)
  window.clearInterval(placeTick)
  ro?.disconnect()
  unregisterView(view)
  view3d.on = false
})
</script>

<template>
  <div ref="stage" class="b3" :class="{ on, turning }" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onCancel">
    <div ref="shade" class="shade" />
    <div ref="post" class="post">
      <div ref="persp" class="persp">
        <div ref="plane" class="plane"><slot /></div>
      </div>
    </div>
    <div ref="ctl" class="ctl" :class="[place, { shown: placed }]">
      <button class="sw" :class="{ on }" role="switch" :aria-checked="on" :aria-label="S.board3d.toggle" @click="toggle">
        <span class="lb">{{ S.board3d.d2 }}</span>
        <span class="lb">{{ S.board3d.d3 }}</span>
        <span class="knob">{{ on ? S.board3d.d3 : S.board3d.d2 }}</span>
      </button>
      <button class="reset" :class="{ idle: atDefault, gone: !on }" :aria-label="S.board3d.reset" :title="S.board3d.reset" :tabindex="on ? 0 : -1" :aria-hidden="!on" @click="reset">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 9.5A7.3 7.3 0 1 1 4.8 14" /><path d="M4.4 4.6v5.2h5.2" /></svg>
        <span>{{ S.board3d.reset }}</span>
      </button>
    </div>
    <Transition name="ht">
      <p v-if="hint" class="hint">{{ S.board3d.hint }}</p>
    </Transition>
  </div>
</template>

<style>
/* 棋子立體（棋盤元件裡的棋子用，見 ui/art/Lift3D.vue）：2D 時變數是 0，什麼都不變 */
.l3t,
.l3s {
  /* 「往上」挪 k；棋子那一層被 SVG 轉過（--turn）就先轉回來再挪 */
  transform: rotate(calc(-1deg * var(--turn, 0))) translate(calc(var(--b3-ux, 0px) * var(--k, 0)), calc(var(--b3-uy, 0px) * var(--k, 0))) rotate(calc(1deg * var(--turn, 0)));
}
/* 立起來的棋子：以底部中間為支點，正面對著你 */
.bb3 {
  transform: var(--b3-bb, none);
  transform-box: fill-box;
  transform-origin: 50% 96%;
}
</style>

<style scoped>
.b3 {
  position: relative;
  width: 100%;
  height: 100%;
}
.b3.d3 {
  touch-action: none;
}
.b3.d3.on:not(.turning) {
  cursor: grab;
}
.b3.turning {
  cursor: grabbing;
}
.post,
.persp,
.plane {
  position: absolute;
  inset: 0;
  transform-origin: 50% 50%;
}
.persp {
  perspective-origin: 50% 50%;
}
.plane > :deep(*) {
  cursor: auto;
}
.shade {
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--color-ink) 30%, transparent), transparent);
  opacity: 0;
  pointer-events: none;
}
/* 右上角：2D｜3D 滑軌開關＋回正。out＝棋盤右邊外面、above＝棋盤上面、in＝棋盤右上角裡面 */
.ctl {
  position: absolute;
  z-index: 6;
  display: flex;
  gap: 0.45rem;
  opacity: 0;
  pointer-events: none;
  transition: opacity 300ms ease;
}
.ctl.shown {
  opacity: 1;
}
.ctl.shown > * {
  pointer-events: auto;
}
.ctl.out {
  top: 0;
  left: 100%;
  flex-direction: column;
  align-items: flex-start;
  margin-left: 0.55rem;
}
.ctl.above {
  right: 0;
  bottom: 100%;
  flex-direction: row-reverse;
  align-items: center;
  margin-bottom: 0.45rem;
}
.ctl.in {
  top: 0.35rem;
  right: 0.35rem;
  flex-direction: column;
  align-items: flex-end;
}
.ctl.left {
  top: 0;
  right: 100%;
  flex-direction: column;
  align-items: flex-end;
  margin-right: 0.55rem;
}
.sw {
  position: relative;
  display: flex;
  width: 4.4rem;
  height: 1.75rem;
  flex-shrink: 0;
  align-items: center;
  border: 0.13rem solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-paper-2);
  padding: 0;
  box-shadow: 0.15rem 0.15rem 0 var(--color-ink);
  transition: background-color 240ms ease;
}
.sw.on {
  background: var(--color-yellow);
}
.sw:active {
  translate: 0.08rem 0.08rem;
  box-shadow: 0.07rem 0.07rem 0 var(--color-ink);
}
.lb {
  flex: 1;
  font-family: var(--font-slab, inherit);
  font-size: 0.62rem;
  color: var(--color-ink-2);
  text-align: center;
}
.knob {
  position: absolute;
  top: 50%;
  left: 0.12rem;
  display: grid;
  width: 2.05rem;
  height: 1.25rem;
  place-items: center;
  border: 0.12rem solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-card);
  font-family: var(--font-slab, inherit);
  font-size: 0.66rem;
  line-height: 1;
  translate: 0 -50%;
  transition: left 300ms var(--ease-back);
}
.sw.on .knob {
  left: calc(100% - 2.17rem);
}
.reset {
  display: flex;
  height: 1.6rem;
  align-items: center;
  gap: 0.2rem;
  border: 0.12rem solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-card);
  padding: 0 0.55rem 0 0.4rem;
  box-shadow: 0.13rem 0.13rem 0 var(--color-ink);
  font-size: 0.68rem;
  font-weight: 900;
  white-space: nowrap;
  transition:
    opacity 260ms ease,
    translate 380ms var(--ease-back),
    visibility 0s;
}
/* 2D 時藏起來（照樣佔位置，開關放哪裡才量得準） */
.ctl .reset.gone {
  visibility: hidden;
  opacity: 0;
  translate: 0 -0.5rem;
  pointer-events: none;
  transition:
    opacity 180ms ease,
    translate 200ms ease,
    visibility 0s 200ms;
}
.reset svg {
  width: 0.95rem;
  height: 0.95rem;
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.reset:active {
  translate: 0.08rem 0.08rem;
  box-shadow: 0.06rem 0.06rem 0 var(--color-ink);
}
.reset:not(.idle) svg {
  animation: nudge 1.6s ease-in-out infinite;
}
.reset.idle {
  opacity: 0.45;
}
@keyframes nudge {
  0%,
  70%,
  100% {
    rotate: 0deg;
  }
  82% {
    rotate: -40deg;
  }
}
.hint {
  position: absolute;
  bottom: 0.2rem;
  left: 50%;
  z-index: 6;
  max-width: 92%;
  translate: -50% 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-ink) 82%, transparent);
  padding: 0.25rem 0.7rem;
  color: var(--color-paper);
  font-size: 0.7rem;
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
  .reset:not(.idle) svg {
    animation: none;
  }
}
</style>
